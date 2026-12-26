'use strict'
const { CareerApplication, Employee, User } = require('../models/index')
const { readStoredFileBuffer } = require('../middleware/upload')
const { buildOfferLetterPdfBuffer, buildIdCardPdfBuffer, buildVisitingCardPdfBuffer, parseResponsibilities } = require('../utils/careerPdfs')
const { sendCareerDocumentEmail, careerDocumentMessage } = require('../utils/emailService')

async function findRecord(source, id) {
  if (source === 'career') return CareerApplication.findByPk(id)
  if (source === 'staff') return Employee.findByPk(id, { include: [{ model: User, as: 'user' }] })
  return null
}

function baseData(row, source) {
  if (source === 'career') return row.get({ plain: true })
  return {
    full_name: [row.user?.first_name, row.user?.last_name].filter(Boolean).join(' '),
    email: row.user?.email, mobile: row.user?.phone,
    employee_code: row.employee_code, designation: row.designation,
    department: row.department, joining_date: row.joining_date,
    monthly_salary_inr: row.monthly_salary_inr,
  }
}

function defaults(row, source) {
  const a = baseData(row, source)
  const saved = row.document_settings || {}
  const fields = {
    offerName: a.full_name || '', offerDesignation: a.designation || '',
    department: a.department || '', joiningDate: a.joining_date || '',
    salary: a.monthly_salary_inr == null ? '' : String(a.monthly_salary_inr),
    offerReference: a.offer_ref_no || '', offerValidTill: a.offer_valid_till || '',
    workArrangement: a.work_arrangement || 'On-site (Corporate Office)',
    workingSchedule: a.working_schedule || 'Monday to Saturday, 9:30 AM to 6:30 PM',
    weeklyOff: a.weekly_off || 'Sunday; Recognized Public & Corporate Holidays',
    probationPeriod: a.probation_period || '3 Months from the Date of Joining',
    noticePeriod: a.notice_period || '2 months',
    responsibilities: parseResponsibilities(a).slice(0, 4).map(r => (r.title ? r.title + ': ' : '') + r.text).join('\n'),
    offerTerms: 'Appointment & Confirmation: Employment is subject to standard document verification and background clearance.\nCode of Conduct & Confidentiality: Maintain strict confidentiality regarding client lists, pricing, proprietary strategies and company data.\nNotice Period & Termination: Either party may terminate employment by giving written notice, subject to applicable terms and law.',
    offerIntroduction: 'Dear ' + (a.full_name || 'Employee') + ', on behalf of Javitri Trading Service Pvt Ltd, we are pleased to extend this formal offer of employment for the position of ' + (a.designation || 'Team Member') + ' in our ' + (a.department || 'Operations') + '.',
    offerMessage: careerDocumentMessage(a.full_name, 'offer'),
    idName: a.full_name || '', idDesignation: a.designation || '',
    idCode: a.employee_code || '', idMobile: a.mobile || '',
    visitingName: a.full_name || '', visitingDesignation: a.designation || '',
    visitingMessage: careerDocumentMessage(a.full_name, 'visiting'),
    ...saved.fields,
  }
  const oldOffer = 'Dear ' + (a.full_name || 'Employee') + ',\n\nPlease find your Offer Letter and Employee ID Card attached.\n\nHR Department'
  const oldVisiting = 'Dear ' + (a.full_name || 'Employee') + ',\n\nYour Visiting Card is attached.\n\nHR Department'
  if (!saved.sent?.offer && !row.offer_email_sent_at && fields.offerMessage === oldOffer) fields.offerMessage = careerDocumentMessage(a.full_name, 'offer')
  if (!saved.sent?.visiting && !row.visiting_card_email_sent_at && fields.visitingMessage === oldVisiting) fields.visitingMessage = careerDocumentMessage(a.full_name, 'visiting')
  return fields
}

const fieldNames = ['offerName','offerDesignation','department','joiningDate','salary','offerReference','offerValidTill','workArrangement','workingSchedule','weeklyOff','probationPeriod','noticePeriod','responsibilities','offerTerms','offerIntroduction','offerMessage','idName','idDesignation','idCode','idMobile','visitingName','visitingDesignation','visitingMessage']
function cleanFields(input, fallback) {
  const fields = { ...fallback }
  for (const key of fieldNames) {
    if (typeof input?.[key] === 'string') fields[key] = input[key].trim().slice(0, key === 'offerIntroduction' ? 600 : ['responsibilities','offerTerms'].includes(key) ? 900 : ['offerMessage','visitingMessage'].includes(key) ? 4000 : 200)
  }
  return fields
}
function sentState(row, source) {
  return {
    offer: row.document_settings?.sent?.offer || (source === 'career' ? row.offer_email_sent_at : null) || null,
    visiting: row.document_settings?.sent?.visiting || (source === 'career' ? row.visiting_card_email_sent_at : null) || null,
  }
}
async function render(kind, row, source, fields) {
  const base = baseData(row, source)
  const photo = source === 'career' && row.photo_filename ? await readStoredFileBuffer(row.photo_filename) : null
  const offer = { ...base, full_name: fields.offerName, designation: fields.offerDesignation,
    department: fields.department, joining_date: fields.joiningDate || null,
    monthly_salary_inr: fields.salary || null, document_offer_text: fields.offerIntroduction,
    offer_ref_no: fields.offerReference, offer_valid_till: fields.offerValidTill,
    work_arrangement: fields.workArrangement, working_schedule: fields.workingSchedule,
    weekly_off: fields.weeklyOff, probation_period: fields.probationPeriod, notice_period: fields.noticePeriod,
    custom_responsibilities: fields.responsibilities, document_offer_terms: fields.offerTerms }
  const id = { ...base, full_name: fields.idName, designation: fields.idDesignation,
    employee_code: fields.idCode, mobile: fields.idMobile, joining_date: fields.joiningDate || null }
  const visiting = { ...base, full_name: fields.visitingName, designation: fields.visitingDesignation }
  if (kind === 'offer') return buildOfferLetterPdfBuffer(offer)
  if (kind === 'id') return buildIdCardPdfBuffer(id, photo)
  if (kind === 'visiting') return buildVisitingCardPdfBuffer(visiting)
  return null
}
exports.get = async (req, res, next) => {
  try {
    const row = await findRecord(req.params.source, req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Employee not found.' })
    res.json({ success: true, data: { fields: defaults(row, req.params.source), sent: sentState(row, req.params.source), email: baseData(row, req.params.source).email } })
  } catch (err) { next(err) }
}
exports.save = async (req, res, next) => {
  try {
    const row = await findRecord(req.params.source, req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Employee not found.' })
    const fields = cleanFields(req.body?.fields, defaults(row, req.params.source))
    await row.update({ document_settings: { ...(row.document_settings || {}), fields } })
    res.json({ success: true, data: { fields, sent: sentState(row, req.params.source) } })
  } catch (err) { next(err) }
}
exports.preview = async (req, res, next) => {
  try {
    const row = await findRecord(req.params.source, req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Employee not found.' })
    const fields = cleanFields(req.body?.fields, defaults(row, req.params.source))
    const pdf = await render(req.params.kind, row, req.params.source, fields)
    if (!pdf) return res.status(422).json({ success: false, message: 'Unknown document type.' })
    res.type('application/pdf').set('Cache-Control', 'no-store').send(pdf)
  } catch (err) { next(err) }
}
exports.send = async (req, res, next) => {
  try {
    const { source, id, kind } = req.params
    if (!['offer','visiting'].includes(kind)) return res.status(422).json({ success: false, message: 'Unknown document type.' })
    const row = await findRecord(source, id)
    if (!row) return res.status(404).json({ success: false, message: 'Employee not found.' })
    if (sentState(row, source)[kind]) return res.status(409).json({ success: false, message: 'This document has already been sent.' })
    const app = baseData(row, source)
    if (!app.email) return res.status(422).json({ success: false, message: 'Employee email is missing.' })
    const fields = cleanFields(req.body?.fields, defaults(row, source))
    const kinds = kind === 'offer' ? ['offer','id'] : ['visiting']
    const labels = { offer: 'Offer Letter', id: 'ID Card', visiting: 'Visiting Card' }
    const attachments = await Promise.all(kinds.map(async k => ({
      filename: labels[k].replace(/ /g, '-') + '.pdf',
      content: await render(k, row, source, fields), contentType: 'application/pdf',
    })))
    await sendCareerDocumentEmail({
      to: app.email, app, label: kind === 'offer' ? 'Offer Letter and ID Card' : 'Visiting Card',
      message: kind === 'offer' ? fields.offerMessage : fields.visitingMessage, attachments,
    })
    const sent = { ...(row.document_settings?.sent || {}), [kind]: new Date().toISOString() }
    await row.update({ document_settings: { fields, sent },
      ...(source === 'career' && kind === 'offer' ? { offer_email_sent_at: new Date(), offer_email_sent_to: app.email, offer_email_count: 1, id_card_email_sent_at: new Date() } : {}),
      ...(source === 'career' && kind === 'visiting' ? { visiting_card_email_sent_at: new Date(), visiting_card_email_sent_to: app.email, visiting_card_email_count: 1 } : {}),
    })
    res.json({ success: true, message: 'Documents emailed.', data: { fields, sent: sentState(row, source) } })
  } catch (err) { next(err) }
}

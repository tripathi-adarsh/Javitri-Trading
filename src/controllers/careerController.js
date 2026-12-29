'use strict'
const crypto = require('crypto')
const fs     = require('fs')
const path   = require('path')
const { Op } = require('sequelize')
const { CareerApplication } = require('../models/index')
const { audit } = require('../utils/auditLogger')
const {
  persistUploadedFile,
  removeStoredKycFile,
  resolveAndServeKycFile,
  readStoredFileBuffer,
} = require('../middleware/upload')
const {
  isEmailConfigured,
  getHrEmailConfig,
  sendCareerApplicationNotificationEmail,
  sendCareerVisitingCardEmail,
} = require('../utils/emailService')
const {
  buildOfferLetterPdfBuffer,
  buildIdCardPdfBuffer,
  buildVisitingCardPdfBuffer,
  buildJobDescriptionPdfBuffer,
} = require('../utils/careerPdfs')

function genAppNumber() {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  return `JTS-HR-${ymd}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`
}

async function genUniqueEmployeeCode() {
  for (let i = 0; i < 15; i++) {
    const code = `JVT-EMP-${Math.floor(1000 + Math.random() * 9000)}`
    const exists = await CareerApplication.findOne({ where: { employee_code: code } })
    if (!exists) return code
  }
  return `JVT-EMP-${Date.now().toString().slice(-5)}`
}

async function genOfferRefNo(appNo) {
  const yr = new Date().getFullYear()
  const count = await CareerApplication.count()
  const seq = String(count + 144).padStart(5, '0')
  return `JTS/HR/${yr}/OL-${seq || String(appNo || '1').slice(-5)}`
}

function safeSlug(str) {
  return String(str || 'Candidate').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'Candidate'
}

function formatApp(row) {
  return {
    id:                      row.id,
    applicationNumber:       row.application_number,
    employeeCode:            row.employee_code,
    offerRefNo:              row.offer_ref_no,
    status:                  row.status === 'pending' ? 'inactive' : row.status,
    salutation:              row.salutation || '',
    fullName:                row.full_name,
    email:                   row.email,
    mobile:                  row.mobile,
    designation:             row.designation,
    department:              row.department,
    qualification:           row.qualification || '',
    experience:              row.experience || '',
    address:                 row.address || '',
    city:                    row.city || '',
    state:                   row.state || '',
    postalCode:              row.postal_code || '',
    coverNote:               row.cover_note || '',
    aadhaarNumber:           row.aadhaar_number || '',
    panNumber:               row.pan_number || '',
    bankAccountHolder:       row.bank_account_holder || '',
    bankName:                row.bank_name || '',
    bankAccountNumber:       row.bank_account_number || '',
    bankIfscCode:            row.bank_ifsc_code || '',
    hasPhoto:                Boolean(row.photo_filename),
    hasResume:               Boolean(row.resume_filename),
    workArrangement:         row.work_arrangement || 'On-site (Corporate Office)',
    joiningDate:             row.joining_date || '',
    monthlySalaryINR:        row.monthly_salary_inr !== null && row.monthly_salary_inr !== undefined ? Number(row.monthly_salary_inr) : '',
    workingSchedule:         row.working_schedule || 'Monday to Saturday, 9:30 AM to 6:30 PM',
    weeklyOff:               row.weekly_off || 'Weekly Off on Sunday; Recognized Public & Corporate Holidays',
    probationPeriod:         row.probation_period || '3 Months from the Date of Joining',
    offerValidTill:          row.offer_valid_till || '',
    noticePeriod:            row.notice_period || '2 months',
    customResponsibilities:  row.custom_responsibilities || '',
    adminNotes:              row.admin_notes || '',
    idCardEmailSentAt: row.id_card_email_sent_at || null,
    documentSent: { ...(row.document_settings?.sent || {}), offer: row.document_settings?.sent?.offer || row.offer_email_sent_at || null, visiting: row.document_settings?.sent?.visiting || row.visiting_card_email_sent_at || null },
    offerEmailSentAt:        row.offer_email_sent_at,
    offerEmailSentTo:        row.offer_email_sent_to,
    offerEmailCount:         Number(row.offer_email_count || 0),
    visitingCardEmailSentAt: row.visiting_card_email_sent_at,
    visitingCardEmailSentTo: row.visiting_card_email_sent_to,
    visitingCardEmailCount:  Number(row.visiting_card_email_count || 0),
    createdAt:               row.created_at,
    updatedAt:               row.updated_at,
  }
}

// ── PUBLIC: Download official Job Description PDF ─────────────────────────────
exports.downloadJobDescriptionPdf = async (_req, res, next) => {
  try {
    const staticPdf = path.join(__dirname, '../../frontend/public/job-description.pdf')
    if (fs.existsSync(staticPdf)) {
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader('Content-Disposition', 'attachment; filename="Javitri-Job-Description-Sales-Executive.pdf"')
      res.setHeader('Cache-Control', 'public, max-age=86400')
      return res.sendFile(path.resolve(staticPdf))
    }
    // Fallback: generate dynamically if static file missing
    const pdfBuffer = await buildJobDescriptionPdfBuffer()
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'attachment; filename="Javitri-Job-Description-Sales-Executive.pdf"')
    res.setHeader('Content-Length', pdfBuffer.length)
    res.setHeader('Cache-Control', 'no-store')
    res.send(pdfBuffer)
  } catch (err) {
    next(err)
  }
}

// ── PUBLIC: Submit employee career application ────────────────────────────────
exports.applyCareer = async (req, res, next) => {
  try {
    const b = req.body || {}
    const fullName = String(b.fullName || '').trim()
    const email = String(b.email || '').trim().toLowerCase()
    const mobile = String(b.mobile || '').replace(/\D+/g, '').slice(-10)

    if (fullName.length < 2) {
      return res.status(422).json({ success: false, message: 'Full name is required (min 2 characters).' })
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(422).json({ success: false, message: 'A valid email address is required.' })
    }
    if (!/^[6-9]\d{9}$/.test(mobile)) {
      return res.status(422).json({ success: false, message: 'A valid 10-digit Indian mobile number is required.' })
    }

    let appNo = genAppNumber()
    while (await CareerApplication.findOne({ where: { application_number: appNo } })) {
      appNo = genAppNumber()
    }
    const employeeCode = await genUniqueEmployeeCode()
    const offerRefNo = await genOfferRefNo(appNo)

    const resumeFile = req.files?.resume?.[0] || null

    // Read resume from disk for email attachment (not stored persistently)
    let resumeBuffer = null
    if (resumeFile && resumeFile.path) {
      try {
        resumeBuffer = await fs.promises.readFile(resumeFile.path)
      } catch (readErr) {
        console.warn('⚠ Could not read resume file for email:', readErr.message)
      }
    }

    const cleanDesignation = String(b.designation || 'Sales Executive / Business Development Executive').trim().slice(0, 150)
    const defaultDept = /admin|account|finance/i.test(cleanDesignation)
      ? 'Administration & Accounts Division'
      : 'Sales & Business Development'

    const created = await CareerApplication.create({
      application_number:  appNo,
      employee_code:       employeeCode,
      offer_ref_no:        offerRefNo,
      status:              'inactive',
      salutation:          b.salutation ? String(b.salutation).trim().slice(0, 15) : null,
      full_name:           fullName.slice(0, 200),
      email,
      mobile,
      designation:         cleanDesignation,
      department:          b.department ? String(b.department).trim().slice(0, 150) : defaultDept,
      qualification:       b.qualification ? String(b.qualification).trim().slice(0, 150) : null,
      experience:          b.experience ? String(b.experience).trim().slice(0, 150) : null,
      address:             b.address ? String(b.address).trim().slice(0, 500) : null,
      city:                b.city ? String(b.city).trim().slice(0, 100) : null,
      state:               b.state ? String(b.state).trim().slice(0, 100) : null,
      postal_code:         b.postalCode ? String(b.postalCode).trim().slice(0, 20) : null,
      cover_note:          b.coverNote ? String(b.coverNote).trim().slice(0, 3000) : null,
      aadhaar_number:      null,
      pan_number:          null,
      bank_account_holder: null,
      bank_name:           null,
      bank_account_number: null,
      bank_ifsc_code:      null,
      photo_filename:      null,
      resume_filename:     null,
    })

    // Non-blocking notification email to hr@javitritrading.com (with resume attached if provided)
    let notifiedAdmin = false
    if (isEmailConfigured()) {
      try {
        const resumeOriginalName = resumeFile ? (resumeFile.originalname || 'Resume.pdf') : null
        await sendCareerApplicationNotificationEmail(created, resumeBuffer, resumeOriginalName)
        notifiedAdmin = true
      } catch (mailErr) {
        console.warn('⚠ Career notification email failed:', mailErr.message)
      }
    }

    // Clean up temp disk file — we don't store resumes, they go via email only
    if (resumeFile && resumeFile.path) {
      try {
        await fs.promises.unlink(resumeFile.path)
      } catch {}
    }

    await audit({
      actorUserId: null,
      action:      'CAREER_APPLICATION_SUBMITTED',
      entityType:  'career_application',
      entityId:    created.id,
      metadata:    { applicationNumber: appNo, fullName, email, designation: cleanDesignation, notifiedAdmin },
      req,
    })

    res.status(201).json({
      success: true,
      message: 'Your application has been submitted successfully! Our HR team will review and contact you soon.',
      data: {
        id:                created.id,
        applicationNumber: created.application_number,
        status:            created.status,
        notifiedAdmin,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── ADMIN: List career applications ───────────────────────────────────────────
exports.listApplications = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize, 10) || 30))
    const offset = (page - 1) * pageSize
    const status = String(req.query.status || '').trim().toLowerCase()
    const search = String(req.query.search || '').trim()

    const where = {}
    if (['pending', 'active', 'inactive'].includes(status)) {
      where.status = status === 'inactive' ? { [Op.in]: ['inactive', 'pending'] } : status
    }
    if (search) {
      where[Op.or] = [
        { full_name: { [Op.like]: `%${search}%` } },
        { email: { [Op.like]: `%${search}%` } },
        { mobile: { [Op.like]: `%${search}%` } },
        { designation: { [Op.like]: `%${search}%` } },
        { application_number: { [Op.like]: `%${search}%` } },
        { employee_code: { [Op.like]: `%${search}%` } },
      ]
    }

    const [{ count, rows }, pendingCount, activeCount, inactiveCount, allCount] = await Promise.all([
      CareerApplication.findAndCountAll({
        where,
        limit: pageSize,
        offset,
        order: [['created_at', 'DESC']],
      }),
      CareerApplication.count({ where: { status: 'pending' } }),
      CareerApplication.count({ where: { status: 'active' } }),
      CareerApplication.count({ where: { status: 'inactive' } }),
      CareerApplication.count(),
    ])

    const cfg = getHrEmailConfig()
    res.json({
      success: true,
      data: {
        applications: rows.map(formatApp),
        counts: { all: allCount, pending: pendingCount, active: activeCount, inactive: inactiveCount },
        emailConfigured: isEmailConfigured(),
        senderEmail: cfg.fromEmail,
        pagination: { page, pageSize, total: count, pages: Math.ceil(count / pageSize) || 1 },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── ADMIN: Update application details & status ────────────────────────────────
exports.updateApplication = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Career application not found' })

    const b = req.body || {}
    const updates = {}
    const mapStr = (bodyKey, dbKey, maxLen = 200, upper = false, lower = false) => {
      if (b[bodyKey] === undefined) return
      let val = b[bodyKey] === null ? '' : String(b[bodyKey]).trim()
      if (upper) val = val.toUpperCase()
      if (lower) val = val.toLowerCase()
      updates[dbKey] = val ? val.slice(0, maxLen) : null
    }

    if (b.status !== undefined) {
      if (!['pending', 'active', 'inactive'].includes(b.status)) {
        return res.status(422).json({ success: false, message: 'Status must be pending, active, or inactive' })
      }
      updates.status = b.status
    }
    mapStr('salutation', 'salutation', 15)
    mapStr('fullName', 'full_name', 200)
    mapStr('email', 'email', 255, false, true)
    mapStr('mobile', 'mobile', 20)
    mapStr('designation', 'designation', 150)
    mapStr('department', 'department', 150)
    mapStr('employeeCode', 'employee_code', 30, true)
    mapStr('offerRefNo', 'offer_ref_no', 40)
    mapStr('qualification', 'qualification', 150)
    mapStr('experience', 'experience', 150)
    mapStr('address', 'address', 500)
    mapStr('city', 'city', 100)
    mapStr('state', 'state', 100)
    mapStr('postalCode', 'postal_code', 20)
    mapStr('coverNote', 'cover_note', 3000)
    mapStr('aadhaarNumber', 'aadhaar_number', 20)
    mapStr('panNumber', 'pan_number', 20, true)
    mapStr('bankAccountHolder', 'bank_account_holder', 200)
    mapStr('bankName', 'bank_name', 150)
    mapStr('bankAccountNumber', 'bank_account_number', 40)
    mapStr('bankIfscCode', 'bank_ifsc_code', 20, true)
    mapStr('workArrangement', 'work_arrangement', 120)
    mapStr('workingSchedule', 'working_schedule', 150)
    mapStr('weeklyOff', 'weekly_off', 150)
    mapStr('probationPeriod', 'probation_period', 120)
    mapStr('noticePeriod', 'notice_period', 120)
    mapStr('customResponsibilities', 'custom_responsibilities', 4000)
    mapStr('adminNotes', 'admin_notes', 4000)

    if (b.joiningDate !== undefined) {
      updates.joining_date = b.joiningDate && /^\d{4}-\d{2}-\d{2}$/.test(String(b.joiningDate).trim())
        ? String(b.joiningDate).trim()
        : null
    }
    if (b.offerValidTill !== undefined) {
      updates.offer_valid_till = b.offerValidTill && /^\d{4}-\d{2}-\d{2}$/.test(String(b.offerValidTill).trim())
        ? String(b.offerValidTill).trim()
        : null
    }
    if (b.monthlySalaryINR !== undefined) {
      const raw = String(b.monthlySalaryINR ?? '').trim()
      updates.monthly_salary_inr = raw && Number.isFinite(Number(raw)) && Number(raw) >= 0
        ? Math.round(Number(raw))
        : null
    }

    if (updates.full_name === null) {
      return res.status(422).json({ success: false, message: 'Full name cannot be empty' })
    }
    if (updates.employee_code && updates.employee_code !== row.employee_code) {
      const conflict = await CareerApplication.findOne({ where: { employee_code: updates.employee_code } })
      if (conflict && conflict.id !== row.id) {
        return res.status(409).json({ success: false, message: `Employee ID ${updates.employee_code} is already assigned.` })
      }
    }

    // Optional updated photo/resume files
    const photoFile = req.files?.photo?.[0] || null
    const resumeFile = req.files?.resume?.[0] || null
    if (photoFile) {
      if (row.photo_filename) await removeStoredKycFile(row.photo_filename)
      updates.photo_filename = await persistUploadedFile(photoFile)
    }
    if (resumeFile) {
      if (row.resume_filename) await removeStoredKycFile(row.resume_filename)
      updates.resume_filename = await persistUploadedFile(resumeFile)
    }

    await row.update(updates)
    await audit({
      actorUserId: req.userId,
      action:      'CAREER_APPLICATION_UPDATED',
      entityType:  'career_application',
      entityId:    row.id,
      metadata:    { status: row.status, updatedFields: Object.keys(updates) },
      req,
    })

    res.json({ success: true, message: 'Application updated successfully.', data: { application: formatApp(row) } })
  } catch (err) {
    next(err)
  }
}

// ── ADMIN: Delete application ─────────────────────────────────────────────────
exports.deleteApplication = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Career application not found' })

    if (row.photo_filename) await removeStoredKycFile(row.photo_filename)
    if (row.resume_filename) await removeStoredKycFile(row.resume_filename)

    const meta = { applicationNumber: row.application_number, fullName: row.full_name, email: row.email }
    await row.destroy()

    await audit({
      actorUserId: req.userId,
      action:      'CAREER_APPLICATION_DELETED',
      entityType:  'career_application',
      entityId:    req.params.id,
      metadata:    meta,
      req,
    })

    res.json({ success: true, message: 'Application deleted successfully.' })
  } catch (err) {
    next(err)
  }
}

// ── ADMIN: View candidate photo / resume ──────────────────────────────────────
exports.getPhoto = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row || !row.photo_filename) return res.status(404).json({ success: false, message: 'Photo not found' })
    return resolveAndServeKycFile(row.photo_filename, res)
  } catch (err) { next(err) }
}

exports.getResume = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row || !row.resume_filename) return res.status(404).json({ success: false, message: 'Resume not found' })
    return resolveAndServeKycFile(row.resume_filename, res)
  } catch (err) { next(err) }
}

// ── ADMIN: Preview / Download Offer Letter, ID Card, Visiting Card PDFs ───────
exports.downloadOfferLetterPdf = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Career application not found' })
    const pdfBuffer = await buildOfferLetterPdfBuffer(row)
    const filename = `Offer-Letter-${safeSlug(row.full_name)}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', pdfBuffer.length)
    res.send(pdfBuffer)
  } catch (err) { next(err) }
}

exports.downloadIdCardPdf = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Career application not found' })
    const photoBuf = row.photo_filename ? await readStoredFileBuffer(row.photo_filename) : null
    const pdfBuffer = await buildIdCardPdfBuffer(row, photoBuf)
    const filename = `ID-Card-${safeSlug(row.full_name)}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', pdfBuffer.length)
    res.send(pdfBuffer)
  } catch (err) { next(err) }
}

exports.downloadVisitingCardPdf = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Career application not found' })
    const pdfBuffer = await buildVisitingCardPdfBuffer(row)
    const filename = `Visiting-Card-${safeSlug(row.full_name)}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', pdfBuffer.length)
    res.send(pdfBuffer)
  } catch (err) { next(err) }
}

// ── ADMIN: Send Offer Letter + ID Card Email (ONE-TIME ONLY!) ─────────────────
exports.sendOfferAndIdEmail = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Career application not found' })

    if (Number(row.offer_email_count || 0) >= 1) {
      return res.status(409).json({
        success: false,
        message: 'Offer Letter has already been emailed to this candidate.',
      })
    }

    const to = String(req.body?.recipientEmail || row.email || '').trim().toLowerCase()
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(422).json({ success: false, message: 'A valid recipient email address is required.' })
    }

    const [offerPdfBuffer, idCardPdfBuffer] = await Promise.all([
      buildOfferLetterPdfBuffer(row),
      Promise.resolve(null),
    ])

    const offerFilename = `Offer-Letter-${safeSlug(row.full_name)}.pdf`
    const idCardFilename = `ID-Card-${safeSlug(row.full_name)}.pdf`

    const { sendCareerDocumentEmail } = require('../utils/emailService')
    const emailResult = await sendCareerDocumentEmail({ to, app: row, label: 'Offer Letter', buffer: offerPdfBuffer, filename: offerFilename })

    await row.update({
      offer_email_sent_at: new Date(),
      offer_email_sent_to: to,
      offer_email_count:   Number(row.offer_email_count || 0) + 1,
    })

    await audit({
      actorUserId: req.userId,
      action:      'CAREER_OFFER_ID_EMAILED',
      entityType:  'career_application',
      entityId:    row.id,
      metadata:    { to, offerFilename, idCardFilename, messageId: emailResult.messageId },
      req,
    })

    res.json({
      success: true,
      message: `Offer Letter emailed to ${to} from ${emailResult.from}.`,
      data: { application: formatApp(row), emailResult },
    })
  } catch (err) {
    next(err)
  }
}

// ── ADMIN: Send Visiting Card Email ───────────────────────────────────────────
exports.sendVisitingCardEmail = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Career application not found' })

    const to = String(req.body?.recipientEmail || row.email || '').trim().toLowerCase()
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return res.status(422).json({ success: false, message: 'A valid recipient email address is required.' })
    }

    if (Number(row.visiting_card_email_count || 0) >= 1) return res.status(409).json({ success: false, message: 'Visiting card already sent.' })
    const visitingCardPdfBuffer = await buildVisitingCardPdfBuffer(row)
    const visitingCardFilename = `Visiting-Card-${safeSlug(row.full_name)}.pdf`

    const emailResult = await sendCareerVisitingCardEmail({
      to,
      app: row,
      visitingCardPdfBuffer,
      visitingCardFilename,
    })

    await row.update({
      visiting_card_email_sent_at: new Date(),
      visiting_card_email_sent_to: to,
      visiting_card_email_count:   Number(row.visiting_card_email_count || 0) + 1,
    })

    await audit({
      actorUserId: req.userId,
      action:      'CAREER_VISITING_CARD_EMAILED',
      entityType:  'career_application',
      entityId:    row.id,
      metadata:    { to, visitingCardFilename, messageId: emailResult.messageId },
      req,
    })

    res.json({
      success: true,
      message: `Visiting Card emailed to ${to} from ${emailResult.from}.`,
      data: { application: formatApp(row), emailResult },
    })
  } catch (err) {
    next(err)
  }
}

exports.sendIdCardEmail = async (req, res, next) => {
  try {
    const row = await CareerApplication.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Employee not found' })
    if (row.id_card_email_sent_at) return res.status(409).json({ success: false, message: 'ID card already sent.' })
    const to = String(req.body?.recipientEmail || row.email || '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return res.status(422).json({ success: false, message: 'Valid email required.' })
    const photo = row.photo_filename ? await readStoredFileBuffer(row.photo_filename) : null
    const buffer = await buildIdCardPdfBuffer(row, photo)
    const { sendCareerDocumentEmail } = require('../utils/emailService')
    await sendCareerDocumentEmail({ to, app: row, label: 'Employee ID Card', buffer, filename: 'ID-Card-' + safeSlug(row.full_name) + '.pdf' })
    await row.update({ id_card_email_sent_at: new Date() })
    res.json({ success: true, message: 'ID card emailed.', data: { application: formatApp(row) } })
  } catch (err) { next(err) }
}

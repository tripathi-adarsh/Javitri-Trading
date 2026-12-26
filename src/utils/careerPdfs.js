'use strict'
const fs   = require('fs')
const path = require('path')
const PDFDocument = require('pdfkit')

const PUBLIC_DIR = path.join(__dirname, '..', '..', 'frontend', 'public')
const LOGO_PATH  = path.join(PUBLIC_DIR, 'logo.jpeg')
const SIGN_PATH  = path.join(PUBLIC_DIR, 'signature.png')
const STAMP_PATH = path.join(PUBLIC_DIR, 'stamp.png')
const ID_CARD_BG = path.join(PUBLIC_DIR, 'idcard-both side.png')
const VC_BG      = path.join(PUBLIC_DIR, 'visiting card.png')

const CO = {
  name:     'JAVITRI TRADING SERVICE PRIVATE LIMITED',
  short:    'JAVITRI TRADING SERVICE PVT LTD',
  shortDot: 'Javitri Trading Service Pvt. Ltd.',
  tagline:  'Grow Your Money. Secure Your Future.',
  addrShort:'Main Bazar, Khakhreru, Fatehpur, Uttar Pradesh - 212656',
  phone:    '+91 90224 87800',
  email:    'info@javitritrading.com',
  hrEmail:  'hr@javitritrading.com',
  website:  'www.javitritrading.com',
  cin:      'U66190GJ2026PTC183862',
  gstin:    '09AAHCJ6166E1ZD',
}

const C_NAVY   = '#0b1e3f'
const C_NAVY2  = '#071b33'
const C_GOLD   = '#c9a227'
const C_GOLD2  = '#d4af37'
const C_GOLD_L = '#fef3c7'
const C_GREEN2 = '#065f46'
const C_TEXT   = '#1e293b'
const C_MUTED  = '#475569'
const C_BORDER = '#cbd5e1'
const C_STRIPE = '#f8fafc'

// ── Helpers ───────────────────────────────────────────────────────────────────

function createPdfCollector(doc) {
  const chunks = []
  const promise = new Promise((resolve, reject) => {
    doc.on('data', c => chunks.push(c))
    doc.on('end',  () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
  })
  return () => { doc.end(); return promise }
}

function fmtDateLong(iso) {
  if (!iso) return 'To be confirmed'
  try {
    const dt = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`)
    if (isNaN(dt)) return String(iso)
    return dt.toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' })
  } catch { return String(iso) }
}

function fmtDateShort(iso) {
  if (!iso) return '\u2014'
  try {
    const dt = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`)
    if (isNaN(dt)) return String(iso)
    return dt.toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return String(iso) }
}

function fmtInrSalary(val) {
  const n = Number(val || 0)
  if (!isFinite(n) || n <= 0) return 'As per HR discussion'
  return `Rs. ${Math.round(n).toLocaleString('en-IN')}/- per month`
}

function safeImage(doc, src, x, y, opts) {
  try {
    if (!src) return false
    if (Buffer.isBuffer(src) || fs.existsSync(src)) {
      doc.image(src, x, y, opts)
      return true
    }
  } catch { /* ignore */ }
  return false
}

function defaultResponsibilities(designation) {
  const d = String(designation || '').toLowerCase()
  if (/admin|account|finance/.test(d)) return [
    { title: 'Administration & Office Management', text: 'Overseeing daily office operations, records, vendor coordination, and administrative support.' },
    { title: 'Accounts & Bookkeeping',             text: 'Maintaining day-to-day accounts, invoices, payments, and expense records, supporting GST compliance.' },
    { title: 'Reporting & Coordination',           text: 'Preparing periodic accounts and administrative reports and coordinating with management.' },
    { title: 'Ethics & Professional Conduct',      text: 'Maintaining accuracy and confidentiality of financial records with strict adherence to ethical practices.' },
  ]
  return [
    { title: 'Lead Generation & Client Acquisition', text: 'Identifying prospective clients through company-approved channels, referrals, and campaigns.' },
    { title: 'Sales Conversion & Onboarding',        text: 'Following up with prospects, communicating applicable terms, achieving monthly targets, and supporting authorized onboarding.' },
    { title: 'CRM & Daily Reporting',               text: 'Maintaining accurate lead, call, follow-up, conversion, and business records in the company CRM.' },
    { title: 'Ethical Selling & Compliance',         text: 'Never promising guaranteed returns or risk-free outcomes; adhering strictly to company policies.' },
  ]
}

function parseResponsibilities(app) {
  const raw = String(app.custom_responsibilities || '').trim()
  if (!raw) return defaultResponsibilities(app.designation)
  return raw.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(line => {
    const i = line.indexOf(':')
    return (i > 1 && i < 60) ? { title: line.slice(0, i).trim(), text: line.slice(i + 1).trim() } : { title: '', text: line }
  })
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 1. OFFER LETTER — strict 1 page, corporate layout
 * ═══════════════════════════════════════════════════════════════════════════ */
async function buildOfferLetterPdfBuffer(app) {
  const { buildReferenceOffer } = require('./offerLetterLayout')
  return buildReferenceOffer(app, { fmtDateLong, fmtInrSalary, parseResponsibilities, createPdfCollector })
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 2. ID CARD PDF — idcard-both side.png as full-page background
 *    PNG 1536×1024 → A4 Landscape 841.89×595.28 pt
 *    Scale: sx = 841.89/1536 = 0.5481,  sy = 595.28/1024 = 0.5813
 *    Front card occupies left half (px x: 0–768)
 *    Value area (white column): px x=290–711, starts at 159pt, width≈231pt
 *    Row centers (px y → pt y):
 *      Row 1 Name:        531 → 309
 *      Row 2 Designation: 582 → 338
 *      Row 3 Employee ID: 630 → 366
 *      Row 4 Joining:     677 → 393
 *      Row 5 Mobile:      727 → 423
 *    Photo box: px x=244–408, y=195–415
 *    Signature:  px x=428–640, y=848–890
 * ═══════════════════════════════════════════════════════════════════════════ */
async function buildIdCardPdfBuffer(app, photoBuffer = null) {
  const doc = new PDFDocument({ size: [768, 512], margin: 0 })
  const finish = createPdfCollector(doc)
  safeImage(doc, ID_CARD_BG, 0, 0, { width: 768, height: 512 })
  if (photoBuffer) {
    doc.save().rect(149, 129, 130, 117).clip()
    safeImage(doc, photoBuffer, 149, 129, { cover: [130, 117], align: 'center', valign: 'center' })
    doc.restore()
  }
  const rows = [
    [531, app.full_name], [582, app.designation],
    [630, app.employee_code || app.application_number],
    [677, fmtDateShort(app.joining_date)],
    [727, app.mobile ? '+91 ' + String(app.mobile).replace(/^\+?91\s*/, '') : '']
  ]
  for (const [center, value] of rows) {
    const label = String(value || '—')
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C_NAVY)
    let size = 10
    while (doc.widthOfString(label) > 145 && size > 7) doc.fontSize(--size)
    doc.text(label, 205, center / 2 - size * 0.55, { width: 145, height: 16, ellipsis: true, lineBreak: false })
  }
  return finish()
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 3. VISITING CARD PDF — "visiting card.png" as full-page background
 *    PNG 1536×1024 → A4 Portrait 595.28×841.89 pt
 *    Scale: sx = 595.28/1536 = 0.3876,  sy = 841.89/1024 = 0.8222
 *    Front card: right navy panel px x=787–1535 (305pt–595pt)
 *    Dynamic fields (pixel y → pt y):
 *      Name:        center y=107px → 88pt   (white, centered)
 *      Designation: center y=165px → 136pt  (dark navy text on gold pill)
 *      Phone:       y=229px → 188pt  (white)
 *      Email:       y=267px → 219pt  (white)
 *      Website:     y=322px → 265pt  (white)
 *      Address:     y=374px → 307pt  (white)
 * ═══════════════════════════════════════════════════════════════════════════ */
async function buildVisitingCardPdfBuffer(app) {
  const doc = new PDFDocument({ size: [768, 512], margin: 0 })
  const finish = createPdfCollector(doc)
  safeImage(doc, VC_BG, 0, 0, { width: 768, height: 512 })
  function write(value, x, center, width, size, color, align = 'left') {
    const text = String(value || '')
    doc.font('Helvetica-Bold').fontSize(size).fillColor(color)
    while (doc.widthOfString(text) > width && size > 6) doc.fontSize(--size)
    doc.text(text, x, center - size * 0.55, { width, height: size * 1.5, align, lineBreak: false, ellipsis: true })
  }
  write(app.full_name || 'Employee Name', 422, 50, 232, 27, '#ffffff', 'center')
  write(app.designation || 'Executive', 470, 83, 145, 17, C_NAVY2, 'center')
  const employeeMobile = String(app.mobile || '').replace(/\D/g, '').slice(-10)
  const companyMobile = '+91 9022487800'
  write(employeeMobile ? '+91 ' + employeeMobile + ' / ' + companyMobile : companyMobile, 442, 124, 210, 14, '#ffffff')
  write('sales@javitritrading.com', 442, 163, 210, 14, '#ffffff')
  write(CO.website, 442, 187, 210, 14, '#ffffff')
  write('Office: Main Bazar, Khakhreru,', 442, 215, 210, 13, '#ffffff')
  write('Fatehpur, Uttar Pradesh - 212656, India', 442, 232, 210, 12, '#ffffff')
  return finish()
}

/* ═══════════════════════════════════════════════════════════════════════════
 * 4. JOB DESCRIPTION PDF — 5 pages, fixed layout matching uploaded reference
 * ═══════════════════════════════════════════════════════════════════════════ */
async function buildJobDescriptionPdfBuffer() {
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, compress: true })
  const finish = createPdfCollector(doc)

  const W = 595.28, H = 841.89, L = 42, R = W - 42, CW = R - L, TOTAL = 5

  const addPage = () => doc.addPage({ size: 'A4', margin: 0 })

  const runningHeader = () => {
    safeImage(doc, LOGO_PATH, L, 20, { fit: [32, 32] })
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C_NAVY).text(CO.name, L + 40, 24, { width: CW - 40 })
    doc.font('Helvetica').fontSize(7.5).fillColor(C_GREEN2)
      .text('Job Description  |  Sales Executive / Business Development Executive', L + 40, 38, { width: CW - 40 })
    doc.moveTo(L, 58).lineTo(R, 58).lineWidth(1).strokeColor(C_GOLD).stroke()
    return 70
  }

  const drawFooter = (n) => {
    doc.moveTo(L, H - 36).lineTo(R, H - 36).lineWidth(0.8).strokeColor(C_GOLD).stroke()
    doc.font('Helvetica').fontSize(7).fillColor(C_MUTED).text(`${CO.name}  |  CONFIDENTIAL`, L, H - 28, { width: CW - 80 })
    doc.font('Helvetica').fontSize(7).fillColor(C_MUTED).text(`Page ${n} of ${TOTAL}`, R - 70, H - 28, { width: 70, align: 'right' })
  }

  const sH = (title, y) => {
    doc.font('Helvetica-Bold').fontSize(11.5).fillColor(C_NAVY).text(title, L, y)
    const ly = y + 17
    doc.moveTo(L, ly).lineTo(R, ly).lineWidth(1).strokeColor(C_GOLD).stroke()
    return ly + 8
  }

  const tbl = (headers, rows, colW, y, rH = 20) => {
    doc.rect(L, y, CW, rH).fill(C_NAVY)
    let cx = L
    headers.forEach((h, i) => { doc.font('Helvetica-Bold').fontSize(8).fillColor('#ffffff').text(h, cx + 7, y + 6, { width: colW[i] - 12 }); cx += colW[i] })
    y += rH
    rows.forEach((r, ri) => {
      doc.rect(L, y, CW, rH).fillAndStroke(ri % 2 === 0 ? '#ffffff' : C_STRIPE, '#e2e8f0')
      cx = L
      r.forEach((cell, ci) => { doc.font(ci === 0 ? 'Helvetica-Bold' : 'Helvetica').fontSize(8).fillColor(ci === 0 ? C_NAVY : C_TEXT).text(cell, cx + 7, y + 6, { width: colW[ci] - 12 }); cx += colW[ci] })
      y += rH
    })
    return y + 10
  }

  const bul = (lbl, txt, y) => {
    if (lbl) {
      doc.font('Helvetica-Bold').fontSize(8.8).fillColor(C_NAVY).text(`\u2022  ${lbl} `, L + 6, y, { width: CW - 10, continued: true, lineGap: 1.5 })
      doc.font('Helvetica').fillColor(C_TEXT).text(txt, { width: CW - 10, lineGap: 1.5 })
    } else {
      doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text(`\u2022  ${txt}`, L + 6, y, { width: CW - 10, lineGap: 1.5 })
    }
    return doc.y + 5
  }

  // ── PAGE 1 ─────────────────────────────────────────────────────────────────
  addPage(); drawFooter(1)
  safeImage(doc, LOGO_PATH, W / 2 - 34, 28, { fit: [68, 68] })
  doc.font('Helvetica-Bold').fontSize(17).fillColor(C_NAVY).text(CO.name, L, 106, { width: CW, align: 'center' })
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C_GREEN2).text(CO.tagline.toUpperCase(), L, 128, { width: CW, align: 'center' })
  doc.moveTo(L, 143).lineTo(R, 143).lineWidth(1.4).strokeColor(C_GOLD).stroke()
  doc.font('Helvetica-Bold').fontSize(22).fillColor(C_NAVY).text('JOB DESCRIPTION', L, 155, { width: CW, align: 'center' })
  doc.font('Helvetica-Bold').fontSize(9).fillColor(C_GREEN2).text('SALES EXECUTIVE  |  BUSINESS DEVELOPMENT EXECUTIVE', L, 182, { width: CW, align: 'center' })

  let y = 202
  doc.rect(L, y, CW, 20).fill(C_NAVY)
  doc.font('Helvetica-Bold').fontSize(8.2).fillColor('#ffffff').text('COMPANY INFORMATION', L + 8, y + 6)
  y += 20
  const coInfo = [
    ['Company Name', CO.name, '', ''], ['Website', CO.website, 'HR Email', CO.hrEmail],
    ['Contact Number', CO.phone, 'CIN', CO.cin], ['GSTIN', CO.gstin, '', ''],
  ]
  coInfo.forEach(([k1, v1, k2, v2], i) => {
    doc.rect(L, y, CW, 20).fillAndStroke(i % 2 === 0 ? '#ffffff' : C_STRIPE, '#e2e8f0')
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C_NAVY).text(k1, L + 8, y + 6, { width: 90 })
    doc.font('Helvetica').fontSize(8).fillColor(C_TEXT).text(v1, L + 100, y + 6, { width: k2 ? 170 : 390 })
    if (k2) { doc.font('Helvetica-Bold').fontSize(8).fillColor(C_NAVY).text(k2, L + 278, y + 6, { width: 70 }); doc.font('Helvetica').fontSize(8).fillColor(C_TEXT).text(v2, L + 352, y + 6, { width: 160 }) }
    y += 20
  })
  y = sH('1. ABOUT THE COMPANY', y + 18)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('Javitri Trading Service Private Limited is a financial services company engaged in stock market research, trading and investment-related services. The company focuses on equity analysis, commodity market insights, options trading-related services, mutual fund investment opportunities and Systematic Investment Plans (SIPs).', L, y, { width: CW, lineGap: 2 })
  y = doc.y + 7
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('The company aims to make financial-market information and services more accessible through customer-focused service, research-based insights and transparent communication. ', L, y, { width: CW, continued: true, lineGap: 2 })
  doc.font('Helvetica-Bold').fillColor(C_TEXT).text('Employees must communicate only products and services approved for sale.')
  y = doc.y + 14
  y = sH('2. POSITION OVERVIEW', y)
  y = tbl(['PARTICULAR', 'DETAILS'], [['Job Title', 'Sales Executive / Business Development Executive'], ['Department', 'Sales & Business Development'], ['Employment Type', 'Full-Time'], ['Reporting To', 'Sales Manager / Team Leader / Authorized Manager'], ['Minimum Qualification', '12th Pass'], ['Experience', 'Freshers and experienced candidates may apply'], ['Working Hours', '9:30 AM to 6:30 PM (including applicable break)'], ['Weekly Off', 'Sunday'], ['Monthly Business Target', 'Minimum \u20b91,00,000'], ['Compensation', 'Fixed Salary + Performance-Based Incentive']], [175, CW - 175], y, 20)

  // ── PAGE 2 ─────────────────────────────────────────────────────────────────
  addPage(); drawFooter(2); y = runningHeader()
  y = sH('3. ROLE PURPOSE', y)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('The Sales Executive will support business growth by generating qualified leads, communicating approved service information, converting eligible prospects into customers and maintaining professional client relationships. The role requires disciplined follow-up, accurate records and achievement of assigned targets.', L, y, { width: CW, lineGap: 2 })
  y = doc.y + 14
  y = sH('4. KEY RESPONSIBILITIES', y)
  y = bul('Lead Generation:', 'Identify prospective customers through company-approved channels, referrals, campaigns and assigned lead sources.', y)
  y = bul('Client Acquisition:', 'Contact prospects, understand requirements and explain relevant company services using approved information.', y)
  y = bul('Sales & Conversion:', 'Follow up with interested prospects, communicate applicable fees and service terms, and support authorized onboarding.', y)
  y = bul('Client Relationship:', 'Maintain courteous communication, respond to routine queries and coordinate unresolved matters with the relevant team.', y)
  y = bul('Reporting:', 'Maintain accurate lead, call, follow-up, conversion and business records in the company CRM or approved reporting system.', y)
  y = bul('Team Coordination:', 'Participate in meetings, training, performance reviews and assigned sales activities.', y)
  y = bul('Ethical Selling:', 'Never promise guaranteed returns, profits or risk-free outcomes. Refer investment, regulatory or complaint-related questions to authorized personnel.', y)
  y += 10
  y = sH('5. MONTHLY BUSINESS TARGET & PERFORMANCE', y)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('\u20b91,00,000 minimum monthly business target. Business will count only when genuine, attributable to the employee, recorded in company systems and verified. Eligible business/revenue categories and transaction recognition dates will be defined by the company.', L, y, { width: CW, lineGap: 2 })
  y = doc.y + 7
  y = tbl(['PERFORMANCE LEVEL', 'MONTHLY BUSINESS'], [['Minimum Required Target', '\u20b91,00,000'], ['Good Performance', '\u20b91,50,000'], ['Strong Performance', '\u20b92,00,000'], ['Outstanding Performance', '\u20b93,00,000 and above']], [255, CW - 255], y, 20)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('Daily and weekly activity expectations, including calls, qualified leads and follow-ups, will be communicated by the reporting manager. These indicators do not replace the verified monthly target.', L, y, { width: CW, lineGap: 2 })
  y = doc.y + 14
  y = sH('6. PERFORMANCE REVIEW', y)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('Performance will be reviewed during the first ', L, y, { width: CW, continued: true, lineGap: 2 })
  doc.font('Helvetica-Bold').fillColor(C_TEXT).text('30, 60 and 90 days', { continued: true })
  doc.font('Helvetica').fillColor(C_TEXT).text(' and periodically thereafter. Reviews may consider verified business, lead quality, conversion, customer feedback, reporting accuracy, attendance, compliance and conduct. If targets are not met, the company may provide coaching or a written Performance Improvement Plan (PIP). Further action will follow company policy and applicable law.')

  // ── PAGE 3 ─────────────────────────────────────────────────────────────────
  addPage(); drawFooter(3); y = runningHeader()
  y = sH('7. FIXED SALARY & MONTHLY INCENTIVE', y)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text("The employee will receive fixed salary as specified in the individual appointment letter, together with eligible performance-based incentives under the company's incentive policy. Payroll, deductions, statutory benefits (where applicable) and payment dates will be governed by the appointment letter and applicable law.", L, y, { width: CW, lineGap: 2 })
  y = doc.y + 10
  doc.font('Helvetica-Bold').fontSize(9).fillColor(C_NAVY).text('Monthly Incentive Slabs', L, y); y = doc.y + 5
  y = tbl(['VERIFIED MONTHLY BUSINESS', 'INCENTIVE RATE'], [['\u20b91,00,000 to \u20b95,00,000', '2%'], ['Above \u20b95,00,000 to \u20b910,00,000', '5%'], ['Above \u20b910,00,000 to \u20b925,00,000', '8%'], ['Above \u20b925,00,000 to \u20b950,00,000', '10%']], [310, CW - 310], y, 20)
  const exH = 52
  doc.rect(L, y, CW, exH).fillAndStroke(C_GOLD_L, C_GOLD)
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#78350f').text('Incentive calculation: ', L + 10, y + 9, { width: CW - 18, continued: true, lineGap: 2 })
  doc.font('Helvetica').fillColor(C_TEXT).text("The rate corresponding to the achieved monthly business slab will be applied to the employee's total eligible and verified business for that month. ", { width: CW - 18, continued: true, lineGap: 2 })
  doc.font('Helvetica-Bold').fillColor(C_TEXT).text('Example: ', { continued: true, lineGap: 2 })
  doc.font('Helvetica').fillColor(C_TEXT).text('if verified monthly business is \u20b96,00,000, the 5% rate applies to the full \u20b96,00,000, resulting in \u20b930,000 incentive, subject to verification and approval.', { width: CW - 18, lineGap: 2 })
  y += exH + 10
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('Cancellations, refunds, reversals, failed payments, duplicate entries, ineligible transactions or business not attributable to the employee may be excluded or adjusted. The company will verify the monthly statement before approval and payment. Any discrepancy should be raised with HR/Accounts within the communicated period.', L, y, { width: CW, lineGap: 2 })
  y = doc.y + 14
  y = sH('8. ONE-TIME SPECIAL ACHIEVEMENT REWARDS', y)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('The following offers are intended for eligible employees. Each employee may receive each applicable achievement reward only once during employment; the same reward will not be repeated for that employee.', L, y, { width: CW, lineGap: 2 })
  y = doc.y + 7
  y = tbl(['ACHIEVEMENT', 'SPECIAL REWARD OFFER'], [['\u20b95,00,000 eligible business achievement', 'One-time Bike Offer at an offer price of \u20b91,11,000'], ['\u20b950,00,000 eligible business achievement', 'One-time Car Offer at an offer price of \u20b911,00,000']], [225, CW - 225], y, 22)
  doc.font('Helvetica-Bold').fontSize(8.8).fillColor(C_NAVY).text('Reward conditions: ', L, y, { width: CW, continued: true, lineGap: 2 })
  doc.font('Helvetica').fillColor(C_TEXT).text('Achievement must be verified and approved in writing. These are offers at the stated offer prices, not free vehicle gifts. Vehicle model, availability, registration, insurance, taxes, delivery, payment responsibility, redemption period and employee contribution will be specified in a separate written reward confirmation. Unless otherwise confirmed, the reward is personal, non-transferable and cannot be exchanged for cash.', { width: CW, lineGap: 2 })
  y = doc.y + 14
  y = sH('9. TRAINING & DEVELOPMENT', y)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('The company may provide training on company introduction, approved products and services, financial-market basics, customer communication, lead generation, sales processes, CRM usage, reporting and ethical selling. Employees must complete assigned training and follow approved scripts and materials.', L, y, { width: CW, lineGap: 2 })

  // ── PAGE 4 ─────────────────────────────────────────────────────────────────
  addPage(); drawFooter(4); y = runningHeader()
  y = sH('10. REQUIRED QUALIFICATIONS & SKILLS', y)
  y = bul('', 'Minimum education: 12th Pass; freshers and experienced candidates may apply.', y)
  y = bul('', 'Clear Hindi communication; basic English is desirable.', y)
  y = bul('', 'Basic computer, smartphone, email and digital-platform skills.', y)
  y = bul('', 'Customer handling, listening, follow-up and persuasion skills.', y)
  y = bul('', 'Ability to work toward monthly targets ethically.', y)
  y = bul('', 'Professional behaviour, punctuality, teamwork and willingness to learn.', y)
  y += 10
  y = sH('11. TERMS & CONDITIONS', y)
  const clauses = [
    ['Employment & Duties:', 'Employment is full-time. The employee must perform assigned duties responsibly and follow lawful instructions, company policies and approved processes.'],
    ['Working Hours & Weekly Off:', 'Normal working hours are 9:30 AM to 6:30 PM, including applicable break arrangements. Sunday is the weekly off, subject to lawful business exigencies and compensatory arrangements required by law.'],
    ['Attendance & Leave:', 'Employees must maintain attendance and obtain approval for planned leave. Leave, holidays, late attendance and absence procedures follow company HR policy and applicable law.'],
    ['Target & Performance:', 'The minimum monthly business target is \u20b91,00,000. Targets and eligible business definitions may be reviewed prospectively in writing. Failure may lead to coaching or a PIP; no automatic penalty or salary forfeiture applies except as permitted by law.'],
    ['Incentive & Verification:', 'Incentives are subject to the 2%, 5%, 8% and 10% slabs, written policy, verified records and approval. Cancellations, refunds, reversals, duplicate or misreported sales may be excluded or adjusted.'],
    ['Customer Protection & Compliance:', 'Employees must provide truthful, approved information; disclose applicable fees and risks; avoid misleading claims or guaranteed-return promises; and refer regulated advice or suitability questions only to appropriately authorized personnel.'],
    ['Confidentiality & Data:', 'Customer data, credentials, business plans, pricing, internal documents and company information must remain confidential and be used only for authorized work.'],
    ['Company Property & Systems:', 'Company devices, documents, accounts, CRM access and credentials must be used responsibly and returned or disabled as instructed when employment ends. Passwords must not be shared.'],
    ['Conflict of Interest & Conduct:', 'Employees must disclose conflicts and avoid fraud, bribery, harassment, misrepresentation and unauthorized collection of customer funds. Personal bank accounts must not be used to receive company/customer payments.'],
    ['Notice Period & Separation:', 'The notice period is 30 days, subject to the appointment letter and applicable law. Waiver, adjustment or handover will be handled under written policy and applicable law.'],
    ['Policy Updates:', 'Reasonable operational policy updates may be made prospectively by written notice. Material changes to salary, incentive rates or employment terms will be communicated in writing and handled under applicable law.'],
  ]
  for (const [lead, body] of clauses) {
    doc.font('Helvetica-Bold').fontSize(8.8).fillColor(C_NAVY).text(`${lead} `, L, y, { width: CW, continued: true, lineGap: 2 })
    doc.font('Helvetica').fillColor(C_TEXT).text(body, { width: CW, lineGap: 2 })
    y = doc.y + 6
  }

  // ── PAGE 5 ─────────────────────────────────────────────────────────────────
  addPage(); drawFooter(5); y = runningHeader()
  y = sH('12. EMPLOYEE ACKNOWLEDGEMENT', y)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('I acknowledge that I have read and understood this Job Description and the applicable policies referred to in it. I agree to perform my duties professionally, work toward the assigned business target, protect customer and company information, and comply with applicable laws and company procedures. My fixed salary and final incentive/reward entitlements will be governed by my appointment letter and relevant written policies.', L, y, { width: CW, lineGap: 2 })
  y = doc.y + 14
  y = tbl(['EMPLOYEE DETAILS', 'TO BE COMPLETED BY EMPLOYEE'], [['Employee Name', '__________________________________'], ['Employee ID', '__________________________________'], ['Designation', '__________________________________'], ['Date of Joining', '__________________________________'], ['Employee Signature', '__________________________________']], [175, CW - 175], y, 26)
  y += 24
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#312e81').text('FOR, JAVITRI TRADING SERVICE', L, y)
  safeImage(doc, SIGN_PATH, L + 14, y + 18, { fit: [110, 44] })
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#312e81').text('DIRECTOR SIGNATORY', L + 14, y + 68)
  doc.font('Helvetica').fontSize(8.8).fillColor(C_TEXT).text('Date: ____________________', L + 290, y + 54)
  const fbY = H - 70
  doc.moveTo(L, fbY).lineTo(R, fbY).lineWidth(0.8).strokeColor(C_BORDER).stroke()
  doc.font('Helvetica').fontSize(8.5).fillColor(C_MUTED)
    .text(`${CO.name}  |  ${CO.website}  |  ${CO.hrEmail}  |  ${CO.phone}`, L, fbY + 10, { width: CW, align: 'center' })

  return finish()
}

module.exports = {
  parseResponsibilities,
  buildOfferLetterPdfBuffer,
  buildIdCardPdfBuffer,
  buildVisitingCardPdfBuffer,
  buildJobDescriptionPdfBuffer,
}

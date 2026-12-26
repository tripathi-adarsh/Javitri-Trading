'use strict'
const PDFDocument = require('pdfkit')
const fs = require('fs')
const path = require('path')

async function buildReferenceOffer(app, { fmtDateLong, fmtInrSalary, parseResponsibilities, createPdfCollector }) {
  const doc = new PDFDocument({ size: 'A4', margin: 0 })
  const finish = createPdfCollector(doc)
  const navy = '#123f63', ink = '#26384d', border = '#cbd5e1'
  const L = 43, R = 552, W = R-L
  const publicDir = path.join(__dirname, '../../frontend/public')
  const image = (file, x, y, w, h) => {
    const p = path.join(publicDir, file)
    if (fs.existsSync(p)) doc.image(p, x, y, { fit: [w,h], align:'center', valign:'center' })
  }
  const text = (value, x, y, width, size=8, bold=false, color=ink, align='left') => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color)
    doc.text(String(value || ''), x, y, { width, align, lineBreak:false, ellipsis:true })
  }
  const line = (y, color=border) => doc.moveTo(L,y).lineTo(R,y).lineWidth(0.8).strokeColor(color).stroke()
  const name = [app.salutation, app.full_name || 'Employee'].filter(Boolean).join(' ')
  const date = fmtDateLong(new Date().toISOString().slice(0,10))
  const join = app.joining_date ? fmtDateLong(app.joining_date) : 'To be confirmed'
  const deadline = app.offer_valid_till ? fmtDateLong(app.offer_valid_till) : 'To be confirmed'
  const role = app.designation || 'Team Member'
  const dept = app.department || 'Operations'
  image('logo.jpeg', 48, 35, 58, 61)
  text('JAVITRI TRADING SERVICE PVT LTD', 120, 49, 288, 15, true, navy)
  text('CIN: U66190GJ2026PTC183862  |  GSTIN: 09AAHCJ6166E1ZD  |  DPIIT: DIPP291171', 120, 82, 303, 6.4)
  ;['Office: Main Bazar, Khakhreru, Fatehpur,','Uttar Pradesh - 212656, India','Contact: +91 90224 87800','Email: info@javitritrading.com','Website: www.javitritrading.com']
    .forEach((v,i) => text(v, 409, 42+i*10.5, 143, 7.4, i>1, navy, 'right'))
  line(109, navy)
  doc.roundedRect(L, 134, W, 55, 4).fillAndStroke('#f1f5f9', border)
  text('To: '+name, L+9, 143, 300, 9, true)
  text('Contact: '+(app.mobile || '-')+'  |  Email: '+(app.email || '-'), L+9, 158, 315, 8)
  text('Ref No: '+(app.offer_ref_no || '-'), 350, 143, 195, 8.5, true, ink, 'right')
  text('Date of Issuance: '+date, 350, 157, 195, 8, false, ink, 'right')
  text('Valid Till: '+deadline, 350, 170, 195, 8, false, ink, 'right')
  doc.roundedRect(L, 218, W, 20, 3).fill(navy)
  text('OFFER OF EMPLOYMENT: '+role, L+6, 223, W-12, 10, true, '#ffffff', 'center')
  const intro = app.document_offer_text ? [[String(app.document_offer_text).slice(0, 600), false]] : [
    ['Dear ', false], [name, true],
    [', on behalf of ', false], ['Javitri Trading Service Pvt Ltd', true],
    [', we are pleased to extend this formal offer of employment for the position of ', false],
    [role, true], [' in our ', false], [dept, true],
    ['. Following the evaluation of your professional qualifications and background, we believe your skills will contribute to our business growth and operational goals.', false]
  ]
  let introSize = 8.5
  const introPlain = intro.map(p => p[0]).join('')
  doc.font('Helvetica-Bold').fontSize(introSize)
  while (doc.heightOfString(introPlain, { width: W, lineGap: 1 }) > 43 && introSize > 6) doc.fontSize(introSize -= 0.25)
  intro.forEach(([part, bold], i) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(introSize).fillColor(ink)
    doc.text(part, ...(i === 0 ? [L, 245] : []), { width: W, lineGap: 1, continued: i < intro.length - 1 })
  })
  const rows = [
    ['Position / Designation', role], ['Department / Division', dept],
    ['Work Arrangement', app.work_arrangement || 'On-site (Corporate Office)'],
    ['Date of Joining', join], ['Fixed Monthly Remuneration', fmtInrSalary(app.monthly_salary_inr)],
    ['Working Schedule & Timings', app.working_schedule || 'Monday to Saturday, 9:30 AM to 6:30 PM'],
    ['Weekly Off & Holidays', app.weekly_off || 'Sunday; Recognized Public & Corporate Holidays'],
    ['Probation Period', app.probation_period || '3 Months from the Date of Joining'],
    ['Offer Acceptance Deadline', deadline]
  ]
  let y=297
  rows.forEach(([k,v],i) => {
    doc.rect(L,y,W,17.3).fillAndStroke(i%2 ? '#ffffff' : '#f1f5f9',border)
    doc.moveTo(L+165,y).lineTo(L+165,y+17.3).strokeColor(border).stroke()
    text(k,L+6,y+4,153,7.8,true,navy)
    text(v,L+170,y+4,W-176,7.8,[0,3,4].includes(i))
    y+=17.3
  })
  function section(title, items, top, bottom) {
    text(title,L,top,W,9,true,navy)
    doc.moveTo(L,top+12).lineTo(R,top+12).strokeColor(border).stroke()
    let size=8
    const bodyHeight=bottom-top-19
    const body=items.map(r=>'•  '+(r.title ? r.title+': ' : '')+r.text).join('\n')
    doc.font('Helvetica').fontSize(size)
    while(doc.heightOfString(body,{width:W-8,lineGap:1})>bodyHeight && size>6) doc.fontSize(size-=0.25)
    let yy=top+16
    for(const r of items) {
      const lead='•  '+(r.title ? r.title+': ' : '')
      doc.font('Helvetica-Bold').fontSize(size).fillColor(ink).text(lead,L+3,yy,{width:W-8,continued:true,lineGap:1})
      doc.font('Helvetica').text(r.text,{width:W-8,lineGap:1})
      yy=doc.y+1
    }
  }
  section('1. JOB RESPONSIBILITIES & MANAGERIAL SCOPE',parseResponsibilities(app).slice(0,4),485,583)
  const terms = app.document_offer_terms
    ? parseResponsibilities({ ...app, custom_responsibilities: app.document_offer_terms }).slice(0, 3)
    : [
    {title:'1. Appointment & Confirmation',text:'Employment is effective from '+join+', contingent on standard document verification and background clearance. Confirmation follows satisfactory completion of your probation period.'},
    {title:'2. Code of Conduct & Confidentiality',text:'Maintain strict confidentiality regarding client lists, pricing, proprietary strategies and company data. Follow internal governance policies and professional standards.'},
    {title:'3. Notice Period & Termination',text:'During probation, either party may terminate employment by giving written notice before '+(app.notice_period || '2 months')+'. Termination for cause is subject to applicable terms and law.'}
  ]
  section('2. COMPREHENSIVE HR TERMS & CONDITIONS', terms,600,695)
  doc.dash(3,{space:3}).moveTo(L,708).lineTo(R,708).strokeColor(border).stroke().undash()
  text('COMPANY AUTHORIZATION',L,718,225,8,true,navy)
  text('For Javitri Trading Service Pvt Ltd',L,732,230,8,true)
  image('signature.png',L+4,747,85,35)
  image('stamp.png',L+99,741,54,49)
  text('CANDIDATE ACCEPTANCE',305,718,240,8,true,navy)
  doc.moveTo(305,742).lineTo(450,742).strokeColor(border).stroke()
  text('Candidate Signature: __________________',305,748,242,8,true)
  text('Full Name: '+name,305,761,242,7.5)
  text('Date: __________________',305,774,242,7.5)
  line(794)
  text('CIN: U66190GJ2026PTC183862   GSTIN: 09AAHCJ6166E1ZD   Helpline: +91 90224 87800',L,805,440,6.5)
  text('Page 1 of 1',480,805,72,6.5,false,ink,'right')
  return finish()
}
module.exports = { buildReferenceOffer }

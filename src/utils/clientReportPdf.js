'use strict'
const PDFDocument = require('pdfkit')
const money = value => 'INR ' + (Number(value || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })

function writeClientReport(doc, report) {
  const line = (label, value) => doc.fillColor('#26364a').font('Helvetica').fontSize(10).text(label + ': ' + value, { lineGap: 3 })
  if (doc.y > 620) doc.addPage()
  doc.moveDown(0.7).fillColor('#15345d').font('Helvetica-Bold').fontSize(14).text(report.name + ' | ' + report.registrationId)
  line('Status', report.status)
  line('Total investment', money(report.investmentPaise))
  line('Earned returns', money(report.earnedPaise))
  line('Wallet balance', money(report.walletPaise))
  line('Daily return', money(report.dailyPaise))
  line('Referral bonus credited', money(report.referralPaise))
  if (!report.plans.length) line('Plans', 'No paid plans')
  for (const plan of report.plans) {
    if (doc.y > 650) doc.addPage()
    doc.moveDown(0.4).fillColor('#15345d').font('Helvetica-Bold').fontSize(11).text(plan.name)
    line('Plan value', money(plan.amountPaise))
    line('Investment recorded', money(plan.investedPaise))
    line('Daily return', money(plan.dailyPaise))
    line('Activation date', plan.activationDate || 'Unavailable')
    line('Deactivation / expiry', plan.deactivationDate || 'Unavailable')
    line('Status', plan.status)
  }
}

async function writeOverallReportPdf(output, reports) {
  const doc = new PDFDocument({ size: 'A4', margin: 48 })
  doc.pipe(output)
  try {
    doc.fillColor('#15345d').font('Helvetica-Bold').fontSize(17).text('Javitri Trading Service Pvt. Ltd.')
    doc.moveDown(0.5).fontSize(14).text('Overall Client Investment Report')
    doc.moveDown(0.5).font('Helvetica').fontSize(10).fillColor('#526579')
      .text('Generated ' + new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST')
    let count = 0
    for await (const report of reports) {
      writeClientReport(doc, report)
      count++
    }
    if (!count) doc.moveDown().text('No clients found.')
    doc.end()
  } catch (error) {
    doc.unpipe(output)
    doc.destroy()
    throw error
  }
}

module.exports = { writeOverallReportPdf }

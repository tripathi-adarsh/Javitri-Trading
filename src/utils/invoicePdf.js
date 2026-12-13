'use strict'
const fs = require('fs')
const path = require('path')
const PDFDocument = require('pdfkit')

const COMPANY = {
  name:          'JAVITRI TRADING SERVICE PRIVATE LIMITED',
  short:         'Javitri Trading Service Pvt. Ltd.',
  address:       'Main Bazar, Khakhreru, Fatehpur, Uttar Pradesh - 212656',
  phone:         '+91 9022487800',
  email:         'info@javitritrading.com',
  website:       'www.javitritrading.com',
  cin:           'U66190GJ2026PTC183862',
  gstin:         '09AAHCJ6166E1ZD',
  pan:           'AAHCJ6166E',
  dpiit:         'DIPP291171',
  state:         'Uttar Pradesh',
  stateCode:     '09',
  bankName:      'HDFC Bank',
  accountHolder: 'JAVITRI TRADING SERVICE PRIVATE LIMITED',
  accountNumber: '50200119474362',
  ifsc:          'HDFC0004484',
  branch:        'KHAGA',
  accountType:   'Current Account',
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function numToWords(n) {
  n = Math.floor(n)
  if (n === 0) return 'Zero'
  if (n < 0) return `Minus ${numToWords(-n)}`
  let words = ''
  if (n >= 10000000) { words += `${numToWords(Math.floor(n / 10000000))} Crore `; n %= 10000000 }
  if (n >= 100000)   { words += `${numToWords(Math.floor(n / 100000))} Lakh `;   n %= 100000 }
  if (n >= 1000)     { words += `${numToWords(Math.floor(n / 1000))} Thousand `; n %= 1000 }
  if (n >= 100)      { words += `${ONES[Math.floor(n / 100)]} Hundred `;         n %= 100 }
  if (n >= 20)       { words += `${TENS[Math.floor(n / 10)]} `;                  n %= 10 }
  if (n > 0)         { words += `${ONES[n]} ` }
  return words.trim()
}

function amountInWordsPaise(paise) {
  const totalPaise = Math.max(0, Math.round(Number(paise || 0)))
  const rupees = Math.floor(totalPaise / 100)
  const remPaise = totalPaise % 100
  let str = `Indian Rupees ${numToWords(rupees)}`
  if (remPaise > 0) {
    str += ` and ${numToWords(remPaise)} Paise`
  }
  return `${str} Only`
}

function fmtRs(paise) {
  const val = Number(paise || 0) / 100
  return `Rs. ${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function fmtDate(iso) {
  if (!iso) return '-'
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return String(iso)
  }
}

/**
 * Computes GST / Non-GST invoice amounts in paise cleanly.
 */
function calculateInvoiceAmounts({
  amountINR,
  invoiceType = 'non_gst',
  taxMode = 'exclusive',
  gstSupplyType = 'intra_state',
}) {
  const numericAmt = Number(amountINR)
  if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
    throw new Error('Valid positive amount in INR is required')
  }
  const enteredPaise = Math.round(numericAmt * 100)

  if (invoiceType !== 'gst') {
    return {
      baseAmountPaise: enteredPaise,
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 0,
      totalAmountPaise: enteredPaise,
    }
  }

  let baseAmountPaise = enteredPaise
  let totalTaxPaise = 0

  if (taxMode === 'inclusive') {
    baseAmountPaise = Math.round((enteredPaise * 100) / 118)
    totalTaxPaise = enteredPaise - baseAmountPaise
  } else {
    totalTaxPaise = Math.round(baseAmountPaise * 0.18)
  }

  let cgstPaise = 0
  let sgstPaise = 0
  let igstPaise = 0

  if (gstSupplyType === 'inter_state') {
    cgstPaise = Math.floor(totalTaxPaise / 2)
    igstPaise = totalTaxPaise - cgstPaise
  } else {
    cgstPaise = Math.floor(totalTaxPaise / 2)
    sgstPaise = totalTaxPaise - cgstPaise
  }

  const totalAmountPaise = baseAmountPaise + cgstPaise + sgstPaise + igstPaise

  return {
    baseAmountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalAmountPaise,
  }
}

function getInvoiceTerms(isGst) {
  return [
    '1. Policy Validity (3-Month Tenure): This investment plan policy is valid strictly for 3 months from the date of plan activation.',
    '2. 15-Day Discontinuation Policy: If you wish to discontinue the plan early, cancellation is allowed only within 15 days of investment. Any daily payout already credited/paid will be deducted and the remaining principal balance will be refunded.',
    '3. Lock-In After 15 Days: After 15 days from the investment date, discontinuation or premature withdrawal is not permitted and the plan will continue for the full 3-month tenure.',
    '4. Payout Schedule: Daily payouts are credited Monday to Friday (working days) only. Saturday and Sunday remain closed with no payout added.',
    '5. Plan Completion & Upgrade: After completion of the 3-month tenure, daily payouts conclude. The base amount paid for the plan is not returned separately after 3 months (your returns are received through the scheduled daily payouts). You may opt to upgrade or renew into another plan.',
    isGst
      ? '6. Tax & Jurisdiction: Tax is not payable under Reverse Charge Mechanism (RCM). Computer-generated invoice with authorised signature, subject to Fatehpur, Uttar Pradesh jurisdiction.'
      : '6. Legal & Jurisdiction: Computer-generated payment invoice with authorised digital signature, subject to Fatehpur, Uttar Pradesh jurisdiction.',
  ]
}

/**
 * Generates an executive, light-toned corporate A4 PDF buffer matching the Admin Live Preview.
 */
function buildInvoicePdfBuffer(invoice) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        info: {
          Title: `Invoice ${invoice.invoice_number}`,
          Author: COMPANY.name,
          Subject: `${invoice.invoice_type === 'gst' ? 'Tax Invoice' : 'Invoice'} for ${invoice.client_name}`,
        },
      })

      const chunks = []
      doc.on('data', chunk => chunks.push(chunk))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)

      const pageW = 595.28
      const pageH = 841.89
      const px = 40
      const iw = pageW - px * 2 // 515.28

      // Light, understated corporate palette (zero heavy/loud fills or thick colored header lines)
      const navy = '#0B1E3F'
      const ink = '#0F172A'
      const slate = '#334155'
      const muted = '#64748B'
      const border = '#CBD5E1'
      const softBorder = '#E2E8F0'
      const tint = '#F8FAFC'
      const headTint = '#F1F5F9'
      const paidBg = '#ECFDF5'
      const paidBorder = '#A7F3D0'
      const paidText = '#065F46'

      const isGst = invoice.invoice_type === 'gst'
      const isInterState = Number(invoice.igst_paise || 0) > 0 || invoice.gst_supply_type === 'inter_state'
      const isSplitInterState = isInterState && Number(invoice.cgst_paise || 0) > 0
      const totalTaxPaise = Number(invoice.cgst_paise || 0) + Number(invoice.sgst_paise || 0) + Number(invoice.igst_paise || 0)
      const logoPath = path.join(__dirname, '..', '..', 'frontend', 'public', 'logo.jpeg')
      const signPath = path.join(__dirname, '..', '..', 'frontend', 'public', 'signature.png')
      const stampPath = path.join(__dirname, '..', '..', 'frontend', 'public', 'stamp.png')

      // Clean white A4 canvas
      doc.rect(0, 0, pageW, pageH).fill('#FFFFFF')

      // ── 1. COMPANY HEADER & DOCUMENT TITLE (NO LINES) ───────────────────────
      const topY = 34
      let logoOffset = 0
      if (fs.existsSync(logoPath)) {
        try {
          doc.roundedRect(px, topY, 54, 54, 4).fillAndStroke('#FFFFFF', softBorder)
          doc.image(logoPath, px + 3, topY + 3, { fit: [48, 48] })
          logoOffset = 66
        } catch {
          logoOffset = 0
        }
      }

      const coX = px + logoOffset
      const coW = 285
      let ly = topY
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(11)
        .text(COMPANY.name, coX, ly, { width: coW })
      ly = doc.y + 3

      doc.fillColor(muted).font('Helvetica').fontSize(7.8)
        .text(COMPANY.address, coX, ly, { width: coW, lineGap: 1.1 })
      ly = doc.y + 2

      doc.text(`${COMPANY.phone}   |   ${COMPANY.email}   |   ${COMPANY.website}`, coX, ly, { width: coW })
      ly = doc.y + 2.5

      doc.fillColor(slate).font('Helvetica-Bold').fontSize(7.5)
        .text(`CIN: ${COMPANY.cin}   |   GSTIN: ${COMPANY.gstin}`, coX, ly, { width: coW })
      ly = doc.y + 1.5

      doc.fillColor(muted).font('Helvetica').fontSize(7.3)
        .text(`PAN: ${COMPANY.pan}   |   DPIIT Startup ID: ${COMPANY.dpiit}`, coX, ly, { width: coW })
      const coBottom = doc.y

      // Right Invoice Title & Paid Badge
      const rightW = 154
      const rightX = px + iw - rightW
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(19)
        .text(isGst ? 'TAX INVOICE' : 'INVOICE', rightX, topY - 1, {
          width: rightW,
          align: 'right',
          characterSpacing: 0.5,
        })
      doc.fillColor(muted).font('Helvetica-Bold').fontSize(7.2)
        .text('ORIGINAL FOR RECIPIENT', rightX, doc.y + 2, {
          width: rightW,
          align: 'right',
          characterSpacing: 0.5,
        })

      const badgeW = 98
      const badgeH = 18
      const badgeX = px + iw - badgeW
      const badgeY = doc.y + 7
      doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 3).fillAndStroke(paidBg, paidBorder)
      doc.fillColor(paidText).font('Helvetica-Bold').fontSize(7.4)
        .text('PAYMENT CONFIRMED', badgeX, badgeY + 5.5, { width: badgeW, align: 'center', characterSpacing: 0.3 })

      const headerBottom = Math.max(coBottom, badgeY + badgeH, topY + 56) + 14

      // ── 2. STRUCTURED 4-COLUMN METADATA BAR ─────────────────────────────────
      const metaY = headerBottom
      const metaH = 36
      const metaColW = iw / 4

      doc.rect(px, metaY, iw, metaH).fillAndStroke(tint, border)
      for (let i = 1; i < 4; i++) {
        const vx = px + metaColW * i
        doc.moveTo(vx, metaY).lineTo(vx, metaY + metaH).lineWidth(0.6).strokeColor(border).stroke()
      }

      const drawMetaCell = (idx, label, value) => {
        const cx = px + metaColW * idx + 10
        const cwCell = metaColW - 20
        doc.fillColor(muted).font('Helvetica-Bold').fontSize(6.9)
          .text(label, cx, metaY + 6.5, { width: cwCell, characterSpacing: 0.4 })
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.6)
          .text(String(value || '-'), cx, metaY + 18, { width: cwCell, lineBreak: false, ellipsis: true })
      }

      drawMetaCell(0, 'INVOICE NUMBER', invoice.invoice_number)
      drawMetaCell(1, 'INVOICE DATE', fmtDate(invoice.invoice_date))
      drawMetaCell(2, 'PAYMENT MODE', invoice.payment_mode || 'Bank Transfer')
      drawMetaCell(
        3,
        isGst ? 'PLACE OF SUPPLY' : 'PLAN REQUEST REF.',
        isGst
          ? (invoice.client_state || `${COMPANY.state} (${COMPANY.stateCode})`)
          : (invoice.plan_request_number || 'Direct Investment')
      )

      // ── 3. TWO-COLUMN BORDERED PARTY & TRANSACTION CARDS ────────────────────
      const cardsY = metaY + metaH + 11
      const cardGap = 12
      const cardW = (iw - cardGap) / 2
      const cardHdrH = 19

      doc.rect(px, cardsY, cardW, cardHdrH).fill(headTint)
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.5)
        .text('BILLED TO (RECIPIENT)', px + 10, cardsY + 6, { width: cardW - 20, characterSpacing: 0.5 })

      let billY = cardsY + cardHdrH + 8
      const billInnerW = cardW - 20
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(9.5)
        .text(invoice.client_name || '-', px + 10, billY, { width: billInnerW })
      billY = doc.y + 3

      const clientLines = []
      if (invoice.client_registration_id) clientLines.push(`Client ID: ${invoice.client_registration_id}`)
      if (invoice.client_mobile) clientLines.push(`Mobile: ${invoice.client_mobile}`)
      if (invoice.client_email) clientLines.push(`Email: ${invoice.client_email}`)
      if (invoice.client_address) clientLines.push(invoice.client_address)

      doc.fillColor(slate).font('Helvetica').fontSize(8)
      for (const line of clientLines) {
        doc.text(line, px + 10, billY, { width: billInnerW, lineGap: 1.3 })
        billY = doc.y + 2
      }

      if (isGst && invoice.client_gstin) {
        doc.fillColor(navy).font('Helvetica-Bold').fontSize(8)
          .text(`Customer GSTIN: ${invoice.client_gstin}`, px + 10, billY, { width: billInnerW })
        billY = doc.y + 2
      }

      const rCardX = px + cardW + cardGap
      doc.rect(rCardX, cardsY, cardW, cardHdrH).fill(headTint)
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.5)
        .text('TRANSACTION & PLAN REFERENCE', rCardX + 10, cardsY + 6, { width: cardW - 20, characterSpacing: 0.5 })

      let payY = cardsY + cardHdrH + 8
      const refRows = [
        ['Investment Plan', invoice.plan_name || '-'],
        ['Plan Request No.', invoice.plan_request_number || '-'],
        ['Transaction / UTR', invoice.transaction_id || '-'],
        [
          'Tax Category',
          isGst
            ? `18% GST (${invoice.tax_mode === 'inclusive' ? 'Inclusive' : 'Exclusive'})`
            : 'Non-GST Investment Receipt',
        ],
        ['Supplier State', `${COMPANY.state} (Code: ${COMPANY.stateCode})`],
      ]

      for (let idx = 0; idx < refRows.length; idx++) {
        const [lbl, val] = refRows[idx]
        doc.fillColor(muted).font('Helvetica').fontSize(7.9)
          .text(lbl, rCardX + 10, payY, { width: 88 })
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.9)
          .text(String(val || '-'), rCardX + 98, payY, { width: cardW - 108, align: 'right' })
        const nextY = Math.max(doc.y + 3, payY + 13.5)
        if (idx < refRows.length - 1) {
          doc.moveTo(rCardX + 10, nextY - 1.5).lineTo(rCardX + cardW - 10, nextY - 1.5)
            .lineWidth(0.4).strokeColor(softBorder).stroke()
        }
        payY = nextY + 2
      }

      const cardsH = Math.max(billY - cardsY + 7, payY - cardsY + 5, 106)
      doc.rect(px, cardsY, cardW, cardsH).lineWidth(0.7).strokeColor(border).stroke()
      doc.moveTo(px, cardsY + cardHdrH).lineTo(px + cardW, cardsY + cardHdrH).lineWidth(0.6).strokeColor(border).stroke()

      doc.rect(rCardX, cardsY, cardW, cardsH).lineWidth(0.7).strokeColor(border).stroke()
      doc.moveTo(rCardX, cardsY + cardHdrH).lineTo(rCardX + cardW, cardsY + cardHdrH).lineWidth(0.6).strokeColor(border).stroke()

      // ── 4. ITEMIZED PARTICULARS GRID TABLE (LIGHT GRAY HEADER, NO RATE COL) ──
      const tTop = cardsY + cardsH + 11
      const tHeadH = 23

      const colNo = { x: px, w: 28 }
      const colDesc = { x: px + 28, w: isGst ? 292 : 346 }
      const colSac = isGst ? { x: px + 320, w: 54 } : null
      const colQty = { x: isGst ? px + 374 : px + 374, w: 38 }
      const colAmt = { x: px + 412, w: iw - 412 } // 103.28

      // Light subtle gray header — zero dark navy bar or thick gold line
      doc.rect(px, tTop, iw, tHeadH).fillAndStroke(headTint, border)

      doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.3)
      doc.text('#', colNo.x + 4, tTop + 8, { width: colNo.w - 8, align: 'center' })
      doc.text('DESCRIPTION OF SERVICES', colDesc.x + 8, tTop + 8, { width: colDesc.w - 16, characterSpacing: 0.4 })
      if (isGst) {
        doc.text('SAC', colSac.x + 4, tTop + 8, { width: colSac.w - 8, align: 'center', characterSpacing: 0.4 })
      }
      doc.text('QTY', colQty.x + 4, tTop + 8, { width: colQty.w - 8, align: 'center', characterSpacing: 0.4 })
      doc.text(isGst ? 'TAXABLE VALUE' : 'AMOUNT (INR)', colAmt.x + 6, tTop + 8, { width: colAmt.w - 16, align: 'right', characterSpacing: 0.4 })

      const rowStartY = tTop + tHeadH
      const textTopY = rowStartY + 10
      const itemTitle = invoice.plan_name || 'Investment Plan'
      const itemDesc = invoice.description?.trim() || 'Investment Plan Subscription & Portfolio Advisory Service'

      doc.fillColor(muted).font('Helvetica-Bold').fontSize(8.3)
        .text('01', colNo.x + 4, textTopY, { width: colNo.w - 8, align: 'center' })

      doc.fillColor(ink).font('Helvetica-Bold').fontSize(9.2)
        .text(itemTitle, colDesc.x + 8, textTopY, { width: colDesc.w - 16 })
      doc.fillColor(slate).font('Helvetica').fontSize(7.9)
        .text(itemDesc, colDesc.x + 8, doc.y + 3, { width: colDesc.w - 16, lineGap: 1.4 })
      if (invoice.transaction_id) {
        doc.fillColor(muted).font('Helvetica').fontSize(7.4)
          .text(`Ref UTR: ${invoice.transaction_id}`, colDesc.x + 8, doc.y + 3, { width: colDesc.w - 16 })
      }
      const descEnd = doc.y

      doc.fillColor(slate).font('Helvetica').fontSize(8.3)
      if (isGst) {
        doc.text(invoice.sac_code || '997159', colSac.x + 4, textTopY, { width: colSac.w - 8, align: 'center' })
      }
      doc.text('1', colQty.x + 4, textTopY, { width: colQty.w - 8, align: 'center' })
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.8)
        .text(fmtRs(invoice.base_amount_paise), colAmt.x + 6, textTopY, { width: colAmt.w - 16, align: 'right' })

      const bodyH = Math.max(descEnd - rowStartY + 11, 56)
      const subBarY = rowStartY + bodyH
      const subBarH = 21

      doc.rect(px, rowStartY, iw, bodyH).lineWidth(0.7).strokeColor(border).stroke()
      const dividers = isGst
        ? [colDesc.x, colSac.x, colQty.x, colAmt.x]
        : [colDesc.x, colQty.x, colAmt.x]
      for (const vx of dividers) {
        doc.moveTo(vx, rowStartY).lineTo(vx, subBarY).lineWidth(0.5).strokeColor(softBorder).stroke()
      }

      doc.rect(px, subBarY, iw, subBarH).fillAndStroke(tint, border)
      doc.fillColor(muted).font('Helvetica-Bold').fontSize(7.5)
        .text('Total Service Items: 1', px + 10, subBarY + 7, { width: 200 })
      doc.fillColor(slate).font('Helvetica-Bold').fontSize(7.7)
        .text(isGst ? 'Total Taxable Value' : 'Subtotal Amount', colAmt.x - 115, subBarY + 7, { width: 105, align: 'right' })
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5)
        .text(fmtRs(invoice.base_amount_paise), colAmt.x + 6, subBarY + 6.5, { width: colAmt.w - 16, align: 'right' })

      // ── 5. LOWER SUMMARY: LEFT (TAX BREAKDOWN + WORDS) | RIGHT (LIGHT TOTALS)
      const lowerY = subBarY + subBarH + 11
      const rightSumW = 210
      const leftColW = iw - rightSumW - 12
      const rightSumX = px + iw - rightSumW

      let leftY = lowerY
      if (isGst) {
        const taxHdrH = 18
        const taxRowH = 20
        doc.rect(px, leftY, leftColW, taxHdrH).fill(headTint)
        doc.fillColor(navy).font('Helvetica-Bold').fontSize(6.9)
        if (isInterState && !isSplitInterState) {
          doc.text('SAC', px + 6, leftY + 5.5, { width: 44 })
          doc.text('TAXABLE VAL', px + 50, leftY + 5.5, { width: 76, align: 'right' })
          doc.text('IGST (18%)', px + 128, leftY + 5.5, { width: 74, align: 'right' })
          doc.text('TOTAL TAX', px + 204, leftY + 5.5, { width: leftColW - 212, align: 'right' })
        } else {
          doc.text('SAC', px + 6, leftY + 5.5, { width: 38 })
          doc.text('TAXABLE', px + 44, leftY + 5.5, { width: 64, align: 'right' })
          doc.text('CGST (9%)', px + 110, leftY + 5.5, { width: 58, align: 'right' })
          doc.text(isInterState ? 'IGST (9%)' : 'SGST (9%)', px + 170, leftY + 5.5, { width: 58, align: 'right' })
          doc.text('TOTAL TAX', px + 230, leftY + 5.5, { width: leftColW - 236, align: 'right' })
        }

        const rY = leftY + taxHdrH
        doc.fillColor(slate).font('Helvetica').fontSize(7.4)
        if (isInterState && !isSplitInterState) {
          doc.text(invoice.sac_code || '997159', px + 6, rY + 6, { width: 44 })
          doc.text(fmtRs(invoice.base_amount_paise), px + 50, rY + 6, { width: 76, align: 'right' })
          doc.text(fmtRs(invoice.igst_paise), px + 128, rY + 6, { width: 74, align: 'right' })
          doc.fillColor(ink).font('Helvetica-Bold')
            .text(fmtRs(totalTaxPaise), px + 204, rY + 6, { width: leftColW - 212, align: 'right' })
        } else {
          doc.text(invoice.sac_code || '997159', px + 6, rY + 6, { width: 38 })
          doc.text(fmtRs(invoice.base_amount_paise), px + 44, rY + 6, { width: 64, align: 'right' })
          doc.text(fmtRs(invoice.cgst_paise), px + 110, rY + 6, { width: 58, align: 'right' })
          doc.text(fmtRs(isInterState ? invoice.igst_paise : invoice.sgst_paise), px + 170, rY + 6, { width: 58, align: 'right' })
          doc.fillColor(ink).font('Helvetica-Bold')
            .text(fmtRs(totalTaxPaise), px + 230, rY + 6, { width: leftColW - 236, align: 'right' })
        }

        doc.rect(px, leftY, leftColW, taxHdrH + taxRowH).lineWidth(0.6).strokeColor(border).stroke()
        doc.moveTo(px, rY).lineTo(px + leftColW, rY).lineWidth(0.5).strokeColor(border).stroke()
        leftY += taxHdrH + taxRowH + 8
      }

      // Amount in Words Box (subtle light slate box)
      const wordsText = amountInWordsPaise(invoice.total_amount_paise)
      const wordsTextH = doc.font('Helvetica-Bold').fontSize(8).heightOfString(wordsText, { width: leftColW - 20 })
      const wordsBoxH = Math.max(wordsTextH + 23, 38)
      doc.rect(px, leftY, leftColW, wordsBoxH).fillAndStroke(tint, border)
      doc.fillColor(muted).font('Helvetica-Bold').fontSize(6.8)
        .text('AMOUNT IN WORDS', px + 10, leftY + 6, { width: leftColW - 20, characterSpacing: 0.5 })
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8)
        .text(wordsText, px + 10, leftY + 16.5, { width: leftColW - 20, lineGap: 1.3 })
      leftY += wordsBoxH + 7

      if (invoice.notes?.trim()) {
        const noteTxt = invoice.notes.trim()
        const noteH = doc.font('Helvetica').fontSize(7.5).heightOfString(noteTxt, { width: leftColW - 18 }) + 20
        doc.rect(px, leftY, leftColW, noteH).lineWidth(0.6).strokeColor(border).stroke()
        doc.fillColor(muted).font('Helvetica-Bold').fontSize(6.8)
          .text('REMARKS / NOTES', px + 9, leftY + 5.5, { width: leftColW - 18, characterSpacing: 0.4 })
        doc.fillColor(slate).font('Helvetica').fontSize(7.5)
          .text(noteTxt, px + 9, leftY + 15, { width: leftColW - 18, lineGap: 1.3 })
        leftY += noteH + 6
      }

      // Company Bank Account Details Box (under left summary)
      const bankHdrH = 15
      const bankBoxH = 54
      doc.rect(px, leftY, leftColW, bankBoxH).fillAndStroke('#FFFFFF', border)
      doc.rect(px, leftY, leftColW, bankHdrH).fill(headTint)
      doc.moveTo(px, leftY + bankHdrH).lineTo(px + leftColW, leftY + bankHdrH).lineWidth(0.5).strokeColor(border).stroke()
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(6.8)
        .text('COMPANY BANK ACCOUNT DETAILS', px + 9, leftY + 4.5, { width: leftColW - 18, characterSpacing: 0.4 })
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.3)
        .text(`A/C Holder: ${COMPANY.accountHolder}`, px + 9, leftY + bankHdrH + 5, { width: leftColW - 18 })
      doc.fillColor(slate).font('Helvetica').fontSize(7.2)
        .text(`Bank: ${COMPANY.bankName} (${COMPANY.accountType})   |   Branch: ${COMPANY.branch}`, px + 9, leftY + bankHdrH + 16, { width: leftColW - 18 })
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.3)
        .text(`A/C No.: ${COMPANY.accountNumber}   |   IFSC: ${COMPANY.ifsc}`, px + 9, leftY + bankHdrH + 27, { width: leftColW - 18 })
      leftY += bankBoxH + 6

      // Right side: Totals Card with very light gray GRAND TOTAL bar
      let sy = lowerY + 9
      const sumRows = [
        [isGst ? 'Taxable Amount' : 'Subtotal', fmtRs(invoice.base_amount_paise)],
      ]
      if (isGst) {
        if (isInterState && !isSplitInterState) {
          sumRows.push(['IGST @ 18%', fmtRs(invoice.igst_paise)])
        } else if (isInterState) {
          sumRows.push(['CGST @ 9%', fmtRs(invoice.cgst_paise)])
          sumRows.push(['IGST @ 9%', fmtRs(invoice.igst_paise)])
        } else {
          sumRows.push(['CGST @ 9%', fmtRs(invoice.cgst_paise)])
          sumRows.push(['SGST @ 9%', fmtRs(invoice.sgst_paise)])
        }
      }
      sumRows.push(['Round Off', 'Rs. 0.00'])

      for (const [k, v] of sumRows) {
        doc.fillColor(muted).font('Helvetica').fontSize(8)
          .text(k, rightSumX + 12, sy, { width: 92 })
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(8)
          .text(v, rightSumX + 104, sy, { width: rightSumW - 116, align: 'right' })
        sy += 15.5
      }

      const grandBarY = sy + 3
      const grandBarH = 28
      doc.rect(rightSumX, lowerY, rightSumW, (grandBarY + grandBarH) - lowerY).lineWidth(0.7).strokeColor(border).stroke()
      doc.rect(rightSumX, grandBarY, rightSumW, grandBarH).fillAndStroke(headTint, border)

      doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5)
        .text('GRAND TOTAL', rightSumX + 12, grandBarY + 9.5, { width: 82, characterSpacing: 0.4 })
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(11)
        .text(fmtRs(invoice.total_amount_paise), rightSumX + 86, grandBarY + 8, { width: rightSumW - 98, align: 'right' })

      const rightBottom = grandBarY + grandBarH

      // ── 6. EXPANDED TERMS & CONDITIONS + AUTHORISED SIGNATORY BOX ──────────
      const terms = getInvoiceTerms(isGst)
      const termsLeftW = 330
      const termsTextW = termsLeftW - 18
      let measuredTermsH = 0
      doc.font('Helvetica').fontSize(7.2)
      for (const clause of terms) {
        measuredTermsH += doc.heightOfString(clause, { width: termsTextW, lineGap: 1.5 }) + 4
      }

      const declHdrH = 19
      const declBoxH = Math.max(declHdrH + 14 + measuredTermsH, 168)
      const declBoxY = Math.min(Math.max(leftY + 8, rightBottom + 12, pageH - 36 - declBoxH), pageH - 30 - declBoxH)
      const declSplitX = px + termsLeftW

      doc.rect(px, declBoxY, iw, declBoxH).fillAndStroke('#FFFFFF', border)
      doc.rect(px, declBoxY, iw, declHdrH).fill(headTint)
      doc.moveTo(px, declBoxY + declHdrH).lineTo(px + iw, declBoxY + declHdrH).lineWidth(0.6).strokeColor(border).stroke()
      doc.moveTo(declSplitX, declBoxY).lineTo(declSplitX, declBoxY + declBoxH).lineWidth(0.6).strokeColor(border).stroke()

      doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.3)
        .text('TERMS, CONDITIONS & POLICY DECLARATION', px + 9, declBoxY + 6, { width: termsTextW, characterSpacing: 0.4 })
      doc.text('AUTHORISED SIGNATORY', declSplitX + 8, declBoxY + 6, { width: (px + iw) - declSplitX - 16, align: 'center', characterSpacing: 0.4 })

      let ty = declBoxY + declHdrH + 8
      doc.fillColor(slate).font('Helvetica').fontSize(7.2)
      for (const clause of terms) {
        doc.text(clause, px + 9, ty, { width: termsTextW, lineGap: 1.5 })
        ty = doc.y + 4
      }

      const sigBoxW = (px + iw) - declSplitX
      const sigAreaTop = declBoxY + declHdrH + 10
      const sigAreaH = declBoxH - declHdrH - 54
      // Draw company circular stamp + new signature inside Authorised Signatory box
      if (fs.existsSync(stampPath)) {
        try {
          const stampSize = 62
          const stampX = declSplitX + (sigBoxW - stampSize) / 2 - 22
          const stampY = sigAreaTop + Math.max(0, (sigAreaH - stampSize) / 2)
          doc.save()
          doc.opacity(0.92)
          doc.image(stampPath, stampX, stampY, { fit: [stampSize, stampSize] })
          doc.restore()
        } catch { /* ignore */ }
      }
      if (fs.existsSync(signPath)) {
        try {
          const signW = 96
          const signH = 40
          const signX = declSplitX + (sigBoxW - signW) / 2 + 18
          const signY = sigAreaTop + Math.max(4, (sigAreaH - signH) / 2 + 4)
          doc.image(signPath, signX, signY, { fit: [signW, signH] })
        } catch { /* ignore */ }
      }
      const sigLineY = declBoxY + declBoxH - 42
      doc.moveTo(declSplitX + 18, sigLineY).lineTo(px + iw - 18, sigLineY)
        .lineWidth(0.6).strokeColor(border).stroke()
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(8)
        .text(`For ${COMPANY.short}`, declSplitX + 8, sigLineY + 6, { width: sigBoxW - 16, align: 'center' })
      doc.fillColor(muted).font('Helvetica').fontSize(7.2)
        .text('Authorised Signatory', declSplitX + 8, sigLineY + 18, { width: sigBoxW - 16, align: 'center' })

      // ── 7. CLEAN TEXT FOOTER (NO BOTTOM LINE) ──────────────────────────────
      doc.fillColor(muted).font('Helvetica').fontSize(7.1)
        .text(
          `Computer-Generated Document  •  ${COMPANY.website}  •  ${COMPANY.email}  •  CIN: ${COMPANY.cin}  •  GSTIN: ${COMPANY.gstin}`,
          px,
          pageH - 22,
          { width: iw, align: 'center' }
        )

      doc.end()
    } catch (err) {
      reject(err)
    }
  })
}

module.exports = {
  COMPANY,
  calculateInvoiceAmounts,
  buildInvoicePdfBuffer,
  amountInWordsPaise,
  fmtRs,
}

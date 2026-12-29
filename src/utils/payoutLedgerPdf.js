'use strict'
const fs = require('fs')
const path = require('path')
const PDFDocument = require('pdfkit')
const { COMPANY, fmtRs, amountInWordsPaise } = require('./invoicePdf')

function fmtDate(iso) {
  if (!iso) return '—'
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

function fmtMethod(method) {
  if (!method) return 'Bank Transfer'
  return String(method).replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

/**
 * Generates an A4 Passbook-Style Payout Ledger PDF buffer.
 * Works both for a single client's complete passbook and for filtered multi-client payout reports.
 */
function buildPayoutLedgerPdfBuffer({
  records = [],
  clientProfile = null,
  startDate = '',
  endDate = '',
  search = '',
  totalAmountPaise = 0,
  clientsBenefitedCount = 0,
}) {
  return new Promise((resolve, reject) => {
    try {
      const isSingleClient = Boolean(clientProfile)
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        bufferPages: true,
        info: {
          Title: isSingleClient
            ? `Payout Passbook - ${clientProfile.fullName} (${clientProfile.registrationId})`
            : 'Payout Ledger Report',
          Author: COMPANY.name,
          Subject: 'Client Payout Passbook Ledger Statement',
        },
      })

      const chunks = []
      doc.on('data', c => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)

      const pageW = 595.28
      const pageH = 841.89
      const px = 36
      const iw = pageW - px * 2 // 523.28

      const navy = '#0B1E3F'
      const ink = '#0F172A'
      const slate = '#334155'
      const muted = '#64748B'
      const border = '#CBD5E1'
      const softBorder = '#E2E8F0'
      const tint = '#F8FAFC'
      const headTint = '#F1F5F9'
      const emerald = '#065F46'
      const emeraldBg = '#ECFDF5'
      const emeraldBorder = '#A7F3D0'

      const logoPath = path.join(__dirname, '..', '..', 'frontend', 'public', 'logo.jpeg')
      const signPath = path.join(__dirname, '..', '..', 'frontend', 'public', 'signature.png')

      // Sort chronologically (oldest -> newest) for passbook running balance
      const chronological = [...records].sort((a, b) => {
        const cmp = String(a.payoutDate || '').localeCompare(String(b.payoutDate || ''))
        if (cmp !== 0) return cmp
        return String(a.requestNumber || '').localeCompare(String(b.requestNumber || ''))
      })

      const periodText = startDate && endDate
        ? `${fmtDate(startDate)} to ${fmtDate(endDate)}`
        : startDate
          ? `From ${fmtDate(startDate)}`
          : endDate
            ? `Up to ${fmtDate(endDate)}`
            : 'All Dates (Complete Ledger)'

      const generatedAtLabel = new Date().toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })

      // ── Page 1 Header ────────────────────────────────────────────────────────
      doc.rect(0, 0, pageW, pageH).fill('#FFFFFF')

      const topY = 30
      let logoOffset = 0
      if (fs.existsSync(logoPath)) {
        try {
          doc.roundedRect(px, topY, 48, 48, 4).fillAndStroke('#FFFFFF', softBorder)
          doc.image(logoPath, px + 3, topY + 3, { fit: [42, 42] })
          logoOffset = 58
        } catch {
          logoOffset = 0
        }
      }

      const coX = px + logoOffset
      const coW = 285
      let ly = topY
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(10.5)
        .text(COMPANY.name, coX, ly, { width: coW })
      ly = doc.y + 2
      doc.fillColor(muted).font('Helvetica').fontSize(7.5)
        .text(COMPANY.address, coX, ly, { width: coW })
      ly = doc.y + 1.5
      doc.text(`${COMPANY.phone}  |  ${COMPANY.email}  |  ${COMPANY.website}`, coX, ly, { width: coW })
      ly = doc.y + 2
      doc.fillColor(slate).font('Helvetica-Bold').fontSize(7.2)
        .text(`CIN: ${COMPANY.cin}  |  GSTIN: ${COMPANY.gstin}`, coX, ly, { width: coW })
      const coBottom = doc.y

      const rightW = 175
      const rightX = px + iw - rightW
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(14.5)
        .text(isSingleClient ? 'PAYOUT PASSBOOK' : 'PAYOUT LEDGER', rightX, topY, {
          width: rightW,
          align: 'right',
          characterSpacing: 0.4,
        })
      doc.fillColor(muted).font('Helvetica-Bold').fontSize(7.2)
        .text('STATEMENT OF PAYOUTS DISBURSED', rightX, doc.y + 2, {
          width: rightW,
          align: 'right',
          characterSpacing: 0.4,
        })
      const badgeW = 112
      const badgeH = 16
      const badgeX = px + iw - badgeW
      const badgeY = doc.y + 5
      doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 3).fillAndStroke(emeraldBg, emeraldBorder)
      doc.fillColor(emerald).font('Helvetica-Bold').fontSize(7)
        .text(`GENERATED: ${generatedAtLabel}`, badgeX, badgeY + 4.5, { width: badgeW, align: 'center' })

      let y = Math.max(coBottom, badgeY + badgeH, topY + 50) + 12

      // ── Client / Statement Summary Cards ─────────────────────────────────────
      if (isSingleClient) {
        const cardGap = 10
        const cardW = (iw - cardGap) / 2
        const cardHdrH = 18

        // Left Card: Account Holder
        doc.rect(px, y, cardW, cardHdrH).fill(headTint)
        doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.3)
          .text('PASSBOOK ACCOUNT HOLDER', px + 9, y + 5.5, { width: cardW - 18, characterSpacing: 0.4 })

        let lyCard = y + cardHdrH + 7
        doc.fillColor(ink).font('Helvetica-Bold').fontSize(9.5)
          .text(clientProfile.fullName || '—', px + 9, lyCard, { width: cardW - 18 })
        lyCard = doc.y + 2

        const holderLines = [
          `Client ID: ${clientProfile.registrationId || '—'}`,
          `Mobile: ${clientProfile.mobile || '—'}${clientProfile.email ? `  |  ${clientProfile.email}` : ''}`,
        ]
        if (clientProfile.bankInfo) {
          holderLines.push(
            `Bank: ${clientProfile.bankInfo.bankName} · A/C: ${clientProfile.bankInfo.accountNumber || '—'} · IFSC: ${clientProfile.bankInfo.ifscCode || '—'}`
          )
        }
        if (Array.isArray(clientProfile.activePlans) && clientProfile.activePlans.length > 0) {
          const plansText = clientProfile.activePlans
            .map(p => `${p.planName} (${fmtRs(p.dealAmountPaise)})`)
            .join(', ')
          holderLines.push(`Active Plans (${clientProfile.activePlans.length}): ${plansText}`)
        } else if (clientProfile.activePlansLabel) {
          holderLines.push(`Active Plan: ${clientProfile.activePlansLabel}`)
        }

        doc.fillColor(slate).font('Helvetica').fontSize(7.6)
        for (const line of holderLines) {
          doc.text(line, px + 9, lyCard, { width: cardW - 18, lineGap: 1.2 })
          lyCard = doc.y + 2
        }

        // Right Card: Passbook Summary
        const rx = px + cardW + cardGap
        doc.rect(rx, y, cardW, cardHdrH).fill(headTint)
        doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.3)
          .text('LEDGER & WALLET SUMMARY', rx + 9, y + 5.5, { width: cardW - 18, characterSpacing: 0.4 })

        let ryCard = y + cardHdrH + 7
        const sumRows = [
          ['Statement Period', periodText],
          ['Total Payout Entries', String(chronological.length)],
          ['Total Payout Paid', fmtRs(totalAmountPaise)],
          ['Total Wallet Earned', fmtRs(clientProfile.totalEarningPaise || 0)],
          ['Current Wallet Balance', fmtRs(clientProfile.walletBalancePaise || 0)],
        ]
        for (let idx = 0; idx < sumRows.length; idx++) {
          const [lbl, val] = sumRows[idx]
          doc.fillColor(muted).font('Helvetica').fontSize(7.6)
            .text(lbl, rx + 9, ryCard, { width: 105 })
          doc.fillColor(idx === 2 ? emerald : ink).font('Helvetica-Bold').fontSize(7.7)
            .text(val, rx + 114, ryCard, { width: cardW - 123, align: 'right' })
          ryCard = Math.max(doc.y + 2.5, ryCard + 12)
          if (idx < sumRows.length - 1) {
            doc.moveTo(rx + 9, ryCard - 1).lineTo(rx + cardW - 9, ryCard - 1).lineWidth(0.4).strokeColor(softBorder).stroke()
          }
          ryCard += 1.5
        }

        const cardsH = Math.max(lyCard - y + 6, ryCard - y + 4, 96)
        doc.rect(px, y, cardW, cardsH).lineWidth(0.7).strokeColor(border).stroke()
        doc.moveTo(px, y + cardHdrH).lineTo(px + cardW, y + cardHdrH).lineWidth(0.6).strokeColor(border).stroke()
        doc.rect(rx, y, cardW, cardsH).lineWidth(0.7).strokeColor(border).stroke()
        doc.moveTo(rx, y + cardHdrH).lineTo(rx + cardW, y + cardHdrH).lineWidth(0.6).strokeColor(border).stroke()

        y += cardsH + 12
      } else {
        // Multi-client summary strip
        const stripH = 40
        doc.rect(px, y, iw, stripH).fillAndStroke(tint, border)
        const colW = iw / 4
        for (let i = 1; i < 4; i++) {
          doc.moveTo(px + colW * i, y).lineTo(px + colW * i, y + stripH).lineWidth(0.5).strokeColor(border).stroke()
        }
        const drawCell = (idx, lbl, val) => {
          const cx = px + colW * idx + 8
          doc.fillColor(muted).font('Helvetica-Bold').fontSize(6.8).text(lbl, cx, y + 7, { width: colW - 16 })
          doc.fillColor(ink).font('Helvetica-Bold').fontSize(8.5).text(val, cx, y + 19, { width: colW - 16, ellipsis: true, lineBreak: false })
        }
        drawCell(0, 'STATEMENT PERIOD', periodText)
        drawCell(1, 'FILTER / SCOPE', search ? `Search: ${search}` : 'All Clients')
        drawCell(2, 'ENTRIES / CLIENTS', `${chronological.length} / ${clientsBenefitedCount}`)
        drawCell(3, 'TOTAL PAYOUT PAID', fmtRs(totalAmountPaise))
        y += stripH + 12
      }

      // ── Passbook Table Columns ───────────────────────────────────────────────
      const cols = isSingleClient
        ? [
            { key: 'sr',   label: '#',                  w: 28,  align: 'center' },
            { key: 'date', label: 'DATE',               w: 72,  align: 'left' },
            { key: 'part', label: 'PARTICULARS (PLAN / REQUEST)', w: 175, align: 'left' },
            { key: 'ref',  label: 'MODE / UTR REF.',    w: 108, align: 'left' },
            { key: 'amt',  label: 'PAID (INR)',         w: 70,  align: 'right' },
            { key: 'run',  label: 'CUMULATIVE',         w: iw - (28 + 72 + 175 + 108 + 70), align: 'right' },
          ]
        : [
            { key: 'sr',   label: '#',                  w: 24,  align: 'center' },
            { key: 'date', label: 'DATE',               w: 64,  align: 'left' },
            { key: 'cli',  label: 'CLIENT',             w: 118, align: 'left' },
            { key: 'part', label: 'PLAN / REQUEST',     w: 105, align: 'left' },
            { key: 'ref',  label: 'MODE / UTR',         w: 84,  align: 'left' },
            { key: 'amt',  label: 'PAID (INR)',         w: 64,  align: 'right' },
            { key: 'run',  label: 'CUMULATIVE',         w: iw - (24 + 64 + 118 + 105 + 84 + 64), align: 'right' },
          ]

      let colX = px
      for (const c of cols) {
        c.x = colX
        colX += c.w
      }

      const tHeadH = 22
      const drawTableHeader = (topPos) => {
        doc.rect(px, topPos, iw, tHeadH).fillAndStroke(headTint, border)
        doc.fillColor(navy).font('Helvetica-Bold').fontSize(6.9)
        for (const c of cols) {
          doc.text(c.label, c.x + 5, topPos + 7.5, { width: c.w - 10, align: c.align, characterSpacing: 0.3 })
        }
        for (let i = 1; i < cols.length; i++) {
          doc.moveTo(cols[i].x, topPos).lineTo(cols[i].x, topPos + tHeadH).lineWidth(0.5).strokeColor(border).stroke()
        }
        return topPos + tHeadH
      }

      y = drawTableHeader(y)

      if (chronological.length === 0) {
        const emptyH = 44
        doc.rect(px, y, iw, emptyH).lineWidth(0.6).strokeColor(border).stroke()
        doc.fillColor(muted).font('Helvetica').fontSize(8.5)
          .text('No payout entries found for the selected client or date range.', px + 10, y + 17, { width: iw - 20, align: 'center' })
        y += emptyH
      } else {
        let runningPaise = 0
        for (let idx = 0; idx < chronological.length; idx++) {
          const rec = chronological[idx]
          const amtPaise = Number(rec.amount || 0)
          runningPaise += amtPaise

          const partText = [
            rec.planName || 'Payout',
            rec.requestNumber && rec.requestNumber !== '—' ? `Ref: ${rec.requestNumber}` : null,
            rec.notes ? rec.notes : null,
          ].filter(Boolean).join('\n')

          const refText = [
            fmtMethod(rec.paymentMethod),
            rec.transactionRef ? `UTR: ${rec.transactionRef}` : null,
          ].filter(Boolean).join('\n')

          const cliText = !isSingleClient
            ? `${rec.clientName || 'Unknown'}\n${rec.registrationId || '—'}`
            : ''

          doc.font('Helvetica').fontSize(7.4)
          const partH = doc.heightOfString(partText, { width: cols.find(c => c.key === 'part').w - 10, lineGap: 1.2 })
          const refH  = doc.heightOfString(refText, { width: cols.find(c => c.key === 'ref').w - 10, lineGap: 1.2 })
          const cliH  = cliText ? doc.heightOfString(cliText, { width: cols.find(c => c.key === 'cli').w - 10, lineGap: 1.2 }) : 0
          const rowH  = Math.max(22, Math.ceil(Math.max(partH, refH, cliH) + 10))

          // Page break check (leave room for footer)
          if (y + rowH > pageH - 58) {
            doc.addPage({ size: 'A4', margin: 0 })
            doc.rect(0, 0, pageW, pageH).fill('#FFFFFF')
            doc.fillColor(navy).font('Helvetica-Bold').fontSize(8.5)
              .text(
                isSingleClient
                  ? `${COMPANY.short} — Payout Passbook (${clientProfile.fullName} · ${clientProfile.registrationId})`
                  : `${COMPANY.short} — Payout Ledger Report`,
                px, 24, { width: iw }
              )
            y = drawTableHeader(40)
          }

          if (idx % 2 === 1) {
            doc.rect(px, y, iw, rowH).fill(tint)
          }
          doc.rect(px, y, iw, rowH).lineWidth(0.5).strokeColor(softBorder).stroke()
          for (let i = 1; i < cols.length; i++) {
            doc.moveTo(cols[i].x, y).lineTo(cols[i].x, y + rowH).lineWidth(0.4).strokeColor(softBorder).stroke()
          }

          const cellTop = y + 5.5
          for (const c of cols) {
            if (c.key === 'sr') {
              doc.fillColor(muted).font('Helvetica-Bold').fontSize(7.3)
                .text(String(idx + 1), c.x + 4, cellTop, { width: c.w - 8, align: 'center' })
            } else if (c.key === 'date') {
              doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.4)
                .text(fmtDate(rec.payoutDate), c.x + 5, cellTop, { width: c.w - 10 })
            } else if (c.key === 'cli') {
              doc.fillColor(ink).font('Helvetica').fontSize(7.2)
                .text(cliText, c.x + 5, cellTop, { width: c.w - 10, lineGap: 1.2 })
            } else if (c.key === 'part') {
              doc.fillColor(slate).font('Helvetica').fontSize(7.3)
                .text(partText, c.x + 5, cellTop, { width: c.w - 10, lineGap: 1.2 })
            } else if (c.key === 'ref') {
              doc.fillColor(slate).font('Helvetica').fontSize(7.1)
                .text(refText, c.x + 5, cellTop, { width: c.w - 10, lineGap: 1.2 })
            } else if (c.key === 'amt') {
              doc.fillColor(emerald).font('Helvetica-Bold').fontSize(7.6)
                .text(fmtRs(amtPaise), c.x + 5, cellTop, { width: c.w - 10, align: 'right' })
            } else if (c.key === 'run') {
              doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.6)
                .text(fmtRs(runningPaise), c.x + 5, cellTop, { width: c.w - 10, align: 'right' })
            }
          }

          y += rowH
        }
      }

      // ── Closing Total + Authorised Signatory ─────────────────────────────────
      if (y + 115 > pageH - 40) {
        doc.addPage({ size: 'A4', margin: 0 })
        doc.rect(0, 0, pageW, pageH).fill('#FFFFFF')
        y = 36
      }

      const totBarH = 24
      doc.rect(px, y, iw, totBarH).fillAndStroke(headTint, border)
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(8)
        .text('CLOSING TOTAL PAYOUT DISBURSED', px + 10, y + 8, { width: 260 })
      doc.fillColor(emerald).font('Helvetica-Bold').fontSize(9.5)
        .text(fmtRs(totalAmountPaise), px + iw - 180, y + 7, { width: 170, align: 'right' })
      y += totBarH + 8

      doc.rect(px, y, iw, 28).fillAndStroke(tint, softBorder)
      doc.fillColor(muted).font('Helvetica-Bold').fontSize(6.8)
        .text('TOTAL IN WORDS', px + 10, y + 5.5, { width: iw - 20 })
      doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.8)
        .text(amountInWordsPaise(totalAmountPaise), px + 10, y + 15, { width: iw - 20 })
      y += 38

      // Signatory block on right
      const sigW = 165
      const sigX = px + iw - sigW
      if (fs.existsSync(signPath)) {
        try {
          doc.image(signPath, sigX + (sigW - 96) / 2, y, { fit: [96, 34] })
        } catch { /* ignore */ }
      }
      const sigLineY = y + 38
      doc.moveTo(sigX + 14, sigLineY).lineTo(sigX + sigW - 14, sigLineY).lineWidth(0.6).strokeColor(border).stroke()
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.6)
        .text(`For ${COMPANY.short}`, sigX, sigLineY + 5, { width: sigW, align: 'center' })
      doc.fillColor(muted).font('Helvetica').fontSize(6.8)
        .text('Authorised Signatory', sigX, sigLineY + 15, { width: sigW, align: 'center' })

      // ── Stamp Page Numbers Footer on Every Page ──────────────────────────────
      const range = doc.bufferedPageRange()
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(range.start + i)
        doc.fillColor(muted).font('Helvetica').fontSize(7)
          .text(
            `Passbook Statement  •  ${COMPANY.website}  •  ${COMPANY.email}  •  Page ${i + 1} of ${range.count}`,
            px,
            pageH - 24,
            { width: iw, align: 'center' }
          )
      }

      doc.end()
    } catch (err) {
      reject(err)
    }
  })
}

module.exports = {
  buildPayoutLedgerPdfBuffer,
}

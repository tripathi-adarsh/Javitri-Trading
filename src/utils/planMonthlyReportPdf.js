'use strict'
const fs   = require('fs')
const path = require('path')
const PDFDocument = require('pdfkit')
const { COMPANY, fmtRs } = require('./invoicePdf')

function fmtDate(iso) {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return String(iso) }
}

function fmtDateTime(iso) {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return String(iso) }
}

/**
 * Builds a ledger-style A4 PDF for Monthly Plan Report.
 * Only shows payment_status === 'success' rows, grouped by month.
 *
 * Columns: Date | Client | Plan | Plan Amt | Received Amt | Type | Employee/Refer | UTR/Txn
 */
function buildPlanMonthlyReportPdf({
  months = [],
  filterYear = '',
  filterMonth = '',
  generatedBy = '',
}) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 0,
        bufferPages: true,
        info: {
          Title: `Plan Monthly Report${filterYear ? ` — ${filterYear}` : ''}`,
          Author: COMPANY.name,
          Subject: 'Monthly Plan Received Amount Ledger',
        },
      })

      const chunks = []
      doc.on('data', c => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)

      const pageW = 841.89  // A4 landscape width
      const pageH = 595.28  // A4 landscape height
      const px    = 32
      const iw    = pageW - px * 2

      // ── Colour palette (same as payout ledger) ──────────────────────────────
      const navy        = '#0B1E3F'
      const ink         = '#0F172A'
      const slate       = '#334155'
      const muted       = '#64748B'
      const border      = '#CBD5E1'
      const softBorder  = '#E2E8F0'
      const tint        = '#F8FAFC'
      const headTint    = '#F1F5F9'
      const emerald     = '#065F46'
      const emeraldBg   = '#ECFDF5'
      const emeraldBdr  = '#A7F3D0'
      const violet      = '#4C1D95'
      const violetBg    = '#EDE9FE'

      const logoPath = path.join(__dirname, '..', '..', 'frontend', 'public', 'logo.jpeg')
      const signPath = path.join(__dirname, '..', '..', 'frontend', 'public', 'signature.png')

      // ── Flatten: only success rows, sorted by date ascending within each month ──
      const allPaidRows = []
      let grandTotalPlanPaise     = 0
      let grandTotalReceivedPaise = 0

      for (const m of months) {
        const paidEntries = (m.entries || [])
          .filter(e => e.paymentStatus === 'success')
          .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt))
        for (const e of paidEntries) {
          allPaidRows.push({ ...e, _monthLabel: m.monthLabel, _month: m.month })
          grandTotalPlanPaise     += Number(e.dealAmount || 0)
          grandTotalReceivedPaise += Number(e.paymentAmount || e.dealAmount || 0)
        }
      }

      const generatedAt = new Date().toLocaleDateString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
      })

      // ── Column definitions ──────────────────────────────────────────────────
      // Total iw ≈ 777 pt (landscape A4 minus margins)
      const cols = [
        { key: 'sr',       label: '#',               w: 26,  align: 'center' },
        { key: 'date',     label: 'DATE',             w: 68,  align: 'left'   },
        { key: 'client',   label: 'CLIENT',           w: 115, align: 'left'   },
        { key: 'plan',     label: 'PLAN',             w: 110, align: 'left'   },
        { key: 'planAmt',  label: 'PLAN AMT',         w: 76,  align: 'right'  },
        { key: 'rcvAmt',   label: 'RECEIVED AMT',     w: 82,  align: 'right'  },
        { key: 'type',     label: 'TYPE',             w: 58,  align: 'center' },
        { key: 'empref',   label: 'EMPLOYEE / REFER', w: 112, align: 'left'   },
        { key: 'utr',      label: 'UTR / TXN',        w: iw - (26+68+115+110+76+82+58+112), align: 'left' },
      ]
      let colX = px
      for (const c of cols) { c.x = colX; colX += c.w }

      const tHeadH = 22

      const drawHeader = (isFirstPage) => {
        // Page background
        doc.rect(0, 0, pageW, pageH).fill('#FFFFFF')

        if (isFirstPage) {
          // ── Fixed coordinates — no doc.y dependency ───────────────────────
          const topY  = 20
          const hdrH  = 48   // fixed header block height

          // Logo
          if (fs.existsSync(logoPath)) {
            try {
              doc.roundedRect(px, topY, 44, 44, 4).fillAndStroke('#FFFFFF', softBorder)
              doc.image(logoPath, px + 3, topY + 3, { fit: [38, 38] })
            } catch { /* ignore */ }
          }

          // Company text — left block, fixed y positions
          const coX = px + 52
          const coW = 310
          doc.fillColor(navy).font('Helvetica-Bold').fontSize(9.5)
            .text(COMPANY.name, coX, topY, { width: coW, lineBreak: false })
          doc.fillColor(muted).font('Helvetica').fontSize(6.8)
            .text(COMPANY.address, coX, topY + 13, { width: coW, lineBreak: false })
          doc.text(`${COMPANY.phone}  |  ${COMPANY.email}`, coX, topY + 22, { width: coW, lineBreak: false })
          doc.fillColor(slate).font('Helvetica-Bold').fontSize(6.5)
            .text(`CIN: ${COMPANY.cin}  |  GSTIN: ${COMPANY.gstin}`, coX, topY + 31, { width: coW, lineBreak: false })

          // Report title — right block, fixed y positions
          const rW = 230
          const rX = px + iw - rW
          doc.fillColor(navy).font('Helvetica-Bold').fontSize(14)
            .text('PLAN RECEIVED LEDGER', rX, topY, { width: rW, align: 'right', lineBreak: false })
          doc.fillColor(muted).font('Helvetica-Bold').fontSize(6.8)
            .text('MONTHLY PLAN PAYMENT REPORT — PAID ONLY', rX, topY + 18, { width: rW, align: 'right', lineBreak: false })

          // Generated badge
          const badgeW = 230
          const badgeX = rX
          const badgeY = topY + 30
          doc.roundedRect(badgeX, badgeY, badgeW, 14, 3).fillAndStroke(emeraldBg, emeraldBdr)
          doc.fillColor(emerald).font('Helvetica-Bold').fontSize(6.5)
            .text(
              `GENERATED: ${generatedAt}${filterYear ? `  |  YEAR: ${filterYear}` : ''}${filterMonth ? `  |  MONTH: ${filterMonth}` : ''}`,
              badgeX, badgeY + 3.5, { width: badgeW, align: 'center', lineBreak: false }
            )

          // Divider line
          const divY = topY + hdrH + 4
          doc.moveTo(px, divY).lineTo(px + iw, divY).lineWidth(0.5).strokeColor(border).stroke()

          // ── Summary strip ─────────────────────────────────────────────────
          const paidMonths = months.filter(m => (m.entries || []).some(e => e.paymentStatus === 'success'))
          const stripY = divY + 6
          const stripH = 30
          doc.rect(px, stripY, iw, stripH).fillAndStroke(tint, border)
          const cW = iw / 5
          for (let i = 1; i < 5; i++) {
            doc.moveTo(px + cW * i, stripY).lineTo(px + cW * i, stripY + stripH)
              .lineWidth(0.4).strokeColor(border).stroke()
          }
          const cell = (idx, lbl, val, valColor) => {
            const cx = px + cW * idx + 8
            doc.fillColor(muted).font('Helvetica-Bold').fontSize(6.3)
              .text(lbl, cx, stripY + 4, { width: cW - 14, lineBreak: false })
            doc.fillColor(valColor || ink).font('Helvetica-Bold').fontSize(8.2)
              .text(val, cx, stripY + 14, { width: cW - 14, lineBreak: false, ellipsis: true })
          }
          cell(0, 'PERIOD', filterMonth && filterYear ? `${filterMonth}/${filterYear}` : filterYear ? `Year ${filterYear}` : 'All Time')
          cell(1, 'TOTAL PAID PLANS', String(allPaidRows.length))
          cell(2, 'PAID MONTHS', String(paidMonths.length))
          cell(3, 'TOTAL PLAN AMOUNT', fmtRs(grandTotalPlanPaise), slate)
          cell(4, 'TOTAL RECEIVED AMOUNT', fmtRs(grandTotalReceivedPaise), emerald)

          return stripY + stripH + 8   // fixed y — no doc.y

        } else {
          // Continuation page header (slim)
          doc.fillColor(navy).font('Helvetica-Bold').fontSize(8)
            .text(`${COMPANY.short}  —  Plan Received Ledger${filterYear ? ` (${filterYear})` : ''}  —  Continued`, px, 16, { width: iw, lineBreak: false })
          doc.moveTo(px, 27).lineTo(px + iw, 27).lineWidth(0.5).strokeColor(border).stroke()
          return 32
        }
      }

      const drawTableHeader = (y) => {
        doc.rect(px, y, iw, tHeadH).fillAndStroke(headTint, border)
        doc.fillColor(navy).font('Helvetica-Bold').fontSize(6.8)
        for (const c of cols) {
          doc.text(c.label, c.x + 4, y + 7.5, { width: c.w - 8, align: c.align, characterSpacing: 0.3 })
        }
        for (let i = 1; i < cols.length; i++) {
          doc.moveTo(cols[i].x, y).lineTo(cols[i].x, y + tHeadH).lineWidth(0.4).strokeColor(border).stroke()
        }
        return y + tHeadH
      }

      // ── Draw first page ─────────────────────────────────────────────────────
      let y = drawHeader(true)
      y = drawTableHeader(y)

      // ── Current month tracking (for month group separators) ─────────────────
      let currentMonth = null
      let monthStartIdx = null

      if (allPaidRows.length === 0) {
        const emptyH = 44
        doc.rect(px, y, iw, emptyH).lineWidth(0.6).strokeColor(border).stroke()
        doc.fillColor(muted).font('Helvetica').fontSize(8.5)
          .text('No paid plan requests found for the selected period.', px + 10, y + 17, { width: iw - 20, align: 'center' })
        y += emptyH
      } else {
        // Group rows by month for sub-totals
        const monthGroups = []
        let g = null
        for (const row of allPaidRows) {
          if (!g || g.month !== row._month) {
            g = { month: row._month, monthLabel: row._monthLabel, rows: [] }
            monthGroups.push(g)
          }
          g.rows.push(row)
        }

        let globalSr = 0

        for (const group of monthGroups) {
          // ── Month separator bar ────────────────────────────────────────────
          const sepH = 16
          if (y + sepH + tHeadH + 22 > pageH - 48) {
            doc.addPage({ size: [pageW, pageH], margin: 0 })
            y = drawHeader(false)
            y = drawTableHeader(y)
          }

          // Month group header
          const monthPlanTotal     = group.rows.reduce((s, e) => s + Number(e.dealAmount || 0), 0)
          const monthReceivedTotal = group.rows.reduce((s, e) => s + Number(e.paymentAmount || e.dealAmount || 0), 0)

          doc.rect(px, y, iw, sepH).fillAndStroke('#EFF6FF', '#BFDBFE')
          doc.fillColor('#1D4ED8').font('Helvetica-Bold').fontSize(7.5)
            .text(group.monthLabel.toUpperCase(), px + 8, y + 4.5, { width: 200 })
          doc.fillColor(slate).font('Helvetica-Bold').fontSize(7)
            .text(
              `${group.rows.length} plans  ·  Plan Amt: ${fmtRs(monthPlanTotal)}  ·  Received: ${fmtRs(monthReceivedTotal)}`,
              px + 210, y + 5, { width: iw - 220, align: 'right' }
            )
          y += sepH

          // ── Rows ──────────────────────────────────────────────────────────
          for (const e of group.rows) {
            globalSr++

            const clientText = `${e.clientName || '—'}\n${e.registrationId || '—'} · ${e.clientMobile || ''}`
            const planText   = e.isUpgrade
              ? `${e.planName}\n↑ Upgrade (diff: ${fmtRs(e.upgradeDiffAmount || 0)})`
              : e.planName
            const empText    = e.assignedEmployeeName
              ? `${e.assignedEmployeeName}\n${e.assignedEmployeeCode || ''}`
              : (e.hasReferral ? 'Referral Client' : 'Direct / Admin')
            const utrText    = e.transactionId || '—'
            const payConfirm = e.paymentMarkedAt ? `\nPaid: ${fmtDateTime(e.paymentMarkedAt)}` : ''

            doc.font('Helvetica').fontSize(7.2)
            const clientH = doc.heightOfString(clientText, { width: cols.find(c => c.key === 'client').w - 8, lineGap: 1.2 })
            const planH   = doc.heightOfString(planText + payConfirm,   { width: cols.find(c => c.key === 'plan').w - 8,   lineGap: 1.2 })
            const empH    = doc.heightOfString(empText,  { width: cols.find(c => c.key === 'empref').w - 8,  lineGap: 1.2 })
            const utrH    = doc.heightOfString(utrText,  { width: cols.find(c => c.key === 'utr').w - 8,    lineGap: 1.2 })
            const rowH    = Math.max(22, Math.ceil(Math.max(clientH, planH, empH, utrH) + 10))

            // Page break
            if (y + rowH > pageH - 48) {
              doc.addPage({ size: [pageW, pageH], margin: 0 })
              y = drawHeader(false)
              y = drawTableHeader(y)
            }

            // Alternating row background
            if (globalSr % 2 === 0) {
              doc.rect(px, y, iw, rowH).fill(tint)
            } else {
              doc.rect(px, y, iw, rowH).fill('#FFFFFF')
            }
            doc.rect(px, y, iw, rowH).lineWidth(0.4).strokeColor(softBorder).stroke()

            // Column dividers
            for (let i = 1; i < cols.length; i++) {
              doc.moveTo(cols[i].x, y).lineTo(cols[i].x, y + rowH).lineWidth(0.3).strokeColor(softBorder).stroke()
            }

            const ct = y + 5.5
            for (const c of cols) {
              if (c.key === 'sr') {
                doc.fillColor(muted).font('Helvetica-Bold').fontSize(7)
                  .text(String(globalSr), c.x + 3, ct, { width: c.w - 6, align: 'center' })

              } else if (c.key === 'date') {
                doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.2)
                  .text(fmtDate(e.createdAt), c.x + 4, ct, { width: c.w - 8 })

              } else if (c.key === 'client') {
                doc.fillColor(ink).font('Helvetica-Bold').fontSize(7.2)
                  .text(e.clientName || '—', c.x + 4, ct, { width: c.w - 8, lineBreak: false, ellipsis: true })
                doc.fillColor(muted).font('Helvetica').fontSize(6.5)
                  .text(`${e.registrationId || '—'}  ·  ${e.clientMobile || ''}`, c.x + 4, ct + 9, { width: c.w - 8, lineBreak: false, ellipsis: true })

              } else if (c.key === 'plan') {
                doc.fillColor(slate).font('Helvetica-Bold').fontSize(7.2)
                  .text(e.planName || '—', c.x + 4, ct, { width: c.w - 8, lineBreak: false, ellipsis: true })
                if (e.isUpgrade) {
                  doc.fillColor(violet).font('Helvetica').fontSize(6.3)
                    .text(`↑ Upgrade  +${fmtRs(e.upgradeDiffAmount || 0)}`, c.x + 4, ct + 9, { width: c.w - 8, lineBreak: false })
                } else if (e.paymentMarkedAt) {
                  doc.fillColor(muted).font('Helvetica').fontSize(6.3)
                    .text(`Paid: ${fmtDateTime(e.paymentMarkedAt)}`, c.x + 4, ct + 9, { width: c.w - 8, lineBreak: false })
                }

              } else if (c.key === 'planAmt') {
                doc.fillColor(slate).font('Helvetica-Bold').fontSize(7.4)
                  .text(fmtRs(e.dealAmount || 0), c.x + 4, ct, { width: c.w - 8, align: 'right' })

              } else if (c.key === 'rcvAmt') {
                const rcv = e.paymentAmount && Number(e.paymentAmount) > 0
                  ? Number(e.paymentAmount)
                  : Number(e.dealAmount || 0)
                doc.fillColor(emerald).font('Helvetica-Bold').fontSize(7.6)
                  .text(fmtRs(rcv), c.x + 4, ct, { width: c.w - 8, align: 'right' })
                if (e.gstApplied && e.gstAmountPaise > 0) {
                  doc.fillColor('#B45309').font('Helvetica').fontSize(6)
                    .text(`+${fmtRs(e.gstAmountPaise)} GST`, c.x + 4, ct + 9, { width: c.w - 8, align: 'right' })
                }

              } else if (c.key === 'type') {
                if (e.isUpgrade) {
                  doc.roundedRect(c.x + 4, ct - 1, c.w - 8, 13, 3).fillAndStroke(violetBg, '#C4B5FD')
                  doc.fillColor(violet).font('Helvetica-Bold').fontSize(6.8)
                    .text('UPGRADE', c.x + 4, ct + 2, { width: c.w - 8, align: 'center' })
                } else {
                  doc.roundedRect(c.x + 4, ct - 1, c.w - 8, 13, 3).fillAndStroke(emeraldBg, emeraldBdr)
                  doc.fillColor(emerald).font('Helvetica-Bold').fontSize(6.8)
                    .text('NEW', c.x + 4, ct + 2, { width: c.w - 8, align: 'center' })
                }

              } else if (c.key === 'empref') {
                if (e.assignedEmployeeName) {
                  doc.fillColor(ink).font('Helvetica-Bold').fontSize(7)
                    .text(e.assignedEmployeeName, c.x + 4, ct, { width: c.w - 8, lineBreak: false, ellipsis: true })
                  doc.fillColor(muted).font('Helvetica').fontSize(6.3)
                    .text(e.assignedEmployeeCode || '', c.x + 4, ct + 9, { width: c.w - 8, lineBreak: false })
                } else if (e.hasReferral) {
                  doc.fillColor('#B45309').font('Helvetica-Bold').fontSize(7)
                    .text('Referral Client', c.x + 4, ct, { width: c.w - 8, lineBreak: false })
                } else {
                  doc.fillColor(muted).font('Helvetica').fontSize(7)
                    .text('Direct / Admin', c.x + 4, ct, { width: c.w - 8, lineBreak: false })
                }

              } else if (c.key === 'utr') {
                doc.fillColor(e.transactionId ? '#1D4ED8' : muted).font('Helvetica').fontSize(7)
                  .text(e.transactionId || '—', c.x + 4, ct, { width: c.w - 8, lineGap: 1 })
              }
            }

            y += rowH
          }

          // ── Month sub-total row ────────────────────────────────────────────
          if (y + 18 > pageH - 48) {
            doc.addPage({ size: [pageW, pageH], margin: 0 })
            y = drawHeader(false)
          }
          const stH = 15
          doc.rect(px, y, iw, stH).fillAndStroke('#F0FDF4', '#BBF7D0')
          doc.fillColor(emerald).font('Helvetica-Bold').fontSize(7)
            .text(
              `${group.monthLabel} Subtotal  ·  ${group.rows.length} plans  ·  Plan Total: ${fmtRs(monthPlanTotal)}  ·  Received Total: ${fmtRs(monthReceivedTotal)}`,
              px + 8, y + 4, { width: iw - 16, align: 'right' }
            )
          y += stH
        }
      }

      // ── Grand Total Bar ─────────────────────────────────────────────────────
      if (y + 56 > pageH - 36) {
        doc.addPage({ size: [pageW, pageH], margin: 0 })
        doc.rect(0, 0, pageW, pageH).fill('#FFFFFF')
        y = 36
      }

      const gtH = 26
      doc.rect(px, y, iw, gtH).fillAndStroke(headTint, border)
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(8.5)
        .text('GRAND TOTAL RECEIVED', px + 12, y + 9, { width: 260 })
      doc.fillColor(slate).font('Helvetica-Bold').fontSize(8)
        .text(`Plan Amount: ${fmtRs(grandTotalPlanPaise)}`, px + 300, y + 9, { width: 200 })
      doc.fillColor(emerald).font('Helvetica-Bold').fontSize(10)
        .text(fmtRs(grandTotalReceivedPaise), px + iw - 180, y + 8, { width: 170, align: 'right' })
      y += gtH + 8

      // Signatory
      const sigW = 160
      const sigX = px + iw - sigW
      if (fs.existsSync(signPath)) {
        try { doc.image(signPath, sigX + (sigW - 90) / 2, y, { fit: [90, 32] }) } catch { /* ignore */ }
      }
      const sigLineY = y + 36
      doc.moveTo(sigX + 12, sigLineY).lineTo(sigX + sigW - 12, sigLineY).lineWidth(0.6).strokeColor(border).stroke()
      doc.fillColor(navy).font('Helvetica-Bold').fontSize(7.5)
        .text(`For ${COMPANY.short}`, sigX, sigLineY + 5, { width: sigW, align: 'center' })
      doc.fillColor(muted).font('Helvetica').fontSize(6.8)
        .text('Authorised Signatory', sigX, sigLineY + 14, { width: sigW, align: 'center' })

      // ── Page footers ────────────────────────────────────────────────────────
      const range = doc.bufferedPageRange()
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(range.start + i)
        doc.fillColor(muted).font('Helvetica').fontSize(6.8)
          .text(
            `Plan Received Ledger  •  ${COMPANY.website}  •  ${COMPANY.email}  •  Page ${i + 1} of ${range.count}`,
            px, pageH - 20, { width: iw, align: 'center' }
          )
      }

      doc.end()
    } catch (err) {
      reject(err)
    }
  })
}

module.exports = { buildPlanMonthlyReportPdf }

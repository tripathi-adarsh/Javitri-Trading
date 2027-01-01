'use strict'
const crypto = require('crypto')
const { Op } = require('sequelize')
const { Client, ClientPlanRequest, Invoice, Plan } = require('../models/index')
const { audit } = require('../utils/auditLogger')
const { toISTDateISO } = require('../utils/walletService')
const { calculateInvoiceAmounts, buildInvoicePdfBuffer } = require('../utils/invoicePdf')
const { isEmailConfigured, getEmailConfig, sendInvoiceEmail } = require('../utils/emailService')
const { generateInvoiceNumber, resolveInvoiceTaxClassification } = require('../utils/autoInvoice')
const { getGstSettings } = require('../utils/gstSettings')

function formatInvoice(inv) {
  return {
    id:                   inv.id,
    invoiceNumber:        inv.invoice_number,
    clientId:             inv.client_id,
    planRequestId:        inv.plan_request_id,
    invoiceType:          inv.invoice_type,
    taxMode:              inv.tax_mode,
    gstSupplyType:        inv.gst_supply_type,
    invoiceDate:          inv.invoice_date,
    clientName:           inv.client_name,
    clientEmail:          inv.client_email,
    clientMobile:         inv.client_mobile,
    clientAddress:        inv.client_address,
    clientState:          inv.client_state,
    clientGstin:          inv.client_gstin,
    clientRegistrationId: inv.client_registration_id,
    planName:             inv.plan_name,
    planRequestNumber:    inv.plan_request_number,
    sacCode:              inv.sac_code,
    description:          inv.description,
    paymentMode:          inv.payment_mode,
    transactionId:        inv.transaction_id,
    baseAmountPaise:      Number(inv.base_amount_paise || 0),
    cgstPaise:            Number(inv.cgst_paise || 0),
    sgstPaise:            Number(inv.sgst_paise || 0),
    igstPaise:            Number(inv.igst_paise || 0),
    totalAmountPaise:     Number(inv.total_amount_paise || 0),
    notes:                inv.notes,
    lastEmailedTo:        inv.last_emailed_to,
    lastEmailedAt:        inv.last_emailed_at,
    emailCount:           Number(inv.email_count || 0),
    createdAt:            inv.created_at,
  }
}

// ── Admin: Get client investment payments & email config status (success only) ─
exports.getInvoiceSources = async (req, res, next) => {
  try {
    const [planRequests, existingInvoices, plansList, gstSettings] = await Promise.all([
      ClientPlanRequest.findAll({
        where: { payment_status: 'success' },
        include: [
          {
            model: Client,
            as: 'client',
            attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'address_line', 'city', 'state', 'postal_code'],
          },
        ],
        order: [['payment_marked_at', 'DESC'], ['created_at', 'DESC']],
        limit: 300,
      }),
      Invoice.findAll({
        attributes: [
          'plan_request_id', 'invoice_number', 'invoice_type', 'tax_mode',
          'base_amount_paise', 'cgst_paise', 'sgst_paise', 'igst_paise', 'total_amount_paise', 'email_count',
        ],
        order: [['created_at', 'DESC']],
      }),
      Plan.findAll({
        attributes: ['slug', 'deal_amount_paise', 'price_paise'],
      }),
      getGstSettings(),
    ])

    const planBySlug = new Map(plansList.map(p => [p.slug, p]))

    const invoiceByPlanReqId = new Map()
    for (const inv of existingInvoices) {
      if (inv.plan_request_id && !invoiceByPlanReqId.has(inv.plan_request_id)) {
        invoiceByPlanReqId.set(inv.plan_request_id, inv)
      }
    }

    const sorted = [...planRequests].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

    const cfg = getEmailConfig()

    res.json({
      success: true,
      data: {
        emailConfigured: isEmailConfigured(),
        senderEmail: cfg.fromEmail,
        gstSettings,
        payments: sorted.map(pr => {
          const c = pr.client
          const addrParts = [c?.address_line, c?.city, c?.state, c?.postal_code].filter(Boolean)
          const planFallback = pr.plan_slug ? planBySlug.get(pr.plan_slug) : null
          const fallbackBasePaise = planFallback ? Number(planFallback.deal_amount_paise || planFallback.price_paise || 0) : 0
          const basePaise = Number(pr.upgrade_difference_amount || pr.deal_amount || fallbackBasePaise || 0)
          const paidPaise = Number(pr.payment_amount || pr.payable_amount_paise || basePaise || 0)
          const existingInv = invoiceByPlanReqId.get(pr.id) || null
          const classification = resolveInvoiceTaxClassification({
            basePaise,
            explicitPaidPaise: pr.payment_amount ? Number(pr.payment_amount) : null,
            storedPaidPaise: pr.payment_amount,
            taxType: pr.tax_type,
            gstApplied: pr.gst_applied,
            gstRatePercent: pr.gst_rate_percent,
            payablePaise: pr.payable_amount_paise,
            existingInvoiceType: existingInv?.invoice_type || null,
            gstSettings,
          })
          const effectiveSuggestedType = classification.invoiceType
          const useExistingInv = Boolean(existingInv && existingInv.invoice_type === effectiveSuggestedType)
          const existingTaxPaise = useExistingInv
            ? Number(existingInv.cgst_paise || 0) + Number(existingInv.sgst_paise || 0) + Number(existingInv.igst_paise || 0)
            : 0
          const existingBasePaise = useExistingInv ? Number(existingInv.base_amount_paise || 0) : 0
          const existingRatePct = useExistingInv && existingInv.invoice_type === 'gst' && existingBasePaise > 0 && existingTaxPaise > 0
            ? Math.round((existingTaxPaise * 1000) / existingBasePaise) / 10
            : classification.gstRatePercent
          const existingSuggestedAmtINR = useExistingInv
            ? ((existingInv.tax_mode === 'inclusive' ? Number(existingInv.total_amount_paise || 0) : existingBasePaise) / 100)
            : classification.amountINR
          return {
            planRequestId: pr.id,
            requestNumber: pr.request_number,
            planName: pr.plan_name,
            planSlug: pr.plan_slug,
            paymentStatus: pr.payment_status,
            alreadyEmailed: Number(existingInv?.email_count || 0) > 0,
            hasInvoice: Boolean(existingInv),
            existingInvoiceNumber: existingInv?.invoice_number || null,
            existingInvoiceType: existingInv?.invoice_type || null,
            taxType: effectiveSuggestedType,
            suggestedInvoiceType: effectiveSuggestedType,
            suggestedTaxMode: useExistingInv ? existingInv.tax_mode : classification.taxMode,
            suggestedAmountINR: existingSuggestedAmtINR,
            suggestedGstRatePercent: existingRatePct || 0,
            baseAmountINR: basePaise / 100,
            amountPaise: paidPaise,
            amountINR: paidPaise / 100,
            transactionId: pr.transaction_id || '',
            paymentDate: pr.payment_marked_at
              ? toISTDateISO(new Date(pr.payment_marked_at))
              : toISTDateISO(new Date(pr.created_at)),
            clientId: c?.id || pr.client_id,
            registrationId: c?.registration_id || '',
            clientName: c?.full_name || 'Client',
            clientEmail: c?.email || '',
            clientMobile: c?.mobile || '',
            clientAddress: addrParts.join(', '),
            clientState: c?.state || '',
          }
        }),
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: List generated invoices ───────────────────────────────────────────
exports.listInvoices = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const pageSize = Math.min(50, Math.max(1, parseInt(req.query.pageSize, 10) || 20))
    const offset = (page - 1) * pageSize
    const search = req.query.search?.trim()

    const where = {}
    if (search) {
      where[Op.or] = [
        { invoice_number: { [Op.like]: `%${search}%` } },
        { client_name: { [Op.like]: `%${search}%` } },
        { client_email: { [Op.like]: `%${search}%` } },
        { transaction_id: { [Op.like]: `%${search}%` } },
        { plan_name: { [Op.like]: `%${search}%` } },
      ]
    }

    const { count, rows } = await Invoice.findAndCountAll({
      where,
      limit: pageSize,
      offset,
      order: [['created_at', 'DESC']],
    })

    res.json({
      success: true,
      data: {
        invoices: rows.map(formatInvoice),
        pagination: { page, pageSize, total: count, pages: Math.ceil(count / pageSize) },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: Create & persist GST or Non-GST invoice ───────────────────────────
exports.createInvoice = async (req, res, next) => {
  try {
    const {
      clientId = null,
      planRequestId = null,
      invoiceType = 'non_gst',
      taxMode = 'exclusive',
      gstSupplyType = 'intra_state',
      invoiceDate,
      clientName,
      clientEmail,
      clientMobile,
      clientAddress,
      clientState,
      clientGstin,
      clientRegistrationId,
      planName,
      planRequestNumber,
      sacCode = '997159',
      description,
      paymentMode = 'Bank Transfer',
      transactionId,
      amountINR,
      notes,
    } = req.body

    let amounts
    let resolvedInvoiceType = invoiceType
    try {
      const gstSettings = await getGstSettings()
      let linkedClassification = null
      if (planRequestId) {
        const linkedReq = await ClientPlanRequest.findByPk(planRequestId)
        if (linkedReq) {
          let basePaise = Number(linkedReq.upgrade_difference_amount || linkedReq.deal_amount || 0)
          if (!basePaise && linkedReq.plan_slug) {
            const pRow = await Plan.findOne({ where: { slug: linkedReq.plan_slug }, attributes: ['deal_amount_paise', 'price_paise'] })
            if (pRow) basePaise = Number(pRow.deal_amount_paise || pRow.price_paise || 0)
          }
          linkedClassification = resolveInvoiceTaxClassification({
            basePaise,
            explicitPaidPaise: linkedReq.payment_amount ? Number(linkedReq.payment_amount) : null,
            storedPaidPaise: linkedReq.payment_amount,
            taxType: linkedReq.tax_type,
            gstApplied: linkedReq.gst_applied,
            gstRatePercent: linkedReq.gst_rate_percent,
            payablePaise: linkedReq.payable_amount_paise,
            gstSettings,
          })
          resolvedInvoiceType = linkedClassification.invoiceType
        }
      }
      const requestedRate = req.body.gstRatePercent !== undefined && req.body.gstRatePercent !== null
        ? Number(req.body.gstRatePercent)
        : null
      const resolvedRate = (linkedClassification?.gstRatePercent > 0)
        ? linkedClassification.gstRatePercent
        : ((requestedRate && Number.isFinite(requestedRate) && requestedRate > 0)
            ? requestedRate
            : (gstSettings.gstRatePercent || 18))
      amounts = calculateInvoiceAmounts({
        amountINR,
        invoiceType: resolvedInvoiceType,
        taxMode,
        gstSupplyType,
        gstRatePercent: resolvedRate,
      })
    } catch (calcErr) {
      return res.status(422).json({ success: false, message: calcErr.message })
    }

    const invoiceNumber = await generateInvoiceNumber(resolvedInvoiceType)

    const created = await Invoice.create({
      invoice_number:         invoiceNumber,
      client_id:              clientId || null,
      plan_request_id:        planRequestId || null,
      invoice_type:           resolvedInvoiceType,
      tax_mode:               taxMode,
      gst_supply_type:        gstSupplyType,
      invoice_date:           invoiceDate || toISTDateISO(),
      client_name:            clientName.trim(),
      client_email:           clientEmail?.trim() || null,
      client_mobile:          clientMobile?.trim() || null,
      client_address:         clientAddress?.trim() || null,
      client_state:           clientState?.trim() || null,
      client_gstin:           clientGstin?.trim().toUpperCase() || null,
      client_registration_id: clientRegistrationId?.trim() || null,
      plan_name:              planName.trim(),
      plan_request_number:    planRequestNumber?.trim() || null,
      sac_code:               sacCode?.trim() || '997159',
      description:            description?.trim() || null,
      payment_mode:           paymentMode.trim(),
      transaction_id:         transactionId?.trim() || null,
      base_amount_paise:      amounts.baseAmountPaise,
      cgst_paise:             amounts.cgstPaise,
      sgst_paise:             amounts.sgstPaise,
      igst_paise:             amounts.igstPaise,
      total_amount_paise:     amounts.totalAmountPaise,
      notes:                  notes?.trim() || null,
      created_by_user_id:     req.userId,
    })

    await audit({
      actorUserId: req.userId,
      action:      'INVOICE_CREATED',
      entityType:  'invoice',
      entityId:    created.id,
      metadata:    {
        invoiceNumber,
        invoiceType: resolvedInvoiceType,
        totalAmountPaise: amounts.totalAmountPaise,
        clientId,
        planRequestId,
      },
      req,
    })

    res.status(201).json({
      success: true,
      message: `${resolvedInvoiceType === 'gst' ? 'GST Tax Invoice' : 'Invoice'} ${invoiceNumber} created successfully.`,
      data: { invoice: formatInvoice(created) },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: Download Invoice PDF ──────────────────────────────────────────────
exports.downloadInvoicePdf = async (req, res, next) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id)
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' })
    }

    const pdfBuffer = await buildInvoicePdfBuffer(invoice)
    const filename = `Invoice-${invoice.invoice_number}.pdf`

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.setHeader('Content-Length', pdfBuffer.length)
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private')
    res.send(pdfBuffer)
  } catch (err) {
    next(err)
  }
}

// ── Admin: Delete Invoice ────────────────────────────────────────────────────
exports.deleteInvoice = async (req, res, next) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id)
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found.' })
    }

    const { invoiceNumber } = invoice
    await invoice.destroy()

    await audit({
      actorUserId: req.userId,
      action:      'INVOICE_DELETED',
      entityType:  'invoice',
      entityId:    req.params.id,
      metadata:    { invoiceNumber },
      req,
    })

    res.json({ success: true, message: `Invoice ${invoiceNumber} deleted successfully.` })
  } catch (err) {
    next(err)
  }
}

// ── Admin: Send Invoice PDF to Client Email via info@javitritrading.com ─────
exports.sendInvoiceByEmail = async (req, res, next) => {
  try {
    const invoice = await Invoice.findByPk(req.params.id)
    if (!invoice) {
      return res.status(404).json({ success: false, message: 'Invoice not found' })
    }
    if (Number(invoice.email_count || 0) >= 1) {
      return res.status(409).json({
        success: false,
        message: 'This invoice has already been emailed to the client.',
      })
    }

    const recipientEmail = (req.body?.recipientEmail || invoice.client_email || '').trim().toLowerCase()
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return res.status(422).json({
        success: false,
        message: 'A valid client email address is required to send the invoice.',
      })
    }

    const pdfBuffer = await buildInvoicePdfBuffer(invoice)
    const filename = `Invoice-${invoice.invoice_number}.pdf`

    const emailResult = await sendInvoiceEmail({
      to: recipientEmail,
      invoice,
      pdfBuffer,
      filename,
    })

    await invoice.update({
      client_email:    recipientEmail,
      last_emailed_to: recipientEmail,
      last_emailed_at: new Date(),
      email_count:     Number(invoice.email_count || 0) + 1,
    })

    await audit({
      actorUserId: req.userId,
      action:      'INVOICE_EMAILED',
      entityType:  'invoice',
      entityId:    invoice.id,
      metadata:    {
        invoiceNumber: invoice.invoice_number,
        from: emailResult.from,
        to: recipientEmail,
        messageId: emailResult.messageId,
      },
      req,
    })

    res.json({
      success: true,
      message: `Invoice PDF sent to ${recipientEmail} from ${emailResult.from}.`,
      data: {
        invoice: formatInvoice(invoice),
        emailResult,
      },
    })
  } catch (err) {
    next(err)
  }
}

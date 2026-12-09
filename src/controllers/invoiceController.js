'use strict'
const crypto = require('crypto')
const { Op } = require('sequelize')
const { Client, ClientPlanRequest, Invoice } = require('../models/index')
const { audit } = require('../utils/auditLogger')
const { toISTDateISO } = require('../utils/walletService')
const { calculateInvoiceAmounts, buildInvoicePdfBuffer } = require('../utils/invoicePdf')
const { isEmailConfigured, getEmailConfig, sendInvoiceEmail } = require('../utils/emailService')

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

async function generateInvoiceNumber(invoiceType) {
  const ymd = toISTDateISO().replace(/-/g, '')
  const prefix = invoiceType === 'gst' ? 'JVT-TAX' : 'JVT-INV'
  for (let i = 0; i < 10; i++) {
    const rand = crypto.randomBytes(2).toString('hex').toUpperCase()
    const candidate = `${prefix}-${ymd}-${rand}`
    const exists = await Invoice.findOne({ where: { invoice_number: candidate } })
    if (!exists) return candidate
  }
  return `${prefix}-${ymd}-${Date.now().toString(36).toUpperCase().slice(-4)}`
}

// ── Admin: Get client investment payments & email config status (success only) ─
exports.getInvoiceSources = async (req, res, next) => {
  try {
    const [planRequests, existingInvoices] = await Promise.all([
      ClientPlanRequest.findAll({
        where: { payment_status: 'success' },
        include: [
          {
            model: Client,
            as: 'client',
            attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'address_line', 'city', 'state', 'postal_code'],
          },
        ],
        order: [['created_at', 'DESC']],
        limit: 100,
      }),
      Invoice.findAll({
        where: { email_count: { [Op.gt]: 0 } },
        attributes: ['plan_request_id', 'email_count'],
      }),
    ])

    const emailedPlanReqIds = new Set(
      existingInvoices.map(inv => inv.plan_request_id).filter(Boolean)
    )

    const sorted = [...planRequests].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))

    const cfg = getEmailConfig()

    res.json({
      success: true,
      data: {
        emailConfigured: isEmailConfigured(),
        senderEmail: cfg.fromEmail,
        payments: sorted.map(pr => {
          const c = pr.client
          const addrParts = [c?.address_line, c?.city, c?.state, c?.postal_code].filter(Boolean)
          const paidPaise = Number(pr.payment_amount || pr.deal_amount || 0)
          return {
            planRequestId: pr.id,
            requestNumber: pr.request_number,
            planName: pr.plan_name,
            planSlug: pr.plan_slug,
            paymentStatus: pr.payment_status,
            alreadyEmailed: emailedPlanReqIds.has(pr.id),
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
    try {
      amounts = calculateInvoiceAmounts({
        amountINR,
        invoiceType,
        taxMode,
        gstSupplyType,
      })
    } catch (calcErr) {
      return res.status(422).json({ success: false, message: calcErr.message })
    }

    const invoiceNumber = await generateInvoiceNumber(invoiceType)

    const created = await Invoice.create({
      invoice_number:         invoiceNumber,
      client_id:              clientId || null,
      plan_request_id:        planRequestId || null,
      invoice_type:           invoiceType,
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
        invoiceType,
        totalAmountPaise: amounts.totalAmountPaise,
        clientId,
        planRequestId,
      },
      req,
    })

    res.status(201).json({
      success: true,
      message: `${invoiceType === 'gst' ? 'GST Tax Invoice' : 'Invoice'} ${invoiceNumber} created successfully.`,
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

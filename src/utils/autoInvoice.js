'use strict'
const crypto = require('crypto')
const { Client, Invoice, Plan } = require('../models/index')
const { toISTDateISO } = require('./walletService')
const { getGstSettings } = require('./gstSettings')
const { calculateInvoiceAmounts } = require('./invoicePdf')
const { audit } = require('./auditLogger')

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

/**
 * Determines whether GST was charged on a plan payment and returns
 * invoiceType ('gst' | 'non_gst'), taxMode, amountINR, and gstRatePercent.
 * Confirmed payments use their saved taxType / paid amount and never mutate from global GST toggles.
 */
function resolveInvoiceTaxClassification({
  basePaise,
  explicitPaidPaise,
  storedPaidPaise,
  taxType = null,
  gstApplied = null,
  gstRatePercent = null,
  payablePaise = null,
  existingInvoiceType = null,
  gstSettings,
}) {
  const base = Number(basePaise || 0)
  const hasExplicitPaid = explicitPaidPaise !== undefined && explicitPaidPaise !== null && Number(explicitPaidPaise) > 0
  const hasStoredPaid = storedPaidPaise !== undefined && storedPaidPaise !== null && Number(storedPaidPaise) > 0
  const payable = Number(payablePaise || 0)
  const paid = hasExplicitPaid
    ? Number(explicitPaidPaise)
    : (hasStoredPaid ? Number(storedPaidPaise) : (payable > 0 ? payable : base))

  const configuredRatePct = Number(gstRatePercent || 0) > 0
    ? Number(gstRatePercent)
    : (gstSettings?.gstRatePercent > 0 ? Number(gstSettings.gstRatePercent) : 18)
  const paidExceedsBase = base > 0 && paid > base + 100

  let finalType = null
  if (paidExceedsBase) {
    finalType = 'gst'
  } else if (taxType === 'gst' || taxType === 'non_gst') {
    finalType = taxType
  } else if (existingInvoiceType === 'gst' || existingInvoiceType === 'non_gst') {
    finalType = existingInvoiceType
  } else if (gstApplied === true) {
    finalType = 'gst'
  } else if (gstApplied === false || (hasExplicitPaid && base > 0 && paid <= base + 100) || (hasStoredPaid && base > 0 && paid <= base + 100)) {
    finalType = 'non_gst'
  } else {
    finalType = (gstSettings?.isGstApplicable && Number(gstSettings?.effectiveGstPercent || 0) > 0) ? 'gst' : 'non_gst'
  }

  if (finalType === 'non_gst') {
    return {
      invoiceType: 'non_gst',
      taxMode: 'exclusive',
      amountINR: (paid || base) / 100,
      gstRatePercent: 0,
    }
  }

  if (base > 0 && paidExceedsBase) {
    const expectedTotal = Math.round(base * (1 + configuredRatePct / 100))
    const matchesExclusiveBase = Math.abs(paid - expectedTotal) <= 200
    return {
      invoiceType: 'gst',
      taxMode: matchesExclusiveBase ? 'exclusive' : 'inclusive',
      amountINR: (matchesExclusiveBase ? base : paid) / 100,
      gstRatePercent: configuredRatePct,
    }
  }

  if ((hasExplicitPaid || hasStoredPaid) && paid > 0 && (base <= 0 || paid <= base + 100)) {
    return {
      invoiceType: 'gst',
      taxMode: 'inclusive',
      amountINR: paid / 100,
      gstRatePercent: configuredRatePct,
    }
  }

  return {
    invoiceType: 'gst',
    taxMode: base > 0 ? 'exclusive' : 'inclusive',
    amountINR: (base || paid) / 100,
    gstRatePercent: configuredRatePct,
  }
}

/**
 * Idempotently creates a GST or Non-GST invoice when a plan request payment is confirmed.
 * - If GST was taken -> creates GST Tax Invoice (JVT-TAX-...)
 * - If GST was NOT taken -> creates Non-GST Invoice (JVT-INV-...)
 */
async function createAutoInvoiceForPlanRequest({
  planRequest,
  client = null,
  explicitPaidPaise = null,
  actorUserId = null,
  now = new Date(),
  req = null,
}) {
  if (!planRequest?.id) return { created: false, invoice: null }

  const existing = await Invoice.findOne({ where: { plan_request_id: planRequest.id } })
  if (existing) {
    const savedTaxType = planRequest.tax_type === 'gst' || planRequest.tax_type === 'non_gst'
      ? planRequest.tax_type
      : null
    if (!savedTaxType || existing.invoice_type === savedTaxType || Number(existing.email_count || 0) > 0) {
      return { created: false, invoice: existing }
    }
  }

  const clientRow = client || await Client.findByPk(planRequest.client_id)
  if (!clientRow) return { created: false, invoice: null }

  const gstSettings = await getGstSettings({ now })
  let basePaise = Number(planRequest.upgrade_difference_amount || planRequest.deal_amount || 0)
  if (!basePaise && planRequest.plan_slug) {
    const planRow = await Plan.findOne({
      where: { slug: planRequest.plan_slug },
      attributes: ['deal_amount_paise', 'price_paise'],
    })
    if (planRow) {
      basePaise = Number(planRow.deal_amount_paise || planRow.price_paise || 0)
    }
  }
  const classification = resolveInvoiceTaxClassification({
    basePaise,
    explicitPaidPaise,
    storedPaidPaise: planRequest.payment_amount,
    taxType: planRequest.tax_type,
    gstApplied: planRequest.gst_applied,
    gstRatePercent: planRequest.gst_rate_percent,
    payablePaise: planRequest.payable_amount_paise,
    gstSettings,
  })

  if (!classification.amountINR || classification.amountINR <= 0) {
    return { created: false, invoice: null }
  }

  const isOutOfUP = clientRow.state && !/uttar\s*pradesh|^up$/i.test(String(clientRow.state).trim())
  const gstSupplyType = isOutOfUP ? 'inter_state' : 'intra_state'

  const amounts = calculateInvoiceAmounts({
    amountINR: classification.amountINR,
    invoiceType: classification.invoiceType,
    taxMode: classification.taxMode,
    gstSupplyType,
    gstRatePercent: classification.gstRatePercent || 18,
  })

  const invoiceNumber = await generateInvoiceNumber(classification.invoiceType)
  const addrParts = [clientRow.address_line, clientRow.city, clientRow.state, clientRow.postal_code].filter(Boolean)
  const invoiceDate = planRequest.payment_marked_at
    ? toISTDateISO(new Date(planRequest.payment_marked_at))
    : toISTDateISO(now)

  const payload = {
    invoice_number:         invoiceNumber,
    client_id:              clientRow.id,
    plan_request_id:        planRequest.id,
    invoice_type:           classification.invoiceType,
    tax_mode:               classification.taxMode,
    gst_supply_type:        gstSupplyType,
    invoice_date:           invoiceDate,
    client_name:            clientRow.full_name || 'Client',
    client_email:           clientRow.email || null,
    client_mobile:          clientRow.mobile || null,
    client_address:         addrParts.join(', ') || null,
    client_state:           clientRow.state || null,
    client_gstin:           null,
    client_registration_id: clientRow.registration_id || null,
    plan_name:              planRequest.plan_name || 'Investment Plan',
    plan_request_number:    planRequest.request_number || null,
    sac_code:               '997159',
    description:            planRequest.upgraded_from_request_id
      ? `Plan Upgrade Subscription (${planRequest.plan_name})`
      : 'Investment Plan Subscription & Portfolio Advisory Service',
    payment_mode:           'Bank Transfer',
    transaction_id:         planRequest.transaction_id || null,
    base_amount_paise:      amounts.baseAmountPaise,
    cgst_paise:             amounts.cgstPaise,
    sgst_paise:             amounts.sgstPaise,
    igst_paise:             amounts.igstPaise,
    total_amount_paise:     amounts.totalAmountPaise,
    notes:                  classification.invoiceType === 'gst'
      ? `Auto-generated GST Tax Invoice (${classification.gstRatePercent}% GST)`
      : 'Auto-generated Non-GST Investment Receipt (No GST charged)',
    created_by_user_id:     actorUserId || null,
  }

  if (existing) {
    await existing.update(payload)
    await audit({
      actorUserId: actorUserId || null,
      action:      'INVOICE_AUTO_SYNCED',
      entityType:  'invoice',
      entityId:    existing.id,
      metadata:    {
        invoiceNumber,
        invoiceType: classification.invoiceType,
        totalAmountPaise: amounts.totalAmountPaise,
        planRequestId: planRequest.id,
      },
      req,
    })
    return { created: false, updated: true, invoice: existing }
  }

  const created = await Invoice.create(payload)

  await audit({
    actorUserId: actorUserId || null,
    action:      'INVOICE_AUTO_CREATED',
    entityType:  'invoice',
    entityId:    created.id,
    metadata:    {
      invoiceNumber,
      invoiceType: classification.invoiceType,
      totalAmountPaise: amounts.totalAmountPaise,
      planRequestId: planRequest.id,
    },
    req,
  })

  return { created: true, invoice: created }
}

module.exports = {
  generateInvoiceNumber,
  resolveInvoiceTaxClassification,
  createAutoInvoiceForPlanRequest,
}

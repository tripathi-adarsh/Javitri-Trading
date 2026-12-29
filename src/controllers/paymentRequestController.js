'use strict'
const crypto = require('crypto')
const { Op } = require('sequelize')
const {
  sequelize,
  Client,
  ClientKYC,
  ClientBankAccount,
  ClientPlanRequest,
  ClientReferral,
  DailyPayout,
  PaymentRequest,
  WalletTransaction,
  Invoice,
  Employee,
  User,
} = require('../models/index')
const { audit } = require('../utils/auditLogger')
const { resolveFullPan, resolveFullAccountNumber } = require('../utils/encryption')
const { ensureClientReferralCode, getPlanReferralRewards } = require('../utils/referralService')
const { getHolidaysMap, getClientMarketClosureNotice } = require('../utils/marketHolidays')
const { getGstSettings } = require('../utils/gstSettings')
const {
  toISTDateISO,
  getPlanWindow,
  buildPlanWindowContext,
  syncDailyWalletPayouts,
  getReservedAmountsByClientIds,
  getWalletTotalsByClientIds,
  getNextWalletScheduleInfo,
  resolvePlanForPaymentRequest,
} = require('../utils/walletService')

function todayISO() {
  return toISTDateISO(new Date())
}

function getISTMinutesOfDay(date = new Date()) {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000)
  return ist.getUTCHours() * 60 + ist.getUTCMinutes()
}

function getPayoutRequestWindowStatusIST(date = new Date()) {
  const mins = getISTMinutesOfDay(date)
  const beforeOpen = mins < 9 * 60
  const afterCutoff = mins > 18 * 60 // Strictly after 6:00 PM IST
  const open = !beforeOpen && !afterCutoff
  return { open, beforeOpen, afterCutoff }
}

function generatePaymentRequestNumber() {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase()
  return `PAYREQ-${ymd}-${rand}`
}

function normalizeMessages(val) {
  if (Array.isArray(val)) return [...val]
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val)
      return Array.isArray(parsed) ? [...parsed] : []
    } catch {
      return []
    }
  }
  return []
}

async function findClientForUser(user) {
  const email = user.email?.toLowerCase().trim()
  const phone = user.phone?.trim()
  const conditions = []
  if (email) conditions.push({ email })
  if (phone) conditions.push({ mobile: phone })
  if (!conditions.length) return null

  return Client.findOne({
    where: { [Op.or]: conditions },
    include: [
      { model: ClientKYC, as: 'kyc', attributes: ['verification_status', 'verified_at', 'pan_number', 'pan_masked', 'encrypted_pan', 'nominee_name', 'nominee_relation', 'nominee_mobile', 'rejection_reason'] },
      { model: ClientBankAccount, as: 'bankAccounts', attributes: ['id', 'account_holder_name', 'bank_name', 'account_number', 'account_number_masked', 'encrypted_account_number', 'ifsc_code', 'verification_status', 'is_primary'] },
      {
        model: Employee,
        as: 'originatingEmployee',
        attributes: ['id', 'employee_code'],
        include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name', 'phone', 'email'] }],
      },
    ],
  })
}

// ── Client: Get own profile, wallet, plans, payouts, and payment requests ────
exports.getMyProfile = async (req, res, next) => {
  try {
    let client = await findClientForUser(req.user)
    if (!client) {
      return res.status(404).json({
        success: false,
        message: 'No client profile is linked to this account yet. Please submit a plan registration first.',
      })
    }

    // Ensure any due 9:00 AM IST daily payouts are credited before reading balance
    await syncDailyWalletPayouts({ clientId: client.id })
    client = await findClientForUser(req.user)
    const referralCode = await ensureClientReferralCode(client)

    const [planRequests, paymentRequests, walletTransactions, allDailyCredits, referralsMade, allPlanRewards, holidaysMap, clientInvoices] = await Promise.all([
      ClientPlanRequest.findAll({
        where: { client_id: client.id },
        include: [
          { model: DailyPayout, as: 'dailyPayouts' },
          {
            model: Employee,
            as: 'assignedEmployee',
            attributes: ['id', 'employee_code'],
            include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name', 'phone'] }],
          },
          {
            model: ClientPlanRequest,
            as: 'upgradedFrom',
            attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'deal_amount', 'daily_amount'],
          },
          {
            model: ClientPlanRequest,
            as: 'upgradedTo',
            attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'deal_amount', 'daily_amount', 'status', 'payment_status', 'upgraded_at'],
          },
        ],
        order: [['created_at', 'DESC']],
      }),
      PaymentRequest.findAll({
        where: { client_id: client.id },
        include: [
          { model: ClientPlanRequest, as: 'planRequest', attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'daily_amount'] },
        ],
        order: [['created_at', 'DESC']],
      }),
      WalletTransaction.findAll({
        where: { client_id: client.id },
        include: [
          { model: ClientPlanRequest, as: 'planRequest', attributes: ['id', 'request_number', 'plan_name'] },
          { model: PaymentRequest, as: 'paymentRequest', attributes: ['id', 'request_number'] },
        ],
        order: [['created_at', 'DESC']],
        limit: 100,
      }),
      WalletTransaction.findAll({
        where: { client_id: client.id, source: 'daily_payout', transaction_type: 'credit' },
        attributes: ['plan_request_id', 'credit_date', 'source', 'transaction_type'],
      }),
      ClientReferral.findAll({
        where: { referrer_client_id: client.id },
        include: [
          {
            model: Client,
            as: 'referredClient',
            attributes: ['id', 'full_name', 'registration_id', 'status', 'created_at'],
            include: [{ model: ClientKYC, as: 'kyc', attributes: ['verification_status'] }],
          },
          {
            model: ClientPlanRequest,
            as: 'planRequest',
            attributes: ['id', 'request_number', 'plan_name', 'payment_status'],
          },
        ],
        order: [['created_at', 'DESC']],
      }),
      getPlanReferralRewards({ activeOnly: true }),
      getHolidaysMap(),
      Invoice.findAll({
        where: { client_id: client.id },
        attributes: ['plan_request_id', 'invoice_type', 'invoice_number'],
        order: [['created_at', 'DESC']],
      }),
    ])

    const invoiceTypeByPlanId = new Map()
    for (const inv of clientInvoices) {
      if (inv.plan_request_id && !invoiceTypeByPlanId.has(inv.plan_request_id)) {
        invoiceTypeByPlanId.set(inv.plan_request_id, inv.invoice_type)
      }
    }

    const windowCtx = {
      ...buildPlanWindowContext(planRequests, allDailyCredits),
      kyc: client.kyc,
      holidaysMap,
    }

    let totalDealAmountPaise = 0
    let totalPlanPaidPaise = 0
    let totalPayoutReceivedPaise = 0
    let activePlans = 0

    const formattedPlans = planRequests.map(pr => {
      const deal = Number(pr.deal_amount || 0)
      const daily = Number(pr.daily_amount || 0)
      const payouts = (pr.dailyPayouts || []).sort((a, b) => String(b.payout_date).localeCompare(String(a.payout_date)))
      const planPayoutSum = payouts.reduce((acc, p) => acc + Number(p.amount || 0), 0)
      const isActivePlan = pr.status === 'active' && pr.payment_status === 'success' && !pr.upgraded_to_request_id

      totalPayoutReceivedPaise += planPayoutSum

      if (pr.payment_status === 'success') {
        totalPlanPaidPaise += Number(pr.payment_amount || pr.deal_amount || 0)
      }
      if (isActivePlan) {
        activePlans += 1
        totalDealAmountPaise += deal
      }

      const windowInfo = pr.payment_status === 'success' ? getPlanWindow(pr, windowCtx) : null
      const baseForTax = Number(pr.upgrade_difference_amount || pr.deal_amount || 0)
      const paidForTax = Number(pr.payment_amount || 0)
      const invType = invoiceTypeByPlanId.get(pr.id) || null
      let resolvedTaxType = (pr.tax_type === 'gst' || pr.tax_type === 'non_gst') ? pr.tax_type : null
      if (!resolvedTaxType) {
        if (baseForTax > 0 && paidForTax > baseForTax + 100) {
          resolvedTaxType = 'gst'
        } else if (invType === 'gst' || invType === 'non_gst') {
          resolvedTaxType = invType
        } else if (pr.gst_applied === true) {
          resolvedTaxType = 'gst'
        } else if (pr.gst_applied === false) {
          resolvedTaxType = 'non_gst'
        } else if (pr.payment_status === 'success') {
          resolvedTaxType = 'non_gst'
        }
      }
      const resolvedGstApplied = resolvedTaxType ? resolvedTaxType === 'gst' : null

      return {
        id: pr.id,
        requestNumber: pr.request_number,
        planSlug: pr.plan_slug,
        planName: pr.plan_name,
        dealAmountPaise: deal,
        dailyAmountPaise: daily,
        paymentStatus: pr.payment_status,
        paymentAmountPaise: paidForTax,
        gstApplied: resolvedGstApplied,
        gstRatePercent: pr.gst_rate_percent !== null && pr.gst_rate_percent !== undefined
          ? Number(pr.gst_rate_percent)
          : (resolvedTaxType === 'gst' ? 18 : (resolvedTaxType === 'non_gst' ? 0 : null)),
        gstAmountPaise: pr.gst_amount_paise !== null && pr.gst_amount_paise !== undefined ? Number(pr.gst_amount_paise) : null,
        payableAmountPaise: pr.payable_amount_paise !== null && pr.payable_amount_paise !== undefined ? Number(pr.payable_amount_paise) : null,
        taxType: resolvedTaxType,
        transactionId: pr.transaction_id,
        paymentMarkedAt: pr.payment_marked_at,
        payoutStartDate: windowInfo?.activationDateISO || null,
        payoutEndDate: windowInfo?.expiresDateISO || null,
        paymentNotes: pr.payment_notes,
        status: pr.status,
        upgradedFromRequestId: pr.upgraded_from_request_id || null,
        upgradedToRequestId: pr.upgraded_to_request_id || null,
        upgradedAt: pr.upgraded_at || null,
        walletEndDate: pr.wallet_end_date || null,
        upgradeDifferencePaise: pr.upgrade_difference_amount ? Number(pr.upgrade_difference_amount) : null,
        upgradedFrom: pr.upgradedFrom ? {
          id: pr.upgradedFrom.id,
          requestNumber: pr.upgradedFrom.request_number,
          planSlug: pr.upgradedFrom.plan_slug,
          planName: pr.upgradedFrom.plan_name,
          dealAmountPaise: Number(pr.upgradedFrom.deal_amount || 0),
          dailyAmountPaise: Number(pr.upgradedFrom.daily_amount || 0),
        } : null,
        upgradedTo: pr.upgradedTo ? {
          id: pr.upgradedTo.id,
          requestNumber: pr.upgradedTo.request_number,
          planSlug: pr.upgradedTo.plan_slug,
          planName: pr.upgradedTo.plan_name,
          dealAmountPaise: Number(pr.upgradedTo.deal_amount || 0),
          dailyAmountPaise: Number(pr.upgradedTo.daily_amount || 0),
          status: pr.upgradedTo.status,
          paymentStatus: pr.upgradedTo.payment_status,
        } : null,
        totalPayoutReceivedPaise: planPayoutSum,
        payoutCount: payouts.length,
        payouts: payouts.map(p => ({
          id: p.id,
          payoutDate: p.payout_date,
          amountPaise: Number(p.amount),
          paymentMethod: p.payment_method,
          transactionReference: p.transaction_reference,
          notes: p.notes,
        })),
        assignedManager: pr.assignedEmployee?.user
          ? `${pr.assignedEmployee.user.first_name} ${pr.assignedEmployee.user.last_name} (${pr.assignedEmployee.employee_code})`
          : null,
        createdAt: pr.created_at,
      }
    })

    let totalPaymentRequestsPaidPaise = 0
    let pendingPaymentRequestsCount = 0
    let pendingPaymentRequestsPaise = 0
    let openIssuesCount = 0

    const syncedDailyKeys = new Set()
    for (const pr of planRequests) {
      for (const po of (pr.dailyPayouts || [])) {
        syncedDailyKeys.add(`${pr.id}::${po.payout_date}`)
      }
    }

    const today = todayISO()
    let todayRequest = null

    const formattedPaymentRequests = paymentRequests.map(reqItem => {
      const amt = Number(reqItem.amount_paise || 0)
      const approvedAmt = reqItem.approved_amount_paise !== null ? Number(reqItem.approved_amount_paise) : null
      const pDate = reqItem.payout_date || (reqItem.created_at ? toISTDateISO(new Date(reqItem.created_at)) : today)

      if (reqItem.request_type === 'payout_request' && pDate === today && !todayRequest) {
        todayRequest = reqItem
      }

      if (reqItem.status === 'paid') {
        const key = reqItem.plan_request_id ? `${reqItem.plan_request_id}::${pDate}` : null
        if (!key || !syncedDailyKeys.has(key)) {
          totalPaymentRequestsPaidPaise += (approvedAmt !== null ? approvedAmt : amt)
        }
      } else if (reqItem.status === 'pending' || reqItem.status === 'approved') {
        pendingPaymentRequestsCount += 1
        pendingPaymentRequestsPaise += amt
      }

      if (reqItem.has_open_issue) openIssuesCount += 1

      const matchedPlan = reqItem.planRequest || resolvePlanForPaymentRequest(planRequests, reqItem)

      return {
        id: reqItem.id,
        requestNumber: reqItem.request_number,
        planRequestId: reqItem.plan_request_id || matchedPlan?.id || null,
        planName: matchedPlan?.plan_name || 'Wallet Withdrawal',
        planRequestNumber: matchedPlan?.request_number || null,
        requestType: reqItem.request_type,
        payoutDate: pDate,
        amountPaise: amt,
        approvedAmountPaise: approvedAmt,
        paymentMode: reqItem.payment_mode,
        clientReference: reqItem.client_reference,
        clientNotes: reqItem.client_notes,
        status: reqItem.status,
        adminTransactionRef: reqItem.admin_transaction_ref,
        adminNotes: reqItem.admin_notes,
        hasOpenIssue: Boolean(reqItem.has_open_issue),
        issueMessages: normalizeMessages(reqItem.issue_messages),
        processedAt: reqItem.processed_at,
        createdAt: reqItem.created_at,
      }
    })

    const walletBalancePaise = Number(client.wallet_balance_paise || 0)
    const availableWalletPaise = Math.max(0, walletBalancePaise - pendingPaymentRequestsPaise)

    const walletTotalsMap = await getWalletTotalsByClientIds([client.id])
    const walletTotals = walletTotalsMap[client.id] || {
      totalCreditedPaise: 0,
      totalDebitedPaise: 0,
      totalEarningPaise: 0,
      referralEarningPaise: 0,
    }

    const formattedReferrals = (referralsMade || []).map(ref => ({
      id:               ref.id,
      referralCodeUsed: ref.referral_code_used,
      status:           ref.status,
      rewardPaise:      Number(ref.reward_paise || 0),
      creditedAt:       ref.credited_at,
      createdAt:        ref.created_at,
      referredClient: ref.referredClient ? {
        id:             ref.referredClient.id,
        fullName:       ref.referredClient.full_name,
        registrationId: ref.referredClient.registration_id,
        status:         ref.referredClient.status,
        kycStatus:      ref.referredClient.kyc?.verification_status || 'not_started',
      } : null,
      planName:      ref.planRequest?.plan_name || null,
      requestNumber: ref.planRequest?.request_number || null,
    }))

    const formattedWalletTransactions = walletTransactions.map(wt => ({
      id: wt.id,
      transactionType: wt.transaction_type,
      source: wt.source,
      amountPaise: Number(wt.amount_paise || 0),
      balanceAfterPaise: Number(wt.balance_after_paise || 0),
      creditDate: wt.credit_date,
      description: wt.description,
      planName: wt.planRequest?.plan_name || null,
      planRequestNumber: wt.planRequest?.request_number || null,
      paymentRequestNumber: wt.paymentRequest?.request_number || null,
      createdAt: wt.created_at,
    }))

    const kycStatus = client.kyc?.verification_status || 'not_started'
    const kycVerified = kycStatus === 'verified'
    const hasConfirmedPlanPayment = planRequests.some(
      pr => pr.payment_status === 'success' && pr.status !== 'cancelled'
    )
    const now = new Date()
    const schedule = getNextWalletScheduleInfo(kycStatus, planRequests, now, windowCtx)
    const marketNotice = schedule.marketNotice || getClientMarketClosureNotice(now, holidaysMap)
    const gstSettings = await getGstSettings({ now })

    const windowStatus = getPayoutRequestWindowStatusIST(now)

    res.json({
      success: true,
      data: {
        todayDate: today,
        marketNotice,
        gstSettings,
        client: {
          id: client.id,
          registrationId: client.registration_id,
          fullName: client.full_name,
          mobile: client.mobile,
          email: client.email,
          addressLine: client.address_line,
          city: client.city,
          state: client.state,
          postalCode: client.postal_code,
          country: client.country,
          clientType: client.client_type,
          status: client.status,
          kycStatus,
          kycRejectionReason: client.kyc?.rejection_reason || null,
          panNumber: resolveFullPan(client.kyc),
          panMasked: resolveFullPan(client.kyc),
          nomineeName: client.kyc?.nominee_name || null,
          nomineeRelation: client.kyc?.nominee_relation || null,
          nomineeMobile: client.kyc?.nominee_mobile || null,
          bankAccounts: (client.bankAccounts || []).map(b => {
            const fullAcc = resolveFullAccountNumber(b)
            return {
              id: b.id,
              accountHolderName: b.account_holder_name,
              bankName: b.bank_name,
              accountNumber: fullAcc,
              accountNumberMasked: fullAcc,
              ifscCode: b.ifsc_code,
              verificationStatus: b.verification_status,
              isPrimary: b.is_primary,
            }
          }),
          accountManager: client.originatingEmployee?.user
            ? {
                code: client.originatingEmployee.employee_code,
                name: `${client.originatingEmployee.user.first_name} ${client.originatingEmployee.user.last_name}`,
                phone: client.originatingEmployee.user.phone,
              }
            : null,
          createdAt: client.created_at,
        },
        wallet: {
          balancePaise: walletBalancePaise,
          reservedPaise: pendingPaymentRequestsPaise,
          availablePaise: availableWalletPaise,
          totalCreditedPaise: walletTotals.totalCreditedPaise,
          totalDebitedPaise: walletTotals.totalDebitedPaise,
          totalEarningPaise: walletTotals.totalEarningPaise,
          referralEarningPaise: walletTotals.referralEarningPaise || 0,
          ...schedule,
          transactions: formattedWalletTransactions,
        },
        referral: {
          referralCode,
          planRewards:            (allPlanRewards || []).filter(p => p.referralBonusPaise > 0),
          totalEarnedPaise:       walletTotals.referralEarningPaise || 0,
          totalReferred:          formattedReferrals.length,
          creditedCount:          formattedReferrals.filter(r => r.status === 'credited').length,
          pendingCount:           formattedReferrals.filter(r => r.status === 'pending').length,
          referrals:              formattedReferrals,
        },
        eligibility: {
          kycVerified,
          hasConfirmedPlanPayment,
          canRequestToday: !todayRequest,
          todayRequestNumber: todayRequest?.request_number || null,
          todayRequestStatus: todayRequest?.status || null,
          requestWindowOpen: windowStatus.open,
          requestWindowBeforeOpen: windowStatus.beforeOpen,
          requestWindowAfterCutoff: windowStatus.afterCutoff,
          requestWindowLabel: '9:00 AM – 6:00 PM IST',
          canSubmitPayoutRequest: kycVerified && hasConfirmedPlanPayment && !todayRequest && availableWalletPaise > 0 && windowStatus.open,
        },
        summary: {
          totalPlans: formattedPlans.length,
          activePlans,
          totalDealAmountPaise,
          totalPlanPaidPaise,
          totalPayoutReceivedPaise,
          totalPaymentRequestsPaidPaise,
          totalCombinedPayoutPaise: totalPayoutReceivedPaise + totalPaymentRequestsPaidPaise,
          pendingPaymentRequestsCount,
          pendingPaymentRequestsPaise,
          openIssuesCount,
        },
        plans: formattedPlans,
        paymentRequests: formattedPaymentRequests,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Client: Submit wallet payout request to admin (max 1 per day) ───────────
exports.createMyPaymentRequest = async (req, res, next) => {
  let t = null
  try {
    const client = await findClientForUser(req.user)
    if (!client) {
      return res.status(404).json({ success: false, message: 'Client profile not found.' })
    }

    // Sync any due daily 9:00 AM IST wallet credits before validating balance
    await syncDailyWalletPayouts({ clientId: client.id })

    // Strict Payout Request Window: 9:00 AM to 6:00 PM IST only
    const windowStatus = getPayoutRequestWindowStatusIST(new Date())
    if (!windowStatus.open) {
      return res.status(403).json({
        success: false,
        message: windowStatus.beforeOpen
          ? 'Payout requests open at 9:00 AM IST. Requests are accepted only between 9:00 AM and 6:00 PM IST.'
          : 'Today’s payout request window (9:00 AM – 6:00 PM IST) is closed. After 6:00 PM, please wait until 9:00 AM the next day.',
      })
    }

    const {
      planRequestId = null,
      requestType = 'payout_request',
      amountINR,
      paymentMode = 'bank_transfer',
      clientReference,
      clientNotes,
    } = req.body

    const payoutDate = todayISO()

    t = await sequelize.transaction()

    const lockedClient = await Client.findByPk(client.id, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    })
    if (!lockedClient) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Client profile not found.' })
    }

    const [kyc, planRequests] = await Promise.all([
      ClientKYC.findOne({ where: { client_id: client.id }, transaction: t }),
      ClientPlanRequest.findAll({ where: { client_id: client.id }, transaction: t }),
    ])

    // Strict Eligibility Gate 1: KYC must be verified
    if (!kyc || kyc.verification_status !== 'verified') {
      await t.rollback()
      return res.status(403).json({
        success: false,
        message: 'Payout requests are disabled until your KYC verification is approved.',
      })
    }

    // Strict Eligibility Gate 2: At least one plan payment must be confirmed (success)
    const activePaidPlans = planRequests.filter(
      pr => pr.payment_status === 'success' && pr.status !== 'cancelled'
    )
    if (activePaidPlans.length === 0) {
      await t.rollback()
      return res.status(403).json({
        success: false,
        message: 'Payout requests are disabled until at least one plan payment is confirmed.',
      })
    }

    // Resolve planRequestId: use validated selected plan, or automatically link client's active paid plan
    let resolvedPlanRequestId = null
    if (planRequestId) {
      const matchedPlan = activePaidPlans.find(p => p.id === planRequestId)
      if (!matchedPlan) {
        await t.rollback()
        return res.status(404).json({ success: false, message: 'Selected active plan was not found on your profile.' })
      }
      resolvedPlanRequestId = matchedPlan.id
    } else {
      const sortedActive = [...activePaidPlans]
        .filter(p => p.status === 'active' && !p.upgraded_to_request_id)
        .sort((a, b) => new Date(b.payment_marked_at || b.created_at || 0) - new Date(a.payment_marked_at || a.created_at || 0))
      const fallbackSorted = [...activePaidPlans]
        .sort((a, b) => new Date(b.payment_marked_at || b.created_at || 0) - new Date(a.payment_marked_at || a.created_at || 0))
      resolvedPlanRequestId = (sortedActive[0] || fallbackSorted[0])?.id || null
    }

    // Strict Daily Limit: maximum 1 payout request per client per calendar day (IST)
    const existingToday = await PaymentRequest.findOne({
      where: {
        client_id: client.id,
        payout_date: payoutDate,
        request_type: 'payout_request',
      },
      transaction: t,
    })
    if (existingToday) {
      await t.rollback()
      return res.status(409).json({
        success: false,
        message: `You have already submitted today's payout request (${existingToday.request_number}, Status: ${existingToday.status.toUpperCase()}). Only one payout request is allowed per day; please submit your next request tomorrow.`,
      })
    }

    // Use exact amount requested by the client (never auto-fill or override)
    const numericAmt = Number(amountINR)
    if (!Number.isFinite(numericAmt) || numericAmt <= 0) {
      await t.rollback()
      return res.status(422).json({ success: false, message: 'Please enter a valid positive payout amount in INR.' })
    }
    const amountPaise = Math.round(numericAmt * 100)
    if (amountPaise <= 0) {
      await t.rollback()
      return res.status(422).json({ success: false, message: 'Requested amount must be greater than ₹0.' })
    }

    // Wallet & Pending/Approved Reserved Balance Check:
    // Sum of all pending/approved requests + new request must not exceed wallet balance
    const activeRequests = await PaymentRequest.findAll({
      where: {
        client_id: client.id,
        request_type: 'payout_request',
        status: { [Op.in]: ['pending', 'approved'] },
      },
      attributes: ['id', 'amount_paise'],
      transaction: t,
    })
    const reservedPaise = activeRequests.reduce((sum, r) => sum + Number(r.amount_paise || 0), 0)
    const walletBalancePaise = Number(lockedClient.wallet_balance_paise || 0)
    const availableBalancePaise = Math.max(0, walletBalancePaise - reservedPaise)

    if (availableBalancePaise <= 0) {
      await t.rollback()
      return res.status(422).json({
        success: false,
        message: 'Your available wallet balance is ₹0. Please wait for your next 9:00 AM IST daily credit or settlement of pending requests.',
      })
    }

    if (amountPaise > availableBalancePaise) {
      await t.rollback()
      return res.status(422).json({
        success: false,
        message: `Requested amount (₹${(amountPaise / 100).toLocaleString('en-IN')}) exceeds your available wallet balance (₹${(availableBalancePaise / 100).toLocaleString('en-IN')}). Wallet Balance: ₹${(walletBalancePaise / 100).toLocaleString('en-IN')}, Reserved in Pending/Approved Requests: ₹${(reservedPaise / 100).toLocaleString('en-IN')}.`,
      })
    }

    let requestNumber = generatePaymentRequestNumber()
    while (await PaymentRequest.findOne({ where: { request_number: requestNumber }, transaction: t })) {
      requestNumber = generatePaymentRequestNumber()
    }

    const created = await PaymentRequest.create({
      request_number:   requestNumber,
      client_id:        client.id,
      plan_request_id:  resolvedPlanRequestId,
      request_type:     requestType,
      payout_date:      payoutDate,
      amount_paise:     amountPaise,
      payment_mode:     paymentMode,
      client_reference: clientReference?.trim() || null,
      client_notes:     clientNotes?.trim() || null,
      status:           'pending',
      has_open_issue:   false,
      issue_messages:   [],
    }, { transaction: t })

    await t.commit()
    t = null

    await audit({
      actorUserId: req.userId,
      action:      'CLIENT_PAYMENT_REQUEST_CREATED',
      entityType:  'payment_request',
      entityId:    created.id,
      metadata:    { requestNumber, clientId: client.id, planRequestId: resolvedPlanRequestId, payoutDate, amountPaise },
      req,
    })

    res.status(201).json({
      success: true,
      message: `Payout request ${created.request_number} for ₹${(amountPaise / 100).toLocaleString('en-IN')} has been submitted successfully.`,
      data: {
        paymentRequest: {
          id: created.id,
          requestNumber: created.request_number,
          planRequestId: created.plan_request_id,
          payoutDate: created.payout_date,
          status: created.status,
          amountPaise: Number(created.amount_paise),
          createdAt: created.created_at,
        },
        walletBalancePaise,
        availableBalancePaise: availableBalancePaise - amountPaise,
      },
    })
  } catch (err) {
    if (t) {
      try { await t.rollback() } catch { /* ignore */ }
    }
    next(err)
  }
}

// ── Client: Report payment not received / send message on a request ──────────
exports.postClientIssueMessage = async (req, res, next) => {
  try {
    const client = await findClientForUser(req.user)
    if (!client) {
      return res.status(404).json({ success: false, message: 'Client profile not found.' })
    }

    const record = await PaymentRequest.findOne({
      where: { id: req.params.id, client_id: client.id },
    })
    if (!record) {
      return res.status(404).json({ success: false, message: 'Payment request not found.' })
    }

    const msgText = req.body.message?.trim()
    if (!msgText) {
      return res.status(422).json({ success: false, message: 'Please enter a message for Admin.' })
    }

    const existingMsgs = normalizeMessages(record.issue_messages)
    existingMsgs.push({
      sender: 'client',
      senderName: client.full_name,
      message: msgText,
      createdAt: new Date().toISOString(),
    })

    await record.update({
      has_open_issue: true,
      issue_messages: existingMsgs,
    })

    await audit({
      actorUserId: req.userId,
      action:      'CLIENT_PAYMENT_ISSUE_REPORTED',
      entityType:  'payment_request',
      entityId:    record.id,
      metadata:    { requestNumber: record.request_number, message: msgText },
      req,
    })

    res.json({
      success: true,
      message: 'Your inquiry has been sent to the Admin team.',
      data: {
        hasOpenIssue: true,
        issueMessages: existingMsgs,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin / Employee: List all client payment requests ───────────────────────
exports.listPaymentRequests = async (req, res, next) => {
  try {
    await syncDailyWalletPayouts()

    const page     = Math.max(1, parseInt(req.query.page) || 1)
    const pageSize = Math.min(200, Math.max(1, parseInt(req.query.pageSize) || 20))
    const offset   = (page - 1) * pageSize
    const { status, requestType, openIssue, clientId, startDate, endDate, search } = req.query

    const where = {}
    if (status) where.status = status
    if (requestType) where.request_type = requestType
    if (openIssue === 'true') where.has_open_issue = true
    if (clientId) where.client_id = clientId
    if (startDate && endDate) {
      where.payout_date = { [Op.between]: [startDate, endDate] }
    } else if (startDate) {
      where.payout_date = { [Op.gte]: startDate }
    } else if (endDate) {
      where.payout_date = { [Op.lte]: endDate }
    }

    if (search && search.trim()) {
      const q = `%${search.trim()}%`
      const matchingClients = await Client.findAll({
        where: {
          [Op.or]: [
            { full_name: { [Op.like]: q } },
            { registration_id: { [Op.like]: q } },
            { mobile: { [Op.like]: q } },
            { email: { [Op.like]: q } },
          ],
        },
        attributes: ['id'],
      })
      const matchingIds = matchingClients.map(c => c.id)
      const orConds = [
        { request_number: { [Op.like]: q } },
        { admin_transaction_ref: { [Op.like]: q } },
        { client_reference: { [Op.like]: q } },
      ]
      if (matchingIds.length) {
        orConds.push({ client_id: { [Op.in]: matchingIds } })
      }
      where[Op.or] = orConds
    }

    const clientInclude = {
      model: Client,
      as: 'client',
      attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'originating_employee_id', 'wallet_balance_paise'],
      include: [
        { model: ClientKYC, as: 'kyc', attributes: ['verification_status'] },
        { model: ClientBankAccount, as: 'bankAccounts', attributes: ['account_holder_name', 'bank_name', 'account_number', 'account_number_masked', 'encrypted_account_number', 'ifsc_code', 'is_primary'] },
        { model: ClientPlanRequest, as: 'planRequests', attributes: ['id', 'request_number', 'plan_name', 'deal_amount', 'daily_amount', 'status', 'payment_status', 'payment_marked_at', 'upgraded_at', 'wallet_end_date', 'upgraded_to_request_id', 'created_at'] },
      ],
    }

    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp) return res.status(403).json({ success: false, message: 'No employee profile found' })
      clientInclude.where = { originating_employee_id: emp.id }
      clientInclude.required = true
    }

    const todayDate = todayISO()
    try { await syncDailyWalletPayouts() } catch { /* non-fatal sync before stats */ }

    const employeeClientFilter = req.user.role === 'employee'
      ? [{ model: Client, as: 'client', attributes: [], where: clientInclude.where, required: true }]
      : []

    const [{ count, rows }, openIssuesTotal, matchingAllRows, todayRows, todayWalletCredits, totalClientsCount, overallPaidRows, paidPlanRows] = await Promise.all([
      PaymentRequest.findAndCountAll({
        where,
        include: [
          clientInclude,
          { model: ClientPlanRequest, as: 'planRequest', attributes: ['id', 'request_number', 'plan_name', 'deal_amount', 'daily_amount'] },
          { model: User, as: 'processor', attributes: ['first_name', 'last_name', 'email'] },
        ],
        limit: pageSize,
        offset,
        order: [['has_open_issue', 'DESC'], ['created_at', 'DESC']],
      }),
      PaymentRequest.count({ where: { has_open_issue: true } }),
      PaymentRequest.findAll({
        where,
        include: employeeClientFilter,
        attributes: ['status', 'amount_paise', 'approved_amount_paise'],
      }),
      PaymentRequest.findAll({
        where: { payout_date: todayDate, request_type: 'payout_request' },
        include: employeeClientFilter,
        attributes: ['client_id', 'status', 'amount_paise', 'approved_amount_paise'],
      }),
      WalletTransaction.findAll({
        where: { credit_date: todayDate, source: 'daily_payout', transaction_type: 'credit' },
        include: employeeClientFilter,
        attributes: ['client_id', 'amount_paise'],
      }),
      Client.count(req.user.role === 'employee' ? { where: clientInclude.where } : {}),
      PaymentRequest.findAll({
        where: { status: 'paid', request_type: 'payout_request' },
        include: employeeClientFilter,
        attributes: ['amount_paise', 'approved_amount_paise'],
      }),
      ClientPlanRequest.findAll({
        where: { payment_status: 'success' },
        include: employeeClientFilter,
        attributes: ['payment_amount', 'deal_amount'],
      }),
    ])

    let overallPaidAmountPaise = 0
    for (const pr of overallPaidRows) {
      overallPaidAmountPaise += Number(pr.approved_amount_paise ?? pr.amount_paise ?? 0)
    }

    let totalPlanReceivedPaise = 0
    for (const pl of paidPlanRows) {
      totalPlanReceivedPaise += Number(pl.payment_amount || pl.deal_amount || 0)
    }

    const creditedClientIds = new Set()
    const creditedAmountByClient = new Map()
    let todayWalletCreditedAmountPaise = 0
    for (const wt of todayWalletCredits) {
      if (!wt.client_id) continue
      const amt = Number(wt.amount_paise || 0)
      creditedClientIds.add(wt.client_id)
      creditedAmountByClient.set(wt.client_id, (creditedAmountByClient.get(wt.client_id) || 0) + amt)
      todayWalletCreditedAmountPaise += amt
    }

    const pendingClientIds = new Set()
    const nonRejectedRequestedClientIds = new Set()
    const todayStats = todayRows.reduce((acc, row) => {
      const reqAmt = Number(row.amount_paise || 0)
      acc.todayTotalCount += 1
      if (row.client_id && row.status !== 'rejected') {
        nonRejectedRequestedClientIds.add(row.client_id)
      }
      if (row.status === 'pending' || row.status === 'approved') {
        acc.todayPendingCount += 1
        acc.todayPendingAmountPaise += reqAmt
        if (row.client_id) pendingClientIds.add(row.client_id)
      } else if (row.status === 'paid') {
        acc.todayPaidCount += 1
        acc.todayPaidAmountPaise += Number(row.approved_amount_paise ?? row.amount_paise ?? 0)
      } else if (row.status === 'rejected') {
        acc.todayRejectedCount += 1
      }
      return acc
    }, {
      todayDate,
      totalClientsCount: Number(totalClientsCount || 0),
      todayWalletCreditedClientsCount: creditedClientIds.size,
      todayWalletCreditedAmountPaise,
      todayRequestedClientsCount: 0,
      todayAwaitingRequestClientsCount: 0,
      todayAwaitingRequestAmountPaise: 0,
      todayTotalCount: 0,
      todayPendingCount: 0,
      todayPendingClientsCount: 0,
      todayPendingAmountPaise: 0,
      todayPaidCount: 0,
      todayPaidAmountPaise: 0,
      todayRejectedCount: 0,
      overallPaidCount: overallPaidRows.length,
      overallPaidAmountPaise,
      totalPaidPlanCount: paidPlanRows.length,
      totalPlanReceivedPaise,
    })

    const awaitingClientIds = [...creditedClientIds].filter(id => !nonRejectedRequestedClientIds.has(id))
    todayStats.todayPendingClientsCount = pendingClientIds.size
    todayStats.todayRequestedClientsCount = nonRejectedRequestedClientIds.size
    todayStats.todayAwaitingRequestClientsCount = awaitingClientIds.length
    todayStats.todayAwaitingRequestAmountPaise = awaitingClientIds.reduce(
      (sum, id) => sum + (creditedAmountByClient.get(id) || 0),
      0
    )

    const ledgerSummary = matchingAllRows.reduce((acc, row) => {
      const reqAmt = Number(row.amount_paise || 0)
      const paidAmt = row.status === 'paid' ? Number(row.approved_amount_paise ?? row.amount_paise ?? 0) : 0
      acc.totalCount += 1
      acc.totalRequestedPaise += reqAmt
      if (row.status === 'paid') {
        acc.paidCount += 1
        acc.totalPaidPaise += paidAmt
      } else if (row.status === 'pending' || row.status === 'approved') {
        acc.pendingCount += 1
        acc.pendingPaise += reqAmt
      }
      return acc
    }, { totalCount: 0, paidCount: 0, pendingCount: 0, totalRequestedPaise: 0, totalPaidPaise: 0, pendingPaise: 0 })

    const clientIds = [...new Set(rows.map(r => r.client_id).filter(Boolean))]
    const allNeededClientIds = [...new Set([...clientIds, ...awaitingClientIds])]
    const [reservedMap, awaitingClientRows] = await Promise.all([
      getReservedAmountsByClientIds(allNeededClientIds),
      awaitingClientIds.length
        ? Client.findAll({
            where: { id: { [Op.in]: awaitingClientIds } },
            attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'wallet_balance_paise'],
            include: [
              { model: ClientKYC, as: 'kyc', attributes: ['verification_status'] },
              { model: ClientBankAccount, as: 'bankAccounts', attributes: ['account_holder_name', 'bank_name', 'account_number', 'account_number_masked', 'encrypted_account_number', 'ifsc_code', 'is_primary'] },
              { model: ClientPlanRequest, as: 'planRequests', attributes: ['id', 'request_number', 'plan_name', 'deal_amount', 'daily_amount', 'status', 'payment_status', 'payment_marked_at', 'upgraded_at', 'wallet_end_date', 'upgraded_to_request_id', 'created_at'] },
            ],
            order: [['full_name', 'ASC']],
          })
        : [],
    ])

    const awaitingClients = awaitingClientRows.map(c => {
      const bank = c.bankAccounts?.find(b => b.is_primary) || c.bankAccounts?.[0] || null
      const walletBal = Number(c.wallet_balance_paise || 0)
      const reservedBal = Number(reservedMap[c.id] || 0)
      const activePlan = (c.planRequests || []).find(
        p => p.payment_status === 'success' && p.status === 'active' && !p.upgraded_to_request_id
      ) || (c.planRequests || []).find(p => p.payment_status === 'success') || null
      return {
        id: c.id,
        registrationId: c.registration_id,
        fullName: c.full_name,
        mobile: c.mobile,
        email: c.email,
        kycStatus: c.kyc?.verification_status || 'not_started',
        todayCreditedPaise: creditedAmountByClient.get(c.id) || 0,
        walletBalancePaise: walletBal,
        reservedPaise: reservedBal,
        availableWalletPaise: Math.max(0, walletBal - reservedBal),
        planName: activePlan?.plan_name || null,
        planRequestNumber: activePlan?.request_number || null,
        dailyAmountPaise: activePlan?.daily_amount ? Number(activePlan.daily_amount) : null,
        activePlans: (c.planRequests || [])
          .filter(pl => pl.status === 'active' && !pl.upgraded_to_request_id)
          .map(pl => ({
            id: pl.id,
            planName: pl.plan_name,
            requestNumber: pl.request_number || null,
            dealAmountPaise: Number(pl.deal_amount || pl.payment_amount || 0),
          })),
        bankInfo: bank ? {
          accountHolderName: bank.account_holder_name,
          bankName: bank.bank_name,
          accountNumber: resolveFullAccountNumber(bank),
          ifscCode: bank.ifsc_code,
        } : null,
      }
    })

    res.json({
      success: true,
      data: {
        openIssuesTotal,
        todayStats,
        awaitingClients,
        ledgerSummary,
        requests: rows.map(r => {
          const bank = r.client?.bankAccounts?.find(b => b.is_primary) || r.client?.bankAccounts?.[0] || null
          const walletBal = Number(r.client?.wallet_balance_paise || 0)
          const reservedBal = Number(reservedMap[r.client_id] || 0)
          const matchedPlan = r.planRequest || resolvePlanForPaymentRequest(r.client?.planRequests || [], r)
          return {
            id: r.id,
            requestNumber: r.request_number,
            clientId: r.client_id,
            clientName: r.client?.full_name || 'Client',
            clientMobile: r.client?.mobile || '',
            clientEmail: r.client?.email || '',
            registrationId: r.client?.registration_id || '',
            clientKycStatus: r.client?.kyc?.verification_status || 'not_started',
            clientWalletBalancePaise: walletBal,
            clientReservedPaise: reservedBal,
            clientAvailableWalletPaise: Math.max(0, walletBal - reservedBal),
            bankInfo: bank ? {
              accountHolderName: bank.account_holder_name,
              bankName: bank.bank_name,
              accountNumber: resolveFullAccountNumber(bank),
              accountNumberMasked: resolveFullAccountNumber(bank),
              ifscCode: bank.ifsc_code,
            } : null,
            planRequestId: r.plan_request_id || matchedPlan?.id || null,
            planName: matchedPlan?.plan_name || 'Wallet Withdrawal',
            planRequestNumber: matchedPlan?.request_number || null,
            planDealAmountPaise: matchedPlan?.deal_amount ? Number(matchedPlan.deal_amount) : null,
            activePlans: (r.client?.planRequests || [])
              .filter(pl => pl.status === 'active' && !pl.upgraded_to_request_id)
              .map(pl => ({
                id: pl.id,
                planName: pl.plan_name,
                requestNumber: pl.request_number || null,
                dealAmountPaise: Number(pl.deal_amount || pl.payment_amount || 0),
              })),
            requestType: r.request_type,
            payoutDate: r.payout_date || (r.created_at ? toISTDateISO(new Date(r.created_at)) : null),
            amountPaise: Number(r.amount_paise),
            approvedAmountPaise: r.approved_amount_paise !== null ? Number(r.approved_amount_paise) : null,
            paymentMode: r.payment_mode,
            clientReference: r.client_reference,
            clientNotes: r.client_notes,
            status: r.status,
            adminTransactionRef: r.admin_transaction_ref,
            adminNotes: r.admin_notes,
            hasOpenIssue: Boolean(r.has_open_issue),
            issueMessages: normalizeMessages(r.issue_messages),
            processedByName: r.processor ? `${r.processor.first_name} ${r.processor.last_name}` : null,
            processedAt: r.processed_at,
            createdAt: r.created_at,
          }
        }),
        pagination: { page, pageSize, total: count, pages: Math.ceil(count / pageSize) },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin / Employee: Update payment request status (deducts wallet when Paid) ──
exports.updatePaymentRequestStatus = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const { status, approvedAmountINR, adminTransactionRef, adminNotes, replyMessage, resolveIssue } = req.body
    const record = await PaymentRequest.findByPk(req.params.id, {
      include: [
        { model: Client, as: 'client' },
        { model: ClientPlanRequest, as: 'planRequest' },
      ],
      transaction: t,
      lock: t.LOCK.UPDATE,
    })
    if (!record) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Payment request not found' })
    }

    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId }, transaction: t })
      if (!emp || record.client?.originating_employee_id !== emp.id) {
        await t.rollback()
        return res.status(403).json({ success: false, message: 'Access denied' })
      }
    }

    if (record.status === 'paid' && status && status !== 'paid') {
      await t.rollback()
      return res.status(400).json({
        success: false,
        message: 'This request is already marked as Paid and deducted from the client wallet. Status cannot be reverted.',
      })
    }

    const updates = {
      processed_by: req.userId,
      processed_at: new Date(),
    }

    if (status) updates.status = status

    let finalPaidPaise = record.approved_amount_paise !== null
      ? Number(record.approved_amount_paise)
      : Number(record.amount_paise)

    if (approvedAmountINR !== undefined && approvedAmountINR !== null && approvedAmountINR !== '') {
      const amt = Number(approvedAmountINR)
      if (!Number.isFinite(amt) || amt < 0) {
        await t.rollback()
        return res.status(422).json({ success: false, message: 'Invalid approved amount' })
      }
      finalPaidPaise = Math.round(amt * 100)
      updates.approved_amount_paise = finalPaidPaise
    } else if (status === 'paid' && record.approved_amount_paise === null) {
      finalPaidPaise = Number(record.amount_paise)
      updates.approved_amount_paise = finalPaidPaise
    }

    if (adminTransactionRef !== undefined) updates.admin_transaction_ref = adminTransactionRef?.trim() || null
    if (adminNotes !== undefined) updates.admin_notes = adminNotes?.trim() || null

    const messages = normalizeMessages(record.issue_messages)
    const adminName = `${req.user.first_name || ''} ${req.user.last_name || ''}`.trim() || 'Admin'

    if (replyMessage?.trim()) {
      messages.push({
        sender: 'admin',
        senderName: adminName,
        message: replyMessage.trim(),
        createdAt: new Date().toISOString(),
      })
      updates.issue_messages = messages
    }

    if (resolveIssue === true || status === 'paid' || replyMessage?.trim()) {
      updates.has_open_issue = false
    }

    const isTransitioningToPaid = status === 'paid' && record.status !== 'paid'
    let updatedWalletBalancePaise = Number(record.client?.wallet_balance_paise || 0)

    if (isTransitioningToPaid) {
      if (finalPaidPaise <= 0) {
        await t.rollback()
        return res.status(422).json({ success: false, message: 'Paid amount must be greater than ₹0.' })
      }

      const lockedClient = await Client.findByPk(record.client_id, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      })
      if (!lockedClient) {
        await t.rollback()
        return res.status(404).json({ success: false, message: 'Client record not found.' })
      }

      const currentWallet = Number(lockedClient.wallet_balance_paise || 0)
      if (finalPaidPaise > currentWallet) {
        await t.rollback()
        return res.status(422).json({
          success: false,
          message: `Cannot mark Paid: paid amount (₹${(finalPaidPaise / 100).toLocaleString('en-IN')}) exceeds client's wallet balance (₹${(currentWallet / 100).toLocaleString('en-IN')}).`,
        })
      }

      const otherActiveReqs = await PaymentRequest.findAll({
        where: {
          client_id: record.client_id,
          id: { [Op.ne]: record.id },
          request_type: 'payout_request',
          status: { [Op.in]: ['pending', 'approved'] },
        },
        attributes: ['amount_paise'],
        transaction: t,
      })
      const otherReservedPaise = otherActiveReqs.reduce((s, r) => s + Number(r.amount_paise || 0), 0)
      if (finalPaidPaise > Number(record.amount_paise) && finalPaidPaise > (currentWallet - otherReservedPaise)) {
        await t.rollback()
        return res.status(422).json({
          success: false,
          message: `Cannot pay more than requested amount when remaining wallet balance is reserved by other pending requests.`,
        })
      }

      const debitKey = `DEBIT:${record.id}`
      const existingDebit = await WalletTransaction.findOne({
        where: { credit_key: debitKey },
        transaction: t,
      })

      if (!existingDebit) {
        const newWallet = currentWallet - finalPaidPaise
        await lockedClient.update({ wallet_balance_paise: newWallet }, { transaction: t })
        await WalletTransaction.create({
          client_id: record.client_id,
          payment_request_id: record.id,
          transaction_type: 'debit',
          source: 'payout_withdrawal',
          amount_paise: finalPaidPaise,
          balance_after_paise: newWallet,
          credit_date: todayISO(),
          credit_key: debitKey,
          description: `Payout paid for ${record.request_number}${updates.admin_transaction_ref ? ` (Ref: ${updates.admin_transaction_ref})` : ''}`,
        }, { transaction: t })
        updatedWalletBalancePaise = newWallet
      }
    }

    await record.update(updates, { transaction: t })

    // Legacy plan-linked payout sync (only when plan_request_id is explicitly set)
    if ((status === 'paid' || record.status === 'paid') && record.plan_request_id && record.request_type === 'payout_request') {
      const payoutDate = record.payout_date || (record.created_at ? toISTDateISO(new Date(record.created_at)) : todayISO())
      const planReq = record.planRequest || await ClientPlanRequest.findByPk(record.plan_request_id, { transaction: t })
      if (planReq) {
        const [payout, created] = await DailyPayout.findOrCreate({
          where: { plan_request_id: planReq.id, payout_date: payoutDate },
          defaults: {
            client_id:             planReq.client_id,
            assigned_employee_id:  planReq.assigned_employee_id,
            amount:                finalPaidPaise,
            marked_by:             req.userId,
            notes:                 updates.admin_notes || `Paid via request ${record.request_number}`,
            transaction_reference: updates.admin_transaction_ref || record.admin_transaction_ref || null,
            payment_method:        record.payment_mode || 'bank_transfer',
          },
          transaction: t,
        })
        if (!created) {
          await payout.update({
            amount:                finalPaidPaise,
            marked_by:             req.userId,
            notes:                 updates.admin_notes || payout.notes,
            transaction_reference: updates.admin_transaction_ref || payout.transaction_reference,
            payment_method:        record.payment_mode || payout.payment_method,
          }, { transaction: t })
        }
      }
    }

    await t.commit()

    await audit({
      actorUserId: req.userId,
      action:      status ? `CLIENT_PAYMENT_REQUEST_${status.toUpperCase()}` : 'CLIENT_PAYMENT_ISSUE_REPLIED',
      entityType:  'payment_request',
      entityId:    record.id,
      metadata:    { requestNumber: record.request_number, status: updates.status || record.status, adminTransactionRef, finalPaidPaise },
      req,
    })

    res.json({
      success: true,
      message: status ? `Payment request marked as ${status}` : 'Reply sent to client',
      data: {
        status: updates.status || record.status,
        id: record.id,
        walletBalancePaise: updatedWalletBalancePaise,
        hasOpenIssue: updates.has_open_issue !== undefined ? updates.has_open_issue : record.has_open_issue,
        issueMessages: updates.issue_messages || messages,
      },
    })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

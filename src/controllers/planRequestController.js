'use strict'
const crypto  = require('crypto')
const { Op }  = require('sequelize')
const { sequelize, Client, ClientKYC, ClientBankAccount, ClientPlanRequest, DailyPayout, PaymentRequest, WalletTransaction, Plan, Employee, User, ClientReferral } = require('../models/index')
const { audit } = require('../utils/auditLogger')
const { ensureClientUserAccount } = require('../utils/clientAccount')
const { syncDailyWalletPayouts, getWalletTotalsByClientIds, resolvePlanForPaymentRequest, getPlanWindow, buildPlanWindowContext, toISTDateISO, getIST9AMDate, addDaysISO } = require('../utils/walletService')
const { resolveFullAccountNumber } = require('../utils/encryption')
const { buildPayoutLedgerPdfBuffer } = require('../utils/payoutLedgerPdf')
const { creditReferralBonusIfEligible } = require('../utils/referralService')
const { createAutoInvoiceForPlanRequest } = require('../utils/autoInvoice')
const { getGstSettings, computePlanGstSnapshot } = require('../utils/gstSettings')

// ── Generate a unique request number (REQ-YYYYMMDD-XXXXXX) ───────────────────
function generateRequestNumber() {
  const date = new Date()
  const yyyymmdd = `${date.getFullYear()}${String(date.getMonth()+1).padStart(2,'0')}${String(date.getDate()).padStart(2,'0')}`
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase()
  return `REQ-${yyyymmdd}-${rand}`
}

// ── Round-robin employee assignment ──────────────────────────────────────────
// Finds the active employee with the fewest assigned plan requests.
// Uses a transaction with row-level locking to prevent race conditions.
async function getNextEmployee(t) {
  const employees = await Employee.findAll({
    include: [{ model: User, as: 'user', where: { is_active: true }, attributes: ['id'] }],
    transaction: t,
  })
  if (!employees.length) return null

  // Count active plan requests per employee
  const counts = await Promise.all(employees.map(async emp => {
    const count = await ClientPlanRequest.count({
      where: { assigned_employee_id: emp.id, status: ['pending', 'active'] },
      transaction: t,
    })
    return { emp, count }
  }))

  // Pick employee with fewest requests (round-robin effect)
  counts.sort((a, b) => a.count - b.count)
  return counts[0].emp
}

// ── Create plan request (called after client registers/exists) ───────────────
exports.createPlanRequest = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const {
      clientId,
      planSlug,
      planName,
      dealAmount,    // in paise
      dailyAmount,   // in paise
      transactionId,
      // Nominee details (for existing clients, stored to ClientKYC)
      nomineeName,
      nomineeRelation,
      nomineeMobile,
    } = req.body

    if (!clientId || !planSlug || !planName) {
      await t.rollback()
      return res.status(422).json({ success: false, message: 'clientId, planSlug, planName required' })
    }

    const client = await Client.findByPk(clientId, { transaction: t })
    if (!client) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Client not found' })
    }

    // Prevent duplicate: same client cannot request the same plan more than once (unless previous was cancelled)
    const duplicate = await ClientPlanRequest.findOne({
      where: {
        client_id: clientId,
        plan_slug: planSlug,
        status: { [Op.ne]: 'cancelled' },
      },
      transaction: t,
    })
    if (duplicate) {
      await t.rollback()
      return res.status(409).json({
        success: false,
        message: `You have already submitted a request for ${planName}. Each plan can only be requested once per client.`,
      })
    }

    // No auto-assignment: Admin manually assigns employee later
    // Generate unique request number
    let requestNumber = generateRequestNumber()
    let existing = await ClientPlanRequest.findOne({ where: { request_number: requestNumber }, transaction: t })
    while (existing) {
      requestNumber = generateRequestNumber()
      existing = await ClientPlanRequest.findOne({ where: { request_number: requestNumber }, transaction: t })
    }

    const cleanTxId = transactionId?.trim() || null
    let resolvedDealAmount = Number(dealAmount || 0) || null
    let resolvedDailyAmount = Number(dailyAmount || 0) || null
    if (!resolvedDealAmount || !resolvedDailyAmount) {
      const planRow = await Plan.findOne({ where: { slug: planSlug }, transaction: t })
      if (planRow) {
        if (!resolvedDealAmount) resolvedDealAmount = Number(planRow.deal_amount_paise || planRow.price_paise || 0) || null
        if (!resolvedDailyAmount) resolvedDailyAmount = Number(planRow.associated_value_paise || 0) || null
      }
    }
    const gstSettings = await getGstSettings()
    const gstSnap = computePlanGstSnapshot(resolvedDealAmount || 0, gstSettings)

    const planRequest = await ClientPlanRequest.create({
      request_number:       requestNumber,
      client_id:            clientId,
      assigned_employee_id: null,
      plan_slug:            planSlug,
      plan_name:            planName,
      deal_amount:          resolvedDealAmount,
      daily_amount:         resolvedDailyAmount,
      gst_applied:          gstSnap.gstApplied,
      gst_rate_percent:     gstSnap.gstRatePercent,
      gst_amount_paise:     gstSnap.gstAmountPaise,
      payable_amount_paise: gstSnap.payableAmountPaise,
      tax_type:             gstSnap.gstApplied ? 'gst' : 'non_gst',
      transaction_id:       cleanTxId,
      payment_status:       'pending',
      status:               'pending',
    }, { transaction: t })

    // If nominee details provided, upsert into ClientKYC
    if (nomineeName || nomineeRelation || nomineeMobile) {
      const kyc = await ClientKYC.findOne({ where: { client_id: clientId }, transaction: t })
      if (kyc) {
        const kycUpdates = {}
        if (nomineeName)     kycUpdates.nominee_name     = nomineeName
        if (nomineeRelation) kycUpdates.nominee_relation = nomineeRelation
        if (nomineeMobile)   kycUpdates.nominee_mobile   = nomineeMobile
        await kyc.update(kycUpdates, { transaction: t })
      } else {
        // Create KYC record if none exists
        await ClientKYC.create({
          client_id:           clientId,
          verification_status: 'not_started',
          nominee_name:        nomineeName || null,
          nominee_relation:    nomineeRelation || null,
          nominee_mobile:      nomineeMobile || null,
        }, { transaction: t })
      }
    }

    const credentials = await ensureClientUserAccount(client, { transaction: t })

    await t.commit()

    await audit({
      actorUserId: null,
      action:      'PLAN_REQUEST_CREATED',
      entityType:  'client_plan_request',
      entityId:    planRequest.id,
      metadata:    { clientId, planSlug, requestNumber, transactionId: cleanTxId, assignedEmployeeId: null },
      req,
    })

    res.status(201).json({
      success: true,
      message: 'Plan request submitted',
      data: {
        requestId:          planRequest.id,
        requestNumber:      planRequest.request_number,
        transactionId:      planRequest.transaction_id,
        assignedEmployeeId: null,
        gstApplied:         Boolean(planRequest.gst_applied),
        gstRatePercent:     Number(planRequest.gst_rate_percent || 0),
        gstAmountPaise:     Number(planRequest.gst_amount_paise || 0),
        payableAmountPaise: Number(planRequest.payable_amount_paise || 0),
        taxType:            planRequest.tax_type || (planRequest.gst_applied ? 'gst' : 'non_gst'),
        credentials: {
          email:        credentials.email,
          password:     credentials.password,
          isNewAccount: credentials.isNewAccount,
        },
      },
    })
  } catch (err) {
    if (t && !t.finished) {
      try { await t.rollback() } catch { /* ignore */ }
    }
    next(err)
  }
}

// ── List plan requests (admin/employee) ───────────────────────────────────────
exports.listPlanRequests = async (req, res, next) => {
  try {
    const page          = Math.max(1, parseInt(req.query.page) || 1)
    const pageSize      = Math.min(50, parseInt(req.query.pageSize) || 20)
    const offset        = (page - 1) * pageSize
    const { paymentStatus, status, clientId, includeHistory, groupByClient } = req.query
    const isGrouped     = groupByClient === 'true'

    const where = {}
    if (paymentStatus) where.payment_status = paymentStatus
    if (status)        where.status = status
    if (clientId)      where.client_id = clientId

    // Employee sees only their assigned requests
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp) return res.status(403).json({ success: false, message: 'No employee profile found' })
      where.assigned_employee_id = emp.id
    }

    try { await syncDailyWalletPayouts() } catch { /* auto-complete expired 3-month plans */ }

    // By default, consolidate upgrade chains so each chain shows a single row (the latest plan)
    // with its complete upgrade track (e.g. Plan 1 -> Plan 3 -> Plan 4).
    if (includeHistory !== 'true') {
      const supersededRows = await ClientPlanRequest.findAll({
        where: {
          upgraded_from_request_id: { [Op.ne]: null },
          status: { [Op.ne]: 'cancelled' },
        },
        attributes: ['upgraded_from_request_id'],
      })
      const supersededIds = [...new Set(supersededRows.map(x => x.upgraded_from_request_id).filter(Boolean))]
      where.upgraded_to_request_id = null
      if (supersededIds.length > 0) {
        where.id = { [Op.notIn]: supersededIds }
      }
    }

    const requestIncludes = [
      {
        model: Client, as: 'client',
        attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'referred_by_client_id'],
        include: [{
          model: ClientKYC, as: 'kyc',
          attributes: ['nominee_name', 'nominee_relation', 'nominee_mobile', 'verification_status', 'verified_at', 'updated_at'],
        }],
      },
      {
        model: Employee, as: 'assignedEmployee',
        attributes: ['id', 'employee_code'],
        include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
      },
      {
        model: ClientPlanRequest, as: 'upgradedFrom',
        attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'deal_amount', 'daily_amount'],
      },
      {
        model: ClientPlanRequest, as: 'upgradedTo',
        attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'deal_amount', 'daily_amount', 'status', 'payment_status', 'upgraded_at'],
      },
    ]

    const requestOrder = [
      [
        sequelize.literal(
          "CASE WHEN ClientPlanRequest.payment_status = 'failed' OR ClientPlanRequest.status = 'cancelled' THEN 2 WHEN ClientPlanRequest.payment_status = 'pending' THEN 0 ELSE 1 END"
        ),
        'ASC',
      ],
      ['created_at', 'DESC'],
    ]

    let count = 0
    let totalClients = null
    let rows = []

    if (isGrouped) {
      // Paginate by client so a client's added and upgraded plans are never split across pages
      const metaRows = await ClientPlanRequest.findAll({
        where,
        attributes: ['client_id', 'payment_status', 'status', 'created_at'],
        raw: true,
      })
      count = metaRows.length
      const clientMap = new Map()
      for (const m of metaRows) {
        if (!m.client_id) continue
        const rank = (m.payment_status === 'failed' || m.status === 'cancelled')
          ? 2
          : (m.payment_status === 'pending' ? 0 : 1)
        const ts = m.created_at ? new Date(m.created_at).getTime() : 0
        const prev = clientMap.get(m.client_id)
        if (!prev) {
          clientMap.set(m.client_id, { clientId: m.client_id, rank, latestTs: ts })
        } else {
          if (rank < prev.rank) prev.rank = rank
          if (ts > prev.latestTs) prev.latestTs = ts
        }
      }
      const orderedClients = [...clientMap.values()].sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank
        return b.latestTs - a.latestTs
      })
      totalClients = orderedClients.length
      const pageClientIds = orderedClients.slice(offset, offset + pageSize).map(c => c.clientId)
      if (pageClientIds.length > 0) {
        rows = await ClientPlanRequest.findAll({
          where: { ...where, client_id: { [Op.in]: pageClientIds } },
          include: requestIncludes,
          order: requestOrder,
        })
      }
    } else {
      const result = await ClientPlanRequest.findAndCountAll({
        where,
        include: requestIncludes,
        limit:   pageSize,
        offset,
        order:   requestOrder,
      })
      count = result.count
      rows = result.rows
    }

    const clientIds = [...new Set(rows.map(r => r.client_id).filter(Boolean))]

    // Collect referred_by_client_ids to batch-fetch referrer info + referral status
    const referredByIds = [...new Set(
      rows.map(r => r.client?.referred_by_client_id).filter(Boolean)
    )]
    // Collect plan request IDs to check which ones have already been manually credited
    const allPlanRequestIds = rows.map(r => r.id).filter(Boolean)

    const [allClientPlans, allDailyCredits, referrerClients, referralRecords, manualCreditTxns] = clientIds.length
      ? await Promise.all([
          ClientPlanRequest.findAll({
            where: { client_id: clientIds },
            attributes: [
              'id', 'client_id', 'request_number', 'plan_slug', 'plan_name',
              'deal_amount', 'daily_amount', 'payment_amount', 'upgrade_difference_amount',
              'gst_applied', 'gst_rate_percent', 'gst_amount_paise', 'payable_amount_paise', 'tax_type',
              'payment_status', 'status', 'upgraded_from_request_id', 'upgraded_to_request_id',
              'upgraded_at', 'payment_marked_at', 'wallet_start_date', 'wallet_end_date',
              'transaction_id', 'updated_at', 'created_at',
            ],
          }),
          WalletTransaction.findAll({
            where: { client_id: clientIds, source: 'daily_payout', transaction_type: 'credit' },
            attributes: ['plan_request_id', 'credit_date', 'source', 'transaction_type'],
          }),
          referredByIds.length
            ? Client.findAll({
                where: { id: referredByIds },
                attributes: ['id', 'registration_id', 'full_name', 'wallet_balance_paise'],
              })
            : Promise.resolve([]),
          clientIds.length
            ? ClientReferral.findAll({
                where: { referred_client_id: clientIds },
                attributes: ['referred_client_id', 'referrer_client_id', 'status', 'reward_paise', 'credited_at', 'plan_request_id'],
              })
            : Promise.resolve([]),
          allPlanRequestIds.length
            ? WalletTransaction.findAll({
                where: {
                  source: 'referral_bonus',
                  credit_key: allPlanRequestIds.map(id => `REFERRAL:MANUAL:${id}`),
                },
                attributes: ['credit_key', 'amount_paise', 'created_at'],
              })
            : Promise.resolve([]),
        ])
      : [[], [], [], [], []]

    const allPlansById = new Map(allClientPlans.map(p => [p.id, p]))
    const paidClientPlans = allClientPlans.filter(p => p.payment_status === 'success')
    // Maps for referral lookups
    const referrerById = new Map(referrerClients.map(c => [c.id, c]))
    const referralByReferredClientId = new Map(referralRecords.map(r => [r.referred_client_id, r]))
    const manualCreditByPlanRequestId = new Map(
      manualCreditTxns.map(t => [t.credit_key.replace('REFERRAL:MANUAL:', ''), t])
    )
    const windowCtx = buildPlanWindowContext(paidClientPlans, allDailyCredits)

    function buildUpgradeTrack(reqRow) {
      const chain = []
      const visited = new Set()
      let cursor = reqRow
      while (cursor && !visited.has(cursor.id)) {
        visited.add(cursor.id)
        chain.unshift({
          id:                      cursor.id,
          requestNumber:           cursor.request_number,
          planSlug:                cursor.plan_slug,
          planName:                cursor.plan_name,
          dealAmount:              cursor.deal_amount,
          dailyAmount:             cursor.daily_amount,
          paymentAmount:           cursor.payment_amount,
          upgradeDifferenceAmount: cursor.upgrade_difference_amount ? Number(cursor.upgrade_difference_amount) : null,
          paymentStatus:           cursor.payment_status,
          status:                  cursor.status,
          paymentMarkedAt:         cursor.payment_marked_at,
          upgradedAt:              cursor.upgraded_at,
          createdAt:               cursor.created_at,
        })
        cursor = cursor.upgraded_from_request_id ? allPlansById.get(cursor.upgraded_from_request_id) : null
      }
      return chain
    }

    res.json({
      success: true,
      data: {
        requests: rows.map(r => {
          // Build nominee info string from KYC record
          const kyc = r.client?.kyc
          let nomineeInfo = null
          if (kyc?.nominee_name) {
            nomineeInfo = `${kyc.nominee_name}`
            if (kyc.nominee_relation) nomineeInfo += ` (${kyc.nominee_relation}`
            if (kyc.nominee_mobile) nomineeInfo += `, ${kyc.nominee_mobile}`
            if (kyc.nominee_relation) nomineeInfo += `)`
          }

          const windowInfo = r.payment_status === 'success' && r.status !== 'cancelled'
            ? getPlanWindow(r, { ...windowCtx, kyc })
            : null

          return {
            id:                r.id,
            requestNumber:     r.request_number,
            clientId:          r.client_id,
            clientName:        r.client?.full_name,
            clientMobile:      r.client?.mobile,
            clientEmail:       r.client?.email,
            registrationId:    r.client?.registration_id,
            planSlug:          r.plan_slug,
            planName:          r.plan_name,
            dealAmount:        r.deal_amount,
            dailyAmount:       r.daily_amount,
            nomineeInfo,
            paymentStatus:     r.payment_status,
            paymentAmount:     r.payment_amount,
            gstApplied:        r.gst_applied === null || r.gst_applied === undefined ? null : Boolean(r.gst_applied),
            gstRatePercent:    r.gst_rate_percent !== null && r.gst_rate_percent !== undefined ? Number(r.gst_rate_percent) : null,
            gstAmountPaise:    r.gst_amount_paise !== null && r.gst_amount_paise !== undefined ? Number(r.gst_amount_paise) : null,
            payableAmountPaise: r.payable_amount_paise !== null && r.payable_amount_paise !== undefined ? Number(r.payable_amount_paise) : null,
            taxType:           r.tax_type || (r.gst_applied === true ? 'gst' : (r.gst_applied === false ? 'non_gst' : null)),
            transactionId:     r.transaction_id,
            paymentMarkedAt:   r.payment_marked_at,
            payoutStartDate:   windowInfo?.activationDateISO || null,
            payoutEndDate:     windowInfo?.expiresDateISO || r.wallet_end_date || null,
            paymentNotes:      r.payment_notes,
            status:            r.status,
            upgradedFromRequestId:   r.upgraded_from_request_id || null,
            upgradedToRequestId:     r.upgraded_to_request_id || null,
            upgradedAt:              r.upgraded_at || null,
            walletEndDate:           r.wallet_end_date || null,
            upgradeDifferenceAmount: r.upgrade_difference_amount ? Number(r.upgrade_difference_amount) : null,
            upgradedFrom: r.upgradedFrom ? {
              id:            r.upgradedFrom.id,
              requestNumber: r.upgradedFrom.request_number,
              planName:      r.upgradedFrom.plan_name,
              planSlug:      r.upgradedFrom.plan_slug,
              dealAmount:    r.upgradedFrom.deal_amount,
              dailyAmount:   r.upgradedFrom.daily_amount,
            } : null,
            upgradedTo: r.upgradedTo ? {
              id:            r.upgradedTo.id,
              requestNumber: r.upgradedTo.request_number,
              planName:      r.upgradedTo.plan_name,
              planSlug:      r.upgradedTo.plan_slug,
              dealAmount:    r.upgradedTo.deal_amount,
              dailyAmount:   r.upgradedTo.daily_amount,
              status:        r.upgradedTo.status,
              paymentStatus: r.upgradedTo.payment_status,
              upgradedAt:    r.upgradedTo.upgraded_at,
            } : null,
            upgradeTrack: buildUpgradeTrack(r),
            isReferredClient:     Boolean(r.client?.referred_by_client_id),
            assignedEmployeeId:   r.assigned_employee_id,
            assignedEmployeeCode: r.assignedEmployee?.employee_code,
            assignedEmployeeName: r.assignedEmployee?.user
              ? `${r.assignedEmployee.user.first_name} ${r.assignedEmployee.user.last_name}`
              : null,
            // ── Referral info ───────────────────────────────────────────────
            referral: (() => {
              const referralRec = referralByReferredClientId.get(r.client_id)
              if (!referralRec) return null
              const referrer = referrerById.get(referralRec.referrer_client_id)
              const manualCredit = manualCreditByPlanRequestId.get(r.id)
              return {
                referrerId:           referralRec.referrer_client_id,
                referrerName:         referrer?.full_name || null,
                referrerRegistrationId: referrer?.registration_id || null,
                status:               referralRec.status,
                originalRewardPaise:  Number(referralRec.reward_paise || 0),
                creditedAt:           referralRec.credited_at || null,
                manualBonusCredited:  Boolean(manualCredit),
                manualBonusPaise:     manualCredit ? Number(manualCredit.amount_paise) : 0,
                manualBonusCreditedAt: manualCredit?.created_at || null,
              }
            })(),
            createdAt: r.created_at,
          }
        }),
        pagination: {
          page,
          pageSize,
          total: count,
          totalClients: isGrouped ? totalClients : undefined,
          pages: Math.ceil((isGrouped ? totalClients : count) / pageSize) || 1,
        },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Get single plan request ───────────────────────────────────────────────────
exports.getPlanRequest = async (req, res, next) => {
  try {
    const r = await ClientPlanRequest.findByPk(req.params.id, {
      include: [
        { model: Client, as: 'client', attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email'] },
        {
          model: Employee, as: 'assignedEmployee',
          attributes: ['id', 'employee_code'],
          include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
        },
        { model: DailyPayout, as: 'dailyPayouts', order: [['payout_date', 'DESC']] },
      ],
    })
    if (!r) return res.status(404).json({ success: false, message: 'Plan request not found' })

    // Employee can only see their own
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp || r.assigned_employee_id !== emp.id) {
        return res.status(403).json({ success: false, message: 'Access denied' })
      }
    }

    res.json({ success: true, data: { request: r } })
  } catch (err) { next(err) }
}

// ── Finalize old plan transition when upgrade becomes active ──────────────────
async function finalizeUpgradeTransition(oldReq, newReq, now, t) {
  if (!oldReq || oldReq.upgraded_to_request_id) return
  const todayIST = toISTDateISO(now)
  const today9AM = getIST9AMDate(todayIST)
  const walletEndDate = now >= today9AM ? todayIST : addDaysISO(todayIST, -1)

  await oldReq.update({
    upgraded_to_request_id: newReq.id,
    upgraded_at:            now,
    wallet_end_date:        walletEndDate,
    status:                 'completed',
  }, { transaction: t })
}

// ── Shared helper to create (and optionally activate) a plan upgrade ──────────
async function performPlanUpgrade({
  oldRequestId,
  targetPlanSlug,
  transactionId,
  paymentAmountPaise,
  markPaymentSuccess = false,
  actorUserId = null,
  notes = '',
  checkEmployeeId = null,
  checkClientId = null,
  req,
}) {
  const previewOld = await ClientPlanRequest.findByPk(oldRequestId)
  if (!previewOld) {
    const err = new Error('Plan request not found')
    err.statusCode = 404
    throw err
  }
  if (checkEmployeeId && previewOld.assigned_employee_id !== checkEmployeeId) {
    const err = new Error('Access denied')
    err.statusCode = 403
    throw err
  }
  if (checkClientId && previewOld.client_id !== checkClientId) {
    const err = new Error('Access denied')
    err.statusCode = 403
    throw err
  }

  const now = new Date()
  if (markPaymentSuccess) {
    await syncDailyWalletPayouts({ clientId: previewOld.client_id, now })
  }

  const t = await sequelize.transaction()
  try {
    const oldReq = await ClientPlanRequest.findByPk(oldRequestId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    })
    if (!oldReq) {
      const err = new Error('Plan request not found')
      err.statusCode = 404
      throw err
    }

    if (oldReq.payment_status !== 'success' || oldReq.status !== 'active') {
      const err = new Error('Only an active paid plan can be upgraded.')
      err.statusCode = 422
      throw err
    }
    if (oldReq.upgraded_to_request_id) {
      const err = new Error('This plan has already been upgraded.')
      err.statusCode = 409
      throw err
    }

    const pendingUpgrade = await ClientPlanRequest.findOne({
      where: {
        upgraded_from_request_id: oldReq.id,
        status: { [Op.ne]: 'cancelled' },
      },
      transaction: t,
    })
    if (pendingUpgrade) {
      const err = new Error(`An upgrade request (${pendingUpgrade.request_number}) for this plan is already in progress.`)
      err.statusCode = 409
      throw err
    }

    const targetPlan = await Plan.findOne({
      where: { slug: targetPlanSlug, is_active: true },
      transaction: t,
    })
    if (!targetPlan) {
      const err = new Error('Selected upgrade plan not found or inactive.')
      err.statusCode = 404
      throw err
    }

    const oldDeal = Number(oldReq.deal_amount || 0)
    const newDeal = Number(targetPlan.deal_amount_paise || targetPlan.price_paise || 0)
    if (newDeal <= oldDeal) {
      const err = new Error(`Please select a higher plan than ${oldReq.plan_name} to upgrade.`)
      err.statusCode = 422
      throw err
    }

    const existingTarget = await ClientPlanRequest.findOne({
      where: {
        client_id: oldReq.client_id,
        plan_slug: targetPlan.slug,
        status: { [Op.in]: ['pending', 'active'] },
      },
      transaction: t,
    })
    if (existingTarget) {
      const err = new Error(`Client already has an active or pending request for ${targetPlan.name}.`)
      err.statusCode = 409
      throw err
    }

    let requestNumber = generateRequestNumber()
    let dupNum = await ClientPlanRequest.findOne({ where: { request_number: requestNumber }, transaction: t })
    while (dupNum) {
      requestNumber = generateRequestNumber()
      dupNum = await ClientPlanRequest.findOne({ where: { request_number: requestNumber }, transaction: t })
    }

    const assignedEmpId = oldReq.assigned_employee_id || null

    const diffPaise = Math.max(0, newDeal - oldDeal)
    const cleanTxId = transactionId?.trim() || null
    const upgradeGst = await getGstSettings({ now })
    const gstSnap = computePlanGstSnapshot(diffPaise, upgradeGst)
    const resolvedPaymentAmount = paymentAmountPaise !== undefined && paymentAmountPaise !== null
      ? Number(paymentAmountPaise)
      : (markPaymentSuccess ? gstSnap.payableAmountPaise : null)
    const upgradeTaxType = (upgradeGst.isGstApplicable || (diffPaise > 0 && resolvedPaymentAmount && resolvedPaymentAmount > diffPaise + 100))
      ? 'gst'
      : 'non_gst'

    const newReq = await ClientPlanRequest.create({
      request_number:            requestNumber,
      client_id:                 oldReq.client_id,
      assigned_employee_id:      assignedEmpId,
      plan_slug:                 targetPlan.slug,
      plan_name:                 targetPlan.name,
      deal_amount:               newDeal,
      daily_amount:              Number(targetPlan.associated_value_paise || 0) || null,
      upgraded_from_request_id:  oldReq.id,
      upgrade_difference_amount: diffPaise,
      gst_applied:               upgradeTaxType === 'gst',
      gst_rate_percent:          upgradeTaxType === 'gst' ? (gstSnap.gstRatePercent || upgradeGst.gstRatePercent || 18) : 0,
      gst_amount_paise:          upgradeTaxType === 'gst' ? gstSnap.gstAmountPaise : 0,
      payable_amount_paise:      upgradeTaxType === 'gst' ? (gstSnap.payableAmountPaise || resolvedPaymentAmount || diffPaise) : diffPaise,
      tax_type:                  upgradeTaxType,
      transaction_id:            cleanTxId,
      payment_amount:            resolvedPaymentAmount,
      payment_notes:             notes?.trim() || `Upgraded from ${oldReq.plan_name} (${oldReq.request_number})`,
      payment_status:            markPaymentSuccess ? 'success' : 'pending',
      status:                    markPaymentSuccess ? 'active' : 'pending',
      payment_marked_at:         markPaymentSuccess ? now : null,
      payment_marked_by:         markPaymentSuccess ? actorUserId : null,
    }, { transaction: t })

    if (markPaymentSuccess) {
      await finalizeUpgradeTransition(oldReq, newReq, now, t)
    }

    await t.commit()

    let autoInvoice = null
    if (markPaymentSuccess) {
      try {
        await creditReferralBonusIfEligible({
          referredClientId: oldReq.client_id,
          planRequestId: newReq.id,
          actorUserId,
          req,
        })
      } catch (refErr) {
        console.warn('⚠ Referral bonus trigger on plan upgrade failed:', refErr.message)
      }
      try {
        const invRes = await createAutoInvoiceForPlanRequest({
          planRequest: newReq,
          explicitPaidPaise: paymentAmountPaise !== undefined && paymentAmountPaise !== null ? Number(paymentAmountPaise) : null,
          actorUserId,
          now,
          req,
        })
        if (invRes?.invoice) {
          autoInvoice = {
            id: invRes.invoice.id,
            invoiceNumber: invRes.invoice.invoice_number,
            invoiceType: invRes.invoice.invoice_type,
            created: invRes.created,
          }
        }
      } catch (invErr) {
        console.warn('⚠ Auto invoice creation on plan upgrade failed:', invErr.message)
      }
    }

    await audit({
      actorUserId,
      action:      markPaymentSuccess ? 'PLAN_UPGRADED' : 'PLAN_UPGRADE_REQUESTED',
      entityType:  'client_plan_request',
      entityId:    newReq.id,
      metadata: {
        clientId:      oldReq.client_id,
        fromRequestId: oldReq.id,
        fromPlanSlug:  oldReq.plan_slug,
        toRequestId:   newReq.id,
        toPlanSlug:    targetPlan.slug,
        requestNumber,
        transactionId: cleanTxId,
        diffPaise,
        markPaymentSuccess,
      },
      req,
    })

    return { oldReq, newReq }
  } catch (err) {
    if (!t.finished) await t.rollback()
    throw err
  }
}

// ── Mark payment status (employee/admin) ──────────────────────────────────────
exports.markPayment = async (req, res, next) => {
  try {
    const { paymentStatus, notes, paymentAmount, transactionId, taxType } = req.body
    if (!['success', 'failed', 'pending'].includes(paymentStatus)) {
      return res.status(422).json({ success: false, message: 'paymentStatus must be success, failed, or pending' })
    }

    const rPreview = await ClientPlanRequest.findByPk(req.params.id)
    if (!rPreview) return res.status(404).json({ success: false, message: 'Plan request not found' })

    // Employee can only update their own requests
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp || rPreview.assigned_employee_id !== emp.id) {
        return res.status(403).json({ success: false, message: 'Access denied' })
      }
    }

    const now = new Date()
    if (paymentStatus === 'success' && rPreview.upgraded_from_request_id) {
      await syncDailyWalletPayouts({ clientId: rPreview.client_id, now })
    }

    const t = await sequelize.transaction()
    try {
      const r = await ClientPlanRequest.findByPk(req.params.id, { transaction: t, lock: t.LOCK.UPDATE })
      if (!r) {
        await t.rollback()
        return res.status(404).json({ success: false, message: 'Plan request not found' })
      }

      const updateData = {
        payment_status:    paymentStatus,
        payment_marked_at: now,
        payment_marked_by: req.userId,
        payment_notes:     notes || null,
        status:            paymentStatus === 'success' ? 'active' : paymentStatus === 'failed' ? 'cancelled' : 'pending',
      }

      // Store payment amount and preserve/save explicit tax_type for THIS payment without mutating from unrelated config toggles
      if (paymentStatus === 'success') {
        const liveGst = await getGstSettings({ now })
        let basePaise = Number(r.upgrade_difference_amount || r.deal_amount || 0)
        if (!basePaise && r.plan_slug) {
          const pRow = await Plan.findOne({ where: { slug: r.plan_slug }, transaction: t })
          if (pRow) {
            basePaise = Number(pRow.deal_amount_paise || pRow.price_paise || 0)
            if (!r.deal_amount && basePaise > 0) updateData.deal_amount = basePaise
          }
        }
        const paidInput = (paymentAmount !== undefined && paymentAmount !== null)
          ? Number(paymentAmount)
          : (r.payment_amount ? Number(r.payment_amount) : null)

        const requestedTaxType = (taxType === 'gst' || taxType === 'non_gst') ? taxType : null
        const existingSavedTaxType = (r.tax_type === 'gst' || r.tax_type === 'non_gst')
          ? r.tax_type
          : (r.gst_applied === true ? 'gst' : (r.gst_applied === false ? 'non_gst' : null))

        // Priority:
        // 1) Paid amount strictly > base + ₹1 clearly collected GST
        // 2) Explicit taxType selected when confirming payment
        // 3) Plan request's own saved tax_type / gst_applied from submission time
        // 4) Legacy row with base-only paid -> non_gst, otherwise live GST setting
        let finalTaxType
        if (basePaise > 0 && paidInput && paidInput > basePaise + 100) {
          finalTaxType = 'gst'
        } else if (requestedTaxType) {
          finalTaxType = requestedTaxType
        } else if (existingSavedTaxType) {
          finalTaxType = existingSavedTaxType
        } else if (basePaise > 0 && paidInput && paidInput <= basePaise + 100) {
          finalTaxType = 'non_gst'
        } else {
          finalTaxType = liveGst.isGstApplicable ? 'gst' : 'non_gst'
        }

        const appliedRate = finalTaxType === 'gst'
          ? (Number(r.gst_rate_percent || 0) > 0
              ? Number(r.gst_rate_percent)
              : (Number(liveGst.gstRatePercent || 18) > 0 ? Number(liveGst.gstRatePercent) : 18))
          : 0
        const computedGstPaise = finalTaxType === 'gst' && basePaise > 0
          ? Math.round((basePaise * appliedRate) / 100)
          : 0
        const computedPayablePaise = finalTaxType === 'gst' && basePaise > 0
          ? (basePaise + computedGstPaise)
          : basePaise

        updateData.tax_type = finalTaxType
        updateData.gst_applied = finalTaxType === 'gst'
        updateData.gst_rate_percent = appliedRate
        updateData.gst_amount_paise = computedGstPaise
        updateData.payable_amount_paise = computedPayablePaise || paidInput || null

        if (paymentAmount !== undefined && paymentAmount !== null) {
          updateData.payment_amount = Number(paymentAmount)
        } else if (!r.payment_amount) {
          updateData.payment_amount = (finalTaxType === 'gst' && r.payable_amount_paise)
            ? Number(r.payable_amount_paise)
            : (computedPayablePaise || basePaise || null)
        }
      } else if (paymentAmount !== undefined && paymentAmount !== null) {
        updateData.payment_amount = paymentAmount
      }
      if (transactionId !== undefined) updateData.transaction_id = transactionId || null

      await r.update(updateData, { transaction: t })

      // If this plan request is an upgrade and payment just succeeded, finalize old plan transition cleanly
      if (paymentStatus === 'success' && r.upgraded_from_request_id) {
        const oldReq = await ClientPlanRequest.findByPk(r.upgraded_from_request_id, {
          transaction: t,
          lock: t.LOCK.UPDATE,
        })
        if (oldReq) {
          await finalizeUpgradeTransition(oldReq, r, now, t)
        }
      }

      await t.commit()

      let referralCredit = null
      let autoInvoice = null
      if (paymentStatus === 'success') {
        try {
          referralCredit = await creditReferralBonusIfEligible({
            referredClientId: r.client_id,
            planRequestId: r.id,
            actorUserId: req.userId,
            req,
          })
        } catch (refErr) {
          console.warn('⚠ Referral bonus trigger on markPayment failed:', refErr.message)
        }
        try {
          const invRes = await createAutoInvoiceForPlanRequest({
            planRequest: r,
            explicitPaidPaise: paymentAmount !== undefined ? paymentAmount : null,
            actorUserId: req.userId,
            now,
            req,
          })
          if (invRes?.invoice) {
            autoInvoice = {
              id: invRes.invoice.id,
              invoiceNumber: invRes.invoice.invoice_number,
              invoiceType: invRes.invoice.invoice_type,
              created: invRes.created,
            }
            if (paymentAmount === undefined && !r.payment_amount && invRes.invoice.total_amount_paise) {
              await r.update({ payment_amount: invRes.invoice.total_amount_paise })
            }
          }
        } catch (invErr) {
          console.warn('⚠ Auto invoice creation on markPayment failed:', invErr.message)
        }
      }

      await audit({
        actorUserId: req.userId,
        action:      `PLAN_PAYMENT_${paymentStatus.toUpperCase()}`,
        entityType:  'client_plan_request',
        entityId:    r.id,
        metadata:    { planSlug: r.plan_slug, clientId: r.client_id, notes, paymentAmount, transactionId, autoInvoice },
        req,
      })

      res.json({
        success: true,
        message: `Payment marked as ${paymentStatus}`,
        data: { paymentStatus, referralCredited: Boolean(referralCredit?.credited), autoInvoice },
      })
    } catch (innerErr) {
      if (!t.finished) await t.rollback()
      throw innerErr
    }
  } catch (err) { next(err) }
}

// ── Upgrade plan request (employee/admin) ─────────────────────────────────────
exports.upgradePlanRequest = async (req, res, next) => {
  try {
    const { targetPlanSlug, transactionId, paymentAmount, markPaymentSuccess, notes } = req.body
    if (!targetPlanSlug) {
      return res.status(422).json({ success: false, message: 'targetPlanSlug is required' })
    }

    let checkEmployeeId = null
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp) return res.status(403).json({ success: false, message: 'No employee profile found' })
      checkEmployeeId = emp.id
    }

    const { newReq } = await performPlanUpgrade({
      oldRequestId:       req.params.id,
      targetPlanSlug,
      transactionId,
      paymentAmountPaise: paymentAmount !== undefined && paymentAmount !== null ? Number(paymentAmount) : undefined,
      markPaymentSuccess: Boolean(markPaymentSuccess),
      actorUserId:        req.userId,
      notes,
      checkEmployeeId,
      req,
    })

    res.status(201).json({
      success: true,
      message: markPaymentSuccess
        ? `Plan upgraded to ${newReq.plan_name} and activated. Previous plan record remains preserved.`
        : `Upgrade request (${newReq.request_number}) created for ${newReq.plan_name}.`,
      data: {
        requestId:          newReq.id,
        requestNumber:      newReq.request_number,
        planSlug:           newReq.plan_slug,
        planName:           newReq.plan_name,
        gstApplied:         Boolean(newReq.gst_applied),
        gstRatePercent:     Number(newReq.gst_rate_percent || 0),
        gstAmountPaise:     Number(newReq.gst_amount_paise || 0),
        payableAmountPaise: Number(newReq.payable_amount_paise || 0),
        taxType:            newReq.tax_type || (newReq.gst_applied ? 'gst' : 'non_gst'),
        status:             newReq.status,
        paymentStatus:      newReq.payment_status,
      },
    })
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message })
    }
    next(err)
  }
}

// ── Client helper: find client linked to req.user ─────────────────────────────
async function findClientByUser(user) {
  const email = user?.email?.toLowerCase().trim()
  const phone = user?.phone?.trim()
  const conds = []
  if (email) conds.push({ email })
  if (phone) conds.push({ mobile: phone })
  if (!conds.length) return null
  return Client.findOne({ where: { [Op.or]: conds } })
}

// ── Client: Add a new plan request under own existing profile (same or different plan) ──
exports.clientCreatePlanRequest = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const client = await findClientByUser(req.user)
    if (!client) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Client profile not found' })
    }

    const planSlug = String(req.body?.planSlug || '').trim()
    if (!planSlug) {
      await t.rollback()
      return res.status(422).json({ success: false, message: 'planSlug is required' })
    }

    const plan = await Plan.findOne({
      where: { slug: planSlug, is_active: true },
      transaction: t,
    })
    if (!plan) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Selected plan not found or inactive.' })
    }

    let requestNumber = generateRequestNumber()
    let existing = await ClientPlanRequest.findOne({ where: { request_number: requestNumber }, transaction: t })
    while (existing) {
      requestNumber = generateRequestNumber()
      existing = await ClientPlanRequest.findOne({ where: { request_number: requestNumber }, transaction: t })
    }

    const cleanTxId = req.body?.transactionId?.trim() || null
    const cleanNotes = req.body?.notes?.trim() || null
    const dealPaise = Number(plan.deal_amount_paise || plan.price_paise || 0) || null
    const dailyPaise = Number(plan.associated_value_paise || 0) || null
    const gstSettings = await getGstSettings()
    const gstSnap = computePlanGstSnapshot(dealPaise || 0, gstSettings)

    const planRequest = await ClientPlanRequest.create({
      request_number:       requestNumber,
      client_id:            client.id,
      assigned_employee_id: null,
      plan_slug:            plan.slug,
      plan_name:            plan.name,
      deal_amount:          dealPaise,
      daily_amount:         dailyPaise,
      gst_applied:          gstSnap.gstApplied,
      gst_rate_percent:     gstSnap.gstRatePercent,
      gst_amount_paise:     gstSnap.gstAmountPaise,
      payable_amount_paise: gstSnap.payableAmountPaise,
      tax_type:             gstSnap.gstApplied ? 'gst' : 'non_gst',
      transaction_id:       cleanTxId,
      payment_notes:        cleanNotes,
      payment_status:       'pending',
      status:               'pending',
    }, { transaction: t })

    await t.commit()

    await audit({
      actorUserId: req.userId,
      action:      'PLAN_REQUEST_CREATED',
      entityType:  'client_plan_request',
      entityId:    planRequest.id,
      metadata:    {
        clientId:      client.id,
        planSlug:      plan.slug,
        planName:      plan.name,
        requestNumber,
        transactionId: cleanTxId,
        source:        'client_dashboard',
      },
      req,
    })

    res.status(201).json({
      success: true,
      message: `Plan request ${planRequest.request_number} added for ${plan.name}. It will activate once payment is verified.`,
      data: {
        requestId:     planRequest.id,
        requestNumber: planRequest.request_number,
        planSlug:      planRequest.plan_slug,
        planName:      planRequest.plan_name,
        dealAmount:         dealPaise,
        dailyAmount:        dailyPaise,
        gstApplied:         Boolean(planRequest.gst_applied),
        gstRatePercent:     Number(planRequest.gst_rate_percent || 0),
        gstAmountPaise:     Number(planRequest.gst_amount_paise || 0),
        payableAmountPaise: Number(planRequest.payable_amount_paise || 0),
        taxType:            planRequest.tax_type || (planRequest.gst_applied ? 'gst' : 'non_gst'),
        transactionId:      planRequest.transaction_id,
        paymentStatus: planRequest.payment_status,
        status:        planRequest.status,
      },
    })
  } catch (err) {
    if (t && !t.finished) {
      try { await t.rollback() } catch { /* ignore */ }
    }
    next(err)
  }
}

// ── Client: Request upgrade of own active plan ────────────────────────────────
exports.clientUpgradePlanRequest = async (req, res, next) => {
  try {
    const client = await findClientByUser(req.user)
    if (!client) {
      return res.status(404).json({ success: false, message: 'Client profile not found' })
    }

    const { targetPlanSlug, transactionId, notes } = req.body
    if (!targetPlanSlug) {
      return res.status(422).json({ success: false, message: 'targetPlanSlug is required' })
    }

    const { newReq } = await performPlanUpgrade({
      oldRequestId:       req.params.id,
      targetPlanSlug,
      transactionId,
      markPaymentSuccess: false,
      actorUserId:        req.userId,
      notes,
      checkClientId:      client.id,
      req,
    })

    res.status(201).json({
      success: true,
      message: `Upgrade request ${newReq.request_number} submitted for ${newReq.plan_name}. It will activate once payment is verified.`,
      data: {
        requestId:     newReq.id,
        requestNumber: newReq.request_number,
        planSlug:               newReq.plan_slug,
        planName:               newReq.plan_name,
        upgradeDifferencePaise: Number(newReq.upgrade_difference_amount || 0),
        gstApplied:             Boolean(newReq.gst_applied),
        gstRatePercent:         Number(newReq.gst_rate_percent || 0),
        gstAmountPaise:         Number(newReq.gst_amount_paise || 0),
        payableAmountPaise:     Number(newReq.payable_amount_paise || 0),
        taxType:                newReq.tax_type || (newReq.gst_applied ? 'gst' : 'non_gst'),
        transactionId:          newReq.transaction_id,
      },
    })
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message })
    }
    next(err)
  }
}

// ── Client: Save/update Transaction / UTR ID on own pending plan request ──────
exports.clientUpdateTransactionId = async (req, res, next) => {
  try {
    const client = await findClientByUser(req.user)
    if (!client) {
      return res.status(404).json({ success: false, message: 'Client profile not found' })
    }

    const txId = req.body?.transactionId?.trim()
    if (!txId) {
      return res.status(422).json({ success: false, message: 'Transaction / UTR ID is required' })
    }

    const planReq = await ClientPlanRequest.findByPk(req.params.id)
    if (!planReq || planReq.client_id !== client.id) {
      return res.status(404).json({ success: false, message: 'Plan request not found' })
    }
    if (planReq.payment_status === 'success') {
      return res.status(422).json({ success: false, message: 'Payment is already verified for this plan.' })
    }

    await planReq.update({ transaction_id: txId })

    await audit({
      actorUserId: req.userId,
      action:      'CLIENT_TRANSACTION_ID_SAVED',
      entityType:  'client_plan_request',
      entityId:    planReq.id,
      metadata:    { clientId: client.id, requestNumber: planReq.request_number, transactionId: txId },
      req,
    })

    res.json({
      success: true,
      message: 'Transaction / UTR ID saved successfully.',
      data: { transactionId: txId },
    })
  } catch (err) { next(err) }
}

// ── Add daily payout ──────────────────────────────────────────────────────────
exports.addDailyPayout = async (req, res, next) => {
  try {
    const { payoutDate, amount, notes, transactionReference, paymentMethod } = req.body
    if (!payoutDate || !amount) {
      return res.status(422).json({ success: false, message: 'payoutDate and amount required' })
    }

    const r = await ClientPlanRequest.findByPk(req.params.id)
    if (!r) return res.status(404).json({ success: false, message: 'Plan request not found' })

    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp || r.assigned_employee_id !== emp.id) {
        return res.status(403).json({ success: false, message: 'Access denied' })
      }
    }

    // Upsert — allow updating same day's payout
    const [payout, created] = await DailyPayout.findOrCreate({
      where: { plan_request_id: r.id, payout_date: payoutDate },
      defaults: {
        client_id:              r.client_id,
        assigned_employee_id:   r.assigned_employee_id,
        amount:                 amount,
        marked_by:              req.userId,
        notes:                  notes || null,
        transaction_reference:  transactionReference || null,
        payment_method:         paymentMethod || null,
      },
    })

    if (!created) {
      await payout.update({
        amount:                amount,
        marked_by:             req.userId,
        notes:                 notes || null,
        transaction_reference:  transactionReference || payout.transaction_reference,
        payment_method:        paymentMethod || payout.payment_method,
      })
    }

    await audit({
      actorUserId: req.userId,
      action:      'DAILY_PAYOUT_MARKED',
      entityType:  'daily_payout',
      entityId:    payout.id,
      metadata:    { planRequestId: r.id, clientId: r.client_id, payoutDate, amount },
      req,
    })

    res.json({
      success: true,
      message: created ? 'Daily payout recorded' : 'Daily payout updated',
      data:    { payout },
    })
  } catch (err) { next(err) }
}

// ── List daily payouts for a plan request ─────────────────────────────────────
exports.getDailyPayouts = async (req, res, next) => {
  try {
    const r = await ClientPlanRequest.findByPk(req.params.id)
    if (!r) return res.status(404).json({ success: false, message: 'Plan request not found' })

    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp || r.assigned_employee_id !== emp.id) {
        return res.status(403).json({ success: false, message: 'Access denied' })
      }
    }

    const payouts = await DailyPayout.findAll({
      where: { plan_request_id: req.params.id },
      order: [['payout_date', 'DESC']],
    })

    const totalPaid = payouts.reduce((sum, p) => sum + Number(p.amount), 0)

    res.json({ success: true, data: { payouts, totalPaid } })
  } catch (err) { next(err) }
}

// ── Assign/reassign employee ──────────────────────────────────────────────────
exports.assignEmployee = async (req, res, next) => {
  try {
    const { employeeId } = req.body
    const r = await ClientPlanRequest.findByPk(req.params.id)
    if (!r) return res.status(404).json({ success: false, message: 'Plan request not found' })

    // Validate employee is active if assigning
    if (employeeId) {
      const emp = await Employee.findByPk(employeeId, {
        include: [{ model: User, as: 'user', attributes: ['is_active'] }],
      })
      if (!emp) return res.status(404).json({ success: false, message: 'Employee not found' })
      if (!emp.user?.is_active) return res.status(422).json({ success: false, message: 'Cannot assign to inactive employee' })
    }

    // Update only this plan request — do NOT update Client.originating_employee_id
    // so that other existing plans of the client are not affected.
    await r.update({ assigned_employee_id: employeeId || null })

    await audit({
      actorUserId: req.userId,
      action:      'PLAN_REQUEST_ASSIGNED',
      entityType:  'client_plan_request',
      entityId:    r.id,
      metadata:    { employeeId: employeeId || null },
      req,
    })

    res.json({ success: true, message: 'Employee assigned', data: { employeeId } })
  } catch (err) { next(err) }
}

// ── Shared Payout Report & Passbook Ledger Builder ────────────────────────────
async function buildPayoutReportData({ startDate, endDate, clientId, search, user, userId }) {
  const dpWhere = {}
  const prWhere = { status: 'paid', request_type: 'payout_request' }

  if (startDate && endDate) {
    dpWhere.payout_date = { [Op.between]: [startDate, endDate] }
    prWhere.payout_date = { [Op.between]: [startDate, endDate] }
  } else if (startDate) {
    dpWhere.payout_date = { [Op.gte]: startDate }
    prWhere.payout_date = { [Op.gte]: startDate }
  } else if (endDate) {
    dpWhere.payout_date = { [Op.lte]: endDate }
    prWhere.payout_date = { [Op.lte]: endDate }
  }
  if (clientId) {
    dpWhere.client_id = clientId
    prWhere.client_id = clientId
  }

  let filterEmpId = null
  if (user.role === 'employee') {
    const emp = await Employee.findOne({ where: { user_id: userId } })
    if (!emp) {
      const err = new Error('No employee profile found')
      err.statusCode = 403
      throw err
    }
    filterEmpId = emp.id
    dpWhere.assigned_employee_id = emp.id
  }

  const [allEmployees, payouts, paidRequests, selectedClient] = await Promise.all([
    Employee.findAll({
      include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
    }),
    DailyPayout.findAll({
      where: dpWhere,
      include: [
        {
          model: ClientPlanRequest, as: 'planRequest',
          attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'assigned_employee_id'],
          include: [{
            model: Client, as: 'client',
            attributes: ['id', 'full_name', 'registration_id', 'mobile', 'email', 'originating_employee_id'],
          }],
        },
        {
          model: Client, as: 'client',
          attributes: ['id', 'full_name', 'registration_id', 'mobile', 'email', 'originating_employee_id'],
        },
      ],
      order: [['payout_date', 'DESC'], ['created_at', 'DESC']],
    }),
    PaymentRequest.findAll({
      where: prWhere,
      include: [
        {
          model: Client, as: 'client',
          attributes: ['id', 'full_name', 'registration_id', 'mobile', 'email', 'originating_employee_id'],
          include: [{
            model: ClientPlanRequest, as: 'planRequests',
            attributes: ['id', 'request_number', 'plan_name', 'status', 'payment_status', 'payment_marked_at', 'upgraded_at', 'wallet_end_date', 'upgraded_to_request_id', 'created_at'],
            where: { payment_status: 'success' },
            required: false,
          }],
          ...(filterEmpId ? { where: { originating_employee_id: filterEmpId }, required: true } : {}),
        },
        {
          model: ClientPlanRequest, as: 'planRequest',
          attributes: ['id', 'request_number', 'plan_name', 'assigned_employee_id'],
        },
      ],
      order: [['payout_date', 'DESC'], ['created_at', 'DESC']],
    }),
    clientId
      ? Client.findByPk(clientId, {
          include: [
            { model: ClientBankAccount, as: 'bankAccounts' },
            { model: ClientPlanRequest, as: 'planRequests', where: { payment_status: 'success' }, required: false },
          ],
        })
      : null,
  ])

  if (clientId && filterEmpId && selectedClient && selectedClient.originating_employee_id !== filterEmpId) {
    const err = new Error('Access denied')
    err.statusCode = 403
    throw err
  }

  const empMap = new Map()
  for (const e of allEmployees) {
    empMap.set(e.id, {
      employeeCode: e.employee_code,
      employeeName: e.user ? `${e.user.first_name} ${e.user.last_name}`.trim() : e.employee_code,
    })
  }

  const syncedDailyKeys = new Set(
    payouts.map(p => `${p.plan_request_id}::${p.payout_date}`)
  )

  let records = []

  for (const p of payouts) {
    const c = p.planRequest?.client || p.client
    const empId = p.assigned_employee_id || p.planRequest?.assigned_employee_id || c?.originating_employee_id
    const emp = empId ? empMap.get(empId) : null

    records.push({
      id:             p.id,
      payoutDate:     p.payout_date,
      amount:         Number(p.amount || 0),
      notes:          p.notes || null,
      transactionRef: p.transaction_reference || null,
      paymentMethod:  p.payment_method || null,
      requestNumber:  p.planRequest?.request_number || '—',
      planName:       p.planRequest?.plan_name || '—',
      clientId:       c?.id || p.client_id,
      clientName:     c?.full_name || 'Unknown',
      registrationId: c?.registration_id || '—',
      clientMobile:   c?.mobile || '',
      clientEmail:    c?.email || '',
      employeeCode:   emp?.employeeCode || null,
      employeeName:   emp?.employeeName || 'Direct / Unassigned',
    })
  }

  for (const pr of paidRequests) {
    const pDate = pr.payout_date || (pr.created_at ? new Date(pr.created_at).toISOString().slice(0, 10) : null)
    if (pr.plan_request_id && syncedDailyKeys.has(`${pr.plan_request_id}::${pDate}`)) {
      continue
    }
    const c = pr.client
    const empId = pr.planRequest?.assigned_employee_id || c?.originating_employee_id
    const emp = empId ? empMap.get(empId) : null
    const resolvedPlan = pr.planRequest || resolvePlanForPaymentRequest(c?.planRequests || [], pr)

    records.push({
      id:             pr.id,
      payoutDate:     pDate,
      amount:         Number(pr.approved_amount_paise ?? pr.amount_paise ?? 0),
      notes:          pr.admin_notes || pr.client_notes || null,
      transactionRef: pr.admin_transaction_ref || null,
      paymentMethod:  pr.payment_mode || null,
      requestNumber:  pr.request_number || '—',
      planName:       resolvedPlan?.plan_name || 'Wallet Payout',
      clientId:       c?.id || pr.client_id,
      clientName:     c?.full_name || 'Unknown',
      registrationId: c?.registration_id || '—',
      clientMobile:   c?.mobile || '',
      clientEmail:    c?.email || '',
      employeeCode:   emp?.employeeCode || null,
      employeeName:   emp?.employeeName || 'Direct / Unassigned',
    })
  }

  if (search && search.trim()) {
    const q = search.trim().toLowerCase()
    records = records.filter(r =>
      r.clientName?.toLowerCase().includes(q) ||
      r.registrationId?.toLowerCase().includes(q) ||
      r.clientMobile?.toLowerCase().includes(q) ||
      r.employeeName?.toLowerCase().includes(q) ||
      r.employeeCode?.toLowerCase().includes(q) ||
      r.planName?.toLowerCase().includes(q) ||
      r.requestNumber?.toLowerCase().includes(q) ||
      r.transactionRef?.toLowerCase().includes(q)
    )
  }

  records.sort((a, b) => String(b.payoutDate || '').localeCompare(String(a.payoutDate || '')))

  const dateSet = new Set()
  const clientSet = new Set()
  let totalAmount = 0

  for (const rec of records) {
    totalAmount += rec.amount
    if (rec.payoutDate) dateSet.add(rec.payoutDate)
    if (rec.clientId) clientSet.add(rec.clientId)
  }

  let clientProfile = null
  if (selectedClient) {
    const totalsMap = await getWalletTotalsByClientIds([selectedClient.id])
    const totals = totalsMap[selectedClient.id] || {}
    const bank = selectedClient.bankAccounts?.find(b => b.is_primary) || selectedClient.bankAccounts?.[0] || null
    const activePlans = (selectedClient.planRequests || [])
      .filter(pl => pl.status === 'active' && !pl.upgraded_to_request_id)
      .map(pl => ({
        id: pl.id,
        planName: pl.plan_name,
        requestNumber: pl.request_number || null,
        dealAmountPaise: Number(pl.deal_amount || pl.payment_amount || 0),
      }))

    clientProfile = {
      id: selectedClient.id,
      fullName: selectedClient.full_name,
      registrationId: selectedClient.registration_id,
      mobile: selectedClient.mobile,
      email: selectedClient.email,
      walletBalancePaise: Number(selectedClient.wallet_balance_paise || 0),
      totalEarningPaise: Number(totals.totalEarningPaise || 0),
      activePlans,
      activePlansLabel: activePlans.map(p => `${p.planName} (₹${Math.round(p.dealAmountPaise / 100).toLocaleString('en-IN')})`).join(', ') || null,
      bankInfo: bank ? {
        bankName: bank.bank_name,
        accountNumber: resolveFullAccountNumber(bank),
        ifscCode: bank.ifsc_code,
      } : null,
    }
  }

  return {
    totalAmount,
    totalEntries: records.length,
    activeDatesCount: dateSet.size,
    clientsBenefitedCount: clientSet.size,
    records,
    recentPayouts: records,
    clientProfile,
  }
}

// ── Payout Reports (admin/employee) ─────────────────────────────────────
// Returns unified payout records (DailyPayout + paid wallet PaymentRequests) with client, employee, plan, date, and amount
exports.getPayoutReport = async (req, res, next) => {
  try {
    const { startDate, endDate, clientId, search } = req.query
    const data = await buildPayoutReportData({
      startDate,
      endDate,
      clientId,
      search,
      user: req.user,
      userId: req.userId,
    })

    res.json({ success: true, data })
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message })
    }
    next(err)
  }
}

// ── Download Passbook-Style Payout Ledger PDF (admin/employee) ────────────────
exports.downloadPayoutLedgerPdf = async (req, res, next) => {
  try {
    const { startDate, endDate, clientId, search } = req.query
    const report = await buildPayoutReportData({
      startDate,
      endDate,
      clientId,
      search,
      user: req.user,
      userId: req.userId,
    })

    const pdfBuffer = await buildPayoutLedgerPdfBuffer({
      records: report.records,
      clientProfile: report.clientProfile,
      startDate: startDate || '',
      endDate: endDate || '',
      search: search || '',
      totalAmountPaise: report.totalAmount,
      clientsBenefitedCount: report.clientsBenefitedCount,
    })

    const safeTag = report.clientProfile
      ? `${report.clientProfile.registrationId || report.clientProfile.fullName}`.replace(/[^a-zA-Z0-9-_]/g, '_')
      : 'All-Clients'
    const filename = `Payout-Passbook-${safeTag}.pdf`

    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
    res.send(pdfBuffer)
  } catch (err) {
    if (err.statusCode) {
      return res.status(err.statusCode).json({ success: false, message: err.message })
    }
    next(err)
  }
}

// ── Monthly Plan Report ───────────────────────────────────────────────────────
// GET /api/v1/plan-requests/reports/monthly
// Returns overall summary cards + month-wise breakdown of plan requests
exports.getMonthlyReport = async (req, res, next) => {
  try {
    const { year, month } = req.query   // month = "01".."12" optional
    // Fetch ALL plan requests
    const all = await ClientPlanRequest.findAll({
      attributes: [
        'id', 'client_id', 'plan_slug', 'plan_name', 'deal_amount', 'daily_amount',
        'payment_status', 'status', 'request_number',
        'upgraded_from_request_id', 'upgraded_to_request_id', 'upgraded_at',
        'upgrade_difference_amount', 'payment_amount', 'payable_amount_paise',
        'gst_applied', 'gst_amount_paise', 'tax_type',
        'transaction_id', 'payment_marked_at', 'created_at',
        'assigned_employee_id',
      ],
      include: [
        {
          model: Client, as: 'client',
          attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'referred_by_client_id'],
        },
        {
          model: Employee, as: 'assignedEmployee',
          attributes: ['id', 'employee_code'],
          include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
        },
      ],
      order: [['created_at', 'DESC']],
    })

    // ── Summary stats: computed from ALL records regardless of year/month filter ─
    const now = new Date()
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`

    let totalPaidPlans = 0
    let totalReceivedAmount = 0
    let currentMonthPlans = 0
    let currentMonthReceivedAmount = 0
    let pendingPaymentPlans = 0
    let pendingPaymentAmount = 0

    for (const r of all) {
      const rowYM = r.created_at
        ? `${new Date(r.created_at).getFullYear()}-${String(new Date(r.created_at).getMonth() + 1).padStart(2, '0')}`
        : null

      // All paid (success + not cancelled) — includes active AND completed (upgraded)
      if (r.payment_status === 'success' && r.status !== 'cancelled') {
        totalPaidPlans++
        totalReceivedAmount += Number(r.payment_amount || r.deal_amount || 0)
      }
      // Current calendar month — success only
      if (rowYM === currentYearMonth && r.payment_status === 'success' && r.status !== 'cancelled') {
        currentMonthPlans++
        currentMonthReceivedAmount += Number(r.payment_amount || r.deal_amount || 0)
      }
      // Pending
      if (r.payment_status === 'pending' && r.status !== 'cancelled') {
        pendingPaymentPlans++
        pendingPaymentAmount += Number(r.deal_amount || 0)
      }
    }

    // ── Build per-month rows (year + month filter applied here) ──────────────
    const monthMap = new Map()

    for (const r of all) {
      if (!r.created_at) continue
      const d = new Date(r.created_at)
      const rowYear  = d.getFullYear()
      const rowMonth = d.getMonth() + 1  // 1-based

      if (year  && rowYear  !== parseInt(year))  continue
      if (month && rowMonth !== parseInt(month)) continue

      const monthKey = `${rowYear}-${String(rowMonth).padStart(2, '0')}`
      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, {
          month: monthKey,
          year: rowYear,
          monthLabel: d.toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
          totalRequests: 0,
          newRequests: 0,
          upgradedRequests: 0,
          paidRequests: 0,
          pendingRequests: 0,
          cancelledRequests: 0,
          totalDealAmount: 0,
          totalReceivedAmount: 0,
          paidDealAmount: 0,
          paidReceivedAmount: 0,
          pendingDealAmount: 0,
          entries: [],
        })
      }

      const m = monthMap.get(monthKey)
      m.totalRequests++

      const isUpgrade = Boolean(r.upgraded_from_request_id)
      if (isUpgrade) m.upgradedRequests++
      else m.newRequests++

      if (r.payment_status === 'success') {
        m.paidRequests++
        m.paidDealAmount     += Number(r.deal_amount || 0)
        m.paidReceivedAmount += Number(r.payment_amount || r.deal_amount || 0)
        m.totalReceivedAmount += Number(r.payment_amount || r.deal_amount || 0)
      } else if (r.payment_status === 'pending' && r.status !== 'cancelled') {
        m.pendingRequests++
        m.pendingDealAmount  += Number(r.deal_amount || 0)
      } else if (r.status === 'cancelled' || r.payment_status === 'failed') {
        m.cancelledRequests++
      }
      m.totalDealAmount += Number(r.deal_amount || 0)

      const referredByClientId = r.client?.referred_by_client_id || null

      m.entries.push({
        id:               r.id,
        requestNumber:    r.request_number,
        clientId:         r.client_id,
        clientName:       r.client?.full_name || '—',
        clientMobile:     r.client?.mobile || '—',
        registrationId:   r.client?.registration_id || '—',
        planName:         r.plan_name,
        planSlug:         r.plan_slug,
        dealAmount:       Number(r.deal_amount || 0),
        dailyAmount:      Number(r.daily_amount || 0),
        paymentStatus:    r.payment_status,
        status:           r.status,
        isUpgrade,
        upgradedFromId:   r.upgraded_from_request_id || null,
        upgradedToId:     r.upgraded_to_request_id || null,
        upgradedAt:       r.upgraded_at || null,
        upgradeDiffAmount: Number(r.upgrade_difference_amount || 0),
        paymentAmount:    Number(r.payment_amount || 0),
        transactionId:    r.transaction_id || null,
        paymentMarkedAt:  r.payment_marked_at || null,
        gstApplied:       Boolean(r.gst_applied),
        gstAmountPaise:   Number(r.gst_amount_paise || 0),
        taxType:          r.tax_type || null,
        assignedEmployeeId:   r.assigned_employee_id || null,
        assignedEmployeeCode: r.assignedEmployee?.employee_code || null,
        assignedEmployeeName: r.assignedEmployee?.user
          ? `${r.assignedEmployee.user.first_name} ${r.assignedEmployee.user.last_name}`
          : null,
        hasReferral:      Boolean(referredByClientId),
        referredByClientId,
        createdAt:        r.created_at,
      })
    }

    const months = [...monthMap.values()].sort((a, b) => b.month.localeCompare(a.month))

    const availableYears = [...new Set(
      all.map(r => r.created_at ? new Date(r.created_at).getFullYear() : null).filter(Boolean)
    )].sort((a, b) => b - a)

    // Months available for the selected year (for month dropdown)
    const availableMonths = year
      ? [...new Map(
          all
            .filter(r => r.created_at && new Date(r.created_at).getFullYear() === parseInt(year))
            .map(r => {
              const d = new Date(r.created_at)
              const val = String(d.getMonth() + 1).padStart(2, '0')
              return [val, {
                value: val,
                label: d.toLocaleString('en-IN', { month: 'long' }),
                num:   d.getMonth() + 1,
              }]
            })
        ).values()]
        .sort((a, b) => b.num - a.num)
      : []

    res.json({
      success: true,
      data: {
        summary: {
          totalPaidPlans,
          totalReceivedAmount,
          currentMonthPlans,
          currentMonthReceivedAmount,
          pendingPaymentPlans,
          pendingPaymentAmount,
        },
        months,
        availableYears,
        availableMonths,
        currentYearMonth,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Monthly Plan Report — PDF Download ───────────────────────────────────────
// GET /api/v1/plan-requests/reports/monthly/pdf
exports.getMonthlyReportPdf = async (req, res, next) => {
  try {
    const { year, month } = req.query
    const { buildPlanMonthlyReportPdf } = require('../utils/planMonthlyReportPdf')

    // Reuse the same data-building logic as getMonthlyReport
    const all = await ClientPlanRequest.findAll({
      attributes: [
        'id', 'client_id', 'plan_slug', 'plan_name', 'deal_amount', 'daily_amount',
        'payment_status', 'status', 'request_number',
        'upgraded_from_request_id', 'upgraded_to_request_id', 'upgraded_at',
        'upgrade_difference_amount', 'payment_amount', 'payable_amount_paise',
        'gst_applied', 'gst_amount_paise', 'tax_type',
        'transaction_id', 'payment_marked_at', 'created_at',
        'assigned_employee_id',
      ],
      include: [
        {
          model: Client, as: 'client',
          attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'referred_by_client_id'],
        },
        {
          model: Employee, as: 'assignedEmployee',
          attributes: ['id', 'employee_code'],
          include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
        },
      ],
      order: [['created_at', 'DESC']],
    })

    const monthMap = new Map()

    for (const r of all) {
      if (!r.created_at) continue
      const d = new Date(r.created_at)
      const rowYear  = d.getFullYear()
      const rowMonth = d.getMonth() + 1
      if (year  && rowYear  !== parseInt(year))  continue
      if (month && rowMonth !== parseInt(month)) continue

      const monthKey = `${rowYear}-${String(rowMonth).padStart(2, '0')}`
      if (!monthMap.has(monthKey)) {
        monthMap.set(monthKey, {
          month: monthKey,
          year: rowYear,
          monthLabel: d.toLocaleString('en-IN', { month: 'long', year: 'numeric' }),
          entries: [],
        })
      }

      const referredByClientId = r.client?.referred_by_client_id || null
      const isUpgrade = Boolean(r.upgraded_from_request_id)

      monthMap.get(monthKey).entries.push({
        id:               r.id,
        requestNumber:    r.request_number,
        clientId:         r.client_id,
        clientName:       r.client?.full_name || '—',
        clientMobile:     r.client?.mobile || '—',
        registrationId:   r.client?.registration_id || '—',
        planName:         r.plan_name,
        planSlug:         r.plan_slug,
        dealAmount:       Number(r.deal_amount || 0),
        dailyAmount:      Number(r.daily_amount || 0),
        paymentStatus:    r.payment_status,
        status:           r.status,
        isUpgrade,
        upgradeDiffAmount: Number(r.upgrade_difference_amount || 0),
        paymentAmount:    Number(r.payment_amount || 0),
        transactionId:    r.transaction_id || null,
        paymentMarkedAt:  r.payment_marked_at || null,
        gstApplied:       Boolean(r.gst_applied),
        gstAmountPaise:   Number(r.gst_amount_paise || 0),
        taxType:          r.tax_type || null,
        assignedEmployeeName: r.assignedEmployee?.user
          ? `${r.assignedEmployee.user.first_name} ${r.assignedEmployee.user.last_name}`
          : null,
        assignedEmployeeCode: r.assignedEmployee?.employee_code || null,
        hasReferral:      Boolean(referredByClientId),
        createdAt:        r.created_at,
      })
    }

    const months = [...monthMap.values()].sort((a, b) => b.month.localeCompare(a.month))

    const generatedBy = req.user
      ? `${req.user.first_name || ''} ${req.user.last_name || ''}`.trim() || req.user.email || ''
      : ''

    const pdfBuffer = await buildPlanMonthlyReportPdf({
      months,
      filterYear:  year  || '',
      filterMonth: month || '',
      generatedBy,
    })

    const fileName = `Plan-Received-Ledger${year ? `-${year}` : ''}${month ? `-${month}` : ''}.pdf`
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`)
    res.setHeader('Content-Length', pdfBuffer.length)
    res.end(pdfBuffer)
  } catch (err) {
    next(err)
  }
}

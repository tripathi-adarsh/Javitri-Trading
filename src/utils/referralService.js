'use strict'
const crypto = require('crypto')
const { Op } = require('sequelize')
const {
  sequelize,
  Plan,
  Client,
  ClientKYC,
  ClientPlanRequest,
  ClientReferral,
  WalletTransaction,
} = require('../models/index')
const { toISTDateISO } = require('./walletService')
const { audit } = require('./auditLogger')

/**
 * Generates a unique referral code (JVT-REF-XXXXXX).
 */
async function generateUniqueReferralCode(transaction = null) {
  for (let i = 0; i < 20; i++) {
    const token = crypto.randomBytes(3).toString('hex').toUpperCase()
    const code = `JVT-REF-${token}`
    const exists = await Client.findOne({
      where: { referral_code: code },
      attributes: ['id'],
      transaction,
    })
    if (!exists) return code
  }
  return `JVT-REF-${Date.now().toString(36).toUpperCase().slice(-6)}`
}

/**
 * Ensures an existing client record has a referral_code populated.
 */
async function ensureClientReferralCode(client, transaction = null) {
  if (!client) return null
  if (client.referral_code) return client.referral_code
  const code = await generateUniqueReferralCode(transaction)
  await client.update({ referral_code: code }, { transaction })
  return code
}

/**
 * Finds a referrer Client by referral_code (primary) or registration_id.
 */
async function findReferrerByCode(rawCode, transaction = null) {
  const clean = String(rawCode || '').trim().toUpperCase()
  if (!clean) return null
  return Client.findOne({
    where: {
      [Op.or]: [
        { referral_code: clean },
        { registration_id: clean },
      ],
    },
    transaction,
  })
}

/**
 * Lists per-plan referral rewards configured by Admin (no global default).
 */
async function getPlanReferralRewards({ activeOnly = false, transaction = null } = {}) {
  const where = activeOnly ? { is_active: true } : {}
  const plans = await Plan.findAll({
    where,
    order: [['sort_order', 'ASC']],
    attributes: ['id', 'slug', 'name', 'deal_amount_paise', 'referral_bonus_paise', 'is_active'],
    transaction,
  })

  return plans.map(p => {
    const bonusPaise = Number(p.referral_bonus_paise || 0)
    return {
      id:                 p.id,
      slug:               p.slug,
      name:               p.name,
      dealAmountINR:      Number(p.deal_amount_paise || 0) / 100,
      isActive:           Boolean(p.is_active),
      referralBonusPaise: bonusPaise,
      referralBonusINR:   bonusPaise > 0 ? bonusPaise / 100 : 0,
    }
  })
}

/**
 * Credits the plan-specific referral bonus to the referrer client's wallet if and only if:
 *  1. Referred client has a pending ClientReferral record
 *  2. Referred client's KYC is verified ('verified')
 *  3. Referred client has at least one plan request with payment_status === 'success' (not cancelled)
 *  4. The enrolled Plan has an Admin-configured referral_bonus_paise > 0 (no default ₹500 fallback)
 *  5. Bonus has not already been credited (idempotent via credit_key = REFERRAL:<referredClientId>)
 *
 * Safe to invoke from BOTH KYC approval and Plan Payment confirmation.
 */
async function creditReferralBonusIfEligible({ referredClientId, planRequestId = null, actorUserId = null, req = null } = {}) {
  if (!referredClientId) return { credited: false, reason: 'missing_client_id' }

  const t = await sequelize.transaction()
  let auditPayload = null

  try {
    const referral = await ClientReferral.findOne({
      where: { referred_client_id: referredClientId },
      transaction: t,
      lock: t.LOCK.UPDATE,
    })
    if (!referral || referral.status !== 'pending') {
      await t.rollback()
      return { credited: false, reason: referral ? `status_${referral.status}` : 'no_referral' }
    }

    const kyc = await ClientKYC.findOne({
      where: { client_id: referredClientId },
      transaction: t,
    })
    if (!kyc || kyc.verification_status !== 'verified') {
      await t.rollback()
      return { credited: false, reason: 'kyc_not_verified' }
    }

    const paidPlanWhere = {
      client_id: referredClientId,
      payment_status: 'success',
      status: { [Op.ne]: 'cancelled' },
    }
    if (planRequestId) paidPlanWhere.id = planRequestId

    let paidPlan = await ClientPlanRequest.findOne({
      where: paidPlanWhere,
      order: [['payment_marked_at', 'ASC'], ['created_at', 'ASC']],
      transaction: t,
    })
    if (!paidPlan && planRequestId) {
      paidPlan = await ClientPlanRequest.findOne({
        where: {
          client_id: referredClientId,
          payment_status: 'success',
          status: { [Op.ne]: 'cancelled' },
        },
        order: [['payment_marked_at', 'ASC'], ['created_at', 'ASC']],
        transaction: t,
      })
    }
    if (!paidPlan) {
      await t.rollback()
      return { credited: false, reason: 'payment_not_success' }
    }

    const creditKey = `REFERRAL:${referredClientId}`
    const existingTxn = await WalletTransaction.findOne({
      where: { credit_key: creditKey },
      transaction: t,
    })
    if (existingTxn) {
      await referral.update({
        status: 'credited',
        plan_request_id: referral.plan_request_id || paidPlan.id,
        wallet_transaction_id: existingTxn.id,
        reward_paise: Number(existingTxn.amount_paise || 0),
        credited_at: referral.credited_at || existingTxn.created_at || new Date(),
      }, { transaction: t })
      await t.commit()
      return { credited: false, reason: 'already_credited' }
    }

    // Look up the Admin-configured referral bonus on the enrolled Plan (no global default)
    const enrolledPlan = await Plan.findOne({
      where: { slug: paidPlan.plan_slug },
      attributes: ['id', 'slug', 'name', 'referral_bonus_paise'],
      transaction: t,
    })
    const rewardPaise = Number(enrolledPlan?.referral_bonus_paise || 0)
    if (!Number.isFinite(rewardPaise) || rewardPaise <= 0) {
      await t.rollback()
      return { credited: false, reason: 'no_plan_referral_bonus' }
    }

    const referrer = await Client.findByPk(referral.referrer_client_id, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    })
    if (!referrer) {
      await t.rollback()
      return { credited: false, reason: 'referrer_not_found' }
    }

    const referredClient = await Client.findByPk(referredClientId, {
      attributes: ['id', 'full_name', 'registration_id'],
      transaction: t,
    })

    const now = new Date()
    const newBalance = Number(referrer.wallet_balance_paise || 0) + rewardPaise
    await referrer.update({ wallet_balance_paise: newBalance }, { transaction: t })

    const referredLabel = referredClient?.full_name
      ? `${referredClient.full_name}${referredClient.registration_id ? ` (${referredClient.registration_id})` : ''}`
      : 'Referred Client'

    const wt = await WalletTransaction.create({
      client_id:           referrer.id,
      plan_request_id:     paidPlan.id,
      referral_id:         referral.id,
      transaction_type:    'credit',
      source:              'referral_bonus',
      amount_paise:        rewardPaise,
      balance_after_paise: newBalance,
      credit_date:         toISTDateISO(now),
      credit_key:          creditKey,
      description:         `Referral Amount — ${referredLabel} enrolled in ${paidPlan.plan_name}`,
    }, { transaction: t })

    await referral.update({
      status:                'credited',
      plan_request_id:       paidPlan.id,
      reward_paise:          rewardPaise,
      wallet_transaction_id: wt.id,
      credited_at:           now,
    }, { transaction: t })

    auditPayload = {
      actorUserId,
      action:      'REFERRAL_BONUS_CREDITED',
      entityType:  'client_referral',
      entityId:    referral.id,
      metadata:    {
        referrerClientId: referrer.id,
        referredClientId,
        planRequestId: paidPlan.id,
        planSlug: paidPlan.plan_slug,
        planName: paidPlan.plan_name,
        rewardPaise,
        walletTransactionId: wt.id,
      },
      req,
    }

    await t.commit()
  } catch (err) {
    if (!t.finished) {
      try { await t.rollback() } catch { /* ignore */ }
    }
    if (err?.name === 'SequelizeUniqueConstraintError') {
      return { credited: false, reason: 'already_credited' }
    }
    throw err
  }

  if (auditPayload) {
    try { await audit(auditPayload) } catch { /* non-blocking */ }
  }

  return {
    credited: true,
    rewardPaise: auditPayload?.metadata?.rewardPaise || 0,
    referrerClientId: auditPayload?.metadata?.referrerClientId || null,
  }
}

module.exports = {
  generateUniqueReferralCode,
  ensureClientReferralCode,
  findReferrerByCode,
  getPlanReferralRewards,
  creditReferralBonusIfEligible,
  creditManualReferralBonus,
}

/**
 * Credits a Referral Amount for a SPECIFIC plan request (new plan or upgrade).
 * Admin explicitly sets the amount (amountPaise). Uses per-plan-request credit_key
 * so the same plan request cannot be credited twice.
 */
async function creditManualReferralBonus({ planRequestId, amountPaise, actorUserId = null, req = null } = {}) {
  if (!planRequestId) throw new Error('planRequestId is required')
  const rewardPaise = Math.round(Number(amountPaise || 0))
  if (!Number.isFinite(rewardPaise) || rewardPaise <= 0) throw new Error('Amount must be a positive number')

  const t = await sequelize.transaction()
  let auditPayload = null

  try {
    // Find the plan request
    const planRequest = await ClientPlanRequest.findByPk(planRequestId, { transaction: t })
    if (!planRequest) throw new Error('Plan request not found')
    if (planRequest.payment_status !== 'success') throw new Error('Plan payment is not confirmed yet')

    // Find referred client's referral record
    // If no record exists yet (client registered without referral), throw clear error
    const referredClientRecord = await Client.findByPk(planRequest.client_id, {
      attributes: ['id', 'full_name', 'registration_id', 'referred_by_client_id'],
      transaction: t,
    })
    if (!referredClientRecord?.referred_by_client_id) {
      await t.rollback()
      throw new Error('This client was not registered via a referral link.')
    }

    let referral = await ClientReferral.findOne({
      where: { referred_client_id: planRequest.client_id },
      transaction: t,
      lock: t.LOCK.UPDATE,
    })

    // Auto-create ClientReferral record if missing (edge case: old data before referral tracking)
    if (!referral) {
      referral = await ClientReferral.create({
        referrer_client_id: referredClientRecord.referred_by_client_id,
        referred_client_id: planRequest.client_id,
        referral_code_used: 'MANUAL',
        status:             'pending',
        reward_paise:       0,
      }, { transaction: t })
    }

    // Find referrer
    const referrer = await Client.findByPk(referral.referrer_client_id, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    })
    if (!referrer) throw new Error('Referrer client not found')

    // Idempotency: one manual credit per plan request
    const creditKey = `REFERRAL:MANUAL:${planRequestId}`
    const existing = await WalletTransaction.findOne({ where: { credit_key: creditKey }, transaction: t })
    if (existing) {
      await t.rollback()
      return { credited: false, reason: 'already_credited', existingAmountPaise: Number(existing.amount_paise) }
    }

    // Get referred client info for description (already fetched above)
    const referredLabel = referredClientRecord?.full_name
      ? `${referredClientRecord.full_name}${referredClientRecord.registration_id ? ` (${referredClientRecord.registration_id})` : ''}`
      : 'Referred Client'

    const now = new Date()
    const newBalance = Number(referrer.wallet_balance_paise || 0) + rewardPaise
    await referrer.update({ wallet_balance_paise: newBalance }, { transaction: t })

    const wt = await WalletTransaction.create({
      client_id:           referrer.id,
      plan_request_id:     planRequest.id,
      referral_id:         referral.id,
      transaction_type:    'credit',
      source:              'referral_bonus',
      amount_paise:        rewardPaise,
      balance_after_paise: newBalance,
      credit_date:         toISTDateISO(now),
      credit_key:          creditKey,
      description:         `Referral Amount — ${referredLabel} in ${planRequest.plan_name}`,
    }, { transaction: t })

    // Update referral record — mark credited if still pending, otherwise just link transaction
    if (referral.status === 'pending') {
      await referral.update({
        status:                'credited',
        plan_request_id:       planRequest.id,
        reward_paise:          Number(referral.reward_paise || 0) + rewardPaise,
        wallet_transaction_id: wt.id,
        credited_at:           now,
      }, { transaction: t })
    }

    auditPayload = {
      actorUserId,
      action:     'REFERRAL_BONUS_MANUAL_CREDIT',
      entityType: 'client_referral',
      entityId:   referral.id,
      metadata:   {
        referrerClientId:  referrer.id,
        referredClientId:  planRequest.client_id,
        planRequestId,
        planName:          planRequest.plan_name,
        rewardPaise,
        walletTransactionId: wt.id,
        manual:            true,
      },
      req,
    }

    await t.commit()
  } catch (err) {
    if (!t.finished) { try { await t.rollback() } catch { /* ignore */ } }
    if (err?.name === 'SequelizeUniqueConstraintError') {
      return { credited: false, reason: 'already_credited' }
    }
    throw err
  }

  if (auditPayload) { try { await audit(auditPayload) } catch { /* non-blocking */ } }

  return { credited: true, rewardPaise, referrerClientId: auditPayload?.metadata?.referrerClientId }
}

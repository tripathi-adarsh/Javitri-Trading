'use strict'
const { Plan, Client, ClientKYC, ClientPlanRequest, ClientReferral } = require('../models/index')
const {
  findReferrerByCode,
  getPlanReferralRewards,
  creditManualReferralBonus,
} = require('../utils/referralService')
const { audit } = require('../utils/auditLogger')

// ── Public: Validate referral code (non-mandatory, for UI feedback) ─────────
exports.validateCode = async (req, res, next) => {
  try {
    const code = String(req.query.code || '').trim()
    if (!code) {
      return res.status(422).json({ success: false, message: 'Referral code is required' })
    }
    const referrer = await findReferrerByCode(code)
    if (!referrer) {
      return res.status(404).json({ success: false, message: 'Referral code not found' })
    }
    res.json({
      success: true,
      data: {
        valid:        true,
        referralCode: referrer.referral_code || referrer.registration_id,
        referrerName: referrer.full_name,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: Get per-plan referral reward settings (no global default) ─────────
exports.getSettings = async (_req, res, next) => {
  try {
    const plans = await getPlanReferralRewards()
    res.json({
      success: true,
      data: {
        mode: 'per_plan',
        plans,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: Update per-plan referral reward amount (INR) ───────────────────────
exports.updateSettings = async (req, res, next) => {
  try {
    const { planId, planSlug, referralBonusINR } = req.body

    if (!planId && !planSlug) {
      return res.status(422).json({
        success: false,
        message: 'planId or planSlug is required to configure per-plan referral amount',
      })
    }

    const plan = planId
      ? await Plan.findByPk(planId)
      : await Plan.findOne({ where: { slug: planSlug } })

    if (!plan) {
      return res.status(404).json({ success: false, message: 'Plan not found' })
    }

    let nextPaise = null
    if (referralBonusINR !== null && referralBonusINR !== undefined && referralBonusINR !== '') {
      const amountINR = Number(referralBonusINR)
      if (!Number.isFinite(amountINR) || amountINR < 0) {
        return res.status(422).json({
          success: false,
          message: 'Referral bonus amount must be 0 or a positive number',
        })
      }
      nextPaise = amountINR > 0 ? Math.round(amountINR * 100) : null
    }

    await plan.update({ referral_bonus_paise: nextPaise })

    await audit({
      actorUserId: req.userId,
      action:      'PLAN_REFERRAL_UPDATED',
      entityType:  'plan',
      entityId:    plan.id,
      metadata:    {
        planSlug: plan.slug,
        planName: plan.name,
        referralBonusPaise: nextPaise || 0,
        referralBonusINR: nextPaise ? nextPaise / 100 : 0,
      },
      req,
    })

    const plans = await getPlanReferralRewards()
    res.json({
      success: true,
      message: nextPaise
        ? `${plan.name} referral bonus set to ₹${(nextPaise / 100).toLocaleString('en-IN')}`
        : `${plan.name} referral bonus cleared`,
      data: { mode: 'per_plan', plans },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin / Employee: List referrals overview ─────────────────────────────────
exports.listReferrals = async (_req, res, next) => {
  try {
    const [plans, rows] = await Promise.all([
      getPlanReferralRewards(),
      ClientReferral.findAll({
        include: [
          { model: Client, as: 'referrer', attributes: ['id', 'registration_id', 'full_name', 'referral_code', 'mobile'] },
          {
            model: Client,
            as: 'referredClient',
            attributes: ['id', 'registration_id', 'full_name', 'mobile', 'status', 'created_at'],
            include: [{ model: ClientKYC, as: 'kyc', attributes: ['verification_status'] }],
          },
          { model: ClientPlanRequest, as: 'planRequest', attributes: ['id', 'request_number', 'plan_name', 'payment_status'] },
        ],
        order: [['created_at', 'DESC']],
        limit: 100,
      }),
    ])

    res.json({
      success: true,
      data: {
        plans,
        referrals: rows.map(r => ({
          id:               r.id,
          referralCodeUsed: r.referral_code_used,
          status:           r.status,
          rewardPaise:      Number(r.reward_paise || 0),
          creditedAt:       r.credited_at,
          createdAt:        r.created_at,
          referrer: r.referrer ? {
            id:             r.referrer.id,
            registrationId: r.referrer.registration_id,
            fullName:       r.referrer.full_name,
            referralCode:   r.referrer.referral_code,
          } : null,
          referredClient: r.referredClient ? {
            id:             r.referredClient.id,
            registrationId: r.referredClient.registration_id,
            fullName:       r.referredClient.full_name,
            status:         r.referredClient.status,
            kycStatus:      r.referredClient.kyc?.verification_status || 'not_started',
          } : null,
          planRequest: r.planRequest ? {
            id:            r.planRequest.id,
            requestNumber: r.planRequest.request_number,
            planName:      r.planRequest.plan_name,
            paymentStatus: r.planRequest.payment_status,
          } : null,
        })),
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: Manually credit referral bonus for a specific plan request ──────────
exports.creditManualBonus = async (req, res, next) => {
  try {
    const { planRequestId } = req.params
    const amountINR = Number(req.body.amountINR)
    if (!Number.isFinite(amountINR) || amountINR <= 0) {
      return res.status(422).json({ success: false, message: 'Valid positive amount in INR is required' })
    }
    const amountPaise = Math.round(amountINR * 100)

    const result = await creditManualReferralBonus({
      planRequestId,
      amountPaise,
      actorUserId: req.userId,
      req,
    })

    if (!result.credited) {
      if (result.reason === 'already_credited') {
        return res.status(409).json({
          success: false,
          message: `A manual referral bonus has already been credited for this plan (₹${((result.existingAmountPaise || 0) / 100).toLocaleString('en-IN')}).`,
        })
      }
      return res.status(422).json({ success: false, message: result.reason || 'Could not credit bonus' })
    }

    res.json({
      success: true,
      message: `Referral bonus of ₹${amountINR.toLocaleString('en-IN')} credited to referrer's wallet.`,
      data: { rewardPaise: result.rewardPaise, referrerClientId: result.referrerClientId },
    })
  } catch (err) {
    next(err)
  }
}

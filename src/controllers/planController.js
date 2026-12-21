'use strict'
const { Plan, ClientPlanRequest } = require('../models/index')
const { getGstSettings, updateGstSettings } = require('../utils/gstSettings')
const { audit } = require('../utils/auditLogger')

// ── Get all active plans (public) ─────────────────────────────────────────────

exports.getPlans = async (req, res, next) => {
  try {
    // Only return plans that are active AND have compliance_status = 'approved'
    // This prevents draft/non-compliant plans from being exposed to clients
    const [plans, gstSettings] = await Promise.all([
      Plan.findAll({
        where: {
          is_active: true,
          compliance_status: 'approved',
        },
        order:   [['sort_order', 'ASC']],
        attributes: { exclude: ['created_at', 'updated_at'] },
      }),
      getGstSettings(),
    ])

    const formatted = plans.map(p => ({
      id:                   p.id,
      slug:                 p.slug,
      name:                 p.name,
      tagline:              p.tagline,
      price:                p.price_paise / 100,
      platformFee:          p.platform_fee_paise / 100,
      billingCycle:         p.billing_cycle,
      badge:                p.badge,
      color:                p.color,
      features:             p.features,
      notIncluded:          p.not_included,
      // Javitri deal fields — fallback to price_paise if deal_amount_paise not explicitly set
      dealAmountINR:        Number(p.deal_amount_paise || p.price_paise || 0) ? Number(p.deal_amount_paise || p.price_paise) / 100 : null,
      // IMPORTANT: associated_value is only shown if type is configured (not 'not_configured')
      associatedValueINR:   (p.associated_value_type && p.associated_value_type !== 'not_configured')
        ? p.associated_value_paise / 100 : null,
      associatedValueType:  p.associated_value_type !== 'not_configured' ? p.associated_value_type : null,
      associatedValueLabel: p.associated_value_label,
      riskDisclosure:       p.risk_disclosure,
      referralBonusINR:     p.referral_bonus_paise ? Number(p.referral_bonus_paise) / 100 : 0,
      referralBonusPaise:   p.referral_bonus_paise ? Number(p.referral_bonus_paise) : 0,
    }))

    res.json({ success: true, data: { plans: formatted, gstSettings } })
  } catch (err) {
    next(err)
  }
}

exports.getGstSettingsPublic = async (_req, res, next) => {
  try {
    const gstSettings = await getGstSettings()
    res.json({ success: true, data: { gstSettings } })
  } catch (err) {
    next(err)
  }
}

exports.updateGstSettingsAdmin = async (req, res, next) => {
  try {
    const { gstEnabled, gstEffectiveFrom, gstRatePercent } = req.body || {}
    const gstSettings = await updateGstSettings({
      gstEnabled,
      gstEffectiveFrom,
      gstRatePercent,
      actorUserId: req.userId,
    })

    await audit({
      actorUserId: req.userId,
      action:      'GST_SETTINGS_UPDATED',
      entityType:  'app_setting',
      entityId:    null,
      metadata:    gstSettings,
      req,
    })

    res.json({
      success: true,
      message: gstSettings.isGstApplicable
        ? `GST (${gstSettings.effectiveGstPercent}%) is now active for clients.`
        : (gstSettings.gstEnabled && gstSettings.gstEffectiveFrom
            ? `GST (${gstSettings.gstRatePercent}%) scheduled to start from ${gstSettings.gstEffectiveFrom}.`
            : 'GST collection is currently disabled (0%).'),
      data: { gstSettings },
    })
  } catch (err) {
    next(err)
  }
}

// ── Get single plan by slug ───────────────────────────────────────────────────

exports.getPlanBySlug = async (req, res, next) => {
  try {
    const plan = await Plan.findOne({ where: { slug: req.params.slug, is_active: true, compliance_status: 'approved' } })
    if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' })
    res.json({ success: true, data: { plan } })
  } catch (err) {
    next(err)
  }
}

// ── Admin: create plan ────────────────────────────────────────────────────────

exports.createPlan = async (req, res, next) => {
  try {
    const {
      slug, name, tagline, priceINR, platformFeeINR,
      billingCycle, badge, color, features, notIncluded, sortOrder, referralBonusINR,
    } = req.body

    const parsedRefBonus = referralBonusINR !== undefined && referralBonusINR !== null && referralBonusINR !== ''
      ? Math.round(Number(referralBonusINR) * 100)
      : null

    const dealPaiseVal = Math.round(Number(req.body.dealAmountINR || priceINR) * 100)
    const plan = await Plan.create({
      slug,
      name,
      tagline,
      price_paise:          Math.round(priceINR * 100),
      deal_amount_paise:    dealPaiseVal,
      platform_fee_paise:   Math.round((platformFeeINR || 0) * 100),
      billing_cycle:        billingCycle || 'monthly',
      badge,
      color,
      features:             features || [],
      not_included:         notIncluded || [],
      sort_order:           sortOrder || 0,
      referral_bonus_paise: parsedRefBonus && parsedRefBonus > 0 ? parsedRefBonus : null,
    })

    res.status(201).json({ success: true, data: { plan } })
  } catch (err) {
    next(err)
  }
}

// ── Admin: get all plans including inactive ───────────────────────────────────

exports.adminGetPlans = async (req, res, next) => {
  try {
    const plans = await Plan.findAll({ order: [['sort_order', 'ASC']] })
    res.json({ success: true, data: { plans } })
  } catch (err) {
    next(err)
  }
}

// ── Admin: update plan (including activate/compliance status) ──────────────────

exports.updatePlan = async (req, res, next) => {
  try {
    const plan = await Plan.findByPk(req.params.id)
    if (!plan) return res.status(404).json({ success: false, message: 'Plan not found' })

    const {
      name, tagline, priceINR, platformFeeINR,
      billingCycle, badge, color, features, notIncluded, sortOrder, isActive, referralBonusINR,
      syncExistingRequests,
    } = req.body

    let cleanName = undefined
    if (name !== undefined) {
      cleanName = String(name || '').trim()
      if (!cleanName) {
        return res.status(422).json({ success: false, message: 'Plan name cannot be empty' })
      }
      if (cleanName.length > 100) {
        return res.status(422).json({ success: false, message: 'Plan name must be 100 characters or fewer' })
      }
    }

    const previousName = plan.name

    let nextReferralBonusPaise = undefined
    if (referralBonusINR !== undefined) {
      if (referralBonusINR === null || referralBonusINR === '' || Number(referralBonusINR) <= 0) {
        nextReferralBonusPaise = null
      } else if (Number.isFinite(Number(referralBonusINR))) {
        nextReferralBonusPaise = Math.round(Number(referralBonusINR) * 100)
      }
    }

    await plan.update({
      ...(cleanName        !== undefined && { name: cleanName }),
      ...(tagline          !== undefined && { tagline }),
      ...(priceINR         !== undefined && { price_paise: Math.round(priceINR * 100) }),
      ...(platformFeeINR   !== undefined && { platform_fee_paise: Math.round(platformFeeINR * 100) }),
      ...(billingCycle     !== undefined && { billing_cycle: billingCycle }),
      ...(badge            !== undefined && { badge }),
      ...(color            !== undefined && { color }),
      ...(features         !== undefined && { features }),
      ...(notIncluded      !== undefined && { not_included: notIncluded }),
      ...(sortOrder        !== undefined && { sort_order: sortOrder }),
      ...(isActive         !== undefined && { is_active: isActive }),
      ...(nextReferralBonusPaise !== undefined && { referral_bonus_paise: nextReferralBonusPaise }),
      // Javitri-specific fields
      ...(req.body.associatedValueType  !== undefined && { associated_value_type:  req.body.associatedValueType }),
      ...(req.body.associatedValueLabel !== undefined && { associated_value_label: req.body.associatedValueLabel }),
      ...(req.body.complianceStatus     !== undefined && { compliance_status:      req.body.complianceStatus }),
      ...(req.body.riskDisclosure       !== undefined && { risk_disclosure:        req.body.riskDisclosure }),
      ...(req.body.termsVersion         !== undefined && { terms_version:          req.body.termsVersion }),
    })

    let syncedRequestsCount = 0
    if (syncExistingRequests && cleanName !== undefined && cleanName !== previousName) {
      const [updatedCount] = await ClientPlanRequest.update(
        { plan_name: cleanName },
        { where: { plan_slug: plan.slug } }
      )
      syncedRequestsCount = Number(updatedCount || 0)
    }

    res.json({ success: true, data: { plan, syncedRequestsCount } })
  } catch (err) {
    next(err)
  }
}

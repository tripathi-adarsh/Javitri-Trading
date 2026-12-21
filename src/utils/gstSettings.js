'use strict'
const { AppSetting } = require('../models/index')
const { toISTDateISO } = require('./walletService')

const GST_SETTING_KEYS = {
  ENABLED:        'gst_enabled',
  EFFECTIVE_FROM: 'gst_effective_from',
  RATE_PERCENT:   'gst_rate_percent',
}

const DEFAULT_GST_SETTINGS = {
  gstEnabled:       true,
  gstEffectiveFrom: '2027-01-01',
  gstRatePercent:   18,
}

function parseBool(raw, fallback = true) {
  if (raw === undefined || raw === null || raw === '') return fallback
  const norm = String(raw).trim().toLowerCase()
  if (norm === 'true' || norm === '1' || norm === 'yes') return true
  if (norm === 'false' || norm === '0' || norm === 'no') return false
  return fallback
}

function isValidISODate(val) {
  if (!val || typeof val !== 'string') return false
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val.trim())) return false
  const dt = new Date(`${val.trim()}T00:00:00Z`)
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === val.trim()
}

/**
 * Evaluates whether GST applies on the given reference date (IST YYYY-MM-DD).
 */
function evaluateGstSettings({ gstEnabled, gstEffectiveFrom, gstRatePercent, now = new Date() }) {
  const todayIST = toISTDateISO(now)
  const cleanEnabled = Boolean(gstEnabled)
  const cleanRate = Number.isFinite(Number(gstRatePercent)) && Number(gstRatePercent) >= 0
    ? Number(gstRatePercent)
    : DEFAULT_GST_SETTINGS.gstRatePercent
  const cleanEffectiveFrom = isValidISODate(gstEffectiveFrom)
    ? gstEffectiveFrom.trim()
    : null

  const isGstApplicable = cleanEnabled && cleanRate > 0 && (!cleanEffectiveFrom || todayIST >= cleanEffectiveFrom)
  const effectiveGstPercent = isGstApplicable ? cleanRate : 0
  const effectiveGstRate = effectiveGstPercent / 100

  return {
    gstEnabled: cleanEnabled,
    gstEffectiveFrom: cleanEffectiveFrom,
    gstRatePercent: cleanRate,
    todayIST,
    isGstApplicable,
    effectiveGstPercent,
    effectiveGstRate,
  }
}

/**
 * Reads dynamic GST configuration from AppSetting with defaults:
 * - gstEnabled: true
 * - gstEffectiveFrom: '2027-01-01'
 * - gstRatePercent: 18
 */
async function getGstSettings({ now = new Date() } = {}) {
  let rawMap = {}
  try {
    const rows = await AppSetting.findAll({
      where: {
        key: [
          GST_SETTING_KEYS.ENABLED,
          GST_SETTING_KEYS.EFFECTIVE_FROM,
          GST_SETTING_KEYS.RATE_PERCENT,
        ],
      },
    })
    for (const row of rows) {
      rawMap[row.key] = row.value
    }
  } catch {
    // Non-fatal fallback to defaults if table unavailable
  }

  const gstEnabled = parseBool(rawMap[GST_SETTING_KEYS.ENABLED], DEFAULT_GST_SETTINGS.gstEnabled)
  const rawDate = rawMap[GST_SETTING_KEYS.EFFECTIVE_FROM]
  const gstEffectiveFrom = rawDate === ''
    ? null
    : (isValidISODate(rawDate) ? rawDate.trim() : DEFAULT_GST_SETTINGS.gstEffectiveFrom)
  const rawRate = rawMap[GST_SETTING_KEYS.RATE_PERCENT]
  const gstRatePercent = rawRate !== undefined && rawRate !== null && rawRate !== '' && Number.isFinite(Number(rawRate))
    ? Math.max(0, Math.min(100, Number(rawRate)))
    : DEFAULT_GST_SETTINGS.gstRatePercent

  return evaluateGstSettings({ gstEnabled, gstEffectiveFrom, gstRatePercent, now })
}

async function updateGstSettings({ gstEnabled, gstEffectiveFrom, gstRatePercent, actorUserId = null, now = new Date() }) {
  const current = await getGstSettings({ now })

  const nextEnabled = gstEnabled !== undefined ? parseBool(gstEnabled, current.gstEnabled) : current.gstEnabled
  let nextEffectiveFrom = current.gstEffectiveFrom
  if (gstEffectiveFrom !== undefined) {
    if (gstEffectiveFrom === null || String(gstEffectiveFrom).trim() === '') {
      nextEffectiveFrom = null
    } else if (!isValidISODate(String(gstEffectiveFrom))) {
      const err = new Error('gstEffectiveFrom must be a valid YYYY-MM-DD date or empty')
      err.statusCode = 422
      throw err
    } else {
      nextEffectiveFrom = String(gstEffectiveFrom).trim()
    }
  }

  let nextRate = current.gstRatePercent
  if (gstRatePercent !== undefined && gstRatePercent !== null && String(gstRatePercent).trim() !== '') {
    const parsed = Number(gstRatePercent)
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
      const err = new Error('gstRatePercent must be between 0 and 100')
      err.statusCode = 422
      throw err
    }
    nextRate = Number(parsed.toFixed(2))
  }

  const pairs = [
    [GST_SETTING_KEYS.ENABLED, String(nextEnabled)],
    [GST_SETTING_KEYS.EFFECTIVE_FROM, nextEffectiveFrom || ''],
    [GST_SETTING_KEYS.RATE_PERCENT, String(nextRate)],
  ]

  for (const [key, value] of pairs) {
    await AppSetting.upsert({
      key,
      value,
      updated_by_user_id: actorUserId || null,
    })
  }

  return evaluateGstSettings({
    gstEnabled: nextEnabled,
    gstEffectiveFrom: nextEffectiveFrom,
    gstRatePercent: nextRate,
    now,
  })
}

/**
 * Computes GST breakdown snapshot (in paise) for a plan or upgrade difference
 * using evaluated dynamic GST settings.
 */
function computePlanGstSnapshot(basePaise, gstSettings) {
  const cleanBase = Math.max(0, Math.round(Number(basePaise || 0)))
  const gstApplied = Boolean(gstSettings?.isGstApplicable && Number(gstSettings?.effectiveGstPercent || 0) > 0)
  const gstRatePercent = gstApplied ? Number(gstSettings.effectiveGstPercent) : 0
  const gstAmountPaise = gstApplied ? Math.round((cleanBase * gstRatePercent) / 100) : 0
  const payableAmountPaise = cleanBase + gstAmountPaise
  return {
    basePaise: cleanBase,
    gstApplied,
    gstRatePercent,
    gstAmountPaise,
    payableAmountPaise,
  }
}

module.exports = {
  GST_SETTING_KEYS,
  DEFAULT_GST_SETTINGS,
  evaluateGstSettings,
  getGstSettings,
  updateGstSettings,
  computePlanGstSnapshot,
}

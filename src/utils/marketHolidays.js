'use strict'

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000

const NSE_HOLIDAYS_2026 = {
  '2026-01-26': { en: 'Republic Day', hi: 'गणतंत्र दिवस' },
  '2026-03-03': { en: 'Holi', hi: 'होली' },
  '2026-03-26': { en: 'Shri Ram Navami', hi: 'श्री राम नवमी' },
  '2026-03-31': { en: 'Shri Mahavir Jayanti', hi: 'श्री महावीर जयंती' },
  '2026-04-03': { en: 'Good Friday', hi: 'गुड फ्राइडे' },
  '2026-04-14': { en: 'Dr. Baba Saheb Ambedkar Jayanti', hi: 'डॉ. बाबा साहेब अम्बेडकर जयंती' },
  '2026-05-01': { en: 'Maharashtra Day', hi: 'महाराष्ट्र दिवस' },
  '2026-05-28': { en: 'Bakri Id', hi: 'बकरीद (ईद-उल-अज़हा)' },
  '2026-06-26': { en: 'Muharram', hi: 'मुहर्रम' },
  '2026-09-14': { en: 'Ganesh Chaturthi', hi: 'गणेश चतुर्थी' },
  '2026-10-02': { en: 'Mahatma Gandhi Jayanti', hi: 'महात्मा गांधी जयंती' },
  '2026-10-20': { en: 'Dussehra', hi: 'दशहरा' },
  '2026-11-10': { en: 'Diwali-Balipratipada', hi: 'दिवाली-बलिप्रतिपदा' },
  '2026-11-24': { en: 'Prakash Gurpurb Sri Guru Nanak Dev', hi: 'श्री गुरु नानक देव प्रकाश पर्व' },
  '2026-12-25': { en: 'Christmas', hi: 'क्रिसमस' },
}

const WEEKDAY_LABELS = {
  0: { en: 'Sunday', hi: 'रविवार' },
  1: { en: 'Monday', hi: 'सोमवार' },
  2: { en: 'Tuesday', hi: 'मंगलवार' },
  3: { en: 'Wednesday', hi: 'बुधवार' },
  4: { en: 'Thursday', hi: 'गुरुवार' },
  5: { en: 'Friday', hi: 'शुक्रवार' },
  6: { en: 'Saturday', hi: 'शनिवार' },
}

function toISTDateISO(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS)
  return ist.toISOString().slice(0, 10)
}

function addDaysISO(dateISO, days) {
  const dt = new Date(`${dateISO}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

function formatReadableDateIN(dateISO) {
  try {
    return new Date(`${dateISO}T00:00:00Z`).toLocaleDateString('en-IN', {
      timeZone: 'UTC',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return dateISO
  }
}

/**
 * Loads combined built-in NSE holidays + active admin-defined MarketHoliday rows.
 * Safe when the table does not exist yet (e.g., partial test setups).
 */
async function getHolidaysMap() {
  const map = new Map()
  for (const [iso, info] of Object.entries(NSE_HOLIDAYS_2026)) {
    map.set(iso, {
      date: iso,
      nameEn: info.en,
      nameHi: info.hi,
      source: 'nse',
    })
  }

  try {
    const { MarketHoliday } = require('../models/index')
    if (MarketHoliday) {
      const rows = await MarketHoliday.findAll({
        where: { is_active: true },
        order: [['holiday_date', 'ASC']],
      })
      for (const row of rows) {
        const iso = String(row.holiday_date).slice(0, 10)
        map.set(iso, {
          id: row.id,
          date: iso,
          nameEn: row.name_en,
          nameHi: row.name_hi || row.name_en,
          source: 'admin',
        })
      }
    }
  } catch {
    // Non-fatal if table not synced yet
  }

  return map
}

function getHolidayForDate(dateISO, holidaysMap = null) {
  if (holidaysMap && typeof holidaysMap.get === 'function') {
    const hit = holidaysMap.get(dateISO)
    if (hit) return hit
  }
  const builtIn = NSE_HOLIDAYS_2026[dateISO]
  if (builtIn) {
    return { date: dateISO, nameEn: builtIn.en, nameHi: builtIn.hi, source: 'nse' }
  }
  return null
}

/**
 * Returns closure details for a specific IST date (YYYY-MM-DD).
 */
function getDayClosureInfo(dateISO, holidaysMap = null) {
  const dow = new Date(`${dateISO}T00:00:00Z`).getUTCDay()
  const dayInfo = WEEKDAY_LABELS[dow] || { en: '', hi: '' }
  const holiday = getHolidayForDate(dateISO, holidaysMap)

  if (holiday) {
    return {
      dateISO,
      formattedDate: formatReadableDateIN(dateISO),
      isClosed: true,
      reasonType: 'holiday',
      dayNameEn: dayInfo.en,
      dayNameHi: dayInfo.hi,
      reasonEn: `Market Holiday: ${holiday.nameEn}`,
      reasonHi: `बाज़ार अवकाश: ${holiday.nameHi || holiday.nameEn}`,
      holidayNameEn: holiday.nameEn,
      holidayNameHi: holiday.nameHi || holiday.nameEn,
    }
  }

  if (dow === 6 || dow === 0) {
    return {
      dateISO,
      formattedDate: formatReadableDateIN(dateISO),
      isClosed: true,
      reasonType: 'weekend',
      dayNameEn: dayInfo.en,
      dayNameHi: dayInfo.hi,
      reasonEn: `Weekend Off (${dayInfo.en})`,
      reasonHi: `साप्ताहिक अवकाश (${dayInfo.hi})`,
      holidayNameEn: null,
      holidayNameHi: null,
    }
  }

  return {
    dateISO,
    formattedDate: formatReadableDateIN(dateISO),
    isClosed: false,
    reasonType: 'trading_day',
    dayNameEn: dayInfo.en,
    dayNameHi: dayInfo.hi,
    reasonEn: 'Operational Market Day',
    reasonHi: 'नियमित बाज़ार कार्यदिवस',
    holidayNameEn: null,
    holidayNameHi: null,
  }
}

/**
 * Returns true only for operational market days (Mon–Fri excluding NSE/Admin market holidays).
 */
function isOperationalMarketDay(dateISO, holidaysMap = null) {
  return !getDayClosureInfo(dateISO, holidaysMap).isClosed
}

/**
 * Builds client profile notice for TODAY (same day) and TOMORROW (1 day before)
 * when today or tomorrow is Saturday, Sunday, or a Market Holiday.
 */
function getClientMarketClosureNotice(now = new Date(), holidaysMap = null) {
  const todayISO = toISTDateISO(now)
  const tomorrowISO = addDaysISO(todayISO, 1)

  const todayInfo = getDayClosureInfo(todayISO, holidaysMap)
  const tomorrowInfo = getDayClosureInfo(tomorrowISO, holidaysMap)

  const todayNotice = todayInfo.isClosed
    ? {
        type: 'same_day',
        dateISO: todayISO,
        formattedDate: todayInfo.formattedDate,
        reasonType: todayInfo.reasonType,
        reasonEn: todayInfo.reasonEn,
        reasonHi: todayInfo.reasonHi,
        titleEn: todayInfo.reasonType === 'holiday'
          ? `Market Closed Today — ${todayInfo.holidayNameEn}`
          : `Market Closed Today (${todayInfo.dayNameEn} Off)`,
        titleHi: todayInfo.reasonType === 'holiday'
          ? `आज बाज़ार बंद है — ${todayInfo.holidayNameHi}`
          : `आज बाज़ार बंद है (${todayInfo.dayNameHi} अवकाश)`,
        messageEn: `Today (${todayInfo.formattedDate}) the market is closed due to ${todayInfo.reasonEn}. Therefore, today's daily return/payout will not be credited. Regular payouts continue on operational market days within your 3-month plan tenure.`,
        messageHi: `आज (${todayInfo.formattedDate}) ${todayInfo.reasonHi} के कारण बाज़ार बंद है। इस कारण से आज आपको रिटर्न/पेआउट राशि प्राप्त नहीं होगी। आपकी 3 महीने की योजना अवधि में शेष कार्यदिवसों पर नियमित भुगतान जारी रहेगा।`,
      }
    : null

  const tomorrowNotice = tomorrowInfo.isClosed
    ? {
        type: 'advance_notice',
        dateISO: tomorrowISO,
        formattedDate: tomorrowInfo.formattedDate,
        reasonType: tomorrowInfo.reasonType,
        reasonEn: tomorrowInfo.reasonEn,
        reasonHi: tomorrowInfo.reasonHi,
        titleEn: tomorrowInfo.reasonType === 'holiday'
          ? `Advance Notice: Market Closed Tomorrow (${tomorrowInfo.holidayNameEn})`
          : `Advance Notice: Market Closed Tomorrow (${tomorrowInfo.dayNameEn})`,
        titleHi: tomorrowInfo.reasonType === 'holiday'
          ? `अग्रिम सूचना: कल बाज़ार बंद रहेगा (${tomorrowInfo.holidayNameHi})`
          : `अग्रिम सूचना: कल बाज़ार बंद रहेगा (${tomorrowInfo.dayNameHi})`,
        messageEn: `Please note that tomorrow (${tomorrowInfo.formattedDate}) the market will remain closed due to ${tomorrowInfo.reasonEn}. Accordingly, tomorrow's daily return/payout will not be credited.`,
        messageHi: `कृपया ध्यान दें कि कल (${tomorrowInfo.formattedDate}) ${tomorrowInfo.reasonHi} के कारण बाज़ार बंद रहेगा, इसलिए कल आपको रिटर्न/पेआउट राशि प्राप्त नहीं होगी।`,
      }
    : null

  return {
    todayISO,
    tomorrowISO,
    hasNotice: Boolean(todayNotice || tomorrowNotice),
    todayNotice,
    tomorrowNotice,
    schedulePolicy: {
      tenureMonths: 3,
      summaryEn: 'Plan Duration: 3 Months · Saturday & Sunday Off · No payout on Market Holidays or Market Closures.',
      summaryHi: 'प्लान अवधि: 3 महीने · शनिवार एवं रविवार अवकाश · छुट्टी (Holiday) व बाज़ार बंद रहने पर राशि नहीं मिलेगी, शेष कार्यदिवसों पर 3 माह तक नियमित क्रेडिट होगा।',
    },
  }
}

module.exports = {
  NSE_HOLIDAYS_2026,
  getHolidaysMap,
  getHolidayForDate,
  getDayClosureInfo,
  isOperationalMarketDay,
  getClientMarketClosureNotice,
}

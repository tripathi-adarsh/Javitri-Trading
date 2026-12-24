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
 * Loads combined built-in NSE holidays + admin-defined MarketHoliday overrides.
 * Active admin rows add or override dates; inactive admin rows suppress built-in NSE holidays on that date.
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
      isActive: true,
    })
  }

  try {
    const { MarketHoliday } = require('../models/index')
    if (MarketHoliday) {
      const rows = await MarketHoliday.findAll({
        order: [['holiday_date', 'ASC']],
      })
      for (const row of rows) {
        const iso = String(row.holiday_date).slice(0, 10)
        if (row.is_active) {
          map.set(iso, {
            id: row.id,
            date: iso,
            nameEn: row.name_en,
            nameHi: row.name_hi || row.name_en,
            source: 'admin',
            isActive: true,
            overridesNse: Boolean(NSE_HOLIDAYS_2026[iso]),
          })
        } else {
          // Admin explicitly disabled this date (suppresses built-in NSE holiday if any)
          map.delete(iso)
        }
      }
    }
  } catch {
    // Non-fatal if table not synced yet
  }

  return map
}

/**
 * Returns sorted holiday list for API/Admin views.
 * When includeInactive is true, disabled admin rows / suppressed built-in holidays are included with isActive: false.
 */
async function getHolidaysList({ includeInactive = false } = {}) {
  const map = new Map()
  for (const [iso, info] of Object.entries(NSE_HOLIDAYS_2026)) {
    map.set(iso, {
      date: iso,
      nameEn: info.en,
      nameHi: info.hi,
      source: 'nse',
      isActive: true,
      overridesNse: false,
    })
  }

  try {
    const { MarketHoliday } = require('../models/index')
    if (MarketHoliday) {
      const rows = await MarketHoliday.findAll({
        order: [['holiday_date', 'ASC']],
      })
      for (const row of rows) {
        const iso = String(row.holiday_date).slice(0, 10)
        if (!row.is_active && !includeInactive) {
          map.delete(iso)
          continue
        }
        map.set(iso, {
          id: row.id,
          date: iso,
          nameEn: row.name_en,
          nameHi: row.name_hi || row.name_en,
          source: 'admin',
          isActive: Boolean(row.is_active),
          overridesNse: Boolean(NSE_HOLIDAYS_2026[iso]),
        })
      }
    }
  } catch {
    // Non-fatal if table not synced yet
  }

  return [...map.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)))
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
 * Builds a warm, bilingual personalized greeting template for any built-in NSE or custom admin holiday.
 */
function buildHolidayGreeting(nameEn = '', nameHi = '') {
  const cleanEn = String(nameEn || 'Holiday').trim()
  const cleanHi = String(nameHi || cleanEn).trim()
  const lower = cleanEn.toLowerCase()

  const RULES = [
    {
      match: /\b(christmas|x-?mas)\b/,
      emoji: '🎄',
      theme: 'christmas',
      prefixEn: 'Merry Christmas',
      subEn: 'Wishing you and your family joy, peace, good health, and prosperity this festive season!',
      prefixHi: 'क्रिसमस की हार्दिक शुभकामनाएँ',
      subHi: 'यह पावन त्योहार आपके और आपके परिवार के जीवन में खुशियाँ, शांति और समृद्धि लाए!',
    },
    {
      match: /\b(diwali|deepavali|balipratipada)\b/,
      emoji: '🪔',
      theme: 'festive',
      prefixEn: 'Happy Diwali',
      subEn: 'May the festival of lights illuminate your life with happiness, wealth, and success!',
      prefixHi: 'दीपावली की हार्दिक शुभकामनाएँ',
      subHi: 'दीपों का यह पावन पर्व आपके जीवन में सुख, शांति, समृद्धि और नई ऊँचाइयाँ लाए!',
    },
    {
      match: /\bholi\b/,
      emoji: '🎨',
      theme: 'festive',
      prefixEn: 'Happy Holi',
      subEn: 'Wishing you a vibrant, joyful, and prosperous festival of colors!',
      prefixHi: 'होली की हार्दिक शुभकामनाएँ',
      subHi: 'रंगों का यह पावन त्योहार आपके जीवन में खुशियाँ और समृद्धि लेकर आए!',
    },
    {
      match: /\brepublic day\b/,
      emoji: '🇮🇳',
      theme: 'patriotic',
      prefixEn: 'Happy Republic Day',
      subEn: 'Warm greetings on the spirit of unity, pride, and progress of our great nation!',
      prefixHi: 'गणतंत्र दिवस की हार्दिक शुभकामनाएँ',
      subHi: 'राष्ट्र की एकता, गौरव और प्रगति के इस पावन पर्व पर आपको सादर शुभकामनाएँ!',
    },
    {
      match: /\bindependence day\b/,
      emoji: '🇮🇳',
      theme: 'patriotic',
      prefixEn: 'Happy Independence Day',
      subEn: 'Celebrating freedom, unity, and the bright future of India!',
      prefixHi: 'स्वतंत्रता दिवस की हार्दिक शुभकामनाएँ',
      subHi: 'आज़ादी, एकता और उज्ज्वल भविष्य के इस राष्ट्रीय पर्व पर आपको सादर शुभकामनाएँ!',
    },
    {
      match: /\bgandhi jayanti\b/,
      emoji: '🕊️',
      theme: 'patriotic',
      prefixEn: 'Warm Wishes on Mahatma Gandhi Jayanti',
      subEn: 'Remembering the timeless values of truth, peace, and non-violence.',
      prefixHi: 'महात्मा गांधी जयंती पर सादर नमन एवं शुभकामनाएँ',
      subHi: 'सत्य, अहिंसा और शांति के पावन विचारों को सादर नमन।',
    },
    {
      match: /\bambedkar jayanti\b/,
      emoji: '🙏',
      theme: 'patriotic',
      prefixEn: 'Warm Wishes on Ambedkar Jayanti',
      subEn: 'Honoring the vision of equality, justice, and empowerment for all.',
      prefixHi: 'डॉ. भीमराव अम्बेडकर जयंती की हार्दिक शुभकामनाएँ',
      subHi: 'समानता, न्याय और सशक्तिकरण के महान विचारों को सादर नमन।',
    },
    {
      match: /\bram navami\b/,
      emoji: '🙏',
      theme: 'festive',
      prefixEn: 'Happy Shri Ram Navami',
      subEn: 'May Lord Shri Ram bless you with wisdom, strength, and endless prosperity!',
      prefixHi: 'श्री राम नवमी की हार्दिक शुभकामनाएँ',
      subHi: 'प्रभु श्री राम की कृपा से आपके जीवन में सुख, शांति और समृद्धि बनी रहे!',
    },
    {
      match: /\bmahavir jayanti\b/,
      emoji: '🙏',
      theme: 'festive',
      prefixEn: 'Happy Mahavir Jayanti',
      subEn: 'May Lord Mahavir bless your path with peace, harmony, and good fortune!',
      prefixHi: 'श्री महावीर जयंती की हार्दिक शुभकामनाएँ',
      subHi: 'भगवान महावीर की कृपा से आपके जीवन में अहिंसा, शांति और खुशहाली बनी रहे!',
    },
    {
      match: /\bgood friday\b/,
      emoji: '✝️',
      theme: 'serene',
      prefixEn: 'Blessed Good Friday',
      subEn: 'Wishing you peace, grace, and strength on this solemn day.',
      prefixHi: 'गुड फ्राइडे पर शांति एवं सद्भावना की शुभकामनाएँ',
      subHi: 'यह पावन दिन आपके जीवन में शांति, करुणा और शक्ति लेकर आए।',
    },
    {
      match: /\b(bakri\s*id|eid|id-ul)/,
      emoji: '🌙',
      theme: 'festive',
      prefixEn: 'Eid Mubarak',
      subEn: 'Wishing you and your loved ones peace, blessings, and abundant happiness!',
      prefixHi: 'ईद मुबारक',
      subHi: 'यह मुबारक दिन आपके और आपके परिवार के जीवन में खुशहाली और बरकत लाए!',
    },
    {
      match: /\bmuharram\b/,
      emoji: '🌙',
      theme: 'serene',
      prefixEn: 'Warm Wishes on Muharram',
      subEn: 'May this sacred occasion bring peace, reflection, and strength to you and your family.',
      prefixHi: 'मुहर्रम के अवसर पर शांति एवं सद्भावना की शुभकामनाएँ',
      subHi: 'यह पावन अवसर आपके जीवन में शांति, धैर्य और सद्भावना लेकर आए।',
    },
    {
      match: /\bganesh chaturthi\b/,
      emoji: '🙏',
      theme: 'festive',
      prefixEn: 'Happy Ganesh Chaturthi',
      subEn: 'May Lord Ganesha remove all obstacles and bring wisdom, joy, and prosperity!',
      prefixHi: 'गणेश चतुर्थी की हार्दिक शुभकामनाएँ',
      subHi: 'भगवान श्री गणेश आपके जीवन के सभी विघ्न दूर करें और सुख-समृद्धि प्रदान करें!',
    },
    {
      match: /\b(dussehra|vijayadashami)\b/,
      emoji: '🏹',
      theme: 'festive',
      prefixEn: 'Happy Dussehra',
      subEn: 'Celebrating the triumph of good over evil. Wishing you victory and prosperity!',
      prefixHi: 'दशहरा (विजयादशमी) की हार्दिक शुभकामनाएँ',
      subHi: 'बुराई पर अच्छाई की विजय का यह पर्व आपके जीवन में सफलता और समृद्धि लाए!',
    },
    {
      match: /\b(guru nanak|gurpur\w*)\b/,
      emoji: '🙏',
      theme: 'festive',
      prefixEn: 'Happy Gurpurab',
      subEn: 'May Guru Nanak Dev Ji bless you with peace, health, and boundless happiness!',
      prefixHi: 'श्री गुरु नानक देव प्रकाश पर्व की हार्दिक शुभकामनाएँ',
      subHi: 'गुरु नानक देव जी की कृपा से आपके जीवन में शांति, स्वास्थ्य और खुशियाँ बनी रहें!',
    },
    {
      match: /\bmaharashtra day\b/,
      emoji: '🎉',
      theme: 'patriotic',
      prefixEn: 'Happy Maharashtra Day',
      subEn: 'Warm wishes celebrating pride, culture, and progress!',
      prefixHi: 'महाराष्ट्र दिवस की हार्दिक शुभकामनाएँ',
      subHi: 'गौरव, संस्कृति और प्रगति के इस अवसर पर आपको हार्दिक शुभकामनाएँ!',
    },
    {
      match: /\bnew year\b/,
      emoji: '🎆',
      theme: 'festive',
      prefixEn: 'Happy New Year',
      subEn: 'Wishing you a year filled with great health, happiness, and financial growth!',
      prefixHi: 'नव वर्ष की हार्दिक शुभकामनाएँ',
      subHi: 'आने वाला वर्ष आपके लिए उत्तम स्वास्थ्य, खुशियाँ और अपार सफलता लेकर आए!',
    },
    {
      match: /\bnavratri\b/,
      emoji: '🪔',
      theme: 'festive',
      prefixEn: 'Happy Navratri',
      subEn: 'May Maa Durga bless you with strength, joy, and prosperity!',
      prefixHi: 'नवरात्रि की हार्दिक शुभकामनाएँ',
      subHi: 'माँ दुर्गा की कृपा से आपके जीवन में शक्ति, सुख और समृद्धि बनी रहे!',
    },
    {
      match: /\bjanmashtami\b/,
      emoji: '🦚',
      theme: 'festive',
      prefixEn: 'Happy Janmashtami',
      subEn: 'May Lord Krishna fill your life with joy, love, and harmony!',
      prefixHi: 'श्री कृष्ण जन्माष्टमी की हार्दिक शुभकामनाएँ',
      subHi: 'भगवान श्री कृष्ण आपके जीवन को खुशियों, प्रेम और समृद्धि से भर दें!',
    },
    {
      match: /\b(raksha bandhan|rakhi)\b/,
      emoji: '🎀',
      theme: 'festive',
      prefixEn: 'Happy Raksha Bandhan',
      subEn: 'Celebrating the timeless bond of love, trust, and togetherness!',
      prefixHi: 'रक्षाबंधन की हार्दिक शुभकामनाएँ',
      subHi: 'स्नेह, विश्वास और साथ के इस पावन पर्व पर आपको ढेरों शुभकामनाएँ!',
    },
    {
      match: /\b(sankranti|pongal|lohri)\b/,
      emoji: '🪁',
      theme: 'festive',
      prefixEn: `Happy ${cleanEn}`,
      subEn: 'Wishing you warmth, abundance, and new beginnings!',
      prefixHi: `${cleanHi} की हार्दिक शुभकामनाएँ`,
      subHi: 'यह शुभ अवसर आपके जीवन में नई उमंग, सुख और समृद्धि लेकर आए!',
    },
  ]

  for (const rule of RULES) {
    if (rule.match.test(lower)) {
      return {
        emoji: rule.emoji,
        theme: rule.theme,
        prefixEn: rule.prefixEn,
        subEn: rule.subEn,
        prefixHi: rule.prefixHi,
        subHi: rule.subHi,
        holidayNameEn: cleanEn,
        holidayNameHi: cleanHi,
      }
    }
  }

  const alreadyGreeted = /^(happy|merry|warm|blessed|eid)\b/i.test(cleanEn)
  return {
    emoji: '🎉',
    theme: 'festive',
    prefixEn: alreadyGreeted ? cleanEn : `Happy ${cleanEn}`,
    subEn: 'Wishing you and your family warmth, happiness, and prosperity on this special day!',
    prefixHi: cleanHi.includes('शुभकामना') || cleanHi.includes('मुबारक')
      ? cleanHi
      : `${cleanHi} की हार्दिक शुभकामनाएँ`,
    subHi: 'इस विशेष अवसर पर जावित्री ट्रेडिंग परिवार की ओर से आपको एवं आपके परिवार को हार्दिक शुभकामनाएँ!',
    holidayNameEn: cleanEn,
    holidayNameHi: cleanHi,
  }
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

  const todayGreeting = todayInfo.isClosed && todayInfo.reasonType === 'holiday'
    ? buildHolidayGreeting(todayInfo.holidayNameEn, todayInfo.holidayNameHi)
    : null
  const tomorrowGreeting = tomorrowInfo.isClosed && tomorrowInfo.reasonType === 'holiday'
    ? buildHolidayGreeting(tomorrowInfo.holidayNameEn, tomorrowInfo.holidayNameHi)
    : null

  const todayNotice = todayInfo.isClosed
    ? {
        type: 'same_day',
        dateISO: todayISO,
        formattedDate: todayInfo.formattedDate,
        reasonType: todayInfo.reasonType,
        reasonEn: todayInfo.reasonEn,
        reasonHi: todayInfo.reasonHi,
        holidayNameEn: todayInfo.holidayNameEn,
        holidayNameHi: todayInfo.holidayNameHi,
        greeting: todayGreeting,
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
        holidayNameEn: tomorrowInfo.holidayNameEn,
        holidayNameHi: tomorrowInfo.holidayNameHi,
        greeting: tomorrowGreeting,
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
  getHolidaysList,
  getHolidayForDate,
  getDayClosureInfo,
  isOperationalMarketDay,
  buildHolidayGreeting,
  getClientMarketClosureNotice,
}

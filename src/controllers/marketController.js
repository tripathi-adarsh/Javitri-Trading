'use strict'
const { MarketHoliday } = require('../models/index')
const { getHolidaysMap, getHolidaysList, getHolidayForDate, NSE_HOLIDAYS_2026 } = require('../utils/marketHolidays')

const CACHE_TTL_MS = 2000
let cachedData = null
let cachedAt = 0

function getISTParts(date = new Date()) {
  const utcMs = date.getTime() + date.getTimezoneOffset() * 60000
  const ist = new Date(utcMs + 3600000 * 5.5)
  const year = ist.getFullYear()
  const month = String(ist.getMonth() + 1).padStart(2, '0')
  const dayNum = String(ist.getDate()).padStart(2, '0')
  const isoDate = `${year}-${month}-${dayNum}`
  const day = ist.getDay()
  const hour = ist.getHours()
  const minute = ist.getMinutes()
  const timeInMinutes = hour * 60 + minute
  const timeFormatted = ist.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  })
  return { ist, isoDate, day, hour, minute, timeInMinutes, timeFormatted }
}

function computeMarketStatus(regularPeriod = null, holidaysMap = null) {
  const { isoDate, day, timeInMinutes, timeFormatted } = getISTParts()
  const holidayObj = getHolidayForDate(isoDate, holidaysMap)
  const holidayName = holidayObj?.nameEn || null

  let isOpen = false
  let statusText = 'Market Closed'
  let closeReason = ''
  let reasonType = 'closed'

  if (holidayName) {
    isOpen = false
    statusText = 'Market Closed'
    closeReason = `NSE Holiday: ${holidayName}`
    reasonType = 'holiday'
  } else if (day === 0 || day === 6) {
    isOpen = false
    statusText = 'Market Closed'
    closeReason = day === 6 ? 'Weekend Closure (Saturday)' : 'Weekend Closure (Sunday)'
    reasonType = 'weekend'
  } else {
    // Check if Yahoo exchange regular period matches today's IST date
    let isExchangeHoliday = false
    if (regularPeriod?.start && timeInMinutes >= 555) {
      const periodStartDate = getISTParts(new Date(regularPeriod.start * 1000)).isoDate
      if (periodStartDate !== isoDate) {
        isExchangeHoliday = true
      }
    }

    if (isExchangeHoliday) {
      isOpen = false
      statusText = 'Market Closed'
      closeReason = 'Exchange Trading Holiday (NSE/BSE Closed)'
      reasonType = 'holiday'
    } else if (timeInMinutes < 540) {
      isOpen = false
      statusText = 'Market Closed'
      closeReason = 'Pre-Market Hours (Opens at 09:15 AM IST)'
      reasonType = 'pre_market'
    } else if (timeInMinutes >= 540 && timeInMinutes < 555) {
      isOpen = false
      statusText = 'Pre-Open Session'
      closeReason = 'Pre-Open Order Matching (Trading starts 09:15 AM IST)'
      reasonType = 'pre_open'
    } else if (timeInMinutes >= 555 && timeInMinutes < 930) {
      isOpen = true
      statusText = 'Market Open'
      closeReason = 'NSE/BSE Live Session (09:15 AM – 03:30 PM IST)'
      reasonType = 'open'
    } else {
      isOpen = false
      statusText = 'Market Closed'
      closeReason = 'Post-Market Hours (Session ended at 03:30 PM IST)'
      reasonType = 'post_market'
    }
  }

  return {
    isOpen,
    statusText,
    closeReason,
    reasonType,
    istDate: isoDate,
    istTime: timeFormatted,
    day,
    isWeekday: day >= 1 && day <= 5 && !holidayName,
    sessionHours: 'Mon–Fri 09:15 - 15:30 IST',
  }
}

async function fetchYahooIndex(symbol) {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1m&range=1d&_=${Date.now()}`
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      Accept: 'application/json',
      'Cache-Control': 'no-cache',
      Pragma: 'no-cache',
    },
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`Upstream HTTP ${res.status}`)

  const json = await res.json()
  const meta = json?.chart?.result?.[0]?.meta
  if (!meta || typeof meta.regularMarketPrice !== 'number') {
    throw new Error(`Invalid market payload for ${symbol}`)
  }

  const price = Number(meta.regularMarketPrice.toFixed(2))
  const prevClose = Number((meta.previousClose ?? meta.chartPreviousClose ?? price).toFixed(2))
  const change = meta.fulldayChange !== undefined
    ? Number(Number(meta.fulldayChange).toFixed(2))
    : Number((price - prevClose).toFixed(2))
  const percent = meta.fulldayChangePercent !== undefined
    ? Number(Number(meta.fulldayChangePercent).toFixed(2))
    : (prevClose > 0 ? Number(((change / prevClose) * 100).toFixed(2)) : 0)

  return {
    symbol: meta.symbol,
    name: meta.shortName || meta.longName || symbol,
    price,
    prevClose,
    change,
    percent,
    dayHigh: meta.regularMarketDayHigh ? Number(meta.regularMarketDayHigh.toFixed(2)) : null,
    dayLow: meta.regularMarketDayLow ? Number(meta.regularMarketDayLow.toFixed(2)) : null,
    marketTime: meta.regularMarketTime || null,
    regularPeriod: meta.currentTradingPeriod?.regular || null,
    direction: change >= 0 ? 'up' : 'down',
  }
}

exports.getLiveIndices = async (_req, res) => {
  res.set({
    'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
    Pragma: 'no-cache',
    Expires: '0',
  })

  const now = Date.now()
  let holidaysMap = null
  try { holidaysMap = await getHolidaysMap() } catch { /* non-fatal */ }

  if (cachedData && now - cachedAt < CACHE_TTL_MS) {
    return res.json({
      success: true,
      data: {
        ...cachedData,
        marketStatus: computeMarketStatus(cachedData._regularPeriod, holidaysMap),
      },
    })
  }

  try {
    const [niftyRaw, bankNiftyRaw] = await Promise.all([
      fetchYahooIndex('^NSEI'),
      fetchYahooIndex('^NSEBANK'),
    ])

    const regularPeriod = niftyRaw.regularPeriod || bankNiftyRaw.regularPeriod
    const marketStatus = computeMarketStatus(regularPeriod, holidaysMap)

    const { regularPeriod: _rp1, ...nifty } = niftyRaw
    const { regularPeriod: _rp2, ...bankNifty } = bankNiftyRaw

    cachedData = {
      source: 'live',
      fetchedAt: new Date().toISOString(),
      nifty,
      bankNifty,
      _regularPeriod: regularPeriod,
    }
    cachedAt = now

    return res.json({
      success: true,
      data: {
        source: cachedData.source,
        fetchedAt: cachedData.fetchedAt,
        marketStatus,
        nifty,
        bankNifty,
      },
    })
  } catch (err) {
    if (cachedData) {
      return res.json({
        success: true,
        data: {
          source: 'cached',
          fetchedAt: cachedData.fetchedAt,
          marketStatus: computeMarketStatus(cachedData._regularPeriod, holidaysMap),
          nifty: cachedData.nifty,
          bankNifty: cachedData.bankNifty,
        },
      })
    }

    return res.status(503).json({
      success: false,
      message: 'Live market feed temporarily unavailable',
      data: {
        source: 'unavailable',
        marketStatus: computeMarketStatus(null, holidaysMap),
      },
    })
  }
}

exports.listHolidays = async (req, res, next) => {
  try {
    const includeInactive = String(req.query?.includeInactive || '').toLowerCase() === 'true'
    const holidays = await getHolidaysList({ includeInactive })
    res.json({ success: true, data: { holidays } })
  } catch (err) {
    next(err)
  }
}

exports.createHoliday = async (req, res, next) => {
  try {
    const { holidayDate, nameEn, nameHi, isActive } = req.body
    const cleanDate = String(holidayDate || '').trim()
    if (!cleanDate || !/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
      return res.status(422).json({ success: false, message: 'holidayDate must be YYYY-MM-DD' })
    }
    if (!String(nameEn || '').trim()) {
      return res.status(422).json({ success: false, message: 'Holiday name (English) is required' })
    }
    const activeVal = isActive === undefined ? true : Boolean(isActive)
    const existing = await MarketHoliday.findOne({ where: { holiday_date: cleanDate } })
    if (existing) {
      await existing.update({
        name_en: String(nameEn).trim(),
        name_hi: nameHi ? String(nameHi).trim() : null,
        is_active: activeVal,
      })
      cachedAt = 0
      return res.json({ success: true, message: 'Market holiday updated', data: { holiday: existing } })
    }
    const row = await MarketHoliday.create({
      holiday_date: cleanDate,
      name_en: String(nameEn).trim(),
      name_hi: nameHi ? String(nameHi).trim() : null,
      is_active: activeVal,
      created_by_user_id: req.userId || null,
    })
    cachedAt = 0
    res.status(201).json({ success: true, message: 'Market holiday added', data: { holiday: row } })
  } catch (err) {
    next(err)
  }
}

exports.updateHoliday = async (req, res, next) => {
  try {
    const row = await MarketHoliday.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Custom holiday not found' })

    const { holidayDate, nameEn, nameHi, isActive } = req.body || {}
    const updates = {}

    if (holidayDate !== undefined) {
      const cleanDate = String(holidayDate || '').trim()
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
        return res.status(422).json({ success: false, message: 'holidayDate must be YYYY-MM-DD' })
      }
      if (cleanDate !== String(row.holiday_date).slice(0, 10)) {
        const conflict = await MarketHoliday.findOne({ where: { holiday_date: cleanDate } })
        if (conflict && conflict.id !== row.id) {
          return res.status(409).json({ success: false, message: `A holiday override already exists for ${cleanDate}` })
        }
      }
      updates.holiday_date = cleanDate
    }

    if (nameEn !== undefined) {
      const cleanNameEn = String(nameEn || '').trim()
      if (!cleanNameEn) {
        return res.status(422).json({ success: false, message: 'Holiday name (English) is required' })
      }
      updates.name_en = cleanNameEn
    }

    if (nameHi !== undefined) {
      updates.name_hi = nameHi && String(nameHi).trim() ? String(nameHi).trim() : null
    }

    if (isActive !== undefined) {
      updates.is_active = Boolean(isActive)
    }

    await row.update(updates)
    cachedAt = 0
    res.json({ success: true, message: 'Market holiday updated', data: { holiday: row } })
  } catch (err) {
    next(err)
  }
}

exports.deleteHoliday = async (req, res, next) => {
  try {
    const row = await MarketHoliday.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Custom holiday not found' })
    await row.destroy()
    cachedAt = 0
    res.json({ success: true, message: 'Market holiday removed' })
  } catch (err) {
    next(err)
  }
}

exports.computeMarketStatus = computeMarketStatus

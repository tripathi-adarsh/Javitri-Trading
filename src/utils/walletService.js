'use strict'
const { Op } = require('sequelize')
const {
  sequelize,
  Client,
  ClientKYC,
  ClientPlanRequest,
  DailyPayout,
  PaymentRequest,
  WalletTransaction,
} = require('../models/index')
const {
  getHolidaysMap,
  isOperationalMarketDay,
  getClientMarketClosureNotice,
} = require('./marketHolidays')

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000
const PLAN_PAYOUT_MONTHS = 3

/**
 * Returns YYYY-MM-DD in IST (UTC+05:30) for a given Date.
 */
function toISTDateISO(date = new Date()) {
  const ist = new Date(date.getTime() + IST_OFFSET_MS)
  return ist.toISOString().slice(0, 10)
}

/**
 * Returns the JS Date representing 09:00:00.000 IST on the given YYYY-MM-DD.
 */
function getIST9AMDate(dateISO) {
  return new Date(`${dateISO}T09:00:00+05:30`)
}

/**
 * Adds N calendar days to a YYYY-MM-DD string.
 */
function addDaysISO(dateISO, days) {
  const dt = new Date(`${dateISO}T00:00:00Z`)
  dt.setUTCDate(dt.getUTCDate() + days)
  return dt.toISOString().slice(0, 10)
}

/**
 * Adds N calendar months to an instant in IST (timezone-independent, with month-end clamping).
 */
function addMonthsIST(date, months) {
  const ist = new Date(new Date(date).getTime() + IST_OFFSET_MS)
  const year = ist.getUTCFullYear()
  const month = ist.getUTCMonth()
  const day = ist.getUTCDate()
  const hh = String(ist.getUTCHours()).padStart(2, '0')
  const mm = String(ist.getUTCMinutes()).padStart(2, '0')
  const ss = String(ist.getUTCSeconds()).padStart(2, '0')
  const ms = String(ist.getUTCMilliseconds()).padStart(3, '0')

  const totalMonths = month + months
  const targetYear = year + Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12
  const maxDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate()
  const clampedDay = String(Math.min(day, maxDay)).padStart(2, '0')
  const monthStr = String(targetMonth + 1).padStart(2, '0')

  return new Date(`${targetYear}-${monthStr}-${clampedDay}T${hh}:${mm}:${ss}.${ms}+05:30`)
}

/**
 * Returns true only for Monday (1) through Friday (5).
 * Saturday (6) and Sunday (0) are closed — no wallet payout is credited.
 */
function isTradingWeekday(dateISO) {
  const dow = new Date(`${dateISO}T00:00:00Z`).getUTCDay()
  return dow >= 1 && dow <= 5
}

/**
 * Given the earliest instant a plan became eligible (both KYC verified & payment marked success),
 * returns the first calendar date (YYYY-MM-DD IST) a 9:00 AM IST wallet credit can occur
 * (skipping Saturday, Sunday, and configured Market Holidays).
 */
function getFirstScheduledCreditDateISO(eligibleAt, minStartDateISO = null, holidaysMap = null) {
  let iso = toISTDateISO(eligibleAt)
  if (minStartDateISO && String(minStartDateISO) > iso) {
    iso = String(minStartDateISO)
  } else if (eligibleAt > getIST9AMDate(iso)) {
    iso = addDaysISO(iso, 1)
  }
  for (let i = 0; i < 30; i++) {
    if (isOperationalMarketDay(iso, holidaysMap)) break
    iso = addDaysISO(iso, 1)
  }
  return iso
}

/**
 * Walks upgraded_from_request_id pointers back to the original root plan of the chain.
 */
function resolveRootPlan(planReq, plansById = null) {
  if (!planReq) return null
  if (!plansById || typeof plansById.get !== 'function') return planReq
  let current = planReq
  const visited = new Set([current.id])
  while (current.upgraded_from_request_id) {
    const parent = plansById.get(current.upgraded_from_request_id)
    if (!parent || visited.has(parent.id)) break
    visited.add(parent.id)
    current = parent
  }
  return current
}

/**
 * Collects all plan IDs in the upgrade chain starting from root up to (and including) planReq.
 */
function getChainPlanIds(planReq, plansById = null) {
  const ids = []
  if (!planReq) return ids
  if (!plansById || typeof plansById.get !== 'function') return [planReq.id]
  let current = planReq
  const visited = new Set()
  while (current && !visited.has(current.id)) {
    visited.add(current.id)
    ids.push(current.id)
    current = current.upgraded_from_request_id ? plansById.get(current.upgraded_from_request_id) : null
  }
  return ids
}

/**
 * Returns the activation Date for this specific plan request AND the 3-month cycle
 * start/end Dates anchored to when the client's wallet payouts actually started
 * (preserved across any plan upgrades).
 */
function getPlanWindow(planReq, options = {}) {
  const { plansById = null, kyc = null, earliestCreditDateByPlanId = null, holidaysMap = null } = options || {}
  const activationAt = new Date(
    planReq.payment_marked_at || planReq.updated_at || planReq.created_at
  )
  const rootPlan = resolveRootPlan(planReq, plansById)
  const rootActivationAt = new Date(
    rootPlan.payment_marked_at || rootPlan.updated_at || rootPlan.created_at
  )

  // Check if any daily wallet credit transaction has already posted in this upgrade chain
  let earliestWalletDateISO = null
  if (earliestCreditDateByPlanId && typeof earliestCreditDateByPlanId.get === 'function') {
    for (const pid of getChainPlanIds(planReq, plansById)) {
      const dt = earliestCreditDateByPlanId.get(pid)
      if (dt && (!earliestWalletDateISO || String(dt) < earliestWalletDateISO)) {
        earliestWalletDateISO = String(dt)
      }
    }
  }

  let cycleStartDateISO = earliestWalletDateISO
  if (!cycleStartDateISO) {
    let rootEligibleAt = rootActivationAt
    if (kyc && kyc.verification_status === 'verified') {
      const kycVerifiedAt = new Date(
        kyc.verified_at || kyc.updated_at || rootPlan.created_at
      )
      if (kycVerifiedAt > rootEligibleAt) {
        rootEligibleAt = kycVerifiedAt
      }
    }
    cycleStartDateISO = getFirstScheduledCreditDateISO(rootEligibleAt, rootPlan.wallet_start_date, holidaysMap)
  }

  const cycleStartAt = getIST9AMDate(cycleStartDateISO)
  let expiresAt = addMonthsIST(cycleStartAt, PLAN_PAYOUT_MONTHS)
  if (planReq.upgraded_at) {
    const upgAt = new Date(planReq.upgraded_at)
    if (upgAt < expiresAt) expiresAt = upgAt
  }

  return {
    activationAt,
    cycleStartAt,
    expiresAt,
    activationDateISO: cycleStartDateISO,
    planActivationDateISO: toISTDateISO(activationAt),
    expiresDateISO: toISTDateISO(expiresAt),
  }
}

/**
 * Builds lookup sets identifying DailyPayout rows that mirror wallet-debited PaymentRequests,
 * so withdrawals are never mistaken for new earnings or pre-wallet legacy payouts.
 */
async function buildWalletWithdrawalMirrorLookup(debitedPaymentReqIds = []) {
  const uniqueIds = [...new Set((debitedPaymentReqIds || []).filter(Boolean))]
  const walletWithdrawalKeys = new Set()
  const debitedReqNumbers = new Set()
  if (!uniqueIds.length) {
    return { walletWithdrawalKeys, debitedReqNumbers }
  }
  const paidReqs = await PaymentRequest.findAll({
    where: { id: { [Op.in]: uniqueIds } },
    attributes: ['id', 'request_number', 'plan_request_id', 'payout_date', 'created_at'],
  })
  for (const pr of paidReqs) {
    if (pr.request_number) debitedReqNumbers.add(pr.request_number)
    if (pr.plan_request_id) {
      const pDate = pr.payout_date || (pr.created_at ? toISTDateISO(new Date(pr.created_at)) : null)
      if (pDate) walletWithdrawalKeys.add(`${pr.plan_request_id}::${pDate}`)
    }
  }
  return { walletWithdrawalKeys, debitedReqNumbers }
}

function isWalletWithdrawalMirror(dp, lookup) {
  if (!dp || !lookup) return false
  const key = dp.plan_request_id && dp.payout_date ? `${dp.plan_request_id}::${dp.payout_date}` : null
  if (key && lookup.walletWithdrawalKeys?.has(key)) return true
  if (dp.notes && lookup.debitedReqNumbers?.size) {
    for (const reqNo of lookup.debitedReqNumbers) {
      if (dp.notes.includes(reqNo)) return true
    }
  }
  return false
}

/**
 * Idempotently credits daily payouts to client wallets at/after 9:00 AM IST:
 * - Only when BOTH client KYC is verified AND plan payment is success
 * - Only Monday to Friday (Saturday & Sunday closed)
 * - Only for 3 months from the date the plan payment was marked success (activated)
 * - Automatically marks plan status as 'completed' once the 3-month window ends
 *
 * Uses unique credit_key `PAYOUT:<planRequestId>:<YYYY-MM-DD>` to guarantee
 * zero duplicate credits across scheduler ticks, API reads, or server restarts.
 */
async function syncDailyWalletPayouts({ clientId = null, now = new Date() } = {}) {
  const planWhere = {
    payment_status: 'success',
    status: { [Op.notIn]: ['cancelled', 'completed'] },
    daily_amount: { [Op.gt]: 0 },
  }
  if (clientId) planWhere.client_id = clientId

  const eligiblePlans = await ClientPlanRequest.findAll({
    where: planWhere,
    include: [
      {
        model: Client,
        as: 'client',
        required: true,
        include: [
          {
            model: ClientKYC,
            as: 'kyc',
            required: true,
            where: { verification_status: 'verified' },
          },
        ],
      },
    ],
  })

  if (!eligiblePlans.length) return { creditedCount: 0, creditedPaise: 0 }

  const planIds = eligiblePlans.map(p => p.id)

  const allClientIds = [...new Set(eligiblePlans.map(p => p.client_id).filter(Boolean))]
  const [existingLegacyPayouts, existingWalletCredits, existingWalletDebits, allClientPlans, holidaysMap] = await Promise.all([
    DailyPayout.findAll({
      where: { plan_request_id: { [Op.in]: planIds } },
      attributes: ['plan_request_id', 'payout_date', 'notes'],
    }),
    WalletTransaction.findAll({
      where: {
        client_id: { [Op.in]: allClientIds },
        source: 'daily_payout',
        transaction_type: 'credit',
      },
      attributes: ['plan_request_id', 'credit_date', 'credit_key'],
    }),
    WalletTransaction.findAll({
      where: {
        client_id: { [Op.in]: allClientIds },
        transaction_type: 'debit',
        payment_request_id: { [Op.ne]: null },
      },
      attributes: ['payment_request_id'],
    }),
    ClientPlanRequest.findAll({
      where: { client_id: { [Op.in]: allClientIds }, payment_status: 'success' },
      attributes: ['id', 'client_id', 'upgraded_from_request_id', 'payment_marked_at', 'wallet_start_date', 'updated_at', 'created_at'],
    }),
    getHolidaysMap(),
  ])

  const withdrawalLookup = await buildWalletWithdrawalMirrorLookup(
    existingWalletDebits.map(d => d.payment_request_id)
  )

  const plansById = new Map()
  for (const cp of allClientPlans) {
    plansById.set(cp.id, cp)
  }
  for (const ep of eligiblePlans) {
    if (!plansById.has(ep.id)) plansById.set(ep.id, ep)
  }

  const earliestCreditDateByPlanId = new Map()
  for (const wt of existingWalletCredits) {
    if (wt.plan_request_id && wt.credit_date) {
      const prev = earliestCreditDateByPlanId.get(wt.plan_request_id)
      const d = String(wt.credit_date)
      if (!prev || d < prev) earliestCreditDateByPlanId.set(wt.plan_request_id, d)
    }
  }

  const legacyPaidSet = new Set(
    existingLegacyPayouts
      .filter(dp => !isWalletWithdrawalMirror(dp, withdrawalLookup))
      .map(dp => `${dp.plan_request_id}::${dp.payout_date}`)
  )
  const existingKeys = new Set(
    existingWalletCredits.map(wt => wt.credit_key).filter(Boolean)
  )

  const todayISO = toISTDateISO(now)
  let creditedCount = 0
  let creditedPaise = 0

  for (const planReq of eligiblePlans) {
    const client = planReq.client
    const kyc = client?.kyc
    if (!client || !kyc || kyc.verification_status !== 'verified') continue

    const kycVerifiedAt = new Date(
      kyc.verified_at || client.reviewed_at || kyc.updated_at || planReq.created_at
    )
    const { activationAt, expiresAt, expiresDateISO } = getPlanWindow(planReq, {
      plansById,
      kyc,
      earliestCreditDateByPlanId,
      holidaysMap,
    })
    const eligibleAt = new Date(Math.max(kycVerifiedAt.getTime(), activationAt.getTime()))

    let startDateISO = toISTDateISO(eligibleAt)
    if (planReq.wallet_start_date && String(planReq.wallet_start_date) > startDateISO) {
      startDateISO = String(planReq.wallet_start_date)
    }

    let endLimitISO = todayISO < expiresDateISO ? todayISO : expiresDateISO
    if (planReq.wallet_end_date && String(planReq.wallet_end_date) < endLimitISO) {
      endLimitISO = String(planReq.wallet_end_date)
    }
    const dailyPaise = Number(planReq.daily_amount || 0)
    if (dailyPaise <= 0) continue

    // ── Collect all days due for this plan in one pass (no DB I/O yet) ────────
    const dueDays = []
    let cursorISO = startDateISO
    let guard = 0
    while (cursorISO <= endLimitISO && guard < 1825) {
      guard += 1
      const creditAt = getIST9AMDate(cursorISO)

      // Stop if 9:00 AM IST for cursorISO hasn't occurred yet or exceeds 3-month plan tenure
      if (now < creditAt || creditAt > expiresAt) break

      if (isOperationalMarketDay(cursorISO, holidaysMap) && creditAt >= eligibleAt) {
        const creditKey = `PAYOUT:${planReq.id}:${cursorISO}`
        const legacyKey = `${planReq.id}::${cursorISO}`

        if (!legacyPaidSet.has(legacyKey) && !existingKeys.has(creditKey)) {
          dueDays.push({ dayISO: cursorISO, creditKey })
        }
      }

      cursorISO = addDaysISO(cursorISO, 1)
    }

    // ── Credit all due days for this plan in a single transaction ────────────
    if (dueDays.length > 0) {
      const t = await sequelize.transaction()
      try {
        // Race-condition guard: check if any keys were written concurrently
        const alreadyKeys = await WalletTransaction.findAll({
          where: { credit_key: { [Op.in]: dueDays.map(d => d.creditKey) } },
          attributes: ['credit_key'],
          transaction: t,
        })
        const alreadySet = new Set(alreadyKeys.map(r => r.credit_key))
        const pendingDays = dueDays.filter(d => !alreadySet.has(d.creditKey))

        if (pendingDays.length === 0) {
          await t.rollback()
          for (const { creditKey } of dueDays) existingKeys.add(creditKey)
        } else {
          const lockedClient = await Client.findByPk(client.id, {
            transaction: t,
            lock: t.LOCK.UPDATE,
          })
          if (!lockedClient) {
            await t.rollback()
          } else {
            let runningBalance = Number(lockedClient.wallet_balance_paise || 0)
            const rows = pendingDays.map(({ dayISO, creditKey }) => {
              runningBalance += dailyPaise
              return {
                client_id: client.id,
                plan_request_id: planReq.id,
                transaction_type: 'credit',
                source: 'daily_payout',
                amount_paise: dailyPaise,
                balance_after_paise: runningBalance,
                credit_date: dayISO,
                credit_key: creditKey,
                description: `Daily payout credited at 9:00 AM IST for ${planReq.plan_name} (${planReq.request_number || planReq.plan_slug})`,
              }
            })

            await WalletTransaction.bulkCreate(rows, { transaction: t })
            await lockedClient.update({ wallet_balance_paise: runningBalance }, { transaction: t })
            await t.commit()

            for (const { creditKey } of pendingDays) existingKeys.add(creditKey)
            creditedCount += pendingDays.length
            creditedPaise += pendingDays.length * dailyPaise
          }
        }
      } catch (err) {
        try { await t.rollback() } catch { /* ignore */ }
        if (err?.name !== 'SequelizeUniqueConstraintError') {
          throw err
        }
        // On unique constraint, mark all keys as seen to avoid retrying
        for (const { creditKey } of dueDays) existingKeys.add(creditKey)
      }
    }

    // Mark plan completed once the 3-month payout period has ended
    if (now > expiresAt && planReq.status !== 'completed') {
      await planReq.update({ status: 'completed' })
    }
  }

  return { creditedCount, creditedPaise }
}

/**
 * Returns reserved (pending + approved) payout request amounts per clientId.
 */
async function getReservedAmountsByClientIds(clientIds = []) {
  if (!clientIds.length) return {}
  const rows = await PaymentRequest.findAll({
    where: {
      client_id: { [Op.in]: clientIds },
      request_type: 'payout_request',
      status: { [Op.in]: ['pending', 'approved'] },
    },
    attributes: ['client_id', 'amount_paise'],
  })

  const map = {}
  for (const r of rows) {
    map[r.client_id] = (map[r.client_id] || 0) + Number(r.amount_paise || 0)
  }
  return map
}

/**
 * Returns lifetime wallet totals (totalCreditedPaise, totalDebitedPaise, totalEarningPaise)
 * per clientId across ALL wallet transactions plus any legacy DailyPayouts not already credited.
 */
async function getWalletTotalsByClientIds(clientIds = []) {
  if (!clientIds.length) return {}

  const [txns, legacyPayouts] = await Promise.all([
    WalletTransaction.findAll({
      where: { client_id: { [Op.in]: clientIds } },
      attributes: ['client_id', 'transaction_type', 'source', 'plan_request_id', 'payment_request_id', 'credit_date', 'amount_paise'],
    }),
    DailyPayout.findAll({
      where: { client_id: { [Op.in]: clientIds } },
      attributes: ['client_id', 'plan_request_id', 'payout_date', 'amount', 'notes'],
    }),
  ])

  const totals = {}
  const creditKeys = new Set()
  const debitedPaymentReqIds = []

  const ensure = (cid) => {
    if (!totals[cid]) {
      totals[cid] = {
        totalCreditedPaise: 0,
        totalDebitedPaise: 0,
        totalEarningPaise: 0,
        referralEarningPaise: 0,
      }
    }
    return totals[cid]
  }

  for (const wt of txns) {
    const entry = ensure(wt.client_id)
    const amt = Number(wt.amount_paise || 0)
    if (wt.transaction_type === 'credit') {
      entry.totalCreditedPaise += amt
      entry.totalEarningPaise += amt
      if (wt.source === 'referral_bonus') {
        entry.referralEarningPaise += amt
      }
      if (wt.plan_request_id && wt.credit_date) {
        creditKeys.add(`${wt.plan_request_id}::${wt.credit_date}`)
      }
    } else if (wt.transaction_type === 'debit') {
      entry.totalDebitedPaise += amt
      if (wt.payment_request_id) {
        debitedPaymentReqIds.push(wt.payment_request_id)
      }
    }
  }

  const withdrawalLookup = await buildWalletWithdrawalMirrorLookup(debitedPaymentReqIds)

  for (const dp of legacyPayouts) {
    const key = dp.plan_request_id && dp.payout_date ? `${dp.plan_request_id}::${dp.payout_date}` : null
    if (key && creditKeys.has(key)) continue
    if (isWalletWithdrawalMirror(dp, withdrawalLookup)) continue
    const entry = ensure(dp.client_id)
    entry.totalEarningPaise += Number(dp.amount || 0)
  }

  return totals
}

/**
 * Builds lookup maps ({ plansById, earliestCreditDateByPlanId }) from plan requests & wallet transactions
 * so getPlanWindow() can resolve root wallet start dates across upgrade chains cleanly.
 */
function buildPlanWindowContext(planRequests = [], walletTransactions = []) {
  const plansById = new Map()
  for (const p of (planRequests || [])) {
    if (p?.id) plansById.set(p.id, p)
  }
  const earliestCreditDateByPlanId = new Map()
  for (const wt of (walletTransactions || [])) {
    if (wt?.source === 'daily_payout' && wt?.transaction_type === 'credit' && wt?.plan_request_id && wt?.credit_date) {
      const prev = earliestCreditDateByPlanId.get(wt.plan_request_id)
      const d = String(wt.credit_date)
      if (!prev || d < prev) earliestCreditDateByPlanId.set(wt.plan_request_id, d)
    }
  }
  return { plansById, earliestCreditDateByPlanId }
}

/**
 * Computes schedule info for the next automatic 9:00 AM IST Mon–Fri wallet credit
 * within active plans' 3-month windows.
 */
function getNextWalletScheduleInfo(kycStatus, planRequests = [], now = new Date(), options = {}) {
  const kycVerified = kycStatus === 'verified'
  const plansById = options?.plansById || new Map((planRequests || []).map(pr => [pr.id, pr]))
  const holidaysMap = options?.holidaysMap || null
  const ctx = {
    plansById,
    kyc: options?.kyc || null,
    earliestCreditDateByPlanId: options?.earliestCreditDateByPlanId || null,
    holidaysMap,
  }
  const activePaidPlans = planRequests.filter(p => {
    if (p.payment_status !== 'success') return false
    if (p.status === 'cancelled' || p.status === 'completed') return false
    if (p.upgraded_to_request_id) return false
    if (Number(p.daily_amount || 0) <= 0) return false
    const { expiresAt } = getPlanWindow(p, ctx)
    return now <= expiresAt
  })

  const dailyEarningPaise = activePaidPlans.reduce((sum, p) => sum + Number(p.daily_amount || 0), 0)

  const todayISO = toISTDateISO(now)
  const today9AM = getIST9AMDate(todayISO)
  let candidateISO = now < today9AM ? todayISO : addDaysISO(todayISO, 1)

  // Skip Saturday, Sunday & Market Holidays to find next operational market day
  for (let i = 0; i < 30; i++) {
    if (isOperationalMarketDay(candidateISO, holidaysMap)) break
    candidateISO = addDaysISO(candidateISO, 1)
  }

  return {
    isEligibleForDailyCredit: kycVerified && activePaidPlans.length > 0 && dailyEarningPaise > 0,
    dailyEarningPaise,
    activeEligiblePlansCount: activePaidPlans.length,
    nextCreditDateISO: candidateISO,
    nextCreditTimeLabel: '09:00 AM IST (Mon–Fri, excl. Holidays)',
    tenureMonths: PLAN_PAYOUT_MONTHS,
    marketNotice: getClientMarketClosureNotice(now, holidaysMap),
  }
}

let schedulerHandle = null
let lastSchedulerCreditDate = null

/**
 * Starts a background scheduler that checks every 60 seconds and automatically
 * runs daily wallet credits at 9:00 AM IST (Mon–Fri, plus catches up on boot).
 */
function startDailyWalletScheduler() {
  if (schedulerHandle) return schedulerHandle

  const runTick = async () => {
    try {
      const now = new Date()
      const todayISO = toISTDateISO(now)
      const nineAM = getIST9AMDate(todayISO)

      if (now >= nineAM && lastSchedulerCreditDate !== todayISO) {
        const result = await syncDailyWalletPayouts({ now })
        lastSchedulerCreditDate = todayISO
        if (result.creditedCount > 0) {
          console.log(`✓ [Wallet 9AM Scheduler] Credited ${result.creditedCount} daily payout(s) totaling ₹${(result.creditedPaise / 100).toLocaleString('en-IN')}`)
        }
      }
    } catch (err) {
      console.error('✗ [Wallet 9AM Scheduler] Error:', err.message)
    }
  }

  // Run catch-up immediately on startup
  syncDailyWalletPayouts().catch(err => {
    console.error('✗ [Wallet Startup Sync] Error:', err.message)
  })

  schedulerHandle = setInterval(runTick, 60 * 1000)
  if (typeof schedulerHandle.unref === 'function') {
    schedulerHandle.unref()
  }
  return schedulerHandle
}

/**
 * Resolves which ClientPlanRequest was active at the time of a PaymentRequest.
 * Used both to backfill legacy NULL plan_request_id rows and to display the
 * accurate historical plan even after a client upgrades to a higher plan.
 */
function resolvePlanForPaymentRequest(planRequests = [], paymentReq = {}) {
  if (!Array.isArray(planRequests) || planRequests.length === 0) return null
  if (paymentReq.plan_request_id) {
    const exact = planRequests.find(p => p.id === paymentReq.plan_request_id)
    if (exact) return exact
  }

  const paidPlans = planRequests
    .filter(p => p.payment_status === 'success' && p.status !== 'cancelled')
    .sort((a, b) => {
      const aTime = new Date(a.payment_marked_at || a.created_at || 0).getTime()
      const bTime = new Date(b.payment_marked_at || b.created_at || 0).getTime()
      return aTime - bTime
    })

  if (paidPlans.length === 0) return null

  const reqTime = paymentReq.created_at
    ? new Date(paymentReq.created_at).getTime()
    : (paymentReq.payout_date ? new Date(`${paymentReq.payout_date}T12:00:00+05:30`).getTime() : Date.now())

  // 1. Exact window match: activated on/before reqTime and not yet upgraded at reqTime
  const windowMatch = paidPlans.find(p => {
    const startAt = new Date(p.payment_marked_at || p.created_at || 0).getTime()
    const endAt = p.upgraded_at ? new Date(p.upgraded_at).getTime() : Infinity
    return reqTime >= startAt && reqTime <= endAt
  })
  if (windowMatch) return windowMatch

  // 2. Date-only fallback when payout_date is present
  if (paymentReq.payout_date) {
    const pDate = String(paymentReq.payout_date)
    const dateMatch = paidPlans.find(p => {
      const startISO = toISTDateISO(new Date(p.payment_marked_at || p.created_at || 0))
      const endISO = p.wallet_end_date
        ? String(p.wallet_end_date)
        : (p.upgraded_at ? toISTDateISO(new Date(p.upgraded_at)) : '9999-12-31')
      return pDate >= startISO && pDate <= endISO
    })
    if (dateMatch) return dateMatch
  }

  // 3. Latest plan started on or before reqTime, else earliest paid plan
  const startedBefore = paidPlans.filter(p => new Date(p.payment_marked_at || p.created_at || 0).getTime() <= reqTime)
  if (startedBefore.length > 0) return startedBefore[startedBefore.length - 1]

  return paidPlans[0]
}

module.exports = {
  toISTDateISO,
  getIST9AMDate,
  addDaysISO,
  addMonthsIST,
  isTradingWeekday,
  getFirstScheduledCreditDateISO,
  buildPlanWindowContext,
  getPlanWindow,
  syncDailyWalletPayouts,
  getReservedAmountsByClientIds,
  getWalletTotalsByClientIds,
  getNextWalletScheduleInfo,
  startDailyWalletScheduler,
  resolvePlanForPaymentRequest,
}

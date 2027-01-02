'use strict'
const { Op, fn, col } = require('sequelize')
const { Client, ClientKYC, ClientPlanRequest, WalletTransaction, Plan, PaymentRequest, Employee, DailyPayout } = require('../models')
const { getPlanWindow, buildPlanWindowContext, toISTDateISO } = require('../utils/walletService')
const { writeOverallReportPdf } = require('../utils/clientReportPdf')

const number = value => Number(value || 0)
// An upgrade collects only the difference from the previous plan.
// Use payment_amount (actual received) if set, otherwise fall back to deal amounts.
function investment(plan) {
  if (plan.payment_status !== 'success' || (plan.status === 'cancelled' && !plan.upgraded_to_request_id)) return 0
  // payment_amount is the actual amount received from the client
  if (plan.payment_amount && Number(plan.payment_amount) > 0) return number(plan.payment_amount)
  return plan.upgraded_from_request_id
    ? number(plan.upgrade_difference_amount)
    : number(plan.deal_amount)
}
const planFields = [
  'id', 'client_id', 'plan_name', 'plan_slug', 'deal_amount', 'daily_amount',
  'payment_status', 'status', 'payment_marked_at', 'created_at', 'updated_at',
  'wallet_start_date', 'wallet_end_date', 'upgraded_at', 'request_number',
  'upgraded_from_request_id', 'upgraded_to_request_id', 'upgrade_difference_amount',
  'payment_amount',
]

exports.summary = async (_req, res, next) => {
  try {
    const today = toISTDateISO(new Date())
    const start = new Date(today + 'T00:00:00+05:30')
    const inDay = { [Op.gte]: start, [Op.lt]: new Date(start.getTime() + 86400000) }

    const [
      plans, activeClients, totalPlans, totalPaymentRequests, totalEmployees,
      todayPlans, todayClients, todayPlanCount, todayRequests, todayEmployees,
      // Overall payout = DailyPayout total + paid PaymentRequests total
      dailyPayoutTotal, paidPaymentRequestTotal,
      // Today's payout
      todayDailyPayout, todayPaidPaymentRequest,
    ] = await Promise.all([
      ClientPlanRequest.findAll({
        where: { payment_status: 'success' },
        attributes: ['deal_amount', 'payment_amount', 'status', 'payment_status', 'upgraded_from_request_id', 'upgraded_to_request_id', 'upgrade_difference_amount'],
        raw: true,
      }),
      Client.count({ where: { status: 'active' } }),
      Plan.count(),
      PaymentRequest.count(),
      Employee.count(),
      ClientPlanRequest.findAll({
        where: { payment_status: 'success', payment_marked_at: inDay },
        attributes: ['deal_amount', 'payment_amount', 'status', 'payment_status', 'upgraded_from_request_id', 'upgraded_to_request_id', 'upgrade_difference_amount'],
        raw: true,
      }),
      Client.count({ where: { status: 'active', created_at: inDay } }),
      Plan.count({ where: { created_at: inDay } }),
      PaymentRequest.count({ where: { created_at: inDay } }),
      Employee.count({ where: { created_at: inDay } }),
      // All-time DailyPayout sum
      DailyPayout.sum('amount'),
      // All-time paid PaymentRequest sum
      PaymentRequest.sum('approved_amount_paise', { where: { status: 'paid', request_type: 'payout_request' } }),
      // Today's DailyPayout sum
      DailyPayout.sum('amount', { where: { payout_date: today } }),
      // Today's paid PaymentRequests
      PaymentRequest.sum('approved_amount_paise', {
        where: { status: 'paid', request_type: 'payout_request', payout_date: today },
      }),
    ])

    const totalReturnPaise = number(dailyPayoutTotal) + number(paidPaymentRequestTotal)
    const todayReturnPaise = number(todayDailyPayout) + number(todayPaidPaymentRequest)

    res.json({
      success: true,
      data: {
        investmentPaise: plans.reduce((sum, p) => sum + investment(p), 0),
        returnPaise: totalReturnPaise,
        activeClients, totalPlans, totalPaymentRequests, totalEmployees,
        today: {
          date: today,
          investmentPaise: todayPlans.reduce((sum, p) => sum + investment(p), 0),
          returnPaise: todayReturnPaise,
          activeClients: todayClients, totalPlans: todayPlanCount,
          totalPaymentRequests: todayRequests, totalEmployees: todayEmployees,
        },
      },
    })
  } catch (error) { next(error) }
}

async function buildReports(clientRows) {
  if (!clientRows.length) return []
  const ids = clientRows.map(c => c.id)
  const [plans, credits] = await Promise.all([
    ClientPlanRequest.findAll({ where: { client_id: ids }, attributes: planFields, order: [['created_at', 'ASC']], raw: true }),
    WalletTransaction.findAll({
      where: { client_id: ids, transaction_type: 'credit', source: ['daily_payout', 'referral_bonus'] },
      attributes: ['client_id', 'plan_request_id', 'source', 'transaction_type', 'credit_date', 'amount_paise'], raw: true,
    }),
  ])
  return clientRows.map(client => {
    const clientPlans = plans.filter(p => p.client_id === client.id)
    const clientCredits = credits.filter(c => c.client_id === client.id)
    const context = buildPlanWindowContext(clientPlans, clientCredits)
    const reportPlans = clientPlans.filter(p => p.payment_status === 'success').map(p => {
      const window = p.status !== 'cancelled' ? getPlanWindow(p, { ...context, kyc: client.kyc }) : null
      return {
        id: p.id, name: p.plan_name, amountPaise: number(p.deal_amount),
        investedPaise: investment(p), dailyPaise: number(p.daily_amount), status: p.status,
        activationDate:   window?.planActivationDateISO || null,
        deactivationDate: p.wallet_end_date || window?.expiresDateISO || null,
        // New fields
        submittedDate:    p.created_at ? new Date(p.created_at).toISOString().slice(0, 10) : null,
        paymentDate:      p.payment_marked_at ? new Date(p.payment_marked_at).toISOString().slice(0, 10) : null,
        upgradedAt:       p.upgraded_at ? new Date(p.upgraded_at).toISOString().slice(0, 10) : null,
        upgradedFromId:   p.upgraded_from_request_id || null,
        upgradedToId:     p.upgraded_to_request_id || null,
        requestNumber:    p.request_number || null,
        planSlug:         p.plan_slug || null,
        payableAmountPaise: investment(p),
      }
    })
    return {
      id: client.id, name: client.full_name, registrationId: client.registration_id,
      status: client.status, walletPaise: number(client.wallet_balance_paise),
      investmentPaise: reportPlans.reduce((s, p) => s + p.investedPaise, 0),
      earnedPaise: clientCredits.filter(c => c.source === 'daily_payout').reduce((s, c) => s + number(c.amount_paise), 0),
      referralPaise: clientCredits.filter(c => c.source === 'referral_bonus').reduce((s, c) => s + number(c.amount_paise), 0),
      dailyPaise: reportPlans.filter(p => p.status === 'active').reduce((s, p) => s + p.dailyPaise, 0),
      plans: reportPlans,
    }
  })
}

const clientOptions = {
  attributes: ['id', 'full_name', 'registration_id', 'status', 'wallet_balance_paise'],
  include: [{ model: ClientKYC, as: 'kyc', attributes: ['verification_status', 'verified_at', 'updated_at'], required: false }],
}
exports.clients = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20))
    const search = String(req.query.search || '').trim().slice(0, 100)
    const where = search ? { [Op.or]: [
      { full_name: { [Op.like]: `%${search}%` } },
      { registration_id: { [Op.like]: `%${search}%` } },
    ] } : {}
    const { rows, count } = await Client.findAndCountAll({
      ...clientOptions, where, distinct: true, limit, offset: (page - 1) * limit,
      order: [['full_name', 'ASC'], ['id', 'ASC']],
    })
    res.json({ success: true, data: { reports: await buildReports(rows), count, page, limit } })
  } catch (error) { next(error) }
}

exports.overallPdf = async (_req, res, next) => {
  try {
    async function* reports() {
      let offset = 0
      const limit = 100
      while (true) {
        const clients = await Client.findAll({ ...clientOptions, order: [['id', 'ASC']], limit, offset })
        if (!clients.length) break
        for (const report of await buildReports(clients)) yield report
        if (clients.length < limit) break
        offset += limit
      }
    }
    res.setHeader('Content-Type', 'application/pdf')
    res.setHeader('Content-Disposition', 'attachment; filename="overall-client-investment-report.pdf"')
    await writeOverallReportPdf(res, reports())
  } catch (error) {
    if (res.headersSent) return res.destroy(error)
    res.removeHeader('Content-Type')
    res.removeHeader('Content-Disposition')
    next(error)
  }
}

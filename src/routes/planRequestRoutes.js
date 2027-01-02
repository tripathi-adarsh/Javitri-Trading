'use strict'
const router   = require('express').Router()
const { body, param } = require('express-validator')
const ctrl     = require('../controllers/planRequestController')
const validate = require('../middleware/validate')
const { authenticate, requireEmployee, requireAdmin } = require('../middleware/auth')

// POST /api/v1/plan-requests — PUBLIC (called right after client registers)
router.post('/', [
  body('clientId').isUUID().withMessage('clientId required'),
  body('planSlug').notEmpty().withMessage('planSlug required'),
  body('planName').notEmpty().withMessage('planName required'),
  body('transactionId').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 200 }),
], validate, ctrl.createPlanRequest)

// POST /api/v1/plan-requests/my — authenticated client adds another plan (same or different) under own profile
router.post('/my', authenticate, [
  body('planSlug').trim().notEmpty().withMessage('planSlug required').isLength({ max: 50 }),
  body('transactionId').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 200 }),
  body('notes').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 1000 }),
], validate, ctrl.clientCreatePlanRequest)

// POST /api/v1/plan-requests/my/:id/upgrade — client requests upgrade of own active plan
router.post('/my/:id/upgrade', authenticate, [
  param('id').isUUID(),
  body('targetPlanSlug').notEmpty().withMessage('targetPlanSlug required'),
  body('transactionId').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 200 }),
  body('notes').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 1000 }),
], validate, ctrl.clientUpgradePlanRequest)

// PATCH /api/v1/plan-requests/my/:id/transaction — client saves UTR / Transaction ID on own pending plan
router.patch('/my/:id/transaction', authenticate, [
  param('id').isUUID(),
  body('transactionId').trim().notEmpty().withMessage('Transaction / UTR ID required').isLength({ max: 200 }),
], validate, ctrl.clientUpdateTransactionId)

// GET /api/v1/plan-requests — employee/admin
router.get('/', authenticate, requireEmployee, ctrl.listPlanRequests)

// GET /api/v1/plan-requests/reports/payouts — admin/employee (payout reports)
router.get('/reports/payouts', authenticate, requireEmployee, ctrl.getPayoutReport)

// GET /api/v1/plan-requests/reports/payouts/pdf — admin/employee (passbook-style ledger PDF)
router.get('/reports/payouts/pdf', authenticate, requireEmployee, ctrl.downloadPayoutLedgerPdf)

// GET /api/v1/plan-requests/reports/monthly — admin/employee (month-wise plan report)
router.get('/reports/monthly', authenticate, requireEmployee, ctrl.getMonthlyReport)

// GET /api/v1/plan-requests/reports/monthly/pdf — admin (PDF ledger, paid plans only)
router.get('/reports/monthly/pdf', authenticate, requireEmployee, ctrl.getMonthlyReportPdf)

// GET /api/v1/plan-requests/:id — employee/admin
router.get('/:id', authenticate, requireEmployee, [
  param('id').isUUID(),
], validate, ctrl.getPlanRequest)

// PATCH /api/v1/plan-requests/:id/payment — mark payment success/failed/pending
router.patch('/:id/payment', authenticate, requireEmployee, [
  param('id').isUUID(),
  body('paymentStatus').isIn(['success', 'failed', 'pending']),
  body('paymentAmount').optional().isInt({ min: 0 }),
  body('transactionId').optional().trim().isLength({ max: 200 }),
  body('taxType').optional({ nullable: true }).isIn(['gst', 'non_gst']),
], validate, ctrl.markPayment)

// POST /api/v1/plan-requests/:id/upgrade — employee/admin creates or activates plan upgrade
router.post('/:id/upgrade', authenticate, requireEmployee, [
  param('id').isUUID(),
  body('targetPlanSlug').notEmpty().withMessage('targetPlanSlug required'),
  body('transactionId').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 200 }),
  body('paymentAmount').optional({ nullable: true, checkFalsy: true }).isInt({ min: 0 }),
  body('markPaymentSuccess').optional().isBoolean(),
  body('notes').optional({ nullable: true, checkFalsy: true }).trim().isLength({ max: 1000 }),
], validate, ctrl.upgradePlanRequest)

// POST /api/v1/plan-requests/:id/daily-payouts — add daily payout
router.post('/:id/daily-payouts', authenticate, requireEmployee, [
  param('id').isUUID(),
  body('payoutDate').isDate().withMessage('payoutDate required (YYYY-MM-DD)'),
  body('amount').isInt({ min: 1 }).withMessage('amount in paise required'),
  body('transactionReference').optional().trim().isLength({ max: 200 }),
  body('paymentMethod').optional().isIn(['bank_transfer', 'upi', 'cash', 'cheque', 'other']),
], validate, ctrl.addDailyPayout)

// GET /api/v1/plan-requests/:id/daily-payouts — list payouts
router.get('/:id/daily-payouts', authenticate, requireEmployee, [
  param('id').isUUID(),
], validate, ctrl.getDailyPayouts)

// PATCH /api/v1/plan-requests/:id/assign — admin
router.patch('/:id/assign', authenticate, requireAdmin, [
  param('id').isUUID(),
  body('employeeId').optional({ nullable: true }).isUUID(),
], validate, ctrl.assignEmployee)

module.exports = router

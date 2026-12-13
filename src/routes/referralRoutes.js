'use strict'
const router   = require('express').Router()
const { body, query } = require('express-validator')
const ctrl     = require('../controllers/referralController')
const validate = require('../middleware/validate')
const { authenticate, requireAdmin, requireEmployee } = require('../middleware/auth')

// GET /api/v1/referrals/validate?code=... — PUBLIC
router.get('/validate', [
  query('code').trim().notEmpty().withMessage('Referral code required').isLength({ max: 40 }),
], validate, ctrl.validateCode)

// GET /api/v1/referrals/settings — admin only (per-plan referral amounts)
router.get('/settings', authenticate, requireAdmin, ctrl.getSettings)

// PUT /api/v1/referrals/settings — admin only (update referral amount for a plan)
router.put('/settings', authenticate, requireAdmin, [
  body('referralBonusINR').optional({ nullable: true }).isFloat({ min: 0 }).withMessage('Referral bonus amount must be 0 or greater'),
], validate, ctrl.updateSettings)

// GET /api/v1/referrals — admin/employee
router.get('/', authenticate, requireEmployee, ctrl.listReferrals)

module.exports = router

'use strict'
const router = require('express').Router()
const { param } = require('express-validator')
const ctrl = require('../controllers/incentiveController')
const validate = require('../middleware/validate')
const { authenticate, requireAdmin, requireHR, requireEmployee } = require('../middleware/auth')

// Public route for Career page
router.get('/public-slabs', ctrl.listPublicSlabs)

// Monthly incentive calculation report (Admin & HR see all; Employee sees own)
router.get('/report', authenticate, requireEmployee, ctrl.getMonthlyIncentiveReport)

// Admin-only slab management & employee assignment
router.get('/slabs', authenticate, requireHR, ctrl.listSlabs)
router.post('/slabs', authenticate, requireAdmin, ctrl.createSlab)
router.put('/slabs/:id', authenticate, requireAdmin, [
  param('id').isUUID().withMessage('Invalid slab ID'),
], validate, ctrl.updateSlab)
router.delete('/slabs/:id', authenticate, requireAdmin, [
  param('id').isUUID().withMessage('Invalid slab ID'),
], validate, ctrl.deleteSlab)

router.put('/employees/:employeeId/slabs', authenticate, requireAdmin, [
  param('employeeId').isUUID().withMessage('Invalid employee ID'),
], validate, ctrl.assignSlabsToEmployee)

router.put('/payouts', authenticate, requireAdmin, ctrl.updatePayoutStatus)

// Gifts, Prizes & Special Bonuses (Admin only can add/edit/delete; HR & Employee can view)
router.get('/rewards', authenticate, requireEmployee, ctrl.listRewards)
router.post('/rewards', authenticate, requireAdmin, ctrl.createReward)
router.put('/rewards/:id', authenticate, requireAdmin, [
  param('id').isUUID().withMessage('Invalid reward ID'),
], validate, ctrl.updateReward)
router.delete('/rewards/:id', authenticate, requireAdmin, [
  param('id').isUUID().withMessage('Invalid reward ID'),
], validate, ctrl.deleteReward)

module.exports = router

'use strict'
const router = require('express').Router()
const { body, param } = require('express-validator')
const ctrl = require('../controllers/invoiceController')
const validate = require('../middleware/validate')
const { authenticate, requireAdmin } = require('../middleware/auth')

// All invoice routes are strictly restricted to Admin / Super Admin
router.get('/sources', authenticate, requireAdmin, ctrl.getInvoiceSources)
router.get('/', authenticate, requireAdmin, ctrl.listInvoices)

router.post('/', authenticate, requireAdmin, [
  body('clientId').optional({ nullable: true, checkFalsy: true }).isUUID(),
  body('planRequestId').optional({ nullable: true, checkFalsy: true }).isUUID(),
  body('invoiceType').optional().isIn(['gst', 'non_gst']),
  body('taxMode').optional().isIn(['exclusive', 'inclusive']),
  body('gstSupplyType').optional().isIn(['intra_state', 'inter_state']),
  body('invoiceDate').optional({ nullable: true, checkFalsy: true }).isISO8601(),
  body('clientName').trim().isLength({ min: 2, max: 200 }).withMessage('Client name is required'),
  body('clientEmail').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Valid client email required'),
  body('clientMobile').optional({ nullable: true, checkFalsy: true }).isLength({ max: 20 }),
  body('clientAddress').optional({ nullable: true, checkFalsy: true }).isLength({ max: 500 }),
  body('clientState').optional({ nullable: true, checkFalsy: true }).isLength({ max: 100 }),
  body('clientGstin').optional({ nullable: true, checkFalsy: true }).isLength({ max: 20 }),
  body('clientRegistrationId').optional({ nullable: true, checkFalsy: true }).isLength({ max: 30 }),
  body('planName').trim().notEmpty().withMessage('Plan name is required').isLength({ max: 150 }),
  body('planRequestNumber').optional({ nullable: true, checkFalsy: true }).isLength({ max: 40 }),
  body('sacCode').optional({ nullable: true, checkFalsy: true }).isLength({ max: 20 }),
  body('description').optional({ nullable: true, checkFalsy: true }).isLength({ max: 500 }),
  body('paymentMode').optional({ nullable: true, checkFalsy: true }).isLength({ max: 50 }),
  body('transactionId').optional({ nullable: true, checkFalsy: true }).isLength({ max: 200 }),
  body('amountINR').isFloat({ gt: 0 }).withMessage('Valid positive amount in INR is required'),
  body('notes').optional({ nullable: true, checkFalsy: true }).isLength({ max: 1000 }),
], validate, ctrl.createInvoice)

router.delete('/:id', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.deleteInvoice)

router.get('/:id/pdf', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.downloadInvoicePdf)

router.post('/:id/send-email', authenticate, requireAdmin, [
  param('id').isUUID(),
  body('recipientEmail').optional({ nullable: true, checkFalsy: true }).isEmail().withMessage('Valid email required'),
], validate, ctrl.sendInvoiceByEmail)

module.exports = router

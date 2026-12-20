'use strict'
const router = require('express').Router()
const ctrl   = require('../controllers/faqController')
const { authenticate, requireAdmin } = require('../middleware/auth')

// GET /api/v1/faqs — public active bilingual FAQs
router.get('/', ctrl.listPublicFaqs)

// Admin FAQ management
router.get('/admin',          authenticate, requireAdmin, ctrl.listAdminFaqs)
router.post('/reset-defaults',authenticate, requireAdmin, ctrl.resetDefaultFaqs)
router.post('/',              authenticate, requireAdmin, ctrl.createFaq)
router.put('/:id',     authenticate, requireAdmin, ctrl.updateFaq)
router.delete('/:id',  authenticate, requireAdmin, ctrl.deleteFaq)

module.exports = router

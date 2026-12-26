'use strict'
const router = require('express').Router()
const { param } = require('express-validator')
const rateLimit = require('express-rate-limit')
const ctrl = require('../controllers/careerController')
const validate = require('../middleware/validate')
const { authenticate, requireAdmin } = require('../middleware/auth')
const { careerDocumentUpload } = require('../middleware/upload')
const documents = require('../controllers/employeeDocumentController')

const careerApplyLimiter = rateLimit({
  windowMs:        60 * 60 * 1000,
  max:             process.env.NODE_ENV === 'production' ? 15 : 200,
  standardHeaders: true,
  legacyHeaders:   false,
  message:         { success: false, message: 'Too many career applications submitted. Please try again later.' },
})

// ── Public routes ─────────────────────────────────────────────────────────────
router.get('/job-description-pdf', ctrl.downloadJobDescriptionPdf)
router.post('/apply', careerApplyLimiter, careerDocumentUpload, ctrl.applyCareer)

// ── Admin-only management routes ──────────────────────────────────────────────
router.get('/', authenticate, requireAdmin, ctrl.listApplications)

router.patch('/:id', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, careerDocumentUpload, ctrl.updateApplication)

router.delete('/:id', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.deleteApplication)

router.get('/:id/photo', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.getPhoto)

router.get('/:id/resume', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.getResume)

router.get('/:id/offer-letter-pdf', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.downloadOfferLetterPdf)

router.get('/:id/id-card-pdf', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.downloadIdCardPdf)

router.get('/:id/visiting-card-pdf', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.downloadVisitingCardPdf)

router.post('/:id/send-offer-email', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.sendOfferAndIdEmail)

router.post('/:id/send-visiting-card-email', authenticate, requireAdmin, [
  param('id').isUUID(),
], validate, ctrl.sendVisitingCardEmail)

router.post('/:id/send-id-card-email', authenticate, requireAdmin, [param('id').isUUID()], validate, ctrl.sendIdCardEmail)

router.get('/employee-documents/:source/:id', authenticate, requireAdmin, documents.get)
router.put('/employee-documents/:source/:id', authenticate, requireAdmin, documents.save)
router.post('/employee-documents/:source/:id/preview/:kind', authenticate, requireAdmin, documents.preview)
router.post('/employee-documents/:source/:id/send/:kind', authenticate, requireAdmin, documents.send)

module.exports = router

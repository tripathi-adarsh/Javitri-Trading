'use strict'
const router = require('express').Router()
const ctrl   = require('../controllers/offerController')
const { authenticate, requireAdmin } = require('../middleware/auth')

// GET /api/v1/offers/active  — public: returns currently live offer or null
router.get('/active', ctrl.getActiveOffer)

// Admin CRUD
router.get('/',        authenticate, requireAdmin, ctrl.listOffers)
router.post('/',       authenticate, requireAdmin, ctrl.createOffer)
router.put('/:id',     authenticate, requireAdmin, ctrl.updateOffer)
router.delete('/:id',  authenticate, requireAdmin, ctrl.deleteOffer)

module.exports = router

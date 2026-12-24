'use strict'
const router = require('express').Router()
const ctrl   = require('../controllers/marketController')
const { authenticate, requireAdmin } = require('../middleware/auth')

// GET /api/v1/market/indices — public live NSE NIFTY 50 & BANK NIFTY + market status
router.get('/indices', ctrl.getLiveIndices)

// Market holidays list + Admin custom holiday management
router.get('/holidays',       ctrl.listHolidays)
router.post('/holidays',      authenticate, requireAdmin, ctrl.createHoliday)
router.put('/holidays/:id',   authenticate, requireAdmin, ctrl.updateHoliday)
router.delete('/holidays/:id',authenticate, requireAdmin, ctrl.deleteHoliday)

module.exports = router

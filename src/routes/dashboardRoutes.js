'use strict'
const router = require('express').Router()
const { authenticate, requireEmployee } = require('../middleware/auth')
const dashboard = require('../controllers/dashboardController')

router.get('/summary', authenticate, requireEmployee, dashboard.summary)
router.get('/clients', authenticate, requireEmployee, dashboard.clients)
router.get('/report/pdf', authenticate, requireEmployee, dashboard.overallPdf)
router.get('/report/client-pdf', authenticate, requireEmployee, dashboard.clientPdf)
module.exports = router

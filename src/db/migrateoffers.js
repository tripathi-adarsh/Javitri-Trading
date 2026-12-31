'use strict'
/**
 * Run once to create the `offers` table.
 * Usage: node src/db/migrateOffers.js
 */
require('dotenv').config()
const sequelize = require('./sequelize')
const Offer     = require('../models/Offer')

;(async () => {
  try {
    await sequelize.authenticate()
    console.log('DB connected.')
    await Offer.sync({ alter: true })
    console.log('✅  offers table created / updated.')
    process.exit(0)
  } catch (err) {
    console.error('Migration failed:', err)
    process.exit(1)
  }
})()

'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * MarketHoliday — admin-managed exchange/company non-trading holidays (YYYY-MM-DD IST).
 * Supplements built-in NSE holidays for payout skipping and 1-day-advance client profile notices.
 */
const MarketHoliday = sequelize.define('MarketHoliday', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  holiday_date: {
    type:      DataTypes.DATEONLY,
    allowNull: false,
    unique:    true,
  },
  name_en: {
    type:      DataTypes.STRING(200),
    allowNull: false,
  },
  name_hi: {
    type:      DataTypes.STRING(200),
    allowNull: true,
  },
  is_active: {
    type:         DataTypes.BOOLEAN,
    allowNull:    false,
    defaultValue: true,
  },
  created_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
}, {
  tableName: 'market_holidays',
  indexes: [
    { fields: ['holiday_date'], unique: true },
    { fields: ['is_active'] },
  ],
})

module.exports = MarketHoliday

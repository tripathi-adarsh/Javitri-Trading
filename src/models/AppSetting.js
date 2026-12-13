'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * AppSetting — key-value store for dynamic platform settings configurable by Admin.
 * e.g. key = 'referral_bonus_paise', value = '50000' (₹500 default).
 */
const AppSetting = sequelize.define('AppSetting', {
  key: {
    type:       DataTypes.STRING(100),
    primaryKey: true,
  },
  value: {
    type:      DataTypes.STRING(500),
    allowNull: false,
  },
  updated_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
}, {
  tableName: 'app_settings',
})

module.exports = AppSetting

'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * EmployeeIncentivePayout — tracks monthly incentive approval & payout status per employee.
 */
const EmployeeIncentivePayout = sequelize.define('EmployeeIncentivePayout', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  employee_id: {
    type:      DataTypes.UUID,
    allowNull: false,
  },
  month: {
    type:      DataTypes.STRING(7),
    allowNull: false,
    comment:   'Calendar month in YYYY-MM (IST)',
  },
  status: {
    type:         DataTypes.ENUM('pending', 'approved', 'paid'),
    allowNull:    false,
    defaultValue: 'pending',
  },
  paid_amount_paise: {
    type:      DataTypes.BIGINT.UNSIGNED,
    allowNull: true,
  },
  payment_reference: {
    type:      DataTypes.STRING(150),
    allowNull: true,
  },
  notes: {
    type:      DataTypes.STRING(500),
    allowNull: true,
  },
  paid_at: {
    type:      DataTypes.DATE,
    allowNull: true,
  },
  updated_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
}, {
  tableName: 'employee_incentive_payouts',
  indexes: [
    { fields: ['employee_id', 'month'], unique: true },
    { fields: ['month'] },
    { fields: ['status'] },
  ],
})

module.exports = EmployeeIncentivePayout

'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * EmployeeReward — Gifts, Prizes, and Special Bonuses awarded to top-performing employees.
 */
const EmployeeReward = sequelize.define('EmployeeReward', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  employee_id: {
    type:      DataTypes.UUID,
    allowNull: false,
  },
  title: {
    type:      DataTypes.STRING(150),
    allowNull: false,
    comment:   'e.g. Top Performer Trophy, Smartphone Gift, Cash Bonus',
  },
  reward_type: {
    type:         DataTypes.ENUM('gift', 'prize', 'bonus'),
    allowNull:    false,
    defaultValue: 'gift',
  },
  value_inr: {
    type:         DataTypes.BIGINT.UNSIGNED,
    allowNull:    false,
    defaultValue: 0,
    comment:      'Estimated or cash value in INR',
  },
  month: {
    type:      DataTypes.STRING(7),
    allowNull: false,
    comment:   'YYYY-MM (IST)',
  },
  reason: {
    type:      DataTypes.STRING(500),
    allowNull: true,
  },
  status: {
    type:         DataTypes.ENUM('pending', 'approved', 'delivered'),
    allowNull:    false,
    defaultValue: 'approved',
  },
  awarded_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  delivered_at: {
    type:      DataTypes.DATE,
    allowNull: true,
  },
  target_slab_id: {
    type:      DataTypes.UUID,
    allowNull: true,
    comment:   'If set, this reward was given for achieving this slab target — business up to this slab threshold is excluded from cash incentive',
  },
}, {
  tableName: 'employee_rewards',
  indexes: [
    { fields: ['employee_id'] },
    { fields: ['month'] },
    { fields: ['status'] },
  ],
})

module.exports = EmployeeReward

'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * IncentiveSlab — configurable monthly business target slabs & incentive percentages.
 */
const IncentiveSlab = sequelize.define('IncentiveSlab', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  title: {
    type:      DataTypes.STRING(120),
    allowNull: false,
  },
  min_amount_inr: {
    type:      DataTypes.BIGINT.UNSIGNED,
    allowNull: false,
    comment:   'Minimum monthly verified business in INR',
  },
  max_amount_inr: {
    type:      DataTypes.BIGINT.UNSIGNED,
    allowNull: true,
    comment:   'Maximum monthly verified business in INR (null = no upper cap)',
  },
  rate_percent: {
    type:      DataTypes.DECIMAL(5, 2),
    allowNull: false,
    comment:   'Incentive percentage applied to total monthly business',
  },
  description: {
    type:      DataTypes.STRING(300),
    allowNull: true,
  },
  sort_order: {
    type:         DataTypes.INTEGER,
    allowNull:    false,
    defaultValue: 0,
  },
  is_active: {
    type:         DataTypes.BOOLEAN,
    allowNull:    false,
    defaultValue: true,
  },
  show_on_career: {
    type:         DataTypes.BOOLEAN,
    allowNull:    false,
    defaultValue: true,
  },
  updated_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
}, {
  tableName: 'incentive_slabs',
  indexes: [
    { fields: ['is_active', 'sort_order'] },
    { fields: ['min_amount_inr'] },
  ],
})

module.exports = IncentiveSlab

'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * EmployeeIncentiveSlab — assigns specific IncentiveSlabs to an Employee.
 * If an employee has no rows here, all active company-wide slabs apply by default.
 */
const EmployeeIncentiveSlab = sequelize.define('EmployeeIncentiveSlab', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  employee_id: {
    type:      DataTypes.UUID,
    allowNull: false,
  },
  slab_id: {
    type:      DataTypes.UUID,
    allowNull: false,
  },
  assigned_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
}, {
  tableName: 'employee_incentive_slabs',
  indexes: [
    { fields: ['employee_id', 'slab_id'], unique: true },
    { fields: ['employee_id'] },
    { fields: ['slab_id'] },
  ],
})

module.exports = EmployeeIncentiveSlab

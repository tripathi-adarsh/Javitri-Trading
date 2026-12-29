'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * Employee model — extends the base user system.
 * Employees have a unique company code (JVT-EMP-XXXX) and belong to a user account.
 * A user with role='employee' must have a corresponding Employee record.
 */
const Employee = sequelize.define('Employee', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  user_id: {
    // FK to users table — the actual login account
    type:      DataTypes.UUID,
    allowNull: false,
    unique:    true,
  },
  employee_code: {
    // e.g. JVT-EMP-1001
    type:      DataTypes.STRING(20),
    allowNull: false,
    unique:    true,
  },
  // Optional: which admin created this employee
  created_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  // Additional profile fields beyond what User stores
  department: {
    type:      DataTypes.STRING(100),
    allowNull: true,
  },
  designation: {
    type:      DataTypes.STRING(100),
    allowNull: true,
  },
  joining_date: {
    type:      DataTypes.DATEONLY,
    allowNull: true,
  },
  monthly_salary_inr: {
    type:      DataTypes.INTEGER.UNSIGNED,
    allowNull: true,
  },
  aadhaar_number: {
    type:      DataTypes.STRING(20),
    allowNull: true,
  },
  pan_number: {
    type:      DataTypes.STRING(20),
    allowNull: true,
  },
  bank_account_holder: {
    type:      DataTypes.STRING(200),
    allowNull: true,
  },
  bank_name: {
    type:      DataTypes.STRING(150),
    allowNull: true,
  },
  bank_account_number: {
    type:      DataTypes.STRING(40),
    allowNull: true,
  },
  bank_ifsc_code: {
    type:      DataTypes.STRING(20),
    allowNull: true,
  },
  address: {
    type:      DataTypes.STRING(500),
    allowNull: true,
  },
  notes: {
    type:      DataTypes.TEXT,
    allowNull: true,
  },
  document_settings: { type: DataTypes.JSON, allowNull: true },
  is_hr: {
    type:         DataTypes.BOOLEAN,
    allowNull:    false,
    defaultValue: false,
  },
}, {
  tableName: 'employees',
  indexes: [
    { fields: ['user_id'],       unique: true },
    { fields: ['employee_code'], unique: true },
    { fields: ['created_by_user_id'] },
  ],
})

module.exports = Employee

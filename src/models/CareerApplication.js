'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * CareerApplication — stores public Career / Job applications submitted from the website.
 * Starts in 'inactive' status, notifies info@javitritrading.com on submit, and lets Admin
 * edit details, toggle active/inactive, delete, and email Offer Letter + ID Card (once)
 * as well as Visiting Card.
 */
const CareerApplication = sequelize.define('CareerApplication', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  application_number: {
    type:      DataTypes.STRING(30),
    allowNull: false,
    unique:    true,
  },
  employee_code: {
    type:      DataTypes.STRING(30),
    allowNull: true,
    unique:    true,
  },
  offer_ref_no: {
    type:      DataTypes.STRING(40),
    allowNull: true,
  },
  status: {
    type:         DataTypes.ENUM('pending', 'active', 'inactive'),
    allowNull:    false,
    defaultValue: 'inactive',
  },
  // Personal & job details
  salutation: {
    type:      DataTypes.STRING(15),
    allowNull: true,
  },
  full_name: {
    type:      DataTypes.STRING(200),
    allowNull: false,
  },
  email: {
    type:      DataTypes.STRING(255),
    allowNull: false,
  },
  mobile: {
    type:      DataTypes.STRING(20),
    allowNull: false,
  },
  designation: {
    type:         DataTypes.STRING(150),
    allowNull:    false,
    defaultValue: 'Sales Executive / Business Development Executive',
  },
  department: {
    type:         DataTypes.STRING(150),
    allowNull:    false,
    defaultValue: 'Sales & Business Development',
  },
  qualification: {
    type:      DataTypes.STRING(150),
    allowNull: true,
  },
  experience: {
    type:      DataTypes.STRING(150),
    allowNull: true,
  },
  address: {
    type:      DataTypes.STRING(500),
    allowNull: true,
  },
  city: {
    type:      DataTypes.STRING(100),
    allowNull: true,
  },
  state: {
    type:      DataTypes.STRING(100),
    allowNull: true,
  },
  postal_code: {
    type:      DataTypes.STRING(20),
    allowNull: true,
  },
  cover_note: {
    type:      DataTypes.TEXT,
    allowNull: true,
  },
  // KYC & bank details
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
  // Optional uploaded files (stored safely in uploads/kyc + KycDocumentFile backup)
  photo_filename: {
    type:      DataTypes.STRING(255),
    allowNull: true,
  },
  resume_filename: {
    type:      DataTypes.STRING(255),
    allowNull: true,
  },
  // Offer letter & employment terms (editable by Admin)
  work_arrangement: {
    type:         DataTypes.STRING(120),
    allowNull:    true,
    defaultValue: 'On-site (Corporate Office)',
  },
  joining_date: {
    type:      DataTypes.DATEONLY,
    allowNull: true,
  },
  monthly_salary_inr: {
    type:      DataTypes.INTEGER.UNSIGNED,
    allowNull: true,
  },
  working_schedule: {
    type:         DataTypes.STRING(150),
    allowNull:    true,
    defaultValue: 'Monday to Saturday, 9:30 AM to 6:30 PM',
  },
  weekly_off: {
    type:         DataTypes.STRING(150),
    allowNull:    true,
    defaultValue: 'Weekly Off on Sunday; Recognized Public & Corporate Holidays',
  },
  probation_period: {
    type:         DataTypes.STRING(120),
    allowNull:    true,
    defaultValue: '3 Months from the Date of Joining',
  },
  offer_valid_till: {
    type:      DataTypes.DATEONLY,
    allowNull: true,
  },
  notice_period: {
    type:         DataTypes.STRING(120),
    allowNull:    true,
    defaultValue: '2 months',
  },
  custom_responsibilities: {
    type:      DataTypes.TEXT,
    allowNull: true,
  },
  admin_notes: {
    type:      DataTypes.TEXT,
    allowNull: true,
  },
  // One-time Offer Letter + ID Card email tracking
  offer_email_sent_at: {
    type:      DataTypes.DATE,
    allowNull: true,
  },
  offer_email_sent_to: {
    type:      DataTypes.STRING(255),
    allowNull: true,
  },
  offer_email_count: {
    type:         DataTypes.INTEGER.UNSIGNED,
    allowNull:    false,
    defaultValue: 0,
  },
  id_card_email_sent_at: { type: DataTypes.DATE, allowNull: true },
  document_settings: { type: DataTypes.JSON, allowNull: true },
  // Visiting Card email tracking
  visiting_card_email_sent_at: {
    type:      DataTypes.DATE,
    allowNull: true,
  },
  visiting_card_email_sent_to: {
    type:      DataTypes.STRING(255),
    allowNull: true,
  },
  visiting_card_email_count: {
    type:         DataTypes.INTEGER.UNSIGNED,
    allowNull:    false,
    defaultValue: 0,
  },
}, {
  tableName: 'career_applications',
  indexes: [
    { fields: ['application_number'], unique: true },
    { fields: ['employee_code'], unique: true },
    { fields: ['status'] },
    { fields: ['email'] },
    { fields: ['created_at'] },
  ],
})

module.exports = CareerApplication

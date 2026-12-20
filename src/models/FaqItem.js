'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * FaqItem — admin-editable bilingual (English + Hindi) FAQ entries for the public website.
 */
const FaqItem = sequelize.define('FaqItem', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  category: {
    type:         DataTypes.STRING(80),
    allowNull:    false,
    defaultValue: 'General',
  },
  question_en: {
    type:      DataTypes.STRING(500),
    allowNull: false,
  },
  question_hi: {
    type:      DataTypes.STRING(500),
    allowNull: false,
  },
  answer_en: {
    type:      DataTypes.TEXT,
    allowNull: false,
  },
  answer_hi: {
    type:      DataTypes.TEXT,
    allowNull: false,
  },
  has_financial_disclaimer: {
    type:         DataTypes.BOOLEAN,
    allowNull:    false,
    defaultValue: false,
  },
  needs_confirmation: {
    type:         DataTypes.BOOLEAN,
    allowNull:    false,
    defaultValue: false,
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
  updated_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
}, {
  tableName: 'faq_items',
  indexes: [
    { fields: ['is_active', 'sort_order'] },
  ],
})

module.exports = FaqItem

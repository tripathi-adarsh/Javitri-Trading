'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * Offer — admin-managed promotional offers shown as popup on HomePage
 * and as banner in Client Dashboard.
 *
 * Fields:
 *  title        — e.g. "New Year 2027 Special Offer"
 *  discount_text — e.g. "10% OFF"
 *  subtitle     — e.g. "on All Investment Plans"
 *  offer_code   — e.g. "NEWYEAR2027" (optional)
 *  note         — small print / how to avail
 *  starts_at    — UTC datetime when offer becomes live
 *  ends_at      — UTC datetime when offer auto-hides
 *  is_active    — admin toggle: false = never show regardless of dates
 *  emoji        — celebration emoji for display, e.g. "🎉"
 *  theme_color  — accent hex color, e.g. "#1d4ed8"
 */
const Offer = sequelize.define('Offer', {
  id: {
    type:          DataTypes.UUID,
    defaultValue:  DataTypes.UUIDV4,
    primaryKey:    true,
  },
  title: {
    type:      DataTypes.STRING(200),
    allowNull: false,
  },
  discount_text: {
    type:      DataTypes.STRING(100),
    allowNull: false,
  },
  subtitle: {
    type:      DataTypes.STRING(300),
    allowNull: false,
    defaultValue: 'on All Investment Plans',
  },
  offer_code: {
    type:      DataTypes.STRING(50),
    allowNull: true,
  },
  note: {
    type:      DataTypes.STRING(500),
    allowNull: true,
  },
  starts_at: {
    type:      DataTypes.DATE,
    allowNull: false,
  },
  ends_at: {
    type:      DataTypes.DATE,
    allowNull: false,
  },
  is_active: {
    type:         DataTypes.BOOLEAN,
    allowNull:    false,
    defaultValue: false,
  },
  emoji: {
    type:         DataTypes.STRING(10),
    allowNull:    true,
    defaultValue: '🎉',
  },
  theme_color: {
    type:         DataTypes.STRING(20),
    allowNull:    true,
    defaultValue: '#1d4ed8',
  },
  created_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  updated_by_user_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
}, {
  tableName:  'offers',
  underscored: true,
})

module.exports = Offer

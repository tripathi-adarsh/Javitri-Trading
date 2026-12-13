'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * ClientReferral — tracks client-to-client referrals and wallet bonus credits.
 * Reward is credited to referrer_client_id's wallet once referred_client_id
 * has BOTH verified KYC and a confirmed (payment_status = 'success') plan enrollment.
 */
const ClientReferral = sequelize.define('ClientReferral', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  referrer_client_id: {
    type:      DataTypes.UUID,
    allowNull: false,
  },
  referred_client_id: {
    type:      DataTypes.UUID,
    allowNull: false,
    unique:    true,
  },
  referral_code_used: {
    type:      DataTypes.STRING(30),
    allowNull: false,
  },
  plan_request_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  reward_paise: {
    type:         DataTypes.BIGINT.UNSIGNED,
    defaultValue: 0,
    allowNull:    false,
  },
  status: {
    type:         DataTypes.ENUM('pending', 'credited', 'cancelled'),
    defaultValue: 'pending',
    allowNull:    false,
  },
  wallet_transaction_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  credited_at: {
    type:      DataTypes.DATE,
    allowNull: true,
  },
}, {
  tableName: 'client_referrals',
  indexes: [
    { fields: ['referrer_client_id'] },
    { fields: ['referred_client_id'], unique: true },
    { fields: ['status'] },
  ],
})

module.exports = ClientReferral

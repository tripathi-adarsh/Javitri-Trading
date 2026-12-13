'use strict'
const { DataTypes } = require('sequelize')
const sequelize = require('../db/sequelize')

/**
 * WalletTransaction — immutable ledger of client wallet credits & debits.
 * Credits are added daily at 9:00 AM IST for eligible plans (KYC verified + payment success).
 * Debits are recorded when a client's payout request is marked Paid by Admin.
 */
const WalletTransaction = sequelize.define('WalletTransaction', {
  id: {
    type:         DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey:   true,
  },
  client_id: {
    type:      DataTypes.UUID,
    allowNull: false,
  },
  plan_request_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  payment_request_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  referral_id: {
    type:      DataTypes.UUID,
    allowNull: true,
  },
  transaction_type: {
    type:      DataTypes.ENUM('credit', 'debit'),
    allowNull: false,
  },
  source: {
    type:         DataTypes.ENUM('daily_payout', 'payout_withdrawal', 'adjustment', 'referral_bonus'),
    defaultValue: 'daily_payout',
    allowNull:    false,
  },
  amount_paise: {
    type:      DataTypes.BIGINT.UNSIGNED,
    allowNull: false,
  },
  balance_after_paise: {
    type:      DataTypes.BIGINT.UNSIGNED,
    allowNull: false,
  },
  credit_date: {
    type:      DataTypes.DATEONLY,
    allowNull: true,
    comment:   'IST calendar date (YYYY-MM-DD) associated with the transaction',
  },
  credit_key: {
    type:      DataTypes.STRING(120),
    allowNull: true,
    unique:    true,
    comment:   'Idempotency key (e.g. PAYOUT:<planRequestId>:<YYYY-MM-DD> or DEBIT:<paymentRequestId>)',
  },
  description: {
    type:      DataTypes.STRING(500),
    allowNull: true,
  },
}, {
  tableName: 'wallet_transactions',
  indexes: [
    { fields: ['client_id'] },
    { fields: ['plan_request_id'] },
    { fields: ['payment_request_id'] },
    { fields: ['credit_date'] },
    { fields: ['credit_key'], unique: true },
  ],
})

module.exports = WalletTransaction

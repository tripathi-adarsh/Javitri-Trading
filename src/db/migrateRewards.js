'use strict'
require('dotenv').config()
const sequelize = require('./sequelize')
const { DataTypes } = require('sequelize')

/**
 * Safe additive migrations for employee_rewards table.
 * Run this on every deploy — all operations are idempotent (checks before altering).
 */
async function ensureRewardColumns() {
  const qi = sequelize.getQueryInterface()
  const columns = await qi.describeTable('employee_rewards')

  if (!columns.target_slab_id) {
    await qi.addColumn('employee_rewards', 'target_slab_id', {
      type:      DataTypes.UUID,
      allowNull: true,
      after:     'delivered_at',
    })
    console.log('  + employee_rewards.target_slab_id added')
  }
}

if (require.main === module) {
  ensureRewardColumns()
    .then(() => {
      console.log('✓ Reward columns are ready.')
      process.exit(0)
    })
    .catch(err => {
      console.error('✗ Reward migration failed:', err.message)
      process.exit(1)
    })
    .finally(() => sequelize.close())
}

module.exports = { ensureRewardColumns }

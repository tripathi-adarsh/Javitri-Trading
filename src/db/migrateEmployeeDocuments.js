'use strict'
require('dotenv').config()
const sequelize = require('./sequelize')
const { DataTypes } = require('sequelize')

async function ensureEmployeeDocumentColumns() {
  const qi = sequelize.getQueryInterface()
  for (const table of ['career_applications', 'employees']) {
    const columns = await qi.describeTable(table)
    if (!columns.document_settings) {
      await qi.addColumn(table, 'document_settings', { type: DataTypes.JSON, allowNull: true })
    }
    if (table === 'career_applications' && !columns.id_card_email_sent_at) {
      await qi.addColumn(table, 'id_card_email_sent_at', { type: DataTypes.DATE, allowNull: true })
    }
  }
}

if (require.main === module) {
  ensureEmployeeDocumentColumns()
    .then(() => console.log('Employee document columns are ready.'))
    .catch(err => { console.error('Employee document migration failed:', err.name, err.code || err.original?.code || '', err.message || 'Database connection unavailable'); process.exitCode = 1 })
    .finally(() => sequelize.close())
}
module.exports = { ensureEmployeeDocumentColumns }

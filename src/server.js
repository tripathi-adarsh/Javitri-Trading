
'use strict';

require('dotenv').config();

const validateEnv = require('./utils/validateEnv');
const app = require('./app');
const { sequelize, PaymentRequest, KycDocumentFile, WalletTransaction } = require('./models/index');
const { startDailyWalletScheduler, toISTDateISO } = require('./utils/walletService');

// Validate required environment variables
validateEnv();

const PORT = process.env.PORT || 3000;

async function start() {
  try {
    // Connect to MySQL before starting the server
    await sequelize.authenticate();
    console.log('✓ MySQL connected');

    // Ensure payment_requests table, columns, and indexes exist safely
    const qi = sequelize.getQueryInterface();
    const { DataTypes } = require('sequelize');
    let cols = null;
    try {
      cols = await qi.describeTable('payment_requests');
    } catch {
      cols = null;
    }
    if (cols) {
      if (!cols.payout_date) {
        await qi.addColumn('payment_requests', 'payout_date', { type: DataTypes.DATEONLY, allowNull: true });
      }
      if (!cols.has_open_issue) {
        await qi.addColumn('payment_requests', 'has_open_issue', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
      }
      if (!cols.issue_messages) {
        await qi.addColumn('payment_requests', 'issue_messages', { type: DataTypes.JSON, allowNull: true });
      }
    }
    await PaymentRequest.sync();
    await KycDocumentFile.sync();

    // Ensure new wallet & password columns exist safely without alter:true in production
    const ensureColumn = async (table, colName, definition) => {
      try {
        const tableCols = await qi.describeTable(table);
        if (tableCols && !tableCols[colName]) {
          await qi.addColumn(table, colName, definition);
          return true;
        }
      } catch {
        // table may not exist yet before migrate/seed
      }
      return false;
    };

    await ensureColumn('clients', 'wallet_balance_paise', {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: false,
      defaultValue: 0,
    });
    await ensureColumn('users', 'encrypted_login_password', {
      type: DataTypes.TEXT,
      allowNull: true,
    });
    const addedWalletStartDate = await ensureColumn('client_plan_requests', 'wallet_start_date', {
      type: DataTypes.DATEONLY,
      allowNull: true,
    });
    if (addedWalletStartDate) {
      // Prevent back-crediting pre-wallet historical days on existing live DBs
      await sequelize.query(
        `UPDATE client_plan_requests SET wallet_start_date = :today WHERE payment_status = 'success' AND wallet_start_date IS NULL`,
        { replacements: { today: toISTDateISO() } }
      );
    }

    await WalletTransaction.sync();

    if (process.env.NODE_ENV === 'development') {
      await sequelize.query('SELECT 1');
      console.log('✓ Database connected (development mode)');
    }

    // Start server only once
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`✓ Server running on port ${PORT}`);
      console.log(`Environment: ${process.env.NODE_ENV}`);
      startDailyWalletScheduler();
    });

  } catch (err) {
    console.error('✗ Server startup failed:', err);
    process.exit(1);
  }
}

start();

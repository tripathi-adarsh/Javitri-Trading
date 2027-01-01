
'use strict';

require('dotenv').config();

const validateEnv = require('./utils/validateEnv');
const app = require('./app');
const { sequelize, PaymentRequest, KycDocumentFile, WalletTransaction, Invoice, ClientKYC, ClientBankAccount, ClientPlanRequest, Client, AuditLog, AppSetting, ClientReferral, FaqItem, MarketHoliday, CareerApplication, IncentiveSlab, EmployeeIncentiveSlab, EmployeeIncentivePayout, EmployeeReward } = require('./models/index');
const { DEFAULT_FAQS } = require('./utils/defaultFaqs');
const { safeDecrypt } = require('./utils/encryption');
const { startDailyWalletScheduler, toISTDateISO, resolvePlanForPaymentRequest } = require('./utils/walletService');
const { ensureClientReferralCode } = require('./utils/referralService');

// Validate required environment variables
validateEnv();

const PORT = process.env.PORT || 3000;

async function connectWithRetry(maxAttempts = 8, baseDelayMs = 5000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await sequelize.authenticate();
      return;
    } catch (err) {
      const isQuotaError = err.message && err.message.includes('max_connections_per_hour');
      const isConnError  = err.name === 'SequelizeConnectionError' || err.name === 'SequelizeAccessDeniedError';
      if (attempt === maxAttempts || (!isQuotaError && !isConnError)) {
        throw err;
      }
      const delay = baseDelayMs * Math.pow(2, attempt - 1); // 5s, 10s, 20s, 40s …
      console.warn(`⚠ DB connection attempt ${attempt}/${maxAttempts} failed (${err.message}). Retrying in ${delay / 1000}s…`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

async function start() {
  try {
    // ── Start listening immediately so Hostinger's 3-second watchdog is satisfied.
    // app.locals.dbReady gates all API traffic (set in app.js) until DB is ready.
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`✓ Server listening on port ${PORT} (DB initialising…)`);
    });

    // ── Connect to MySQL — retries with exponential backoff on quota/connection errors
    await connectWithRetry();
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
    const addedWelcomeSent = await ensureColumn('clients', 'welcome_email_sent_at', {
      type: DataTypes.DATE,
      allowNull: true,
    });
    if (addedWelcomeSent) {
      try {
        const sentLogs = await AuditLog.findAll({
          where: { action: 'CLIENT_WELCOME_EMAIL_SENT' },
          attributes: ['entity_id', 'created_at'],
        });
        for (const log of sentLogs) {
          if (log.entity_id) {
            await Client.update(
              { welcome_email_sent_at: log.created_at || new Date() },
              { where: { id: log.entity_id, welcome_email_sent_at: null } }
            );
          }
        }
      } catch (e) {
        console.warn('⚠ welcome_email_sent_at backfill skipped:', e.message);
      }
    }
    await ensureColumn('users', 'encrypted_login_password', {
      type: DataTypes.TEXT,
      allowNull: true,
    });
    await ensureColumn('client_bank_accounts', 'account_number', {
      type: DataTypes.STRING(30),
      allowNull: true,
    });
    await ensureColumn('client_kyc', 'pan_number', {
      type: DataTypes.STRING(15),
      allowNull: true,
    });
    await ensureColumn('employees', 'designation', { type: DataTypes.STRING(100), allowNull: true });
    await ensureColumn('employees', 'joining_date', { type: DataTypes.DATEONLY, allowNull: true });
    await ensureColumn('employees', 'monthly_salary_inr', { type: DataTypes.INTEGER.UNSIGNED, allowNull: true });
    await ensureColumn('employees', 'aadhaar_number', { type: DataTypes.STRING(20), allowNull: true });
    await ensureColumn('employees', 'pan_number', { type: DataTypes.STRING(20), allowNull: true });
    await ensureColumn('employees', 'bank_account_holder', { type: DataTypes.STRING(200), allowNull: true });
    await ensureColumn('employees', 'bank_name', { type: DataTypes.STRING(150), allowNull: true });
    await ensureColumn('employees', 'bank_account_number', { type: DataTypes.STRING(40), allowNull: true });
    await ensureColumn('employees', 'bank_ifsc_code', { type: DataTypes.STRING(20), allowNull: true });
    await ensureColumn('employees', 'address', { type: DataTypes.STRING(500), allowNull: true });
    await ensureColumn('employees', 'is_hr', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });

    // Backfill unmasked PAN and Bank Account numbers from encrypted values for existing records
    try {
      const kycRows = await ClientKYC.findAll({
        where: { encrypted_pan: { [require('sequelize').Op.ne]: null } },
        attributes: ['id', 'encrypted_pan', 'pan_number', 'pan_masked'],
      });
      for (const k of kycRows) {
        if (!k.pan_number || (k.pan_masked && k.pan_masked.includes('*'))) {
          const fullPan = safeDecrypt(k.encrypted_pan);
          if (fullPan) {
            await k.update({ pan_number: fullPan, pan_masked: fullPan });
          }
        }
      }
      const bankRows = await ClientBankAccount.findAll({
        where: { encrypted_account_number: { [require('sequelize').Op.ne]: null } },
        attributes: ['id', 'encrypted_account_number', 'account_number', 'account_number_masked'],
      });
      for (const b of bankRows) {
        if (!b.account_number || (b.account_number_masked && b.account_number_masked.includes('X'))) {
          const fullAcc = safeDecrypt(b.encrypted_account_number);
          if (fullAcc) {
            await b.update({ account_number: fullAcc, account_number_masked: fullAcc });
          }
        }
      }
    } catch (backfillErr) {
      console.warn('⚠ Unmasked KYC/bank backfill skipped:', backfillErr.message);
    }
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
    await ensureColumn('client_plan_requests', 'wallet_end_date', {
      type: DataTypes.DATEONLY,
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'upgraded_from_request_id', {
      type: DataTypes.UUID,
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'upgraded_to_request_id', {
      type: DataTypes.UUID,
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'upgraded_at', {
      type: DataTypes.DATE,
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'upgrade_difference_amount', {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'gst_applied', {
      type: DataTypes.BOOLEAN,
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'gst_rate_percent', {
      type: DataTypes.DECIMAL(5, 2),
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'gst_amount_paise', {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: true,
    });
    await ensureColumn('client_plan_requests', 'payable_amount_paise', {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: true,
    });
    const addedTaxType = await ensureColumn('client_plan_requests', 'tax_type', {
      type: DataTypes.STRING(15),
      allowNull: true,
    });
    if (addedTaxType) {
      try {
        await sequelize.query(`
          UPDATE client_plan_requests cpr
          SET tax_type = CASE
            WHEN EXISTS (
              SELECT 1 FROM invoices inv
              WHERE inv.plan_request_id = cpr.id AND inv.invoice_type = 'gst'
            ) THEN 'gst'
            WHEN cpr.gst_applied = 1 THEN 'gst'
            WHEN COALESCE(
              cpr.upgrade_difference_amount,
              cpr.deal_amount,
              (SELECT COALESCE(p.deal_amount_paise, p.price_paise, 0) FROM plans p WHERE p.slug = cpr.plan_slug LIMIT 1),
              0
            ) > 0
              AND COALESCE(cpr.payment_amount, 0) > COALESCE(
                cpr.upgrade_difference_amount,
                cpr.deal_amount,
                (SELECT COALESCE(p.deal_amount_paise, p.price_paise, 0) FROM plans p WHERE p.slug = cpr.plan_slug LIMIT 1),
                0
              ) + 100
              THEN 'gst'
            WHEN cpr.payment_status = 'success' THEN 'non_gst'
            WHEN cpr.gst_applied = 0 THEN 'non_gst'
            ELSE NULL
          END
          WHERE cpr.tax_type IS NULL
        `);
      } catch (taxBackfillErr) {
        console.warn('⚠ client_plan_requests.tax_type backfill skipped:', taxBackfillErr.message);
      }
    }

    await ensureColumn('plans', 'referral_bonus_paise', {
      type: DataTypes.BIGINT.UNSIGNED,
      allowNull: true,
      defaultValue: null,
    });
    await ensureColumn('clients', 'referral_code', {
      type: DataTypes.STRING(30),
      allowNull: true,
    });
    await ensureColumn('clients', 'referred_by_client_id', {
      type: DataTypes.UUID,
      allowNull: true,
    });
    await ensureColumn('wallet_transactions', 'referral_id', {
      type: DataTypes.UUID,
      allowNull: true,
    });

    // Ensure wallet_transactions.source ENUM includes 'referral_bonus' on MySQL
    try {
      if (sequelize.getDialect() === 'mysql') {
        const [colInfo] = await sequelize.query(`SHOW COLUMNS FROM wallet_transactions LIKE 'source'`);
        const colType = colInfo?.[0]?.Type || '';
        if (colType && !colType.includes('referral_bonus')) {
          await sequelize.query(
            `ALTER TABLE wallet_transactions MODIFY COLUMN source ENUM('daily_payout', 'payout_withdrawal', 'adjustment', 'referral_bonus') NOT NULL DEFAULT 'daily_payout'`
          );
        }
      }
    } catch (enumErr) {
      console.warn('⚠ wallet_transactions.source ENUM update skipped:', enumErr.message);
    }

    await WalletTransaction.sync();
    await Invoice.sync();
    await AppSetting.sync();
    try {
      await ClientReferral.sync();
    } catch (referralSyncErr) {
      console.warn('⚠ ClientReferral.sync skipped (index already exists):', referralSyncErr.message);
    }
    await FaqItem.sync();
    await MarketHoliday.sync();
    await CareerApplication.sync();
    await IncentiveSlab.sync();
    await EmployeeIncentiveSlab.sync();
    await EmployeeIncentivePayout.sync();
    await EmployeeReward.sync();
    await ensureColumn('employee_rewards', 'target_slab_id', {
      type:      DataTypes.UUID,
      allowNull: true,
    });
    try {
      if (sequelize.getDialect() === 'mysql') {
        const [roleCol] = await sequelize.query(`SHOW COLUMNS FROM users LIKE 'role'`);
        const roleType = roleCol?.[0]?.Type || '';
        if (roleType && !roleType.includes("'hr'")) {
          await sequelize.query(
            `ALTER TABLE users MODIFY COLUMN role ENUM('client', 'employee', 'hr', 'admin', 'super_admin') NOT NULL DEFAULT 'client'`
          );
        }
      }
    } catch (roleEnumErr) {
      console.warn('⚠ users.role ENUM update skipped:', roleEnumErr.message);
    }
    await require('./db/migrateEmployeeDocuments').ensureEmployeeDocumentColumns();

    try {
      const { ensureSeededFaqs } = require('./controllers/faqController');
      await ensureSeededFaqs();
    } catch (faqSeedErr) {
      console.warn('⚠ Default FAQ seed skipped:', faqSeedErr.message);
    }

    try {
      const { ensureSeededSlabs } = require('./controllers/incentiveController');
      await ensureSeededSlabs();
    } catch (slabSeedErr) {
      console.warn('⚠ Default incentive slab seed skipped:', slabSeedErr.message);
    }

    // Backfill unique referral_code for existing clients
    try {
      const clientsWithoutCode = await Client.findAll({
        where: { referral_code: null },
        attributes: ['id', 'referral_code'],
      });
      for (const c of clientsWithoutCode) {
        await ensureClientReferralCode(c);
      }
    } catch (refBackfillErr) {
      console.warn('⚠ Client referral_code backfill skipped:', refBackfillErr.message);
    }

    // Backfill legacy payment_requests where plan_request_id is NULL
    try {
      const orphanReqs = await PaymentRequest.findAll({
        where: { plan_request_id: null },
        attributes: ['id', 'client_id', 'plan_request_id', 'payout_date', 'created_at'],
      });
      if (orphanReqs.length > 0) {
        const clientIds = [...new Set(orphanReqs.map(r => r.client_id).filter(Boolean))];
        const planReqs = await ClientPlanRequest.findAll({
          where: { client_id: clientIds, payment_status: 'success' },
        });
        const plansByClient = new Map();
        for (const pr of planReqs) {
          if (!plansByClient.has(pr.client_id)) plansByClient.set(pr.client_id, []);
          plansByClient.get(pr.client_id).push(pr);
        }
        let backfilledCount = 0;
        for (const reqRow of orphanReqs) {
          const matched = resolvePlanForPaymentRequest(plansByClient.get(reqRow.client_id) || [], reqRow);
          if (matched) {
            await reqRow.update({ plan_request_id: matched.id });
            backfilledCount += 1;
          }
        }
        if (backfilledCount > 0) {
          console.log(`✓ Backfilled plan_request_id for ${backfilledCount} legacy payment request(s)`);
        }
      }
    } catch (prBackfillErr) {
      console.warn('⚠ PaymentRequest plan_request_id backfill skipped:', prBackfillErr.message);
    }

    // Backfill bank verification status for clients whose KYC is already verified
    try {
      const verifiedKycs = await ClientKYC.findAll({
        where: { verification_status: 'verified' },
        attributes: ['client_id'],
      });
      const verifiedClientIds = [...new Set(verifiedKycs.map(k => k.client_id).filter(Boolean))];
      if (verifiedClientIds.length > 0) {
        await ClientBankAccount.update(
          { verification_status: 'verified' },
          { where: { client_id: verifiedClientIds, verification_status: 'unverified' } }
        );
      }
    } catch (bankSyncErr) {
      console.warn('⚠ Bank verification status sync skipped:', bankSyncErr.message);
    }

    if (process.env.NODE_ENV === 'development') {
      await sequelize.query('SELECT 1');
      console.log('✓ Database connected (development mode)');
    }

    // DB is ready — open the gate for API traffic and start the wallet scheduler
    app.locals.dbReady = true;
    console.log(`✓ Server ready on port ${PORT}`);
    console.log(`Environment: ${process.env.NODE_ENV}`);
    startDailyWalletScheduler();

  } catch (err) {
    console.error('✗ Server startup failed:', err);
    process.exit(1);
  }
}

start();

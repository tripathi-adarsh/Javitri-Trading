'use strict'
const crypto  = require('crypto')
const path    = require('path')
const fs      = require('fs')
const { Op }  = require('sequelize')
const { sequelize, Client, ClientKYC, ClientBankAccount, ClientPlanRequest, ClientReferral, WalletTransaction, Employee, User } = require('../models/index')
const { encrypt, safeEncrypt, safeDecrypt, resolveFullPan, resolveFullAccountNumber } = require('../utils/encryption')
const { audit } = require('../utils/auditLogger')
const { ensureClientUserAccount, generateClientPassword } = require('../utils/clientAccount')
const { syncDailyWalletPayouts, getReservedAmountsByClientIds, getWalletTotalsByClientIds, getNextWalletScheduleInfo, getPlanWindow, buildPlanWindowContext } = require('../utils/walletService')
const { generateUniqueReferralCode, ensureClientReferralCode, findReferrerByCode, creditReferralBonusIfEligible } = require('../utils/referralService')
const { isEmailConfigured, getEmailConfig, sendClientWelcomeEmail } = require('../utils/emailService')
const { getGstSettings, computePlanGstSnapshot } = require('../utils/gstSettings')

/**
 * Generate a human-readable registration ID.
 * Format: JVT-YYYYMMDD-XXXXXX (e.g. JVT-20261019-A3F9C2)
 */
function generateRegistrationId () {
  const date = new Date()
  const yyyymmdd = `${date.getFullYear()}${String(date.getMonth()+1).padStart(2,'0')}${String(date.getDate()).padStart(2,'0')}`
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase()
  return `JVT-${yyyymmdd}-${rand}`
}

// ── Check if client already exists (public route) ────────────────────────────

exports.checkExistingClient = async (req, res, next) => {
  try {
    const { mobile, email } = req.body
    if (!mobile && !email) {
      return res.status(422).json({ success: false, message: 'mobile or email required' })
    }

    const { Op } = require('sequelize')
    const where = []
    if (mobile) where.push({ mobile: mobile.trim() })
    if (email)  where.push({ email: email.toLowerCase().trim() })

    const client = await Client.findOne({ where: { [Op.or]: where } })

    if (!client) {
      return res.json({ success: true, exists: false })
    }

    return res.json({
      success: true,
      exists:  true,
      data: {
        clientId:       client.id,
        registrationId: client.registration_id,
        fullName:       client.full_name,
        status:         client.status,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Register a new client via an employee link (public route) ─────────────────

exports.registerClient = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const {
      fullName, mobile, email, addressLine, city, state, postalCode, country,
      pan,
      accountHolderName, bankName, accountNumber, confirmAccountNumber, ifscCode,
      clientType,
      referralCode,
    } = req.body

    // ── 1. No auto-assignment: Admin manually assigns employee when needed ──
    const employeeId = null

    // ── 2. Check for duplicate client (email or mobile) ───────────────────────
    const [byEmail, byMobile] = await Promise.all([
      Client.findOne({ where: { email: email.toLowerCase().trim() }, transaction: t }),
      Client.findOne({ where: { mobile: mobile.trim() },             transaction: t }),
    ])

    // If client already exists (same mobile or email), skip creating new record
    // and return existing clientId so documents/plans can still be added
    const existingClient = byEmail || byMobile
    const cleanReferralCode = referralCode?.trim() ? referralCode.trim().toUpperCase() : null
    if (existingClient) {
      await ensureClientReferralCode(existingClient, t)
      if (
        cleanReferralCode &&
        (existingClient.referral_code === cleanReferralCode || existingClient.registration_id === cleanReferralCode)
      ) {
        await t.rollback()
        return res.status(422).json({
          success: false,
          message: 'Self-referral is not permitted. Please register without your own referral code.',
        })
      }
      const credentials = await ensureClientUserAccount(existingClient, { pan, transaction: t })
      await t.commit()
      return res.status(200).json({
        success:  true,
        message:  'Client already registered — returning existing record',
        existing: true,
        data: {
          registrationId: existingClient.registration_id,
          referralCode:   existingClient.referral_code,
          clientId:       existingClient.id,
          status:         existingClient.status,
          credentials: {
            email:        credentials.email,
            password:     credentials.password,
            isNewAccount: credentials.isNewAccount,
          },
        },
      })
    }

    // ── Optional Referral Code validation ─────────────────────────────────────
    let referrerClient = null
    if (cleanReferralCode) {
      referrerClient = await findReferrerByCode(cleanReferralCode, t)
      if (!referrerClient) {
        await t.rollback()
        return res.status(422).json({
          success: false,
          message: 'Invalid referral code. Please verify the code or leave it blank.',
        })
      }
      if (
        referrerClient.email?.toLowerCase().trim() === email.toLowerCase().trim() ||
        referrerClient.mobile?.trim() === mobile.trim()
      ) {
        await t.rollback()
        return res.status(422).json({
          success: false,
          message: 'Self-referral is not permitted. Please register without your own referral code.',
        })
      }
    }

    // ── 3. Create client record ───────────────────────────────────────────────
    const registrationId = generateRegistrationId()
    const ownReferralCode = await generateUniqueReferralCode(t)

    const client = await Client.create({
      registration_id:         registrationId,
      referral_code:           ownReferralCode,
      referred_by_client_id:   referrerClient?.id || null,
      originating_employee_id: employeeId,
      full_name:               fullName.trim(),
      mobile:                  mobile.trim(),
      email:                   email.toLowerCase().trim(),
      address_line:            addressLine?.trim() || null,
      city:                    city.trim(),
      state:                   state.trim(),
      postal_code:             postalCode.trim(),
      country:                 country || 'India',
      client_type:             clientType || 'individual',
      status:                  'pending_kyc',
    }, { transaction: t })

    if (referrerClient) {
      await ClientReferral.create({
        referrer_client_id: referrerClient.id,
        referred_client_id: client.id,
        referral_code_used: referrerClient.referral_code || cleanReferralCode,
        status:             'pending',
      }, { transaction: t })
    }

    // ── 4. KYC record (if PAN provided) ──────────────────────────────────────
    if (pan && pan.trim()) {
      const cleanPan = pan.trim().toUpperCase()
      const encryptedPan = safeEncrypt(cleanPan)

      // Build nominee fields from request body
      const nomineeName     = req.body.nomineeName || null
      const nomineeRelation = req.body.nomineeRelation || null
      const nomineeMobile   = req.body.nomineeMobile || null

      await ClientKYC.create({
        client_id:           client.id,
        encrypted_pan:       encryptedPan,
        pan_number:          cleanPan,
        pan_masked:          cleanPan,
        verification_status: 'submitted',
        nominee_name:        nomineeName,
        nominee_relation:    nomineeRelation,
        nominee_mobile:      nomineeMobile,
      }, { transaction: t })

      await client.update({ status: 'kyc_submitted' }, { transaction: t })
    } else {
      // Create empty KYC record placeholder (with nominee info if provided)
      const nomineeName     = req.body.nomineeName || null
      const nomineeRelation = req.body.nomineeRelation || null
      const nomineeMobile   = req.body.nomineeMobile || null

      await ClientKYC.create({
        client_id:           client.id,
        verification_status: 'not_started',
        nominee_name:        nomineeName,
        nominee_relation:    nomineeRelation,
        nominee_mobile:      nomineeMobile,
      }, { transaction: t })
    }

    // ── 5. Bank account (if provided) ────────────────────────────────────────
    if (accountNumber && bankName && ifscCode) {
      if (accountNumber !== confirmAccountNumber) {
        await t.rollback()
        return res.status(422).json({ success: false, message: 'Account numbers do not match' })
      }

      const cleanAccNum  = accountNumber.replace(/\s/g, '')
      const encryptedAcc = safeEncrypt(cleanAccNum)

      await ClientBankAccount.create({
        client_id:                client.id,
        account_holder_name:      accountHolderName?.trim() || fullName.trim(),
        bank_name:                bankName.trim(),
        encrypted_account_number: encryptedAcc,
        account_number:           cleanAccNum,
        account_number_masked:    cleanAccNum,
        ifsc_code:                ifscCode.trim().toUpperCase(),
        is_primary:               true,
        verification_status:      'unverified',
      }, { transaction: t })
    }

    // ── 6. Auto-create plan request if plan slug is provided ───────────────
    let createdPlanRequest = null
    if (req.body.selectedPlanSlug) {
      const { ClientPlanRequest, Plan } = require('../models/index')

      // Generate unique request number
      function genReqNum() {
        const d = new Date()
        const ymd = `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`
        return `REQ-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`
      }

      // Resolve deal/daily amounts from Plan table if omitted in registration payload
      let dealPaise = req.body.intendedDealAmount ? Math.round(Number(req.body.intendedDealAmount) * 100) : null
      let dailyPaise = req.body.intendedDailyAmount ? Math.round(Number(req.body.intendedDailyAmount) * 100) : null
      let resolvedPlanName = req.body.selectedPlanName || req.body.selectedPlanSlug
      if (!dealPaise || !dailyPaise || !req.body.selectedPlanName) {
        const planRow = await Plan.findOne({ where: { slug: req.body.selectedPlanSlug }, transaction: t })
        if (planRow) {
          if (!dealPaise) dealPaise = Number(planRow.deal_amount_paise || planRow.price_paise || 0) || null
          if (!dailyPaise) dailyPaise = Number(planRow.associated_value_paise || 0) || null
          if (!req.body.selectedPlanName) resolvedPlanName = planRow.name
        }
      }
      const gstSnap = computePlanGstSnapshot(dealPaise || 0, await getGstSettings())

      createdPlanRequest = await ClientPlanRequest.create({
        request_number:       genReqNum(),
        client_id:            client.id,
        assigned_employee_id: employeeId,
        plan_slug:            req.body.selectedPlanSlug,
        plan_name:            resolvedPlanName,
        deal_amount:          dealPaise,
        daily_amount:         dailyPaise,
        gst_applied:          gstSnap.gstApplied,
        gst_rate_percent:     gstSnap.gstRatePercent,
        gst_amount_paise:     gstSnap.gstAmountPaise,
        payable_amount_paise: gstSnap.payableAmountPaise,
        tax_type:             gstSnap.gstApplied ? 'gst' : 'non_gst',
        transaction_id:       req.body.transactionId?.trim() || null,
        payment_status:       'pending',
        status:               'pending',
      }, { transaction: t })
    }

    // ── 7. Create client portal login credentials (email + generated password) ──
    const credentials = await ensureClientUserAccount(client, { pan, transaction: t })

    await t.commit()

    await audit({
      actorUserId: null,
      action:      'CLIENT_REGISTERED',
      entityType:  'client',
      entityId:    client.id,
      metadata:    {
        registrationId,
        employeeId,
        requestNumber: createdPlanRequest?.request_number || null,
        transactionId: createdPlanRequest?.transaction_id || null,
      },
      req,
    })

    res.status(201).json({
      success: true,
      message: 'Registration submitted successfully',
      data: {
        registrationId:  client.registration_id,
        referralCode:    client.referral_code,
        clientId:        client.id,
        status:          client.status,
        requestId:          createdPlanRequest?.id || null,
        requestNumber:      createdPlanRequest?.request_number || null,
        transactionId:      createdPlanRequest?.transaction_id || null,
        gstApplied:         createdPlanRequest ? Boolean(createdPlanRequest.gst_applied) : null,
        gstRatePercent:     createdPlanRequest ? Number(createdPlanRequest.gst_rate_percent || 0) : null,
        gstAmountPaise:     createdPlanRequest ? Number(createdPlanRequest.gst_amount_paise || 0) : null,
        payableAmountPaise: createdPlanRequest ? Number(createdPlanRequest.payable_amount_paise || 0) : null,
        taxType:            createdPlanRequest ? (createdPlanRequest.tax_type || (createdPlanRequest.gst_applied ? 'gst' : 'non_gst')) : null,
        credentials: {
          email:        credentials.email,
          password:     credentials.password,
          isNewAccount: credentials.isNewAccount,
        },
        // Safe to display: name, registrationId, generated portal credentials
        // Do NOT include PAN, bank details, encrypted values
      },
    })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

// ── Lightweight client dropdown options (only clients with payment_status = 'success') ──

exports.listClientOptions = async (req, res, next) => {
  try {
    const paidPlanRows = await ClientPlanRequest.findAll({
      where: { payment_status: 'success' },
      attributes: ['client_id'],
    })
    const paidClientIds = [...new Set(paidPlanRows.map(r => r.client_id).filter(Boolean))]
    if (paidClientIds.length === 0) {
      return res.json({ success: true, data: { clients: [] } })
    }

    const where = { id: { [Op.in]: paidClientIds } }
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp) return res.status(403).json({ success: false, message: 'No employee profile found' })
      where.originating_employee_id = emp.id
    }

    const rows = await Client.findAll({
      where,
      attributes: ['id', 'registration_id', 'full_name', 'mobile', 'email', 'wallet_balance_paise'],
      order: [['full_name', 'ASC']],
    })

    res.json({
      success: true,
      data: {
        clients: rows.map(c => ({
          id:                 c.id,
          registrationId:     c.registration_id,
          fullName:           c.full_name,
          mobile:             c.mobile,
          email:              c.email,
          walletBalancePaise: Number(c.wallet_balance_paise || 0),
        })),
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── List clients (admin / employee) ─────────────────────────────────────────

exports.listClients = async (req, res, next) => {
  try {
    await syncDailyWalletPayouts()

    const page     = Math.max(1, parseInt(req.query.page)  || 1)
    const pageSize = Math.min(50, Math.max(1, parseInt(req.query.pageSize) || 20))
    const offset   = (page - 1) * pageSize
    const { status, employeeId: queryEmpId } = req.query

    const where = {}
    if (status) where.status = status

    // Employees can only see their own clients
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp) return res.status(403).json({ success: false, message: 'No employee profile found' })
      where.originating_employee_id = emp.id
    } else if (queryEmpId) {
      where.originating_employee_id = queryEmpId
    }

    const { count, rows } = await Client.findAndCountAll({
      where,
      include: [
        { model: ClientKYC, as: 'kyc', attributes: ['verification_status', 'pan_number', 'pan_masked', 'encrypted_pan'] },
        {
          model: Employee, as: 'originatingEmployee',
          attributes: ['employee_code'],
          include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
        },
        { model: Client, as: 'referredByClient', attributes: ['id', 'full_name', 'registration_id'] },
      ],
      limit:   pageSize,
      offset,
      order:   [
        [
          sequelize.literal(
            "CASE WHEN Client.status IN ('rejected', 'inactive') OR kyc.verification_status = 'rejected' THEN 2 WHEN Client.status IN ('pending_kyc', 'kyc_submitted') OR kyc.verification_status IN ('not_started', 'submitted', 'in_review') THEN 0 ELSE 1 END"
          ),
          'ASC',
        ],
        ['created_at', 'DESC'],
      ],
      attributes: { exclude: [] },   // all safe columns
    })

    const clientIds = rows.map(c => c.id)
    const [reservedMap, totalsMap, planRequestsList] = await Promise.all([
      getReservedAmountsByClientIds(clientIds),
      getWalletTotalsByClientIds(clientIds),
      clientIds.length
        ? ClientPlanRequest.findAll({
            where: { client_id: { [Op.in]: clientIds } },
            attributes: ['client_id', 'plan_name', 'payment_status', 'payment_amount', 'deal_amount', 'created_at', 'status', 'upgraded_to_request_id'],
            order: [['created_at', 'DESC']],
          })
        : [],
    ])

    const activePlansByClient = new Map()
    for (const pr of planRequestsList) {
      if (pr.payment_status !== 'success' || pr.status !== 'active' || pr.upgraded_to_request_id) continue
      const plans = activePlansByClient.get(pr.client_id) || []
      plans.push(pr.plan_name)
      activePlansByClient.set(pr.client_id, plans)
    }
    const latestPaymentByClient = new Map()
    for (const pr of planRequestsList) {
      const existing = latestPaymentByClient.get(pr.client_id)
      const amtPaise = Number(pr.payment_amount || pr.deal_amount || 0)
      if (!existing) {
        latestPaymentByClient.set(pr.client_id, {
          isPaid: pr.payment_status === 'success',
          amountPaise: amtPaise,
          planName: pr.plan_name,
        })
      } else if (!existing.isPaid && pr.payment_status === 'success') {
        latestPaymentByClient.set(pr.client_id, {
          isPaid: true,
          amountPaise: amtPaise,
          planName: pr.plan_name,
        })
      }
    }

    const isAdmin = ['admin', 'super_admin'].includes(req.user.role)
    const userByEmail = new Map()
    const userByPhone = new Map()

    if (isAdmin && rows.length > 0) {
      const emails = [...new Set(rows.map(c => c.email?.toLowerCase().trim()).filter(Boolean))]
      const phones = [...new Set(rows.map(c => c.mobile?.trim()).filter(Boolean))]
      const orConds = []
      if (emails.length) orConds.push({ email: { [Op.in]: emails } })
      if (phones.length) orConds.push({ phone: { [Op.in]: phones } })
      if (orConds.length) {
        const users = await User.findAll({
          where: { [Op.or]: orConds },
          attributes: ['id', 'email', 'phone', 'encrypted_login_password', 'role'],
        })
        for (const u of users) {
          if (u.email) userByEmail.set(u.email.toLowerCase().trim(), u)
          if (u.phone) userByPhone.set(u.phone.trim(), u)
        }
      }
    }

    const emailCfg = getEmailConfig()

    res.json({
      success: true,
      data: {
        emailConfigured: isEmailConfigured(),
        senderEmail: emailCfg.fromEmail,
        clients: rows.map(c => {
          const walletBal = Number(c.wallet_balance_paise || 0)
          const reservedBal = Number(reservedMap[c.id] || 0)
          const matchedUser = isAdmin
            ? (userByEmail.get(c.email?.toLowerCase().trim()) || userByPhone.get(c.mobile?.trim()) || null)
            : null
          const portalPassword = isAdmin && matchedUser?.encrypted_login_password
            ? safeDecrypt(matchedUser.encrypted_login_password)
            : null
          const fullPan = resolveFullPan(c.kyc)
          const payInfo = latestPaymentByClient.get(c.id)
          const latestPaymentAmountINR = payInfo?.amountPaise ? Math.round(payInfo.amountPaise / 100) : null

          return {
            id:                   c.id,
            activePlanNames:      activePlansByClient.get(c.id) || [],
            registrationId:       c.registration_id,
            fullName:             c.full_name,
            mobile:               c.mobile,
            email:                c.email,
            city:                 c.city,
            state:                c.state,
            clientType:           c.client_type,
            status:               c.status,
            kycStatus:            c.kyc?.verification_status || 'not_started',
            panNumber:            fullPan,
            panMasked:            fullPan,
            walletBalancePaise:   walletBal,
            reservedWalletPaise:  reservedBal,
            availableWalletPaise: Math.max(0, walletBal - reservedBal),
            totalEarningPaise:    Number(totalsMap[c.id]?.totalEarningPaise || 0),
            referralEarningPaise: Number(totalsMap[c.id]?.referralEarningPaise || 0),
            totalWithdrawnPaise:  Number(totalsMap[c.id]?.totalDebitedPaise || 0),
            referralCode:             c.referral_code || null,
            referredByClientId:       c.referred_by_client_id || null,
            referredByName:           c.referredByClient?.full_name || null,
            referredByRegistrationId: c.referredByClient?.registration_id || null,
            isReferredClient:         Boolean(c.referred_by_client_id),
            welcomeEmailSentAt:   c.welcome_email_sent_at || null,
            welcomeEmailSent:     Boolean(c.welcome_email_sent_at),
            ...(isAdmin ? {
              loginEmail:             matchedUser?.email || c.email,
              portalPassword,
              hasUserAccount:         Boolean(matchedUser),
              latestPaymentAmountINR,
              latestPlanName:         payInfo?.planName || null,
            } : {}),
            employeeCode:    c.originatingEmployee?.employee_code || null,
            employeeName:    c.originatingEmployee?.user
              ? `${c.originatingEmployee.user.first_name} ${c.originatingEmployee.user.last_name}`
              : null,
            createdAt:       c.created_at,
          }
        }),
        pagination: { page, pageSize, total: count, pages: Math.ceil(count / pageSize) },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Get single client ─────────────────────────────────────────────────────────

exports.getClient = async (req, res, next) => {
  try {
    let client = await Client.findByPk(req.params.id)
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' })

    // Employees can only see their own clients
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp || client.originating_employee_id !== emp.id) {
        return res.status(403).json({ success: false, message: 'Access denied' })
      }
    }

    await syncDailyWalletPayouts({ clientId: client.id })

    client = await Client.findByPk(req.params.id, {
      include: [
        { model: ClientKYC, as: 'kyc', attributes: { exclude: ['encrypted_identity_reference'] } },
        { model: ClientBankAccount, as: 'bankAccounts' },
        {
          model: Employee, as: 'originatingEmployee',
          attributes: ['id', 'employee_code'],
          include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name', 'email'] }],
        },
        { model: Client, as: 'referredByClient', attributes: ['id', 'full_name', 'registration_id', 'referral_code'] },
      ],
    })

    const [planRequests, walletTransactions, allDailyCredits, referralsMade, reservedMap, totalsMap] = await Promise.all([
      ClientPlanRequest.findAll({
        where: { client_id: client.id },
        include: [
          { model: ClientPlanRequest, as: 'upgradedFrom', attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'deal_amount'] },
          { model: ClientPlanRequest, as: 'upgradedTo',   attributes: ['id', 'request_number', 'plan_name', 'plan_slug', 'deal_amount', 'status', 'payment_status', 'upgraded_at'] },
        ],
        order: [['created_at', 'DESC']],
      }),
      WalletTransaction.findAll({
        where: { client_id: client.id },
        order: [['created_at', 'DESC']],
        limit: 50,
      }),
      WalletTransaction.findAll({
        where: { client_id: client.id, source: 'daily_payout', transaction_type: 'credit' },
        attributes: ['plan_request_id', 'credit_date', 'source', 'transaction_type'],
      }),
      ClientReferral.findAll({
        where: { referrer_client_id: client.id },
        include: [
          {
            model: Client,
            as: 'referredClient',
            attributes: ['id', 'full_name', 'registration_id', 'mobile', 'status', 'created_at'],
            include: [{ model: ClientKYC, as: 'kyc', attributes: ['verification_status'] }],
          },
          {
            model: ClientPlanRequest,
            as: 'planRequest',
            attributes: ['id', 'request_number', 'plan_name', 'payment_status'],
          },
        ],
        order: [['created_at', 'DESC']],
      }),
      getReservedAmountsByClientIds([client.id]),
      getWalletTotalsByClientIds([client.id]),
    ])

    // Build safe client object — image paths and encrypted ciphertexts are NOT included in the response;
    // the admin fetches images via the dedicated /kyc-documents/:docType route.
    const clientData = client.toJSON()
    if (clientData.kyc) {
      const fullPan = resolveFullPan(client.kyc)
      clientData.kyc.pan_number          = fullPan
      clientData.kyc.pan_masked          = fullPan
      clientData.kyc.hasAadhaarImage     = !!client.kyc?.aadhaar_image_path
      clientData.kyc.hasAadhaarBackImage = !!client.kyc?.aadhaar_back_image_path
      clientData.kyc.hasPanImage         = !!client.kyc?.pan_image_path
      clientData.kyc.hasPassbookImage    = !!client.kyc?.passbook_image_path
      // Remove raw file paths & ciphertext from response
      delete clientData.kyc.encrypted_pan
      delete clientData.kyc.aadhaar_image_path
      delete clientData.kyc.aadhaar_back_image_path
      delete clientData.kyc.pan_image_path
      delete clientData.kyc.passbook_image_path
    }
    if (Array.isArray(clientData.bankAccounts)) {
      const isKycVerified = client.kyc?.verification_status === 'verified'
      clientData.bankAccounts = clientData.bankAccounts.map((acc, idx) => {
        const rawModel = client.bankAccounts?.[idx] || acc
        const fullAcc = resolveFullAccountNumber(rawModel)
        const cleanAcc = { ...acc }
        cleanAcc.account_number = fullAcc
        cleanAcc.account_number_masked = fullAcc
        if (isKycVerified && (!cleanAcc.verification_status || cleanAcc.verification_status === 'unverified')) {
          cleanAcc.verification_status = 'verified'
        }
        delete cleanAcc.encrypted_account_number
        return cleanAcc
      })
    }

    const walletBalancePaise = Number(client.wallet_balance_paise || 0)
    const reservedPaise = Number(reservedMap[client.id] || 0)
    const clientTotals = totalsMap[client.id] || {
      totalCreditedPaise: 0,
      totalDebitedPaise: 0,
      totalEarningPaise: 0,
    }
    const windowCtx = {
      ...buildPlanWindowContext(planRequests, allDailyCredits),
      kyc: client.kyc,
    }
    const schedule = getNextWalletScheduleInfo(
      client.kyc?.verification_status || 'not_started',
      planRequests,
      new Date(),
      windowCtx
    )

    clientData.wallet = {
      balancePaise: walletBalancePaise,
      reservedPaise,
      availablePaise: Math.max(0, walletBalancePaise - reservedPaise),
      totalCreditedPaise: clientTotals.totalCreditedPaise,
      totalDebitedPaise: clientTotals.totalDebitedPaise,
      totalEarningPaise: clientTotals.totalEarningPaise,
      referralEarningPaise: clientTotals.referralEarningPaise || 0,
      ...schedule,
      transactions: walletTransactions.map(wt => ({
        id: wt.id,
        transactionType: wt.transaction_type,
        source: wt.source,
        amountPaise: Number(wt.amount_paise || 0),
        balanceAfterPaise: Number(wt.balance_after_paise || 0),
        creditDate: wt.credit_date,
        description: wt.description,
        createdAt: wt.created_at,
      })),
    }

    const formattedReferrals = (referralsMade || []).map(ref => ({
      id: ref.id,
      referralCodeUsed: ref.referral_code_used,
      status: ref.status,
      rewardPaise: Number(ref.reward_paise || 0),
      creditedAt: ref.credited_at,
      createdAt: ref.created_at,
      planName: ref.planRequest?.plan_name || null,
      requestNumber: ref.planRequest?.request_number || null,
      paymentStatus: ref.planRequest?.payment_status || null,
      referredClient: ref.referredClient
        ? {
            id: ref.referredClient.id,
            fullName: ref.referredClient.full_name,
            registrationId: ref.referredClient.registration_id,
            mobile: ref.referredClient.mobile,
            status: ref.referredClient.status,
            kycStatus: ref.referredClient.kyc?.verification_status || 'not_started',
          }
        : null,
    }))

    clientData.referredBy = client.referredByClient
      ? {
          id: client.referredByClient.id,
          fullName: client.referredByClient.full_name,
          registrationId: client.referredByClient.registration_id,
          referralCode: client.referredByClient.referral_code || null,
        }
      : null

    clientData.referralSummary = {
      referralCode: client.referral_code || null,
      totalEarnedPaise: Number(clientTotals.referralEarningPaise || 0),
      totalReferred: formattedReferrals.length,
      creditedCount: formattedReferrals.filter(r => r.status === 'credited').length,
      pendingCount: formattedReferrals.filter(r => r.status === 'pending').length,
      referrals: formattedReferrals,
    }

    if (['admin', 'super_admin'].includes(req.user.role)) {
      const cleanEmail = client.email?.toLowerCase().trim()
      const cleanPhone = client.mobile?.trim()
      const conds = []
      if (cleanEmail) conds.push({ email: cleanEmail })
      if (cleanPhone) conds.push({ phone: cleanPhone })
      const matchedUser = conds.length
        ? await User.findOne({
            where: { [Op.or]: conds },
            attributes: ['id', 'email', 'encrypted_login_password'],
          })
        : null
      clientData.hasUserAccount = Boolean(matchedUser)
      clientData.loginEmail = matchedUser?.email || client.email
      clientData.portalPassword = matchedUser?.encrypted_login_password
        ? safeDecrypt(matchedUser.encrypted_login_password)
        : null
      const paidPlan = planRequests.find(pr => pr.payment_status === 'success') || planRequests[0] || null
      const amtPaise = paidPlan ? Number(paidPlan.payment_amount || paidPlan.deal_amount || 0) : 0
      clientData.latestPaymentAmountINR = amtPaise > 0 ? Math.round(amtPaise / 100) : null
      clientData.latestPlanName = paidPlan?.plan_name || null
      clientData.emailConfigured = isEmailConfigured()
      clientData.welcomeEmailSentAt = client.welcome_email_sent_at || null
      clientData.welcomeEmailSent = Boolean(client.welcome_email_sent_at)
    }

    clientData.planRequests = planRequests.map(pr => {
      const windowInfo = pr.payment_status === 'success' && pr.status !== 'cancelled'
        ? getPlanWindow(pr, windowCtx)
        : null
      return {
        id:                      pr.id,
        requestNumber:           pr.request_number,
        planSlug:                pr.plan_slug,
        planName:                pr.plan_name,
        dealAmountPaise:         Number(pr.deal_amount || 0),
        dailyAmountPaise:        Number(pr.daily_amount || 0),
        paymentStatus:           pr.payment_status,
        paymentAmountPaise:      Number(pr.payment_amount || 0),
        gstApplied:              pr.gst_applied === null || pr.gst_applied === undefined ? null : Boolean(pr.gst_applied),
        gstRatePercent:          pr.gst_rate_percent !== null && pr.gst_rate_percent !== undefined ? Number(pr.gst_rate_percent) : null,
        gstAmountPaise:          pr.gst_amount_paise !== null && pr.gst_amount_paise !== undefined ? Number(pr.gst_amount_paise) : null,
        payableAmountPaise:      pr.payable_amount_paise !== null && pr.payable_amount_paise !== undefined ? Number(pr.payable_amount_paise) : null,
        taxType:                 pr.tax_type || (pr.gst_applied === true ? 'gst' : (pr.gst_applied === false ? 'non_gst' : null)),
        transactionId:           pr.transaction_id,
        paymentMarkedAt:         pr.payment_marked_at,
        payoutStartDate:         windowInfo?.activationDateISO || null,
        payoutEndDate:           windowInfo?.expiresDateISO || pr.wallet_end_date || null,
        status:                  pr.status,
        upgradedFromRequestId:   pr.upgraded_from_request_id || null,
        upgradedToRequestId:     pr.upgraded_to_request_id || null,
        upgradedAt:              pr.upgraded_at || null,
        upgradeDifferencePaise:  pr.upgrade_difference_amount ? Number(pr.upgrade_difference_amount) : null,
        upgradedFrom: pr.upgradedFrom ? {
          id: pr.upgradedFrom.id,
          requestNumber: pr.upgradedFrom.request_number,
          planName: pr.upgradedFrom.plan_name,
        } : null,
        upgradedTo: pr.upgradedTo ? {
          id: pr.upgradedTo.id,
          requestNumber: pr.upgradedTo.request_number,
          planName: pr.upgradedTo.plan_name,
          status: pr.upgradedTo.status,
          paymentStatus: pr.upgradedTo.payment_status,
        } : null,
        createdAt: pr.created_at,
      }
    })

    res.json({ success: true, data: { client: clientData } })
  } catch (err) {
    next(err)
  }
}

// ── Admin: Set or reset client portal password ────────────────────────────────

exports.resetClientPassword = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const client = await Client.findByPk(req.params.id, {
      include: [{ model: ClientKYC, as: 'kyc', attributes: ['pan_masked'] }],
      transaction: t,
    })
    if (!client) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Client not found' })
    }

    const requestedPwd = req.body?.newPassword?.trim()
    const nextPassword = requestedPwd || generateClientPassword()

    const cleanEmail = client.email?.toLowerCase().trim()
    const cleanPhone = client.mobile?.trim()
    const conds = []
    if (cleanEmail) conds.push({ email: cleanEmail })
    if (cleanPhone) conds.push({ phone: cleanPhone })

    let user = conds.length
      ? await User.findOne({ where: { [Op.or]: conds }, transaction: t })
      : null

    if (!user) {
      const ensured = await ensureClientUserAccount(client, { transaction: t })
      user = ensured.user
    }

    user.password_hash = nextPassword
    user.encrypted_login_password = safeEncrypt(nextPassword)
    await user.save({ transaction: t })

    await t.commit()

    await audit({
      actorUserId: req.userId,
      action:      'CLIENT_PASSWORD_RESET',
      entityType:  'client',
      entityId:    client.id,
      metadata:    { registrationId: client.registration_id, email: user.email },
      req,
    })

    res.json({
      success: true,
      message: 'Client login password updated successfully.',
      data: {
        loginEmail:     user.email,
        portalPassword: nextPassword,
      },
    })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

// ── Admin: Send KYC approval & login credentials welcome email to client ──────

exports.sendWelcomeEmail = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const client = await Client.findByPk(req.params.id, {
      include: [{ model: ClientKYC, as: 'kyc', attributes: ['pan_number', 'pan_masked', 'encrypted_pan'] }],
      transaction: t,
    })
    if (!client) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Client not found' })
    }
    if (client.welcome_email_sent_at) {
      await t.rollback()
      return res.status(409).json({
        success: false,
        message: 'Welcome email has already been sent to this client.',
      })
    }

    const cleanEmail = client.email?.toLowerCase().trim()
    const cleanPhone = client.mobile?.trim()
    const conds = []
    if (cleanEmail) conds.push({ email: cleanEmail })
    if (cleanPhone) conds.push({ phone: cleanPhone })

    let user = conds.length
      ? await User.findOne({ where: { [Op.or]: conds }, transaction: t })
      : null

    let newlyGeneratedPwd = null
    if (!user) {
      const fullPan = resolveFullPan(client.kyc)
      const ensured = await ensureClientUserAccount(client, { pan: fullPan, transaction: t })
      user = ensured.user
      newlyGeneratedPwd = ensured.password
    }

    const requestedPwd = req.body?.password?.trim()
    const storedPwd = user.encrypted_login_password ? safeDecrypt(user.encrypted_login_password) : null
    let passwordToSend = requestedPwd || storedPwd || newlyGeneratedPwd

    if (!passwordToSend) {
      passwordToSend = generateClientPassword()
    }

    // Keep User login password synchronized with the emailed credentials
    if (requestedPwd && requestedPwd !== storedPwd) {
      user.password_hash = requestedPwd
      user.encrypted_login_password = safeEncrypt(requestedPwd)
      await user.save({ transaction: t })
    } else if (!storedPwd && !newlyGeneratedPwd) {
      user.password_hash = passwordToSend
      user.encrypted_login_password = safeEncrypt(passwordToSend)
      await user.save({ transaction: t })
    }

    const planRequests = await ClientPlanRequest.findAll({
      where: { client_id: client.id },
      order: [['created_at', 'DESC']],
      transaction: t,
    })

    await t.commit()

    const recipientEmail = (req.body?.recipientEmail || user.email || client.email || '').trim().toLowerCase()
    if (!recipientEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      return res.status(422).json({
        success: false,
        message: 'A valid client email address is required to send the welcome email.',
      })
    }

    let paymentAmountINR = req.body?.paymentAmountINR
    if (paymentAmountINR === undefined || paymentAmountINR === null || paymentAmountINR === '') {
      const paidPlan = planRequests.find(pr => pr.payment_status === 'success') || planRequests[0] || null
      const paise = paidPlan ? Number(paidPlan.payment_amount || paidPlan.deal_amount || 0) : 0
      paymentAmountINR = paise > 0 ? Math.round(paise / 100) : null
    }

    const clientDisplayName = req.body?.clientName?.trim() || client.full_name
    const loginEmail = user.email || recipientEmail

    const emailResult = await sendClientWelcomeEmail({
      to: recipientEmail,
      clientName: clientDisplayName,
      paymentAmountINR,
      loginEmail,
      password: passwordToSend,
    })

    const sentAt = new Date()
    await client.update({ welcome_email_sent_at: sentAt })

    await audit({
      actorUserId: req.userId,
      action:      'CLIENT_WELCOME_EMAIL_SENT',
      entityType:  'client',
      entityId:    client.id,
      metadata:    {
        registrationId: client.registration_id,
        from: emailResult.from,
        to: recipientEmail,
        loginEmail,
        paymentAmountINR: paymentAmountINR || null,
        messageId: emailResult.messageId,
      },
      req,
    })

    res.json({
      success: true,
      message: `Credentials & approval email sent to ${recipientEmail} from ${emailResult.from}.`,
      data: {
        emailResult,
        loginEmail,
        portalPassword: passwordToSend,
        welcomeEmailSent: true,
        welcomeEmailSentAt: sentAt,
      },
    })
  } catch (err) {
    if (t && !t.finished) {
      try { await t.rollback() } catch { /* ignore */ }
    }
    next(err)
  }
}

// ── Update KYC status (adminy) ────────────────────────────────────────────

exports.updateKycStatus = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const { status, rejectionReason } = req.body
    const allowed = ['in_review', 'verified', 'rejected']
    if (!allowed.includes(status)) {
      await t.rollback()
      return res.status(422).json({ success: false, message: `status must be one of: ${allowed.join(', ')}` })
    }
    if (status === 'rejected' && !rejectionReason?.trim()) {
      await t.rollback()
      return res.status(422).json({ success: false, message: 'rejectionReason required when rejecting' })
    }

    const client = await Client.findByPk(req.params.id, { transaction: t })
    if (!client) { await t.rollback(); return res.status(404).json({ success: false, message: 'Client not found' }) }

    const kyc = await ClientKYC.findOne({ where: { client_id: client.id }, transaction: t, lock: t.LOCK.UPDATE })
    if (!kyc) { await t.rollback(); return res.status(404).json({ success: false, message: 'KYC record not found' }) }

    await kyc.update({
      verification_status:   status,
      verified_by_user_id:   req.userId,
      verified_at:           status === 'verified' ? new Date() : null,
      rejection_reason:      status === 'rejected' ? rejectionReason.trim() : null,
    }, { transaction: t })

    // Update client status & sync primary bank verification status with KYC decision
    const clientStatus = status === 'verified' ? 'active' : (status === 'rejected' ? 'rejected' : client.status)
    await client.update({ status: clientStatus, reviewed_by_user_id: req.userId, reviewed_at: new Date() }, { transaction: t })
    if (status === 'verified' || status === 'rejected') {
      await ClientBankAccount.update(
        { verification_status: status === 'verified' ? 'verified' : 'rejected' },
        { where: { client_id: client.id }, transaction: t }
      )
    }

    await t.commit()

    let referralCredit = null
    if (status === 'verified') {
      try {
        referralCredit = await creditReferralBonusIfEligible({
          referredClientId: client.id,
          actorUserId: req.userId,
          req,
        })
      } catch (refErr) {
        console.warn('⚠ Referral bonus trigger on KYC verification failed:', refErr.message)
      }
    }

    await audit({
      actorUserId: req.userId,
      action:      `KYC_${status.toUpperCase()}`,
      entityType:  'client',
      entityId:    client.id,
      metadata:    { registrationId: client.registration_id, kycStatus: status },
      req,
    })

    res.json({
      success: true,
      message: `KYC status updated to ${status}`,
      data: { kycStatus: status, referralCredited: Boolean(referralCredit?.credited) },
    })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

// ── Assign client to employee (admin/super_admin) ────────────────────────

exports.assignClient = async (req, res, next) => {
  try {
    const { employeeId, auto } = req.body
    const client = await Client.findByPk(req.params.id)
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' })

    if (client.referred_by_client_id && (auto === true || employeeId)) {
      return res.status(422).json({
        success: false,
        message: 'Clients registered via a referral link are managed by Admin and cannot be assigned to an employee.',
      })
    }

    let resolvedEmployeeId = employeeId || null
    let empRecord = null

    if (auto === true) {
      const employees = await Employee.findAll({
        include: [{ model: User, as: 'user', where: { is_active: true }, attributes: ['id', 'first_name', 'last_name', 'is_active'] }],
      })
      if (!employees.length) {
        return res.status(422).json({ success: false, message: 'No active employees available for auto-assignment' })
      }
      const counts = await Promise.all(employees.map(async emp => {
        const count = await Client.count({ where: { originating_employee_id: emp.id } })
        return { emp, count }
      }))
      counts.sort((a, b) => a.count - b.count)
      empRecord = counts[0].emp
      resolvedEmployeeId = empRecord.id
    } else if (resolvedEmployeeId) {
      empRecord = await Employee.findByPk(resolvedEmployeeId, {
        include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name', 'is_active'] }],
      })
      if (!empRecord) return res.status(404).json({ success: false, message: 'Employee not found' })
      if (!empRecord.user?.is_active) return res.status(422).json({ success: false, message: 'Employee is inactive' })
    }

    await client.update({ originating_employee_id: resolvedEmployeeId })
    await ClientPlanRequest.update(
      { assigned_employee_id: resolvedEmployeeId },
      { where: { client_id: client.id } }
    )

    await audit({
      actorUserId: req.userId,
      action:      'CLIENT_ASSIGNED',
      entityType:  'client',
      entityId:    client.id,
      metadata:    { employeeId: resolvedEmployeeId, auto: Boolean(auto) },
      req,
    })

    res.json({
      success: true,
      message: resolvedEmployeeId
        ? `Client assigned to ${empRecord.user.first_name} ${empRecord.user.last_name}`
        : 'Client unassigned',
      data: { employeeId: resolvedEmployeeId },
    })
  } catch (err) {
    next(err)
  }
}

// ── Upload KYC document images ─────────────────────────────────────────────────
// Called AFTER a client registers (by the client themselves via their clientId,
// or later by an admin). Files come via multipart/form-data processed by multer.

exports.uploadKycDocuments = async (req, res, next) => {
  try {
    const { id } = req.params
    const files  = req.files || {}

    const client = await Client.findByPk(id)
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' })

    const kyc = await ClientKYC.findOne({ where: { client_id: id } })
    if (!kyc) return res.status(404).json({ success: false, message: 'KYC record not found' })

    const { persistUploadedFile, removeStoredKycFile } = require('../middleware/upload')
    const updates = {}

    if (files.aadhaarImage?.[0]) {
      await removeStoredKycFile(kyc.aadhaar_image_path)
      updates.aadhaar_image_path = await persistUploadedFile(files.aadhaarImage[0])
    }
    if (files.aadhaarBackImage?.[0]) {
      await removeStoredKycFile(kyc.aadhaar_back_image_path)
      updates.aadhaar_back_image_path = await persistUploadedFile(files.aadhaarBackImage[0])
    }
    if (files.panImage?.[0]) {
      await removeStoredKycFile(kyc.pan_image_path)
      updates.pan_image_path = await persistUploadedFile(files.panImage[0])
    }
    if (files.passbookImage?.[0]) {
      await removeStoredKycFile(kyc.passbook_image_path)
      updates.passbook_image_path = await persistUploadedFile(files.passbookImage[0])
    }

    if (Object.keys(updates).length === 0) {
      return res.status(422).json({ success: false, message: 'No files uploaded' })
    }

    // If KYC was not_started and we now have documents, move it to submitted
    if (kyc.verification_status === 'not_started') {
      updates.verification_status = 'submitted'
      await client.update({ status: 'kyc_submitted' })
    }

    await kyc.update(updates)

    await audit({
      actorUserId: req.userId || null,
      action:      'KYC_DOCUMENTS_UPLOADED',
      entityType:  'client',
      entityId:    client.id,
      metadata:    {
        registrationId: client.registration_id,
        uploadedFields: Object.keys(updates).filter(k => k.endsWith('_path')),
      },
      req,
    })

    res.json({
      success: true,
      message: 'KYC documents uploaded successfully',
      data: {
        hasAadhaar:     !!kyc.aadhaar_image_path      || !!files.aadhaarImage,
        hasAadhaarBack: !!kyc.aadhaar_back_image_path || !!files.aadhaarBackImage,
        hasPan:         !!kyc.pan_image_path           || !!files.panImage,
        hasPassbook:    !!kyc.passbook_image_path      || !!files.passbookImage,
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Serve a KYC document image (admin) ────────────────────────────────────

exports.getKycDocumentImage = async (req, res, next) => {
  try {
    const { id, docType } = req.params
    const allowed = ['aadhaar', 'aadhaar-back', 'pan', 'passbook']
    if (!allowed.includes(docType)) {
      return res.status(400).json({ success: false, message: 'Invalid document type' })
    }

    const client = await Client.findByPk(id)
    if (!client) return res.status(404).json({ success: false, message: 'Client not found' })

    // Employees can only see their own clients
    if (req.user.role === 'employee') {
      const emp = await Employee.findOne({ where: { user_id: req.userId } })
      if (!emp || client.originating_employee_id !== emp.id) {
        return res.status(403).json({ success: false, message: 'Access denied' })
      }
    }

    const kyc = await ClientKYC.findOne({ where: { client_id: id } })
    if (!kyc) return res.status(404).json({ success: false, message: 'KYC record not found' })

    const fieldMap = {
      aadhaar:      kyc.aadhaar_image_path,
      'aadhaar-back': kyc.aadhaar_back_image_path,
      pan:          kyc.pan_image_path,
      passbook:     kyc.passbook_image_path,
    }
    const filePath = fieldMap[docType]
    if (!filePath) {
      return res.status(404).json({ success: false, message: `No ${docType} document uploaded` })
    }

    // Resolve from disk or persistent DB backup (survives Hostinger/Git redeployments)
    const { resolveAndServeKycFile } = require('../middleware/upload')
    return resolveAndServeKycFile(filePath, res)
  } catch (err) {
    next(err)
  }
}

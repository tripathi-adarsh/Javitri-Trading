'use strict'
const bcrypt = require('bcryptjs')
const { Op, fn, col } = require('sequelize')
const { sequelize, User, Employee, Client, ClientKYC, ClientPlanRequest, IncentiveSlab, EmployeeIncentiveSlab, EmployeeIncentivePayout, EmployeeReward } = require('../models/index')
const { audit } = require('../utils/auditLogger')
const { safeEncrypt, safeDecrypt } = require('../utils/encryption')

async function getEmployeeSalesStats(employeeIds = null) {
  const idSet = Array.isArray(employeeIds) ? new Set(employeeIds) : null
  const paidRows = await ClientPlanRequest.findAll({
    where: { payment_status: 'success' },
    include: [
      {
        model: Client,
        as: 'client',
        attributes: ['id', 'full_name', 'registration_id', 'originating_employee_id'],
      },
    ],
    attributes: [
      'id', 'request_number', 'plan_name', 'deal_amount', 'payment_amount',
      'assigned_employee_id', 'payment_marked_at', 'created_at', 'client_id',
    ],
    order: [['created_at', 'DESC']],
  })

  const statsMap = new Map()
  for (const pr of paidRows) {
    const ownerEmpId = pr.assigned_employee_id || pr.client?.originating_employee_id || null
    if (!ownerEmpId) continue
    if (idSet && !idSet.has(ownerEmpId)) continue

    const soldPaise = Number(pr.payment_amount || pr.deal_amount || 0)
    if (!statsMap.has(ownerEmpId)) {
      statsMap.set(ownerEmpId, { totalPlanSoldPaise: 0, soldPlansCount: 0, soldPlans: [] })
    }
    const entry = statsMap.get(ownerEmpId)
    entry.totalPlanSoldPaise += soldPaise
    entry.soldPlansCount += 1
    {
      entry.soldPlans.push({
        id: pr.id,
        requestNumber: pr.request_number,
        planName: pr.plan_name,
        clientName: pr.client?.full_name || 'Client',
        registrationId: pr.client?.registration_id || '',
        amountSoldPaise: soldPaise,
        dealAmountPaise: Number(pr.deal_amount || 0),
        soldAt: pr.payment_marked_at || pr.created_at,
      })
    }
  }
  return statsMap
}

function formatEmployee(e) {
  const u = e.user || {}
  const fallbackPan = u.pan && !String(u.pan).startsWith('EMPLO') ? u.pan : null
  return {
    id:                e.id,
    employeeCode:      e.employee_code,
    userId:            e.user_id,
    fullName:          `${u.first_name || ''} ${u.last_name || ''}`.trim(),
    firstName:         u.first_name || '',
    lastName:          u.last_name || '',
    email:             u.email || '',
    phone:             u.phone || '',
    isActive:          Boolean(u.is_active),
    dob:               u.dob || null,
    city:              u.city || null,
    state:             u.state || null,
    department:        e.department || null,
    designation:       e.designation || null,
    joiningDate:       e.joining_date || null,
    address:           e.address || null,
    notes:             e.notes || null,
    salaryINR:         e.monthly_salary_inr !== null && e.monthly_salary_inr !== undefined ? Number(e.monthly_salary_inr) : null,
    aadhaarNumber:     e.aadhaar_number || null,
    panNumber:         e.pan_number || fallbackPan,
    bankAccountHolder: e.bank_account_holder || null,
    bankName:          e.bank_name || null,
    bankAccountNumber: e.bank_account_number || null,
    bankIfscCode:      e.bank_ifsc_code || null,
    createdAt:         e.created_at,
    documentSent:      e.document_settings?.sent || {},
    isHr:              Boolean(e.is_hr || u.role === 'hr'),
    loginPassword:     u.encrypted_login_password ? safeDecrypt(u.encrypted_login_password) : null,
  }
}

exports.deleteEmployee = async (req, res, next) => {
  try {
    const employee = await Employee.findByPk(req.params.id)
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' })
    const code = employee.employee_code
    await employee.destroy()
    await audit({ actorUserId: req.userId, action: 'EMPLOYEE_DELETED', entityType: 'employee', entityId: req.params.id, metadata: { employeeCode: code }, req })
    res.json({ success: true, message: 'Employee record deleted. Linked user account retained.' })
  } catch (err) { next(err) }
}

// ── Generate unique employee code ─────────────────────────────────────────────
async function generateEmployeeCode (t) {
  // JVT-EMP-XXXX where XXXX starts at 1001
  let code
  let attempts = 0
  do {
    // Count existing employees to get next number; add random salt to avoid races
    const count = await Employee.count({ transaction: t })
    const num   = 1001 + count + attempts
    code = `JVT-EMP-${num}`
    const exists = await Employee.findOne({ where: { employee_code: code }, transaction: t })
    if (!exists) break
    attempts++
  } while (attempts < 20)
  if (attempts >= 20) throw new Error('Could not generate unique employee code')
  return code
}

// ── List employees ────────────────────────────────────────────────────────────

exports.listEmployees = async (req, res, next) => {
  try {
    const page     = Math.max(1, parseInt(req.query.page)  || 1)
    const pageSize = Math.min(50, Math.max(1, parseInt(req.query.pageSize) || 20))
    const offset   = (page - 1) * pageSize
    const { status } = req.query

    const where = {}
    // Employees filter by their user's is_active if status param provided
    const userWhere = {}
    if (status === 'active')   userWhere.is_active = true
    if (status === 'inactive') userWhere.is_active = false

    const { count, rows } = await Employee.findAndCountAll({
      include: [{
        model:      User,
        as:         'user',
        attributes: ['id', 'first_name', 'last_name', 'email', 'phone', 'dob', 'city', 'state', 'pan', 'role', 'is_active', 'created_at', 'encrypted_login_password'],
        where:      Object.keys(userWhere).length ? userWhere : undefined,
      }],
      where,
      limit:   pageSize,
      offset,
      order:   [['created_at', 'DESC']],
    })

    const empIds = rows.map(e => e.id)
    const salesMap = empIds.length ? await getEmployeeSalesStats(empIds) : new Map()
    const clientCounts = empIds.length ? await Client.findAll({
      attributes: ['originating_employee_id', [fn('COUNT', col('id')), 'count']],
      where: { originating_employee_id: empIds },
      group: ['originating_employee_id'],
      raw: true,
    }) : []
    const clientsByEmployee = new Map(clientCounts.map(r => [r.originating_employee_id, Number(r.count)]))

    let pageTotalSoldPaise = 0
    let pageTotalSoldCount = 0
    const employeesOut = rows.map(e => {
      const s = salesMap.get(e.id) || { totalPlanSoldPaise: 0, soldPlansCount: 0 }
      pageTotalSoldPaise += s.totalPlanSoldPaise
      pageTotalSoldCount += s.soldPlansCount
      return {
        ...formatEmployee(e),
        assignedClientsCount: clientsByEmployee.get(e.id) || 0,
        totalPlanSoldPaise: s.totalPlanSoldPaise,
        soldPlansCount: s.soldPlansCount,
      }
    })

    res.json({
      success: true,
      data: {
        employees: employeesOut,
        summary: {
          totalPlanSoldPaise: pageTotalSoldPaise,
          totalSoldPlansCount: pageTotalSoldCount,
        },
        pagination: { page, pageSize, total: count, pages: Math.ceil(count / pageSize) },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Get single employee ───────────────────────────────────────────────────────

exports.getEmployee = async (req, res, next) => {
  try {
    const employee = await Employee.findByPk(req.params.id, {
      include: [{ model: User, as: 'user', attributes: { exclude: ['password_hash', 'refresh_token_hash'] } }],
    })
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' })

    // Employees can only view their own record
    if (req.user.role === 'employee' && employee.user_id !== req.userId) {
      return res.status(403).json({ success: false, message: 'Access denied' })
    }

    const [assignedClientsCount, assignedPlanRequestsCount, salesMap] = await Promise.all([
      Client.count({ where: { originating_employee_id: employee.id } }),
      ClientPlanRequest.count({ where: { assigned_employee_id: employee.id } }),
      getEmployeeSalesStats([employee.id]),
    ])
    const clients = await Client.findAll({
      where: { originating_employee_id: employee.id },
      attributes: ['id', 'full_name', 'registration_id', 'status'],
      order: [['created_at', 'DESC']],
    })
    const empSales = salesMap.get(employee.id) || { totalPlanSoldPaise: 0, soldPlansCount: 0, soldPlans: [] }

    res.json({
      success: true,
      data: {
        employee: {
          ...formatEmployee(employee),
          assignedClientsCount,
          assignedPlanRequestsCount,
          totalPlanSoldPaise: empSales.totalPlanSoldPaise,
          soldPlansCount: empSales.soldPlansCount,
          soldPlans: empSales.soldPlans,
          clients: clients.map(c => ({
            id: c.id, fullName: c.full_name, registrationId: c.registration_id, status: c.status,
          })),
        },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Create employee ───────────────────────────────────────────────────────────

exports.createEmployee = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const {
      firstName, lastName, email, phone,
      dob, city, state, department, designation, joiningDate, address, notes,
      salaryINR, aadhaarNumber, panNumber,
      bankAccountHolder, bankName, bankAccountNumber, bankIfscCode,
    } = req.body

    const cleanEmail = email.toLowerCase().trim()
    const cleanPhone = phone.trim()

    // Check if email or phone already exists on a User record
    const [byEmail, byPhone] = await Promise.all([
      User.findOne({ where: { email: cleanEmail }, transaction: t }),
      User.findOne({ where: { phone: cleanPhone }, transaction: t }),
    ])

    if (byEmail && byPhone && byEmail.id !== byPhone.id) {
      await t.rollback()
      return res.status(409).json({
        success: false,
        message: 'Email and mobile number belong to two different existing accounts',
      })
    }

    const existingUser = byEmail || byPhone
    // Generate a temporary password — admin must share/reset this
    const tempPassword = `JVT@${Date.now().toString(36).toUpperCase()}`
    const cleanPan = panNumber?.trim() ? panNumber.trim().toUpperCase() : null

    let user
    let linkedExistingClient = false

    if (existingUser) {
      const existingEmployee = await Employee.findOne({
        where: { user_id: existingUser.id },
        transaction: t,
      })
      if (existingEmployee) {
        await t.rollback()
        return res.status(409).json({
          success: false,
          message: 'An employee already exists with this email or mobile number',
        })
      }

      if (['admin', 'super_admin'].includes(existingUser.role)) {
        await t.rollback()
        return res.status(409).json({
          success: false,
          message: 'Email or mobile number belongs to an Admin account',
        })
      }

      if (cleanPan && cleanPan !== existingUser.pan) {
        const panOwner = await User.findOne({
          where: { pan: cleanPan, id: { [Op.ne]: existingUser.id } },
          transaction: t,
        })
        if (panOwner) {
          await t.rollback()
          return res.status(409).json({
            success: false,
            message: 'PAN number is already in use by another account',
          })
        }
      }

      const clientProfile = await Client.findOne({
        where: {
          [Op.or]: [
            { email: cleanEmail },
            { mobile: cleanPhone },
            ...(existingUser.email ? [{ email: existingUser.email.toLowerCase().trim() }] : []),
            ...(existingUser.phone ? [{ mobile: existingUser.phone.trim() }] : []),
          ],
        },
        transaction: t,
      })
      linkedExistingClient = Boolean(clientProfile || existingUser.role === 'client')

      // Reuse the existing User record so the same email & mobile work for both Client & Employee
      await existingUser.update({
        first_name:               firstName.trim(),
        last_name:                lastName.trim(),
        email:                    cleanEmail,
        phone:                    cleanPhone,
        dob:                      dob || existingUser.dob || '1990-01-01',
        pan:                      cleanPan || existingUser.pan,
        city:                     city?.trim() || existingUser.city || 'Surat',
        state:                    state || existingUser.state || 'gj',
        password_hash:            tempPassword, // hashed by beforeUpdate hook
        encrypted_login_password: safeEncrypt(tempPassword),
        role:                     'employee',
        is_active:                true,
      }, { transaction: t })

      user = existingUser
    } else {
      if (cleanPan) {
        const panOwner = await User.findOne({ where: { pan: cleanPan }, transaction: t })
        if (panOwner) {
          await t.rollback()
          return res.status(409).json({
            success: false,
            message: 'PAN number is already in use by another account',
          })
        }
      }

      user = await User.create({
        first_name:               firstName.trim(),
        last_name:                lastName.trim(),
        email:                    cleanEmail,
        phone:                    cleanPhone,
        dob:                      dob || '1990-01-01',
        pan:                      cleanPan || `EMPLO${require('crypto').randomBytes(2).toString('hex').toUpperCase()}E`,
        city:                     city?.trim() || 'Surat',
        state:                    state || 'gj',
        annual_income:            'not_specified',
        trading_experience:       'not_specified',
        password_hash:            tempPassword,  // will be hashed by beforeCreate hook
        encrypted_login_password: safeEncrypt(tempPassword),
        role:                     'employee',
        email_verified:           false,
      }, { transaction: t })
    }

    const employeeCode = await generateEmployeeCode(t)

    const parsedSalary = salaryINR !== undefined && salaryINR !== '' && salaryINR !== null
      ? Math.max(0, Math.round(Number(salaryINR)))
      : null

    const employee = await Employee.create({
      user_id:             user.id,
      employee_code:       employeeCode,
      created_by_user_id:  req.userId,
      department:          department?.trim() || null,
      designation:         designation?.trim() || null,
      joining_date:        joiningDate || null,
      monthly_salary_inr:  Number.isFinite(parsedSalary) ? parsedSalary : null,
      aadhaar_number:      aadhaarNumber?.trim() || null,
      pan_number:          cleanPan,
      bank_account_holder: bankAccountHolder?.trim() || null,
      bank_name:           bankName?.trim() || null,
      bank_account_number: bankAccountNumber?.trim() || null,
      bank_ifsc_code:      bankIfscCode?.trim() ? bankIfscCode.trim().toUpperCase() : null,
      address:             address?.trim() || null,
      notes:               notes?.trim() || null,
    }, { transaction: t })

    await t.commit()
    employee.user = user

    await audit({
      actorUserId: req.userId,
      action:      'EMPLOYEE_CREATED',
      entityType:  'employee',
      entityId:    employee.id,
      metadata:    { employeeCode, email: user.email, linkedExistingClient },
      req,
    })

    res.status(201).json({
      success: true,
      message: linkedExistingClient
        ? 'Employee created successfully and linked to the existing client account. Temporary password has been generated — share it securely with the employee.'
        : 'Employee created successfully. Temporary password has been generated — share it securely with the employee.',
      data: {
        employee: formatEmployee(employee),
        linkedExistingClient,
        // Temporary password returned ONCE — must be changed on first login.
        // IMPORTANT: In production, deliver this via secure email instead of API response.
        // This is only acceptable when email service is not yet configured.
        temporaryPassword: tempPassword,
      },
    })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

// ── Update employee ───────────────────────────────────────────────────────────

exports.updateEmployee = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const employee = await Employee.findByPk(req.params.id, {
      include: [{ model: User, as: 'user' }],
      transaction: t,
    })
    if (!employee) { await t.rollback(); return res.status(404).json({ success: false, message: 'Employee not found' }) }

    const {
      firstName, lastName, phone, dob, city, state,
      department, designation, joiningDate, address, notes,
      salaryINR, aadhaarNumber, panNumber,
      bankAccountHolder, bankName, bankAccountNumber, bankIfscCode,
    } = req.body

    if (firstName || lastName || phone || dob || city || state || panNumber) {
      const userUpdates = {}
      if (firstName) userUpdates.first_name = firstName.trim()
      if (lastName)  userUpdates.last_name  = lastName.trim()
      if (phone)     userUpdates.phone      = phone
      if (dob)       userUpdates.dob        = dob
      if (city)      userUpdates.city       = city.trim()
      if (state)     userUpdates.state      = state
      if (panNumber?.trim()) userUpdates.pan = panNumber.trim().toUpperCase()
      await employee.user.update(userUpdates, { transaction: t })
    }

    const empUpdates = {}
    if (department        !== undefined) empUpdates.department          = department?.trim() || null
    if (designation       !== undefined) empUpdates.designation         = designation?.trim() || null
    if (joiningDate       !== undefined) empUpdates.joining_date        = joiningDate || null
    if (address           !== undefined) empUpdates.address             = address?.trim() || null
    if (notes             !== undefined) empUpdates.notes               = notes?.trim() || null
    if (aadhaarNumber     !== undefined) empUpdates.aadhaar_number      = aadhaarNumber?.trim() || null
    if (panNumber         !== undefined) empUpdates.pan_number          = panNumber?.trim() ? panNumber.trim().toUpperCase() : null
    if (bankAccountHolder !== undefined) empUpdates.bank_account_holder = bankAccountHolder?.trim() || null
    if (bankName          !== undefined) empUpdates.bank_name           = bankName?.trim() || null
    if (bankAccountNumber !== undefined) empUpdates.bank_account_number = bankAccountNumber?.trim() || null
    if (bankIfscCode      !== undefined) empUpdates.bank_ifsc_code      = bankIfscCode?.trim() ? bankIfscCode.trim().toUpperCase() : null
    if (salaryINR !== undefined) {
      const parsed = salaryINR !== '' && salaryINR !== null ? Math.max(0, Math.round(Number(salaryINR))) : null
      empUpdates.monthly_salary_inr = parsed !== null && Number.isFinite(parsed) ? parsed : null
    }
    if (Object.keys(empUpdates).length) await employee.update(empUpdates, { transaction: t })

    await t.commit()

    await audit({
      actorUserId: req.userId,
      action:      'EMPLOYEE_UPDATED',
      entityType:  'employee',
      entityId:    employee.id,
      metadata:    { employeeCode: employee.employee_code },
      req,
    })

    res.json({ success: true, message: 'Employee updated', data: { employee: formatEmployee(employee) } })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

// ── Set employee active/inactive ──────────────────────────────────────────────

exports.setEmployeeStatus = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const { isActive } = req.body
    if (typeof isActive !== 'boolean') {
      await t.rollback()
      return res.status(422).json({ success: false, message: 'isActive must be a boolean' })
    }

    const employee = await Employee.findByPk(req.params.id, {
      include: [{ model: User, as: 'user' }],
      transaction: t,
      lock: t.LOCK.UPDATE,
    })
    if (!employee) { await t.rollback(); return res.status(404).json({ success: false, message: 'Employee not found' }) }

    await employee.user.update({ is_active: isActive }, { transaction: t })
    await t.commit()

    await audit({
      actorUserId: req.userId,
      action:      isActive ? 'EMPLOYEE_ACTIVATED' : 'EMPLOYEE_DEACTIVATED',
      entityType:  'employee',
      entityId:    employee.id,
      metadata:    { employeeCode: employee.employee_code },
      req,
    })

    res.json({
      success: true,
      message: `Employee ${isActive ? 'activated' : 'deactivated'} successfully`,
      data:    { isActive },
    })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

// ── Logged-in Employee Portal Dashboard ───────────────────────────────────────
function toISTMonthStr(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return null
  return new Date(d.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 7)
}

function matchEmployeeSlab(businessInr, slabs) {
  if (!Array.isArray(slabs) || slabs.length === 0 || businessInr <= 0) {
    return { matchedSlab: null, nextSlab: slabs?.[0] || null }
  }
  const sorted = [...slabs].sort((a, b) => a.minAmountInr - b.minAmountInr || a.ratePercent - b.ratePercent)
  let matched = sorted.find(s =>
    businessInr >= s.minAmountInr && (s.maxAmountInr === null || businessInr <= s.maxAmountInr)
  ) || null
  if (!matched) {
    const highest = sorted[sorted.length - 1]
    if (highest && highest.maxAmountInr !== null && businessInr > highest.maxAmountInr) {
      matched = highest
    }
  }
  const nextSlab = sorted.find(s => s.minAmountInr > businessInr) || null
  return { matchedSlab: matched, nextSlab }
}

exports.getMyEmployeePortal = async (req, res, next) => {
  try {
    const employee = await Employee.findOne({
      where: { user_id: req.userId },
      include: [{ model: User, as: 'user', attributes: { exclude: ['password_hash', 'refresh_token_hash'] } }],
    })
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee profile not found for this account' })
    }

    const { ensureSeededSlabs } = require('./incentiveController')
    await ensureSeededSlabs()

    const currentMonth = toISTMonthStr(new Date())

    const [allSlabs, assignments, payouts, rewards, myClients, allPaidPlanReqs] = await Promise.all([
      IncentiveSlab.findAll({ where: { is_active: true }, order: [['min_amount_inr', 'ASC'], ['sort_order', 'ASC']] }),
      EmployeeIncentiveSlab.findAll({ where: { employee_id: employee.id } }),
      EmployeeIncentivePayout.findAll({ where: { employee_id: employee.id }, order: [['month', 'DESC']] }),
      EmployeeReward.findAll({ where: { employee_id: employee.id }, order: [['created_at', 'DESC']] }),
      Client.findAll({
        where: { originating_employee_id: employee.id },
        include: [{ model: ClientKYC, as: 'kyc', attributes: ['verification_status'] }],
        order: [['created_at', 'DESC']],
      }),
      ClientPlanRequest.findAll({
        where: { payment_status: 'success' },
        include: [{
          model: Client,
          as: 'client',
          attributes: ['id', 'full_name', 'registration_id', 'email', 'mobile', 'originating_employee_id'],
        }],
        order: [['created_at', 'DESC']],
      }),
    ])

    const serializedSlabs = allSlabs.map(s => ({
      id: s.id,
      title: s.title,
      minAmountInr: Number(s.min_amount_inr || 0),
      maxAmountInr: s.max_amount_inr !== null && s.max_amount_inr !== undefined ? Number(s.max_amount_inr) : null,
      ratePercent: Number(s.rate_percent || 0),
      description: s.description || '',
    }))

    const assignedSet = new Set(assignments.map(a => a.slab_id))
    const applicableSlabs = assignedSet.size > 0
      ? serializedSlabs.filter(s => assignedSet.has(s.id))
      : serializedSlabs

    // Filter paid plan requests belonging to this employee
    const myPlanReqs = allPaidPlanReqs.filter(
      pr => pr.assigned_employee_id === employee.id || pr.client?.originating_employee_id === employee.id
    )

    // Group sales by month
    const salesByMonth = new Map()
    const clientMap = new Map()
    for (const c of myClients) {
      clientMap.set(c.id, {
        id: c.id,
        registrationId: c.registration_id,
        fullName: c.full_name,
        email: c.email,
        mobile: c.mobile,
        city: c.city,
        state: c.state,
        kycStatus: c.kyc?.verification_status || 'pending',
        createdAt: c.created_at,
        plansCount: 0,
        totalBusinessPaise: 0,
      })
    }

    let totalBusinessPaise = 0
    const soldPlans = []
    for (const pr of myPlanReqs) {
      const soldPaise = Number(pr.payment_amount || pr.deal_amount || 0)
      totalBusinessPaise += soldPaise
      const ym = toISTMonthStr(pr.payment_marked_at || pr.created_at) || currentMonth
      if (!salesByMonth.has(ym)) salesByMonth.set(ym, { totalPaise: 0, count: 0 })
      const mEntry = salesByMonth.get(ym)
      mEntry.totalPaise += soldPaise
      mEntry.count += 1

      if (pr.client) {
        if (!clientMap.has(pr.client.id)) {
          clientMap.set(pr.client.id, {
            id: pr.client.id,
            registrationId: pr.client.registration_id,
            fullName: pr.client.full_name,
            email: pr.client.email,
            mobile: pr.client.mobile,
            kycStatus: 'verified',
            plansCount: 0,
            totalBusinessPaise: 0,
          })
        }
        const cEntry = clientMap.get(pr.client.id)
        cEntry.plansCount += 1
        cEntry.totalBusinessPaise += soldPaise
      }

      if (soldPlans.length < 100) {
        soldPlans.push({
          id: pr.id,
          requestNumber: pr.request_number,
          planName: pr.plan_name,
          clientName: pr.client?.full_name || 'Client',
          registrationId: pr.client?.registration_id || '',
          amountPaise: soldPaise,
          soldAt: pr.payment_marked_at || pr.created_at,
          month: ym,
        })
      }
    }

    const payoutByMonth = new Map(payouts.map(p => [p.month, p]))
    const allMonths = [...new Set([currentMonth, ...salesByMonth.keys(), ...payouts.map(p => p.month)])].sort((a, b) => b.localeCompare(a))

    let totalIncentiveEarnedPaise = 0
    let totalIncentivePaidPaise = 0
    const monthlyIncentives = allMonths.map(ym => {
      const mSales = salesByMonth.get(ym) || { totalPaise: 0, count: 0 }
      const businessInr = Math.round(mSales.totalPaise / 100)
      const { matchedSlab, nextSlab } = matchEmployeeSlab(businessInr, applicableSlabs)
      const ratePercent = matchedSlab ? matchedSlab.ratePercent : 0
      const incentivePaise = Math.round((mSales.totalPaise * ratePercent) / 100)
      const payout = payoutByMonth.get(ym)
      const payoutStatus = payout?.status || 'pending'

      totalIncentiveEarnedPaise += incentivePaise
      if (payoutStatus === 'paid') {
        totalIncentivePaidPaise += Number(payout?.paid_amount_paise || incentivePaise)
      }

      return {
        month: ym,
        businessPaise: mSales.totalPaise,
        businessInr,
        soldCount: mSales.count,
        matchedSlab,
        nextSlab,
        ratePercent,
        incentivePaise,
        payoutStatus,
        paymentReference: payout?.payment_reference || '',
        paidAt: payout?.paid_at || null,
      }
    })

    const currentMonthSummary = monthlyIncentives.find(m => m.month === currentMonth) || {
      month: currentMonth,
      businessPaise: 0,
      businessInr: 0,
      soldCount: 0,
      matchedSlab: null,
      nextSlab: applicableSlabs[0] || null,
      ratePercent: 0,
      incentivePaise: 0,
      payoutStatus: 'pending',
    }

    res.json({
      success: true,
      data: {
        employee: formatEmployee(employee),
        applicableSlabs,
        currentMonth: currentMonthSummary,
        summary: {
          totalBusinessPaise,
          totalSoldPlansCount: myPlanReqs.length,
          totalClientsCount: clientMap.size,
          totalIncentiveEarnedPaise,
          totalIncentivePaidPaise,
          totalRewardsCount: rewards.length,
        },
        monthlyIncentives,
        clients: [...clientMap.values()],
        soldPlans,
        rewards: rewards.map(r => ({
          id: r.id,
          title: r.title,
          rewardType: r.reward_type,
          valueInr: Number(r.value_inr || 0),
          month: r.month,
          reason: r.reason || '',
          status: r.status,
          deliveredAt: r.delivered_at || null,
          createdAt: r.created_at,
        })),
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── HR Profile Management (Admin only) ────────────────────────────────────────
exports.listHrProfiles = async (_req, res, next) => {
  try {
    const rows = await User.findAll({
      where: { role: 'hr' },
      attributes: ['id', 'first_name', 'last_name', 'email', 'phone', 'city', 'state', 'is_active', 'created_at'],
      order: [['created_at', 'DESC']],
    })
    res.json({
      success: true,
      data: {
        hrUsers: rows.map(u => ({
          id: u.id,
          fullName: `${u.first_name || ''} ${u.last_name || ''}`.trim(),
          firstName: u.first_name,
          lastName: u.last_name,
          email: u.email,
          phone: u.phone,
          city: u.city,
          state: u.state,
          isActive: Boolean(u.is_active),
          createdAt: u.created_at,
        })),
      },
    })
  } catch (err) {
    next(err)
  }
}

exports.createHrProfile = async (req, res, next) => {
  try {
    const { firstName, lastName, email, phone, password, city, state } = req.body
    const cleanEmail = email.toLowerCase().trim()
    const cleanPhone = phone.trim()

    const existing = await User.findOne({
      where: { [Op.or]: [{ email: cleanEmail }, { phone: cleanPhone }] },
    })
    if (existing) {
      return res.status(409).json({ success: false, message: 'An account with this email or mobile already exists' })
    }

    const tempPassword = password && String(password).trim().length >= 6
      ? String(password).trim()
      : `JVT-HR@${Date.now().toString(36).toUpperCase()}`

    const hrUser = await User.create({
      first_name:               firstName.trim(),
      last_name:                lastName.trim(),
      email:                    cleanEmail,
      phone:                    cleanPhone,
      dob:                      '1992-01-01',
      pan:                      `HR${Date.now().toString().slice(-8)}`,
      city:                     city?.trim() || 'Fatehpur',
      state:                    state || 'up',
      annual_income:            '5_10l',
      trading_experience:       '1_3yr',
      password_hash:            tempPassword,
      encrypted_login_password: safeEncrypt(tempPassword),
      role:                     'hr',
      is_active:                true,
    })

    await audit({
      actorUserId: req.userId,
      action:      'HR_PROFILE_CREATED',
      entityType:  'user',
      entityId:    hrUser.id,
      metadata:    { email: cleanEmail },
      req,
    })

    res.status(201).json({
      success: true,
      message: 'HR profile created successfully',
      data: {
        hrUser: {
          id: hrUser.id,
          fullName: `${hrUser.first_name} ${hrUser.last_name}`.trim(),
          email: hrUser.email,
          phone: hrUser.phone,
          isActive: hrUser.is_active,
        },
        tempPassword,
      },
    })
  } catch (err) {
    next(err)
  }
}

exports.setHrStatus = async (req, res, next) => {
  try {
    const hrUser = await User.findOne({ where: { id: req.params.id, role: 'hr' } })
    if (!hrUser) return res.status(404).json({ success: false, message: 'HR profile not found' })
    await hrUser.update({ is_active: Boolean(req.body.isActive) })
    res.json({ success: true, data: { isActive: hrUser.is_active } })
  } catch (err) {
    next(err)
  }
}

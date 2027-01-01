'use strict'
const {
  sequelize,
  Employee,
  User,
  Client,
  ClientPlanRequest,
  IncentiveSlab,
  EmployeeIncentiveSlab,
  EmployeeIncentivePayout,
  EmployeeReward,
} = require('../models/index')
const { audit } = require('../utils/auditLogger')

const DEFAULT_SLABS = [
  {
    title:          '1 Lakh – 5 Lakh',
    min_amount_inr: 100000,
    max_amount_inr: 500000,
    rate_percent:   2,
    description:    'Monthly verified business from ₹1,00,000 to ₹5,00,000',
    sort_order:     1,
    is_active:      true,
    show_on_career: true,
  },
  {
    title:          '5 Lakh – 10 Lakh',
    min_amount_inr: 500001,
    max_amount_inr: 1000000,
    rate_percent:   5,
    description:    'Monthly verified business above ₹5,00,000 up to ₹10,00,000',
    sort_order:     2,
    is_active:      true,
    show_on_career: true,
  },
  {
    title:          '10 Lakh – 25 Lakh',
    min_amount_inr: 1000001,
    max_amount_inr: 2500000,
    rate_percent:   8,
    description:    'Monthly verified business above ₹10,00,000 up to ₹25,00,000',
    sort_order:     3,
    is_active:      true,
    show_on_career: true,
  },
  {
    title:          '25 Lakh – 50 Lakh',
    min_amount_inr: 2500001,
    max_amount_inr: 5000000,
    rate_percent:   10,
    description:    'Monthly verified business above ₹25,00,000 up to ₹50,00,000',
    sort_order:     4,
    is_active:      true,
    show_on_career: true,
  },
]

function toISTMonth(dateInput = new Date()) {
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(d.getTime())) return null
  const istMs = d.getTime() + 5.5 * 60 * 60 * 1000
  return new Date(istMs).toISOString().slice(0, 7)
}

async function ensureSeededSlabs() {
  const count = await IncentiveSlab.count()
  if (count === 0) {
    await IncentiveSlab.bulkCreate(DEFAULT_SLABS)
  }
}

function serializeSlab(s) {
  return {
    id:            s.id,
    title:         s.title,
    minAmountInr:  Number(s.min_amount_inr || 0),
    maxAmountInr:  s.max_amount_inr !== null && s.max_amount_inr !== undefined ? Number(s.max_amount_inr) : null,
    ratePercent:   Number(s.rate_percent || 0),
    description:   s.description || '',
    sortOrder:     Number(s.sort_order || 0),
    isActive:      Boolean(s.is_active),
    showOnCareer:  Boolean(s.show_on_career),
    updatedAt:     s.updated_at,
  }
}

function matchSlabForBusiness(businessInr, slabs) {
  if (!Array.isArray(slabs) || slabs.length === 0 || businessInr <= 0) {
    return { matchedSlab: null, nextSlab: slabs?.[0] || null }
  }
  const sorted = [...slabs].sort((a, b) => a.minAmountInr - b.minAmountInr || a.ratePercent - b.ratePercent)

  let matched = sorted.find(s =>
    businessInr >= s.minAmountInr && (s.maxAmountInr === null || businessInr <= s.maxAmountInr)
  ) || null

  // If business exceeds the highest slab's upper cap, apply the highest slab
  if (!matched) {
    const highest = sorted[sorted.length - 1]
    if (highest && highest.maxAmountInr !== null && businessInr > highest.maxAmountInr) {
      matched = highest
    }
  }

  const nextSlab = sorted.find(s => s.minAmountInr > businessInr) || null
  return { matchedSlab: matched, nextSlab }
}

exports.ensureSeededSlabs = ensureSeededSlabs

// ── Public: active slabs for Career page ──────────────────────────────────────
exports.listPublicSlabs = async (_req, res, next) => {
  try {
    await ensureSeededSlabs()
    const rows = await IncentiveSlab.findAll({
      where: { is_active: true, show_on_career: true },
      order: [['min_amount_inr', 'ASC'], ['sort_order', 'ASC']],
    })
    res.json({
      success: true,
      data: { slabs: rows.map(serializeSlab) },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: list all slabs ─────────────────────────────────────────────────────
exports.listSlabs = async (_req, res, next) => {
  try {
    await ensureSeededSlabs()
    const rows = await IncentiveSlab.findAll({
      order: [['min_amount_inr', 'ASC'], ['sort_order', 'ASC'], ['created_at', 'ASC']],
    })
    res.json({
      success: true,
      data: { slabs: rows.map(serializeSlab) },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: create slab ────────────────────────────────────────────────────────
exports.createSlab = async (req, res, next) => {
  try {
    const {
      title, minAmountInr, maxAmountInr, ratePercent,
      description, sortOrder, isActive, showOnCareer,
    } = req.body

    const minVal = Number(minAmountInr)
    const maxVal = maxAmountInr === '' || maxAmountInr === null || maxAmountInr === undefined ? null : Number(maxAmountInr)
    const rateVal = Number(ratePercent)

    if (!title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Slab title is required' })
    }
    if (!Number.isFinite(minVal) || minVal < 0) {
      return res.status(400).json({ success: false, message: 'Valid minimum target amount is required' })
    }
    if (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < minVal)) {
      return res.status(400).json({ success: false, message: 'Maximum target must be greater than or equal to minimum target' })
    }
    if (!Number.isFinite(rateVal) || rateVal <= 0 || rateVal > 100) {
      return res.status(400).json({ success: false, message: 'Incentive rate must be between 0.01% and 100%' })
    }

    const row = await IncentiveSlab.create({
      title:              String(title).trim(),
      min_amount_inr:     Math.round(minVal),
      max_amount_inr:     maxVal === null ? null : Math.round(maxVal),
      rate_percent:       rateVal,
      description:        description ? String(description).trim() : null,
      sort_order:         Number.isFinite(Number(sortOrder)) ? Number(sortOrder) : 0,
      is_active:          isActive === undefined ? true : Boolean(isActive),
      show_on_career:     showOnCareer === undefined ? true : Boolean(showOnCareer),
      updated_by_user_id: req.userId,
    })

    await audit({
      actorUserId: req.userId,
      action:      'INCENTIVE_SLAB_CREATED',
      entityType:  'incentive_slab',
      entityId:    row.id,
      metadata:    { title: row.title, minAmountInr: minVal, maxAmountInr: maxVal, ratePercent: rateVal },
      req,
    })

    res.status(201).json({ success: true, data: { slab: serializeSlab(row) } })
  } catch (err) {
    next(err)
  }
}

// ── Admin: update slab ────────────────────────────────────────────────────────
exports.updateSlab = async (req, res, next) => {
  try {
    const row = await IncentiveSlab.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Incentive slab not found' })

    const {
      title, minAmountInr, maxAmountInr, ratePercent,
      description, sortOrder, isActive, showOnCareer,
    } = req.body

    const minVal = minAmountInr !== undefined ? Number(minAmountInr) : Number(row.min_amount_inr)
    const maxVal = maxAmountInr === undefined
      ? (row.max_amount_inr !== null ? Number(row.max_amount_inr) : null)
      : (maxAmountInr === '' || maxAmountInr === null ? null : Number(maxAmountInr))
    const rateVal = ratePercent !== undefined ? Number(ratePercent) : Number(row.rate_percent)

    if (!Number.isFinite(minVal) || minVal < 0) {
      return res.status(400).json({ success: false, message: 'Valid minimum target amount is required' })
    }
    if (maxVal !== null && (!Number.isFinite(maxVal) || maxVal < minVal)) {
      return res.status(400).json({ success: false, message: 'Maximum target must be greater than or equal to minimum target' })
    }
    if (!Number.isFinite(rateVal) || rateVal <= 0 || rateVal > 100) {
      return res.status(400).json({ success: false, message: 'Incentive rate must be between 0.01% and 100%' })
    }

    await row.update({
      title:              title !== undefined ? String(title).trim() : row.title,
      min_amount_inr:     Math.round(minVal),
      max_amount_inr:     maxVal === null ? null : Math.round(maxVal),
      rate_percent:       rateVal,
      description:        description !== undefined ? (description ? String(description).trim() : null) : row.description,
      sort_order:         sortOrder !== undefined ? Number(sortOrder) : row.sort_order,
      is_active:          isActive !== undefined ? Boolean(isActive) : row.is_active,
      show_on_career:     showOnCareer !== undefined ? Boolean(showOnCareer) : row.show_on_career,
      updated_by_user_id: req.userId,
    })

    await audit({
      actorUserId: req.userId,
      action:      'INCENTIVE_SLAB_UPDATED',
      entityType:  'incentive_slab',
      entityId:    row.id,
      metadata:    { title: row.title, minAmountInr: minVal, maxAmountInr: maxVal, ratePercent: rateVal },
      req,
    })

    res.json({ success: true, data: { slab: serializeSlab(row) } })
  } catch (err) {
    next(err)
  }
}

// ── Admin: delete slab ────────────────────────────────────────────────────────
exports.deleteSlab = async (req, res, next) => {
  try {
    const row = await IncentiveSlab.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Incentive slab not found' })

    const title = row.title
    await EmployeeIncentiveSlab.destroy({ where: { slab_id: row.id } })
    await row.destroy()

    await audit({
      actorUserId: req.userId,
      action:      'INCENTIVE_SLAB_DELETED',
      entityType:  'incentive_slab',
      entityId:    req.params.id,
      metadata:    { title },
      req,
    })

    res.json({ success: true, message: 'Incentive slab deleted' })
  } catch (err) {
    next(err)
  }
}

// ── Admin: assign slabs to an employee ────────────────────────────────────────
exports.assignSlabsToEmployee = async (req, res, next) => {
  const t = await sequelize.transaction()
  try {
    const employee = await Employee.findByPk(req.params.employeeId, { transaction: t })
    if (!employee) {
      await t.rollback()
      return res.status(404).json({ success: false, message: 'Employee not found' })
    }

    const slabIds = Array.isArray(req.body.slabIds) ? [...new Set(req.body.slabIds.filter(Boolean))] : []
    if (slabIds.length > 0) {
      const validSlabs = await IncentiveSlab.findAll({
        where: { id: slabIds },
        attributes: ['id'],
        transaction: t,
      })
      if (validSlabs.length !== slabIds.length) {
        await t.rollback()
        return res.status(400).json({ success: false, message: 'One or more selected slabs do not exist' })
      }
    }

    await EmployeeIncentiveSlab.destroy({
      where: { employee_id: employee.id },
      transaction: t,
    })

    if (slabIds.length > 0) {
      await EmployeeIncentiveSlab.bulkCreate(
        slabIds.map(slabId => ({
          employee_id:         employee.id,
          slab_id:             slabId,
          assigned_by_user_id: req.userId,
        })),
        { transaction: t }
      )
    }

    await t.commit()

    await audit({
      actorUserId: req.userId,
      action:      'EMPLOYEE_INCENTIVE_SLABS_ASSIGNED',
      entityType:  'employee',
      entityId:    employee.id,
      metadata:    { slabIds },
      req,
    })

    res.json({
      success: true,
      message: slabIds.length > 0
        ? `Assigned ${slabIds.length} incentive slab(s) to employee`
        : 'Reset employee to default company incentive slabs',
      data: { employeeId: employee.id, slabIds },
    })
  } catch (err) {
    await t.rollback()
    next(err)
  }
}

// ── Admin / Employee: monthly incentive calculation report ────────────────────
exports.getMonthlyIncentiveReport = async (req, res, next) => {
  try {
    await ensureSeededSlabs()
    const currentMonth = toISTMonth(new Date())
    const requestedMonth = /^\d{4}-\d{2}$/.test(String(req.query.month || ''))
      ? String(req.query.month)
      : currentMonth

    const isEmployeeOnly = req.user.role === 'employee' && !req.user.isHr
    const empWhere = isEmployeeOnly ? { user_id: req.userId } : {}

    const [employees, allSlabs, assignments, paidPlanRequests, payoutRows, rewardRows] = await Promise.all([
      Employee.findAll({
        where: empWhere,
        include: [{
          model:      User,
          as:         'user',
          attributes: ['id', 'first_name', 'last_name', 'email', 'phone', 'is_active'],
        }],
        order: [['created_at', 'ASC']],
      }),
      IncentiveSlab.findAll({
        order: [['min_amount_inr', 'ASC'], ['sort_order', 'ASC']],
      }),
      EmployeeIncentiveSlab.findAll(),
      ClientPlanRequest.findAll({
        where: { payment_status: 'success' },
        include: [{
          model:      Client,
          as:         'client',
          attributes: ['id', 'full_name', 'registration_id', 'originating_employee_id'],
        }],
        attributes: [
          'id', 'request_number', 'plan_name', 'deal_amount', 'payment_amount',
          'assigned_employee_id', 'payment_marked_at', 'created_at', 'client_id',
        ],
        order: [['created_at', 'DESC']],
      }),
      EmployeeIncentivePayout.findAll({ where: { month: requestedMonth } }),
      EmployeeReward.findAll({
        where: { month: requestedMonth },
        attributes: ['employee_id', 'target_slab_id', 'value_inr', 'status'],
      }),
    ])

    const serializedSlabs = allSlabs.map(serializeSlab)
    const slabById = new Map(serializedSlabs.map(s => [s.id, s]))
    const activeDefaultSlabs = serializedSlabs.filter(s => s.isActive)

    const assignedSlabIdsByEmp = new Map()
    for (const a of assignments) {
      if (!assignedSlabIdsByEmp.has(a.employee_id)) assignedSlabIdsByEmp.set(a.employee_id, [])
      assignedSlabIdsByEmp.get(a.employee_id).push(a.slab_id)
    }

    const payoutByEmp = new Map(payoutRows.map(p => [p.employee_id, p]))

    // Group rewards by employee — find the highest slab target covered by a gift reward
    const rewardsByEmp = new Map()
    for (const r of rewardRows) {
      if (!rewardsByEmp.has(r.employee_id)) rewardsByEmp.set(r.employee_id, [])
      rewardsByEmp.get(r.employee_id).push(r)
    }

    // Aggregate monthly sales (in paise) for requestedMonth and collect available months
    const monthSet = new Set([currentMonth, requestedMonth])
    const empMonthSales = new Map()

    for (const pr of paidPlanRequests) {
      const ownerEmpId = pr.assigned_employee_id || pr.client?.originating_employee_id || null
      const saleMonth = toISTMonth(pr.payment_marked_at || pr.created_at)
      if (saleMonth) monthSet.add(saleMonth)
      if (!ownerEmpId || saleMonth !== requestedMonth) continue

      const soldPaise = Number(pr.payment_amount || pr.deal_amount || 0)
      if (!empMonthSales.has(ownerEmpId)) {
        empMonthSales.set(ownerEmpId, { totalSoldPaise: 0, soldCount: 0, plans: [] })
      }
      const entry = empMonthSales.get(ownerEmpId)
      entry.totalSoldPaise += soldPaise
      entry.soldCount += 1
      if (entry.plans.length < 30) {
        entry.plans.push({
          id:            pr.id,
          requestNumber: pr.request_number,
          planName:      pr.plan_name,
          clientName:    pr.client?.full_name || 'Client',
          amountPaise:   soldPaise,
          soldAt:        pr.payment_marked_at || pr.created_at,
        })
      }
    }

    let totalBusinessPaise = 0
    let totalIncentivePaise = 0
    let qualifiedCount = 0

    const report = employees.map(emp => {
      const u = emp.user || {}
      const assignedIds = assignedSlabIdsByEmp.get(emp.id) || []
      const assignedSlabs = assignedIds
        .map(id => slabById.get(id))
        .filter(s => s && s.isActive)

      const usingCustomSlabs = assignedIds.length > 0
      const applicableSlabs = usingCustomSlabs ? assignedSlabs : activeDefaultSlabs

      const sales = empMonthSales.get(emp.id) || { totalSoldPaise: 0, soldCount: 0, plans: [] }
      const businessInr = Math.round(sales.totalSoldPaise / 100)
      const { matchedSlab, nextSlab } = matchSlabForBusiness(businessInr, applicableSlabs)

      // Slab-adjusted incentive: if a gift reward was awarded for reaching a specific slab,
      // exclude that slab's threshold amount from incentive-eligible business.
      // Only the business ABOVE that slab's min_amount counts for cash incentive.
      const empRewards = rewardsByEmp.get(emp.id) || []
      const slabCoveredByGift = empRewards
        .filter(r => r.target_slab_id)
        .map(r => slabById.get(r.target_slab_id))
        .filter(Boolean)
      // Find the highest min_amount among all gift-covered slabs
      const maxGiftCoveredMinInr = slabCoveredByGift.length > 0
        ? Math.max(...slabCoveredByGift.map(s => s.minAmountInr))
        : 0
      // Business eligible for cash incentive = only what's above the gift-covered threshold
      const incentiveEligibleInr = maxGiftCoveredMinInr > 0
        ? Math.max(0, businessInr - maxGiftCoveredMinInr)
        : businessInr
      const incentiveEligiblePaise = incentiveEligibleInr * 100

      const ratePercent = matchedSlab ? matchedSlab.ratePercent : 0
      const incentivePaise = Math.round((incentiveEligiblePaise * ratePercent) / 100)
      const payout = payoutByEmp.get(emp.id)

      totalBusinessPaise += sales.totalSoldPaise
      totalIncentivePaise += incentivePaise
      if (incentivePaise > 0) qualifiedCount += 1

      return {
        employeeId:          emp.id,
        employeeCode:        emp.employee_code,
        fullName:            `${u.first_name || ''} ${u.last_name || ''}`.trim() || emp.employee_code,
        email:               u.email || '',
        phone:               u.phone || '',
        designation:         emp.designation || 'Sales Executive',
        joiningDate:         emp.joining_date || null,
        salaryINR:           emp.monthly_salary_inr !== null && emp.monthly_salary_inr !== undefined ? Number(emp.monthly_salary_inr) : null,
        isActive:            Boolean(u.is_active),
        usingCustomSlabs,
        assignedSlabIds:     assignedIds,
        applicableSlabs,
        monthlyBusinessPaise: sales.totalSoldPaise,
        monthlyBusinessInr:   businessInr,
        incentiveEligibleInr,
        maxGiftCoveredMinInr,
        giftCoveredSlabs:    slabCoveredByGift,
        soldPlansCount:      sales.soldCount,
        soldPlans:           sales.plans,
        matchedSlab,
        nextSlab,
        ratePercent,
        incentivePaise,
        incentiveInr:        Math.round(incentivePaise / 100),
        payoutStatus:        payout?.status || 'pending',
        paymentReference:    payout?.payment_reference || '',
        payoutNotes:         payout?.notes || '',
        paidAt:              payout?.paid_at || null,
      }
    })

    // Sort highest earners first
    report.sort((a, b) => b.incentivePaise - a.incentivePaise || b.monthlyBusinessPaise - a.monthlyBusinessPaise)

    const availableMonths = [...monthSet].sort((a, b) => b.localeCompare(a))

    res.json({
      success: true,
      data: {
        month:           requestedMonth,
        availableMonths,
        slabs:           serializedSlabs,
        report,
        summary: {
          totalBusinessPaise,
          totalIncentivePaise,
          qualifiedCount,
          totalEmployees: report.length,
          activeSlabsCount: activeDefaultSlabs.length,
        },
      },
    })
  } catch (err) {
    next(err)
  }
}

// ── Admin: update monthly payout status for an employee ───────────────────────
exports.updatePayoutStatus = async (req, res, next) => {
  try {
    const { employeeId, month, status, paidAmountPaise, paymentReference, notes } = req.body
    if (!employeeId || !/^\d{4}-\d{2}$/.test(String(month || ''))) {
      return res.status(400).json({ success: false, message: 'Valid employeeId and month (YYYY-MM) are required' })
    }
    if (!['pending', 'approved', 'paid'].includes(status)) {
      return res.status(400).json({ success: false, message: 'Status must be pending, approved, or paid' })
    }

    const employee = await Employee.findByPk(employeeId)
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' })

    const [row, created] = await EmployeeIncentivePayout.findOrCreate({
      where: { employee_id: employeeId, month },
      defaults: {
        employee_id:        employeeId,
        month,
        status,
        paid_amount_paise:  paidAmountPaise !== undefined ? Number(paidAmountPaise) : null,
        payment_reference:  paymentReference || null,
        notes:              notes || null,
        paid_at:            status === 'paid' ? new Date() : null,
        updated_by_user_id: req.userId,
      },
    })

    if (!created) {
      await row.update({
        status,
        paid_amount_paise:  paidAmountPaise !== undefined ? Number(paidAmountPaise) : row.paid_amount_paise,
        payment_reference:  paymentReference !== undefined ? paymentReference : row.payment_reference,
        notes:              notes !== undefined ? notes : row.notes,
        paid_at:            status === 'paid' ? (row.paid_at || new Date()) : null,
        updated_by_user_id: req.userId,
      })
    }

    await audit({
      actorUserId: req.userId,
      action:      'EMPLOYEE_INCENTIVE_PAYOUT_UPDATED',
      entityType:  'employee_incentive_payout',
      entityId:    row.id,
      metadata:    { employeeId, month, status, paymentReference },
      req,
    })

    res.json({ success: true, data: { payout: row } })
  } catch (err) {
    next(err)
  }
}

// ── Gifts, Prizes & Special Bonuses ───────────────────────────────────────────
function serializeReward(r) {
  const emp = r.employee || {}
  const u = emp.user || {}
  return {
    id:             r.id,
    employeeId:     r.employee_id,
    employeeCode:   emp.employee_code || '',
    employeeName:   `${u.first_name || ''} ${u.last_name || ''}`.trim() || emp.employee_code || '',
    title:          r.title,
    rewardType:     r.reward_type,
    valueInr:       Number(r.value_inr || 0),
    month:          r.month,
    reason:         r.reason || '',
    status:         r.status,
    targetSlabId:   r.target_slab_id || null,
    deliveredAt:    r.delivered_at || null,
    createdAt:      r.created_at,
  }
}

exports.listRewards = async (req, res, next) => {
  try {
    const where = {}
    if (/^\d{4}-\d{2}$/.test(String(req.query.month || ''))) {
      where.month = String(req.query.month)
    }

    if (req.user.role === 'employee' && !req.user.isHr) {
      const emp = await Employee.findOne({ where: { user_id: req.userId }, attributes: ['id'] })
      if (!emp) return res.json({ success: true, data: { rewards: [] } })
      where.employee_id = emp.id
    }

    const rows = await EmployeeReward.findAll({
      where,
      include: [{
        model: Employee,
        as: 'employee',
        attributes: ['id', 'employee_code'],
        include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
      }],
      order: [['created_at', 'DESC']],
    })

    res.json({ success: true, data: { rewards: rows.map(serializeReward) } })
  } catch (err) {
    next(err)
  }
}

exports.createReward = async (req, res, next) => {
  try {
    const { employeeId, title, rewardType, valueInr, month, reason, status } = req.body
    if (!employeeId || !title || !String(title).trim()) {
      return res.status(400).json({ success: false, message: 'Employee and reward title are required' })
    }
    const employee = await Employee.findByPk(employeeId, {
      include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
    })
    if (!employee) return res.status(404).json({ success: false, message: 'Employee not found' })

    const rewardMonth = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : toISTMonth(new Date())
    const rType = ['gift', 'prize', 'bonus'].includes(rewardType) ? rewardType : 'gift'
    const rStatus = ['pending', 'approved', 'delivered'].includes(status) ? status : 'approved'

    const row = await EmployeeReward.create({
      employee_id:        employee.id,
      title:              String(title).trim(),
      reward_type:        rType,
      value_inr:          Math.max(0, Math.round(Number(valueInr || 0))),
      month:              rewardMonth,
      reason:             reason ? String(reason).trim() : null,
      status:             rStatus,
      delivered_at:       rStatus === 'delivered' ? new Date() : null,
      awarded_by_user_id: req.userId,
      target_slab_id:     req.body.targetSlabId || null,
    })

    await audit({
      actorUserId: req.userId,
      action:      'EMPLOYEE_REWARD_CREATED',
      entityType:  'employee_reward',
      entityId:    row.id,
      metadata:    { employeeId: employee.id, title: row.title, rewardType: rType, valueInr: row.value_inr },
      req,
    })

    row.employee = employee
    res.status(201).json({ success: true, data: { reward: serializeReward(row) } })
  } catch (err) {
    next(err)
  }
}

exports.updateReward = async (req, res, next) => {
  try {
    const row = await EmployeeReward.findByPk(req.params.id, {
      include: [{
        model: Employee,
        as: 'employee',
        attributes: ['id', 'employee_code'],
        include: [{ model: User, as: 'user', attributes: ['first_name', 'last_name'] }],
      }],
    })
    if (!row) return res.status(404).json({ success: false, message: 'Reward not found' })

    const { title, rewardType, valueInr, month, reason, status } = req.body
    const nextStatus = status && ['pending', 'approved', 'delivered'].includes(status) ? status : row.status

    await row.update({
      title:          title !== undefined ? String(title).trim() : row.title,
      reward_type:    rewardType && ['gift', 'prize', 'bonus'].includes(rewardType) ? rewardType : row.reward_type,
      value_inr:      valueInr !== undefined ? Math.max(0, Math.round(Number(valueInr || 0))) : row.value_inr,
      month:          month && /^\d{4}-\d{2}$/.test(String(month)) ? String(month) : row.month,
      reason:         reason !== undefined ? (reason ? String(reason).trim() : null) : row.reason,
      status:         nextStatus,
      delivered_at:   nextStatus === 'delivered' ? (row.delivered_at || new Date()) : null,
      target_slab_id: req.body.targetSlabId !== undefined ? (req.body.targetSlabId || null) : row.target_slab_id,
    })

    res.json({ success: true, data: { reward: serializeReward(row) } })
  } catch (err) {
    next(err)
  }
}

exports.deleteReward = async (req, res, next) => {
  try {
    const row = await EmployeeReward.findByPk(req.params.id)
    if (!row) return res.status(404).json({ success: false, message: 'Reward not found' })
    await row.destroy()
    res.json({ success: true, message: 'Reward deleted' })
  } catch (err) {
    next(err)
  }
}

import React, { useEffect, useMemo, useState } from 'react'
import {
  Award, Plus, RefreshCw, Search, Edit3, Trash2, CheckCircle2,
  AlertCircle, Users, Percent, TrendingUp, Sliders, X, IndianRupee, Gift, Calculator,
} from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

function fmtINR(inr) {
  return `₹${Number(inr || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function fmtPaise(paise) {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function fmtMonthLabel(ym) {
  if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '—'
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1, 1))
  return `${d.toLocaleString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })} (${ym})`
}

const EMPTY_SLAB_FORM = {
  title: '',
  minAmountInr: '',
  maxAmountInr: '',
  ratePercent: '',
  description: '',
  sortOrder: '0',
  isActive: true,
  showOnCareer: true,
}

export default function IncentivesPage() {
  const { token, user } = useTrading()
  const isAdmin = ['admin', 'super_admin'].includes(user?.role)
  const isHR = ['hr', 'admin', 'super_admin'].includes(user?.role) || Boolean(user?.isHr)

  const [tab, setTab] = useState('report') // 'report' | 'rewards' | 'calculator' | 'slabs' | 'assign'
  const [month, setMonth] = useState('')
  const [availableMonths, setAvailableMonths] = useState([])
  const [report, setReport] = useState([])
  const [slabs, setSlabs] = useState([])
  const [rewards, setRewards] = useState([])
  const [employeesList, setEmployeesList] = useState([])
  const [summary, setSummary] = useState({
    totalBusinessPaise: 0,
    totalIncentivePaise: 0,
    qualifiedCount: 0,
    totalEmployees: 0,
    activeSlabsCount: 0,
  })
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [feedback, setFeedback] = useState({ type: '', text: '' })

  // Reward / Gift modal state
  const [rewardModal, setRewardModal] = useState({
    open: false,
    editing: null,
    employeeId: '',
    title: '',
    rewardType: 'gift',
    valueInr: '',
    month: '',
    reason: '',
    status: 'approved',
    targetSlabId: '',
  })
  const [savingReward, setSavingReward] = useState(false)

  // Salary & Incentive Calculator state
  const [calc, setCalc] = useState({
    employeeId: '',
    baseSalaryInr: '15000',
    salesInr: '600000',
    bonusInr: '0',
    deductionsInr: '0',
  })

  // Slab modal state
  const [slabModal, setSlabModal] = useState({ open: false, editing: null })
  const [slabForm, setSlabForm] = useState(EMPTY_SLAB_FORM)
  const [savingSlab, setSavingSlab] = useState(false)

  // Assign modal state
  const [assignModal, setAssignModal] = useState({ open: false, employee: null, selectedSlabIds: [] })
  const [savingAssign, setSavingAssign] = useState(false)

  // Payout modal state
  const [payoutModal, setPayoutModal] = useState({ open: false, row: null, status: 'paid', paymentReference: '', notes: '' })
  const [savingPayout, setSavingPayout] = useState(false)

  const loadData = async (targetMonth = month) => {
    setLoading(true)
    try {
      const [res, rewardsRes, empRes] = await Promise.all([
        api.admin.incentives.report(token, targetMonth),
        api.admin.incentives.listRewards(token, targetMonth).catch(() => ({ data: { rewards: [] } })),
        isHR ? api.admin.employees.list(token, 'pageSize=100').catch(() => ({ data: { employees: [] } })) : Promise.resolve({ data: { employees: [] } }),
      ])
      const d = res.data || {}
      setMonth(d.month || targetMonth)
      setAvailableMonths(d.availableMonths || [])
      setReport(d.report || [])
      setSlabs(d.slabs || [])
      setRewards(rewardsRes.data?.rewards || [])
      setEmployeesList(empRes.data?.employees || [])
      setSummary(d.summary || {
        totalBusinessPaise: 0,
        totalIncentivePaise: 0,
        qualifiedCount: 0,
        totalEmployees: 0,
        activeSlabsCount: 0,
      })
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to load incentive data' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) loadData('')
  }, [token])

  const filteredReport = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return report
    return report.filter(r =>
      [r.fullName, r.employeeCode, r.email, r.designation, r.matchedSlab?.title]
        .some(v => String(v || '').toLowerCase().includes(q))
    )
  }, [report, search])

  const openCreateSlab = () => {
    setSlabForm({ ...EMPTY_SLAB_FORM, sortOrder: String(slabs.length + 1) })
    setSlabModal({ open: true, editing: null })
  }

  const openEditSlab = (s) => {
    setSlabForm({
      title: s.title || '',
      minAmountInr: String(s.minAmountInr ?? ''),
      maxAmountInr: s.maxAmountInr !== null && s.maxAmountInr !== undefined ? String(s.maxAmountInr) : '',
      ratePercent: String(s.ratePercent ?? ''),
      description: s.description || '',
      sortOrder: String(s.sortOrder ?? 0),
      isActive: Boolean(s.isActive),
      showOnCareer: Boolean(s.showOnCareer),
    })
    setSlabModal({ open: true, editing: s })
  }

  const handleSaveSlab = async (e) => {
    e.preventDefault()
    setSavingSlab(true)
    setFeedback({ type: '', text: '' })
    try {
      const payload = {
        title: slabForm.title.trim(),
        minAmountInr: Number(slabForm.minAmountInr),
        maxAmountInr: slabForm.maxAmountInr === '' ? null : Number(slabForm.maxAmountInr),
        ratePercent: Number(slabForm.ratePercent),
        description: slabForm.description.trim(),
        sortOrder: Number(slabForm.sortOrder || 0),
        isActive: slabForm.isActive,
        showOnCareer: slabForm.showOnCareer,
      }
      if (slabModal.editing) {
        await api.admin.incentives.updateSlab(slabModal.editing.id, payload, token)
        setFeedback({ type: 'success', text: 'Incentive slab updated successfully.' })
      } else {
        await api.admin.incentives.createSlab(payload, token)
        setFeedback({ type: 'success', text: 'New incentive slab added successfully.' })
      }
      setSlabModal({ open: false, editing: null })
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not save incentive slab' })
    } finally {
      setSavingSlab(false)
    }
  }

  const handleDeleteSlab = async (s) => {
    if (!window.confirm(`Delete slab "${s.title}" (${s.ratePercent}%)?`)) return
    setFeedback({ type: '', text: '' })
    try {
      await api.admin.incentives.deleteSlab(s.id, token)
      setFeedback({ type: 'success', text: `Deleted slab "${s.title}".` })
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not delete slab' })
    }
  }

  const handleToggleSlabActive = async (s) => {
    try {
      await api.admin.incentives.updateSlab(s.id, { isActive: !s.isActive }, token)
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not update slab status' })
    }
  }

  const openAssignModal = (empRow) => {
    setAssignModal({
      open: true,
      employee: empRow,
      selectedSlabIds: [...(empRow.assignedSlabIds || [])],
    })
  }

  const toggleAssignedSlab = (slabId) => {
    setAssignModal(prev => {
      const exists = prev.selectedSlabIds.includes(slabId)
      return {
        ...prev,
        selectedSlabIds: exists
          ? prev.selectedSlabIds.filter(id => id !== slabId)
          : [...prev.selectedSlabIds, slabId],
      }
    })
  }

  const handleSaveAssignment = async (useDefault = false) => {
    if (!assignModal.employee) return
    setSavingAssign(true)
    setFeedback({ type: '', text: '' })
    try {
      const slabIds = useDefault ? [] : assignModal.selectedSlabIds
      const res = await api.admin.incentives.assignEmployee(assignModal.employee.employeeId, slabIds, token)
      setFeedback({ type: 'success', text: res.message || 'Employee incentive slabs updated.' })
      setAssignModal({ open: false, employee: null, selectedSlabIds: [] })
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Failed to assign slabs' })
    } finally {
      setSavingAssign(false)
    }
  }

  const openPayoutModal = (row) => {
    setPayoutModal({
      open: true,
      row,
      status: row.payoutStatus || 'pending',
      paymentReference: row.paymentReference || '',
      notes: row.payoutNotes || '',
    })
  }

  const handleSavePayout = async (e) => {
    e.preventDefault()
    if (!payoutModal.row) return
    setSavingPayout(true)
    setFeedback({ type: '', text: '' })
    try {
      await api.admin.incentives.updatePayout({
        employeeId: payoutModal.row.employeeId,
        month,
        status: payoutModal.status,
        paidAmountPaise: payoutModal.row.incentivePaise,
        paymentReference: payoutModal.paymentReference.trim(),
        notes: payoutModal.notes.trim(),
      }, token)
      setFeedback({ type: 'success', text: `Updated payout status for ${payoutModal.row.fullName}.` })
      setPayoutModal({ open: false, row: null, status: 'paid', paymentReference: '', notes: '' })
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not update payout status' })
    } finally {
      setSavingPayout(false)
    }
  }

  const openCreateReward = () => {
    setRewardModal({
      open: true,
      editing: null,
      employeeId: report[0]?.employeeId || '',
      title: '',
      rewardType: 'gift',
      valueInr: '',
      month: month || '',
      reason: '',
      status: 'approved',
      targetSlabId: '',
    })
  }

  const handleSaveReward = async (e) => {
    e.preventDefault()
    setSavingReward(true)
    setFeedback({ type: '', text: '' })
    try {
      const payload = {
        employeeId: rewardModal.employeeId,
        title: rewardModal.title.trim(),
        rewardType: rewardModal.rewardType,
        valueInr: Number(rewardModal.valueInr || 0),
        month: rewardModal.month || month,
        reason: rewardModal.reason.trim(),
        status: rewardModal.status,
        targetSlabId: rewardModal.targetSlabId || null,
      }
      if (rewardModal.editing) {
        await api.admin.incentives.updateReward(rewardModal.editing.id, payload, token)
        setFeedback({ type: 'success', text: 'Gift / Prize updated successfully.' })
      } else {
        await api.admin.incentives.createReward(payload, token)
        setFeedback({ type: 'success', text: 'Gift / Prize awarded successfully.' })
      }
      setRewardModal(m => ({ ...m, open: false, editing: null }))
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not save reward' })
    } finally {
      setSavingReward(false)
    }
  }

  const handleUpdateRewardStatus = async (r, nextStatus) => {
    try {
      await api.admin.incentives.updateReward(r.id, { status: nextStatus }, token)
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not update reward status' })
    }
  }

  const handleDeleteReward = async (r) => {
    if (!window.confirm(`Delete "${r.title}" for ${r.employeeName}?`)) return
    try {
      await api.admin.incentives.deleteReward(r.id, token)
      setFeedback({ type: 'success', text: 'Gift / Prize removed.' })
      await loadData(month)
    } catch (err) {
      setFeedback({ type: 'error', text: err.message || 'Could not delete reward' })
    }
  }

  const handleSelectCalcEmployee = (empId) => {
    if (!empId) {
      setCalc(c => ({ ...c, employeeId: '' }))
      return
    }
    const repRow = report.find(r => r.employeeId === empId)
    const empRow = employeesList.find(e => e.id === empId)
    const empRewardsInr = rewards
      .filter(r => r.employeeId === empId)
      .reduce((sum, r) => sum + Number(r.valueInr || 0), 0)
    setCalc({
      employeeId: empId,
      baseSalaryInr: String(empRow?.salaryINR ?? repRow?.salaryINR ?? 15000),
      salesInr: String(repRow?.monthlyBusinessInr ?? 0),
      bonusInr: String(empRewardsInr),
      deductionsInr: '0',
    })
  }

  const calcResult = useMemo(() => {
    const base = Math.max(0, Number(calc.baseSalaryInr || 0))
    const sales = Math.max(0, Number(calc.salesInr || 0))
    const bonus = Math.max(0, Number(calc.bonusInr || 0))
    const deductions = Math.max(0, Number(calc.deductionsInr || 0))

    const repRow = calc.employeeId ? report.find(r => r.employeeId === calc.employeeId) : null

    // ── Prorated salary based on joining date ──────────────────────────────
    // If the selected month is the employee's joining month, prorate base salary
    // proportionally to the remaining days in that month from joining date.
    let proratedBase = base
    let proratedDays = null
    let totalDays = null
    const joiningDate = repRow?.joiningDate
      || (calc.employeeId ? employeesList.find(e => e.id === calc.employeeId)?.joiningDate : null)
    if (joiningDate && month) {
      const [jYear, jMonth, jDay] = joiningDate.split('-').map(Number)
      const [mYear, mMon] = month.split('-').map(Number)
      if (jYear === mYear && jMonth === mMon) {
        // Joining month — prorate from joining day
        totalDays = new Date(mYear, mMon, 0).getDate() // days in that month
        proratedDays = totalDays - jDay + 1           // days worked incl. joining day
        proratedBase = Math.round((base * proratedDays) / totalDays)
      }
    }

    // ── Gift-adjusted incentive ────────────────────────────────────────────
    // If a gift reward was awarded for reaching a specific slab target,
    // only the business ABOVE that slab's minAmountInr counts for cash incentive.
    const giftCoveredMinInr = repRow?.maxGiftCoveredMinInr ?? 0
    const incentiveEligibleSales = giftCoveredMinInr > 0
      ? Math.max(0, sales - giftCoveredMinInr)
      : sales

    const applicable = repRow?.applicableSlabs?.length
      ? repRow.applicableSlabs
      : slabs.filter(s => s.isActive)

    const sorted = [...applicable].sort((a, b) => a.minAmountInr - b.minAmountInr || a.ratePercent - b.ratePercent)
    let matched = sales > 0
      ? (sorted.find(s => sales >= s.minAmountInr && (s.maxAmountInr === null || sales <= s.maxAmountInr)) || null)
      : null
    if (!matched && sales > 0 && sorted.length > 0) {
      const highest = sorted[sorted.length - 1]
      if (highest.maxAmountInr !== null && sales > highest.maxAmountInr) matched = highest
    }
    const rate = matched ? Number(matched.ratePercent || 0) : 0
    const incentiveInr = Math.round((incentiveEligibleSales * rate) / 100)
    const grossInr = proratedBase + incentiveInr + bonus
    const netInr = Math.max(0, grossInr - deductions)
    return {
      base, proratedBase, proratedDays, totalDays,
      sales, incentiveEligibleSales, giftCoveredMinInr,
      bonus, deductions, matched, rate, incentiveInr, grossInr, netInr,
    }
  }, [calc, report, slabs, month, employeesList])

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-[#e2e8f0]">
        <div>
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-[#b45309]" />
            <h1 className="text-xl font-black text-[#0b1e3f]">Monthly Incentive System</h1>
          </div>
          <p className="text-xs text-[#64748b] mt-1">
            Monthly target slabs, employee slab assignments, and monthly incentive earnings calculation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={month}
            onChange={e => { setMonth(e.target.value); loadData(e.target.value) }}
            className="px-3 py-2 bg-white border border-[#cbd5e1] rounded-xl text-xs font-bold text-[#0f172a] focus:outline-none focus:border-[#1d4ed8]"
          >
            {availableMonths.map(m => (
              <option key={m} value={m}>{fmtMonthLabel(m)}</option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => loadData(month)}
            className="px-3 py-2 bg-white border border-[#cbd5e1] rounded-xl hover:bg-[#f8fafc] cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`h-4 w-4 text-[#64748b] ${loading ? 'animate-spin' : ''}`} />
          </button>

          {isAdmin && (
            <Button size="md" onClick={openCreateSlab}>
              <Plus className="h-4 w-4" /> Add Incentive Slab
            </Button>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback.text && (
        <div className={`px-4 py-3 rounded-xl text-xs font-semibold border flex items-center justify-between gap-2 ${
          feedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
            : 'bg-red-50 border-red-200 text-red-700'
        }`}>
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
          <button type="button" onClick={() => setFeedback({ type: '', text: '' })} className="p-1 hover:opacity-70 cursor-pointer">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">Monthly Business</p>
            <TrendingUp className="h-4 w-4 text-[#1d4ed8]" />
          </div>
          <p className="text-xl font-black text-[#0b1e3f] mt-1.5">{fmtPaise(summary.totalBusinessPaise)}</p>
          <p className="text-[11px] text-[#64748b] mt-0.5">{fmtMonthLabel(month)}</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">Total Incentive Earned</p>
            <IndianRupee className="h-4 w-4 text-[#059669]" />
          </div>
          <p className="text-xl font-black text-[#059669] mt-1.5">{fmtPaise(summary.totalIncentivePaise)}</p>
          <p className="text-[11px] text-[#64748b] mt-0.5">Calculated on verified sales</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">Qualified Employees</p>
            <Users className="h-4 w-4 text-[#b45309]" />
          </div>
          <p className="text-xl font-black text-[#0b1e3f] mt-1.5">
            {summary.qualifiedCount} <span className="text-sm font-bold text-[#64748b]">/ {summary.totalEmployees}</span>
          </p>
          <p className="text-[11px] text-[#64748b] mt-0.5">Achieved target slab</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">Active Slabs</p>
            <Percent className="h-4 w-4 text-[#1d4ed8]" />
          </div>
          <p className="text-xl font-black text-[#0b1e3f] mt-1.5">{summary.activeSlabsCount}</p>
          <p className="text-[11px] text-[#64748b] mt-0.5">Monthly target tiers</p>
        </div>
      </div>

      {/* Navigation Tabs */}
      {isHR && (
        <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-[#e2e8f0]">
          {[
            { id: 'report',     label: 'Employee Incentive Earnings',  icon: IndianRupee, show: true },
            { id: 'rewards',    label: 'Gifts & Prizes',               icon: Gift,        show: true },
            { id: 'calculator', label: 'Salary & Incentive Calculator', icon: Calculator,  show: true },
            { id: 'slabs',      label: 'Manage Incentive Slabs',       icon: Sliders,     show: isAdmin },
            { id: 'assign',     label: 'Assign Slabs to Employees',    icon: Users,       show: isAdmin },
          ].filter(t => t.show).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                tab === id
                  ? 'bg-[#0b1e3f] text-white shadow-xs'
                  : 'text-[#475569] hover:bg-[#f8fafc] hover:text-[#0b1e3f]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}

      {/* TAB 1: EMPLOYEE INCENTIVE EARNINGS REPORT */}
      {tab === 'report' && (
        <div className="space-y-4">
          {isHR && (
            <div className="flex items-center gap-2 bg-white p-3.5 rounded-2xl border border-[#e2e8f0]">
              <Search className="h-4 w-4 text-[#64748b] shrink-0" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search employee by name, code, designation, or slab…"
                className="flex-1 text-xs text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none"
              />
            </div>
          )}

          <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
            {loading ? (
              <div className="py-12 flex justify-center">
                <RefreshCw className="h-5 w-5 animate-spin text-[#64748b]" />
              </div>
            ) : filteredReport.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#64748b]">No employees found for this month.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                      <th className="py-3 px-4">Employee</th>
                      <th className="py-3 px-4">Monthly Business</th>
                      <th className="py-3 px-4">Achieved Slab &amp; Rate</th>
                      <th className="py-3 px-4">Earned Incentive</th>
                      <th className="py-3 px-4">Payout Status</th>
                      {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f5f9] text-xs">
                    {filteredReport.map(row => (
                      <tr key={row.employeeId} className="hover:bg-[#f8fafc]">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[#0f172a]">{row.fullName}</span>
                            <span className="font-mono text-[10px] font-bold text-[#059669] bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                              {row.employeeCode}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#64748b] mt-0.5">{row.designation}</p>
                          <p className="text-[10px] text-[#94a3b8] mt-0.5">
                            {row.usingCustomSlabs
                              ? `Custom Slabs (${row.applicableSlabs.length})`
                              : 'Default Slabs'}
                          </p>
                        </td>

                        <td className="py-3.5 px-4">
                          <p className="font-extrabold text-[#0b1e3f]">{fmtPaise(row.monthlyBusinessPaise)}</p>
                          <p className="text-[11px] text-[#64748b]">{row.soldPlansCount} plan(s) sold</p>
                        </td>

                        <td className="py-3.5 px-4">
                          {row.matchedSlab ? (
                            <div>
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-[#1d4ed8] border border-blue-200">
                                {row.matchedSlab.title} · {row.ratePercent}%
                              </span>
                              {row.nextSlab && (
                                <p className="text-[10px] text-[#64748b] mt-1">
                                  {fmtINR(Math.max(0, row.nextSlab.minAmountInr - row.monthlyBusinessInr))} more for {row.nextSlab.ratePercent}%
                                </p>
                              )}
                            </div>
                          ) : (
                            <div>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#64748b] border border-slate-200">
                                Below Target (0%)
                              </span>
                              {row.nextSlab && (
                                <p className="text-[10px] text-[#64748b] mt-1">
                                  {fmtINR(Math.max(0, row.nextSlab.minAmountInr - row.monthlyBusinessInr))} to reach {row.nextSlab.ratePercent}%
                                </p>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          <p className={`text-sm font-black ${row.incentivePaise > 0 ? 'text-[#059669]' : 'text-[#94a3b8]'}`}>
                            {fmtPaise(row.incentivePaise)}
                          </p>
                        </td>

                        <td className="py-3.5 px-4">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            row.payoutStatus === 'paid'
                              ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                              : row.payoutStatus === 'approved'
                              ? 'bg-blue-50 text-[#1d4ed8] border-blue-200'
                              : 'bg-amber-50 text-[#b45309] border-amber-200'
                          }`}>
                            {row.payoutStatus}
                          </span>
                          {row.paymentReference && (
                            <p className="text-[10px] text-[#64748b] font-mono mt-0.5">Ref: {row.paymentReference}</p>
                          )}
                        </td>

                        {isAdmin && (
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openAssignModal(row)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-slate-50 hover:bg-slate-100 text-[#0b1e3f] border border-[#cbd5e1] cursor-pointer"
                              >
                                Assign Slabs
                              </button>
                              <button
                                type="button"
                                onClick={() => openPayoutModal(row)}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-[#059669] border border-emerald-200 cursor-pointer"
                              >
                                Payout
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GIFTS & PRIZES */}
      {isHR && tab === 'rewards' && (
        <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e2e8f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-[#0b1e3f]">Top Performer Gifts, Prizes &amp; Special Bonuses</h2>
              <p className="text-xs text-[#64748b]">Special gifts, prizes, or cash bonuses awarded by Admin to high-performing employees.</p>
            </div>
            {isAdmin && (
              <Button size="sm" onClick={openCreateReward}>
                <Plus className="h-3.5 w-3.5" /> Award Gift / Prize
              </Button>
            )}
          </div>

          {rewards.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748b]">No gifts or prizes awarded for this month yet.</div>
          ) : (
            <div className="divide-y divide-[#f1f5f9]">
              {rewards.map(r => (
                <div key={r.id} className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f8fafc]">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-[#0b1e3f]">{r.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-[#b45309] border border-amber-200">
                        {r.rewardType}
                      </span>
                      {r.valueInr > 0 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-emerald-50 text-[#059669] border border-emerald-200">
                          Value: {fmtINR(r.valueInr)}
                        </span>
                      )}
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                        r.status === 'delivered'
                          ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                          : r.status === 'approved'
                          ? 'bg-blue-50 text-[#1d4ed8] border-blue-200'
                          : 'bg-slate-100 text-[#64748b] border-slate-200'
                      }`}>
                        {r.status}
                      </span>
                    </div>
                    <p className="text-xs font-semibold text-[#334155]">
                      Awarded to: <strong>{r.employeeName}</strong> ({r.employeeCode}) · Month: {r.month}
                    </p>
                    {r.reason && <p className="text-[11px] text-[#64748b]">{r.reason}</p>}
                  </div>

                  {isAdmin && (
                    <div className="flex items-center gap-2 shrink-0">
                      {r.status !== 'delivered' && (
                        <button
                          type="button"
                          onClick={() => handleUpdateRewardStatus(r, 'delivered')}
                          className="px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-[#059669] border border-emerald-200 cursor-pointer"
                        >
                          Mark Delivered
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteReward(r)}
                        className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                        title="Delete Reward"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: SALARY & INCENTIVE CALCULATOR (HR & ADMIN) */}
      {isHR && tab === 'calculator' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-white border border-[#e2e8f0] rounded-2xl p-5 space-y-4">
            <div className="border-b border-[#f1f5f9] pb-3">
              <h2 className="text-sm font-black text-[#0b1e3f] flex items-center gap-2">
                <Calculator className="h-4 w-4 text-[#1d4ed8]" /> HR Salary &amp; Incentive Calculator
              </h2>
              <p className="text-xs text-[#64748b] mt-0.5">
                Select an employee to auto-fill their fixed salary &amp; monthly sales, or test custom figures.
              </p>
            </div>

            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#475569] mb-1">Load Employee (Optional)</label>
                <select
                  value={calc.employeeId}
                  onChange={e => handleSelectCalcEmployee(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#cbd5e1] bg-white font-semibold text-[#0f172a]"
                >
                  <option value="">— Custom Calculation —</option>
                  {report.map(r => (
                    <option key={r.employeeId} value={r.employeeId}>
                      {r.fullName} ({r.employeeCode}) — Sales: {fmtINR(r.monthlyBusinessInr)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Fixed Monthly Salary (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={calc.baseSalaryInr}
                    onChange={e => setCalc(c => ({ ...c, baseSalaryInr: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Monthly Verified Sales (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={calc.salesInr}
                    onChange={e => setCalc(c => ({ ...c, salesInr: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Gift / Special Bonus (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={calc.bonusInr}
                    onChange={e => setCalc(c => ({ ...c, bonusInr: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Deductions / Advance (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={calc.deductionsInr}
                    onChange={e => setCalc(c => ({ ...c, deductionsInr: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#cbd5e1] text-[#0f172a] font-bold"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-[#e2e8f0] rounded-2xl p-5 flex flex-col justify-between space-y-4">
            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#64748b]">Payroll Breakdown</h3>
              <div className="rounded-xl bg-blue-50/70 border border-blue-200 p-3.5 text-xs">
                <p className="text-[#475569] font-semibold">Applicable Slab</p>
                <p className="text-sm font-black text-[#1d4ed8] mt-0.5">
                  {calcResult.matched ? `${calcResult.matched.title} (${calcResult.rate}%)` : 'Below Minimum Slab (0%)'}
                </p>
                {calcResult.giftCoveredMinInr > 0 && (
                  <p className="text-[10px] text-amber-700 mt-1.5 font-semibold">
                    🎁 Gift awarded for reaching {fmtINR(calcResult.giftCoveredMinInr)} target — only {fmtINR(calcResult.incentiveEligibleSales)} above threshold counts for cash incentive.
                  </p>
                )}
              </div>

              <div className="divide-y divide-[#f1f5f9] text-xs">
                <div className="py-2.5 flex justify-between items-start">
                  <div>
                    <span className="text-[#64748b] font-medium">Fixed Base Salary</span>
                    {calcResult.proratedDays !== null && (
                      <p className="text-[10px] text-amber-600 font-semibold mt-0.5">
                        Prorated: {calcResult.proratedDays}/{calcResult.totalDays} days (joining month)
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    {calcResult.proratedDays !== null && calcResult.proratedBase !== calcResult.base && (
                      <p className="text-[10px] text-[#94a3b8] line-through">{fmtINR(calcResult.base)}</p>
                    )}
                    <span className="font-bold text-[#0f172a]">{fmtINR(calcResult.proratedBase)}</span>
                  </div>
                </div>
                <div className="py-2.5 flex justify-between items-start">
                  <div>
                    <span className="text-[#64748b] font-medium">Monthly Incentive ({calcResult.rate}%)</span>
                    {calcResult.giftCoveredMinInr > 0 && (
                      <p className="text-[10px] text-amber-600 font-semibold mt-0.5">
                        On {fmtINR(calcResult.incentiveEligibleSales)} (above gift threshold)
                      </p>
                    )}
                  </div>
                  <span className="font-bold text-[#059669]">+ {fmtINR(calcResult.incentiveInr)}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-[#64748b] font-medium">Gift / Special Bonus</span>
                  <span className="font-bold text-[#b45309]">+ {fmtINR(calcResult.bonus)}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-[#64748b] font-medium">Gross Monthly Pay</span>
                  <span className="font-extrabold text-[#0b1e3f]">{fmtINR(calcResult.grossInr)}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-[#64748b] font-medium">Deductions / Advance</span>
                  <span className="font-bold text-red-600">- {fmtINR(calcResult.deductions)}</span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl bg-[#0b1e3f] text-white p-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">Net Payable Salary</p>
                <p className="text-xs text-white/75 mt-0.5">Salary + Incentive + Bonus − Deductions</p>
              </div>
              <p className="text-2xl font-black text-emerald-400">{fmtINR(calcResult.netInr)}</p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: MANAGE INCENTIVE SLABS */}
      {isAdmin && tab === 'slabs' && (
        <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-black text-[#0b1e3f]">Configured Incentive Slabs</h2>
              <p className="text-xs text-[#64748b]">Slabs marked "Show on Career Page" are displayed publicly on /career.</p>
            </div>
            <Button size="sm" onClick={openCreateSlab}>
              <Plus className="h-3.5 w-3.5" /> Add Slab
            </Button>
          </div>

          {slabs.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748b]">No incentive slabs configured yet.</div>
          ) : (
            <div className="divide-y divide-[#f1f5f9]">
              {slabs.map(s => (
                <div key={s.id} className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f8fafc]">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-[#0b1e3f]">{s.title}</span>
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-emerald-50 text-[#059669] border border-emerald-200">
                        {s.ratePercent}% Incentive
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        s.isActive
                          ? 'bg-blue-50 text-[#1d4ed8] border-blue-200'
                          : 'bg-slate-100 text-[#64748b] border-slate-200'
                      }`}>
                        {s.isActive ? 'Active' : 'Inactive'}
                      </span>
                      {s.showOnCareer && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-[#b45309] border border-amber-200">
                          Visible on Career Page
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold text-[#475569]">
                      Target Range: {fmtINR(s.minAmountInr)} – {s.maxAmountInr ? fmtINR(s.maxAmountInr) : 'No Upper Cap'}
                    </p>
                    {s.description && <p className="text-[11px] text-[#64748b]">{s.description}</p>}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleSlabActive(s)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold border border-[#cbd5e1] bg-white hover:bg-[#f8fafc] text-[#475569] cursor-pointer"
                    >
                      {s.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditSlab(s)}
                      className="p-2 rounded-lg border border-blue-200 bg-blue-50 text-[#1d4ed8] hover:bg-blue-100 cursor-pointer"
                      title="Edit Slab"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSlab(s)}
                      className="p-2 rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                      title="Delete Slab"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: ASSIGN SLABS TO EMPLOYEES */}
      {isAdmin && tab === 'assign' && (
        <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#e2e8f0]">
            <h2 className="text-sm font-black text-[#0b1e3f]">Employee Slab Assignments</h2>
            <p className="text-xs text-[#64748b]">
              By default, all active slabs apply to every employee. Assign specific slabs to customize an employee's target tiers.
            </p>
          </div>
          <div className="divide-y divide-[#f1f5f9]">
            {report.map(row => (
              <div key={row.employeeId} className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#f8fafc]">
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-bold text-[#0b1e3f]">{row.fullName}</p>
                    <span className="font-mono text-[10px] font-bold text-[#059669]">{row.employeeCode}</span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                    {row.usingCustomSlabs ? (
                      row.applicableSlabs.map(s => (
                        <span key={s.id} className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#1d4ed8] border border-blue-200">
                          {s.title} ({s.ratePercent}%)
                        </span>
                      ))
                    ) : (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-[#475569] border border-slate-200">
                        Using All Active Default Slabs ({slabs.filter(s => s.isActive).length})
                      </span>
                    )}
                  </div>
                </div>
                <Button size="sm" onClick={() => openAssignModal(row)}>
                  <Sliders className="h-3.5 w-3.5" /> Assign Slabs
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SLAB CREATE / EDIT MODAL */}
      {slabModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs" onClick={() => setSlabModal({ open: false, editing: null })}>
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#e2e8f0] shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0b1e3f]">
                {slabModal.editing ? 'Edit Incentive Slab' : 'Add Incentive Slab'}
              </h3>
              <button type="button" onClick={() => setSlabModal({ open: false, editing: null })} className="p-1 text-[#64748b] hover:text-[#0f172a] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveSlab} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#475569] mb-1">Slab Title *</label>
                <input
                  required
                  value={slabForm.title}
                  onChange={e => setSlabForm(f => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. 1 Lakh – 5 Lakh"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Min Target (₹) *</label>
                  <input
                    required
                    type="number"
                    min="0"
                    value={slabForm.minAmountInr}
                    onChange={e => setSlabForm(f => ({ ...f, minAmountInr: e.target.value }))}
                    placeholder="100000"
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Max Target (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={slabForm.maxAmountInr}
                    onChange={e => setSlabForm(f => ({ ...f, maxAmountInr: e.target.value }))}
                    placeholder="500000 (optional)"
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Incentive Rate (%) *</label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    min="0.01"
                    max="100"
                    value={slabForm.ratePercent}
                    onChange={e => setSlabForm(f => ({ ...f, ratePercent: e.target.value }))}
                    placeholder="2"
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                  />
                </div>
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Sort Order</label>
                  <input
                    type="number"
                    value={slabForm.sortOrder}
                    onChange={e => setSlabForm(f => ({ ...f, sortOrder: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#475569] mb-1">Description</label>
                <input
                  value={slabForm.description}
                  onChange={e => setSlabForm(f => ({ ...f, description: e.target.value }))}
                  placeholder="Optional note about this slab"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                />
              </div>

              <div className="flex items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 font-semibold text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slabForm.isActive}
                    onChange={e => setSlabForm(f => ({ ...f, isActive: e.target.checked }))}
                  />
                  Active
                </label>
                <label className="inline-flex items-center gap-2 font-semibold text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={slabForm.showOnCareer}
                    onChange={e => setSlabForm(f => ({ ...f, showOnCareer: e.target.checked }))}
                  />
                  Show on Career Page
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSlabModal({ open: false, editing: null })}
                  className="px-4 py-2 rounded-xl font-bold border border-[#cbd5e1] text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <Button type="submit" disabled={savingSlab}>
                  {savingSlab ? 'Saving…' : slabModal.editing ? 'Save Changes' : 'Create Slab'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ASSIGN SLABS TO EMPLOYEE MODAL */}
      {assignModal.open && assignModal.employee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs" onClick={() => setAssignModal({ open: false, employee: null, selectedSlabIds: [] })}>
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#e2e8f0] shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-[#0b1e3f]">Assign Incentive Slabs</h3>
                <p className="text-[11px] text-[#64748b]">{assignModal.employee.fullName} ({assignModal.employee.employeeCode})</p>
              </div>
              <button type="button" onClick={() => setAssignModal({ open: false, employee: null, selectedSlabIds: [] })} className="p-1 text-[#64748b] hover:text-[#0f172a] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs">
              <p className="text-[#475569]">
                Select the slabs that apply to this employee, or click <strong>Use Default Slabs</strong> to apply all active company slabs.
              </p>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {slabs.filter(s => s.isActive).map(s => {
                  const checked = assignModal.selectedSlabIds.includes(s.id)
                  return (
                    <label
                      key={s.id}
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-colors ${
                        checked ? 'border-[#1d4ed8] bg-blue-50/60' : 'border-[#e2e8f0] hover:bg-[#f8fafc]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAssignedSlab(s.id)}
                        />
                        <div>
                          <p className="font-bold text-[#0b1e3f]">{s.title}</p>
                          <p className="text-[11px] text-[#64748b]">
                            {fmtINR(s.minAmountInr)} – {s.maxAmountInr ? fmtINR(s.maxAmountInr) : 'No Cap'}
                          </p>
                        </div>
                      </div>
                      <span className="font-black text-[#059669]">{s.ratePercent}%</span>
                    </label>
                  )
                })}
              </div>

              <div className="pt-2 flex flex-wrap justify-between gap-2">
                <button
                  type="button"
                  disabled={savingAssign}
                  onClick={() => handleSaveAssignment(true)}
                  className="px-3 py-2 rounded-xl font-bold border border-[#cbd5e1] text-[#475569] hover:bg-[#f8fafc] cursor-pointer"
                >
                  Use Default Slabs
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setAssignModal({ open: false, employee: null, selectedSlabIds: [] })}
                    className="px-3 py-2 rounded-xl font-bold border border-[#cbd5e1] text-[#475569] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <Button type="button" disabled={savingAssign} onClick={() => handleSaveAssignment(false)}>
                    {savingAssign ? 'Saving…' : 'Save Assignment'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAYOUT STATUS MODAL */}
      {payoutModal.open && payoutModal.row && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs" onClick={() => setPayoutModal({ open: false, row: null, status: 'paid', paymentReference: '', notes: '' })}>
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#e2e8f0] shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-[#0b1e3f]">Update Incentive Payout</h3>
                <p className="text-[11px] text-[#64748b]">{payoutModal.row.fullName} · {fmtMonthLabel(month)}</p>
              </div>
              <button type="button" onClick={() => setPayoutModal({ open: false, row: null, status: 'paid', paymentReference: '', notes: '' })} className="p-1 text-[#64748b] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePayout} className="p-5 space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <span className="font-bold text-[#0b1e3f]">Calculated Incentive:</span>
                <span className="text-base font-black text-[#059669]">{fmtPaise(payoutModal.row.incentivePaise)}</span>
              </div>

              <div>
                <label className="block font-bold text-[#475569] mb-1">Payout Status</label>
                <select
                  value={payoutModal.status}
                  onChange={e => setPayoutModal(p => ({ ...p, status: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white font-semibold text-[#0f172a]"
                >
                  <option value="pending">Pending</option>
                  <option value="approved">Approved</option>
                  <option value="paid">Paid</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-[#475569] mb-1">Payment Reference / UTR</label>
                <input
                  value={payoutModal.paymentReference}
                  onChange={e => setPayoutModal(p => ({ ...p, paymentReference: e.target.value }))}
                  placeholder="Optional bank/UPI reference"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#475569] mb-1">Notes</label>
                <input
                  value={payoutModal.notes}
                  onChange={e => setPayoutModal(p => ({ ...p, notes: e.target.value }))}
                  placeholder="Optional remarks"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPayoutModal({ open: false, row: null, status: 'paid', paymentReference: '', notes: '' })}
                  className="px-4 py-2 rounded-xl font-bold border border-[#cbd5e1] text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <Button type="submit" disabled={savingPayout}>
                  {savingPayout ? 'Saving…' : 'Update Status'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AWARD GIFT / PRIZE MODAL */}
      {rewardModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs" onClick={() => setRewardModal(m => ({ ...m, open: false }))}>
          <div className="w-full max-w-md bg-white rounded-2xl border border-[#e2e8f0] shadow-2xl overflow-hidden" onClick={e => e.stopPropagation()}>
            <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
              <h3 className="text-sm font-black text-[#0b1e3f] flex items-center gap-2">
                <Gift className="h-4 w-4 text-[#b45309]" /> Award Gift / Prize / Bonus
              </h3>
              <button type="button" onClick={() => setRewardModal(m => ({ ...m, open: false }))} className="p-1 text-[#64748b] cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveReward} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-[#475569] mb-1">Select Employee *</label>
                <select
                  required
                  value={rewardModal.employeeId}
                  onChange={e => setRewardModal(m => ({ ...m, employeeId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white font-semibold text-[#0f172a]"
                >
                  <option value="">— Select Employee —</option>
                  {report.map(r => (
                    <option key={r.employeeId} value={r.employeeId}>{r.fullName} ({r.employeeCode})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Reward Type</label>
                  <select
                    value={rewardModal.rewardType}
                    onChange={e => setRewardModal(m => ({ ...m, rewardType: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white font-semibold text-[#0f172a]"
                  >
                    <option value="gift">Gift</option>
                    <option value="prize">Prize / Trophy</option>
                    <option value="bonus">Cash Bonus</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-[#475569] mb-1">Value (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={rewardModal.valueInr}
                    onChange={e => setRewardModal(m => ({ ...m, valueInr: e.target.value }))}
                    placeholder="e.g. 5000"
                    className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-[#475569] mb-1">Gift / Prize Title *</label>
                <input
                  required
                  value={rewardModal.title}
                  onChange={e => setRewardModal(m => ({ ...m, title: e.target.value }))}
                  placeholder="e.g. Star Performer Watch / Cash Bonus"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#475569] mb-1">Reason / Achievement</label>
                <input
                  value={rewardModal.reason}
                  onChange={e => setRewardModal(m => ({ ...m, reason: e.target.value }))}
                  placeholder="e.g. Highest monthly sales & client retention"
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] text-[#0f172a]"
                />
              </div>

              <div>
                <label className="block font-bold text-[#475569] mb-1">
                  Awarded for Reaching Slab Target
                  <span className="ml-1 font-normal text-[#94a3b8]">(Optional)</span>
                </label>
                <select
                  value={rewardModal.targetSlabId}
                  onChange={e => setRewardModal(m => ({ ...m, targetSlabId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#cbd5e1] bg-white font-semibold text-[#0f172a]"
                >
                  <option value="">— No slab target (cash incentive unaffected) —</option>
                  {slabs.filter(s => s.isActive).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.title} (min {fmtINR(s.minAmountInr)}) — {s.ratePercent}%
                    </option>
                  ))}
                </select>
                {rewardModal.targetSlabId && (
                  <p className="text-[10px] text-amber-600 font-semibold mt-1">
                    ⚠️ Business up to this slab's minimum will be excluded from cash incentive calculation. Only sales above that threshold will earn commission.
                  </p>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRewardModal(m => ({ ...m, open: false }))}
                  className="px-4 py-2 rounded-xl font-bold border border-[#cbd5e1] text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <Button type="submit" disabled={savingReward}>
                  {savingReward ? 'Saving…' : 'Award Reward'}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

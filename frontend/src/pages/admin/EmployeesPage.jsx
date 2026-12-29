import CareerEmployeeActions from '../../components/admin/CareerEmployeeActions.jsx'
import EmployeeDocumentActions from '../../components/admin/EmployeeDocumentActions.jsx'
import { useEffect, useState } from 'react'
import {
  Plus, Search, RefreshCw, X, Building2,
  CreditCard, Wallet, User, Edit3, CheckCircle2, AlertCircle,
  TrendingUp, Eye, EyeOff, Copy, Check, KeyRound, Mail } from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'
import CreateEmployeeModal from '../../components/admin/CreateEmployeeModal.jsx'
import EmployeeSalesDialog from '../../components/admin/EmployeeSalesDialog.jsx'

function fmtSalary(val) {
  if (val === null || val === undefined || val === '') return 'Not set'
  return `₹${Number(val).toLocaleString('en-IN')}/mo`
}

function fmtINR(paise) {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function EmployeeLoginCell({ email, password }) {
  const [visible, setVisible] = useState(false)
  const [copiedPwd, setCopiedPwd] = useState(false)
  const [copiedEmail, setCopiedEmail] = useState(false)

  const copyText = (text, setCopied) => {
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  if (!email && !password) return null

  return (
    <div className="mt-1 flex flex-col gap-1" onClick={e => e.stopPropagation()}>
      {/* Email row */}
      {email && (
        <div className="flex items-center gap-1.5">
          <Mail className="h-3 w-3 text-[#64748b] shrink-0" />
          <span className="text-[11px] font-mono font-semibold text-[#334155] truncate max-w-[180px]">{email}</span>
          <button
            type="button"
            onClick={() => copyText(email, setCopiedEmail)}
            title="Copy email"
            className="p-0.5 rounded hover:bg-[#f1f5f9] text-[#059669] cursor-pointer"
          >
            {copiedEmail ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>
      )}
      {/* Password row */}
      {password && (
        <div className="flex items-center gap-1.5">
          <KeyRound className="h-3 w-3 text-[#64748b] shrink-0" />
          <span className="font-mono text-[11px] font-bold text-[#0f172a] bg-[#f8fafc] px-2 py-0.5 rounded border border-[#e2e8f0]">
            {visible ? password : '••••••••'}
          </span>
          <button
            type="button"
            onClick={() => setVisible(v => !v)}
            title={visible ? 'Hide' : 'Show'}
            className="p-0.5 rounded hover:bg-[#f1f5f9] text-[#475569] cursor-pointer"
          >
            {visible ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => copyText(password, setCopiedPwd)}
            title="Copy password"
            className="p-0.5 rounded hover:bg-[#f1f5f9] text-[#059669] cursor-pointer"
          >
            {copiedPwd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          </button>
        </div>
      )}
    </div>
  )
}

function DrawerSection({ icon: Icon, title, children }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 pb-2 border-b border-[#f1f5f9]">
        <Icon className="h-4 w-4 text-[#059669]" />
        <p className="text-xs font-bold uppercase tracking-wider text-[#0f172a]">{title}</p>
      </div>
      <div className="space-y-1.5">{children}</div>
    </div>
  )
}

function DetailRow({ label, value }) {
  return (
    <div className="flex flex-wrap justify-between items-start gap-2 text-xs py-1">
      <span className="text-[#64748b] font-medium shrink-0">{label}</span>
      <span className="text-[#0f172a] font-semibold text-right break-words">{value || '—'}</span>
    </div>
  )
}

function EmployeeDetailsDrawer({ employee, initialEditing = false, token, onClose, onUpdated }) {
  const [detail, setDetail]     = useState(employee)
  const [loading, setLoading]   = useState(true)
  const [editing, setEditing]   = useState(Boolean(initialEditing))
  const [saving, setSaving]     = useState(false)
  const [saveMsg, setSaveMsg]   = useState({ type: '', text: '' })
  const [form, setForm]         = useState({})

  const syncForm = (emp) => {
    setForm({
      firstName:         emp.firstName || '',
      lastName:          emp.lastName || '',
      phone:             emp.phone || '',
      city:              emp.city || '',
      state:             emp.state || '',
      department:        emp.department || '',
      designation:       emp.designation || '',
      joiningDate:       emp.joiningDate || '',
      salaryINR:         emp.salaryINR !== null && emp.salaryINR !== undefined ? String(emp.salaryINR) : '',
      aadhaarNumber:     emp.aadhaarNumber || '',
      panNumber:         emp.panNumber || '',
      bankAccountHolder: emp.bankAccountHolder || '',
      bankName:          emp.bankName || '',
      bankAccountNumber: emp.bankAccountNumber || '',
      bankIfscCode:      emp.bankIfscCode || '',
      address:           emp.address || '',
      notes:             emp.notes || '',
    })
  }

  const loadDetail = () => {
    setLoading(true)
    api.admin.employees.get(employee.id, token)
      .then(res => {
        const emp = res.data?.employee || employee
        setDetail(emp)
        syncForm(emp)
      })
      .catch(() => {
        setDetail(employee)
        syncForm(employee)
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    if (employee?.id) {
      setEditing(Boolean(initialEditing))
      setSaveMsg({ type: '', text: '' })
      syncForm(employee)
      loadDetail()
    }
  }, [employee?.id, initialEditing])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setSaveMsg({ type: '', text: '' })
    try {
      const res = await api.admin.employees.update(detail.id, {
        ...form,
        salaryINR: form.salaryINR === '' ? null : Number(form.salaryINR),
      }, token)
      const updated = res.data?.employee || detail
      setDetail(prev => ({ ...prev, ...updated }))
      syncForm({ ...detail, ...updated })
      setEditing(false)
      setSaveMsg({ type: 'success', text: 'Employee details updated successfully.' })
      onUpdated?.()
    } catch (err) {
      setSaveMsg({ type: 'error', text: err.message || 'Could not update employee details' })
    } finally {
      setSaving(false)
    }
  }

  if (!employee) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs" onClick={onClose}>
      <div
        className="w-full max-w-lg h-full overflow-y-auto bg-white border-l border-[#e2e8f0] shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 sticky top-0 z-10 bg-white border-b border-[#e2e8f0]">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-[#0f172a] truncate">
              {detail.fullName || employee.fullName}
            </h3>
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <span className="text-xs font-mono font-bold text-[#059669]">{detail.employeeCode}</span>
              <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                detail.isActive
                  ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                  : 'bg-red-50 text-[#dc2626] border-red-200'
              }`}>
                {detail.isActive ? 'Active' : 'Deactivated'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => { setEditing(v => !v); setSaveMsg({ type: '', text: '' }) }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-50 text-[#1d4ed8] border border-blue-200 hover:bg-blue-100 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{editing ? 'Cancel' : 'Edit'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-8 w-8 rounded-full flex items-center justify-center bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#64748b] hover:text-[#0f172a] border border-[#e2e8f0] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw className="h-6 w-6 animate-spin text-[#059669]" />
          </div>
        ) : (
          <div className="px-4 sm:px-6 py-5 space-y-6">
            {saveMsg.text && (
              <div className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
                saveMsg.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}>
                {saveMsg.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
                <span>{saveMsg.text}</span>
              </div>
            )}

            {/* Salary, Plan Sales & Workload Highlight */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3.5 rounded-2xl bg-gradient-to-br from-[#f8fafc] to-emerald-50/50 border border-[#e2e8f0] text-center">
              <div>
                <p className="text-[10px] font-bold uppercase text-[#64748b]">Plans Sold</p>
                <p className="text-sm sm:text-base font-black text-[#1d4ed8] mt-0.5">
                  {fmtINR(detail.totalPlanSoldPaise)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-[#64748b]">Monthly Salary</p>
                <p className="text-sm sm:text-base font-black text-[#059669] mt-0.5">
                  {fmtSalary(detail.salaryINR)}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-[#64748b]">Clients</p>
                <p className="text-sm sm:text-base font-black text-[#0b1e3f] mt-0.5">
                  {detail.assignedClientsCount ?? 0}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold uppercase text-[#64748b]">Sold Count</p>
                <p className="text-sm sm:text-base font-black text-[#0b1e3f] mt-0.5">
                  {detail.soldPlansCount ?? 0}
                </p>
              </div>
            </div>

            {editing ? (
              <form onSubmit={handleSave} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">First Name</label>
                    <input value={form.firstName} onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Last Name</label>
                    <input value={form.lastName} onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Mobile</label>
                    <input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Monthly Salary (₹)</label>
                    <input type="number" min="0" value={form.salaryINR} onChange={e => setForm(f => ({ ...f, salaryINR: e.target.value }))} placeholder="25000" className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Department</label>
                    <input value={form.department} onChange={e => setForm(f => ({ ...f, department: e.target.value }))} placeholder="Sales / Operations" className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Designation</label>
                    <input value={form.designation} onChange={e => setForm(f => ({ ...f, designation: e.target.value }))} placeholder="Manager" className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Joining Date</label>
                    <input type="date" value={form.joiningDate} onChange={e => setForm(f => ({ ...f, joiningDate: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">City</label>
                    <input value={form.city} onChange={e => setForm(f => ({ ...f, city: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#f1f5f9] space-y-3">
                  <p className="font-extrabold uppercase tracking-wider text-[#0b1e3f]">KYC Details (Aadhaar &amp; PAN)</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#475569] mb-1">Aadhaar Number</label>
                      <input value={form.aadhaarNumber} onChange={e => setForm(f => ({ ...f, aadhaarNumber: e.target.value }))} placeholder="12-digit Aadhaar" className="w-full rounded-xl px-3 py-2 font-mono border border-[#cbd5e1]" />
                    </div>
                    <div>
                      <label className="block font-bold text-[#475569] mb-1">PAN Number</label>
                      <input value={form.panNumber} onChange={e => setForm(f => ({ ...f, panNumber: e.target.value.toUpperCase() }))} placeholder="ABCDE1234F" className="w-full rounded-xl px-3 py-2 font-mono uppercase border border-[#cbd5e1]" />
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-[#f1f5f9] space-y-3">
                  <p className="font-extrabold uppercase tracking-wider text-[#0b1e3f]">Bank Account Details</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#475569] mb-1">Account Holder Name</label>
                      <input value={form.bankAccountHolder} onChange={e => setForm(f => ({ ...f, bankAccountHolder: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                    </div>
                    <div>
                      <label className="block font-bold text-[#475569] mb-1">Bank Name</label>
                      <input value={form.bankName} onChange={e => setForm(f => ({ ...f, bankName: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                    </div>
                    <div>
                      <label className="block font-bold text-[#475569] mb-1">Account Number</label>
                      <input value={form.bankAccountNumber} onChange={e => setForm(f => ({ ...f, bankAccountNumber: e.target.value }))} className="w-full rounded-xl px-3 py-2 font-mono border border-[#cbd5e1]" />
                    </div>
                    <div>
                      <label className="block font-bold text-[#475569] mb-1">IFSC Code</label>
                      <input value={form.bankIfscCode} onChange={e => setForm(f => ({ ...f, bankIfscCode: e.target.value.toUpperCase() }))} className="w-full rounded-xl px-3 py-2 font-mono uppercase border border-[#cbd5e1]" />
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-[#f1f5f9]">
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Residential Address</label>
                    <input value={form.address} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                  <div>
                    <label className="block font-bold text-[#475569] mb-1">Notes</label>
                    <textarea rows={2} value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <Button type="button" variant="secondary" size="md" onClick={() => setEditing(false)} className="w-full sm:flex-1">Cancel</Button>
                  <Button type="submit" size="md" loading={saving} className="w-full sm:flex-1">Save Employee Details</Button>
                </div>
              </form>
            ) : (
              <>
                <DrawerSection icon={User} title="Personal &amp; Employment Details">
                  <DetailRow label="Full Name" value={detail.fullName} />
                  <DetailRow label="Employee Code" value={<span className="font-mono text-[#059669]">{detail.employeeCode}</span>} />
                  <DetailRow label="Email" value={detail.email} />
                  <DetailRow label="Mobile" value={detail.phone} />
                  <DetailRow label="Department" value={detail.department || 'Operations'} />
                  <DetailRow label="Designation" value={detail.designation} />
                  <DetailRow
                    label="Joining Date"
                    value={detail.joiningDate
                      ? new Date(`${detail.joiningDate}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                      : (detail.createdAt ? new Date(detail.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')}
                  />
                  <DetailRow label="City / State" value={[detail.city, detail.state].filter(Boolean).join(', ')} />
                  <DetailRow label="Address" value={detail.address} />
                  {detail.notes && <DetailRow label="Notes" value={detail.notes} />}
                </DrawerSection>

                <DrawerSection icon={Wallet} title="Salary &amp; Business Summary">
                  <DetailRow
                    label="Monthly Salary"
                    value={<span className="text-[#059669] font-extrabold">{fmtSalary(detail.salaryINR)}</span>}
                  />
                  <DetailRow
                    label="Total Plans Sold"
                    value={<span className="text-[#1d4ed8] font-extrabold">{fmtINR(detail.totalPlanSoldPaise)} ({detail.soldPlansCount ?? 0} plan{detail.soldPlansCount === 1 ? '' : 's'})</span>}
                  />
                </DrawerSection>

                <DrawerSection icon={CreditCard} title="KYC Details (Aadhaar &amp; PAN)">
                  <DetailRow
                    label="Aadhaar Number"
                    value={<span className="font-mono font-bold">{detail.aadhaarNumber || 'Not added'}</span>}
                  />
                  <DetailRow
                    label="PAN Number"
                    value={<span className="font-mono font-bold">{detail.panNumber || 'Not added'}</span>}
                  />
                </DrawerSection>

                <DrawerSection icon={Building2} title="Salary Bank Account Details">
                  <DetailRow label="Account Holder" value={detail.bankAccountHolder || 'Not added'} />
                  <DetailRow label="Bank Name" value={detail.bankName || 'Not added'} />
                  <DetailRow
                    label="Account Number"
                    value={<span className="font-mono font-bold">{detail.bankAccountNumber || 'Not added'}</span>}
                  />
                  <DetailRow
                    label="IFSC Code"
                    value={<span className="font-mono font-bold text-[#1d4ed8]">{detail.bankIfscCode || 'Not added'}</span>}
                  />
                </DrawerSection>

                {detail.soldPlans?.length > 0 && (
                  <DrawerSection icon={TrendingUp} title={`Sold Plans (${detail.soldPlans.length})`}>
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                      {detail.soldPlans.map(sp => (
                        <div key={sp.id} className="rounded-xl p-2.5 bg-[#f8fafc] border border-[#e2e8f0] text-xs flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-bold text-[#0f172a] truncate">{sp.clientName} ({sp.registrationId})</p>
                            <p className="text-[11px] text-[#64748b] truncate">
                              {sp.planName} · <span className="font-mono">{sp.requestNumber}</span>
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-extrabold text-[#059669]">{fmtINR(sp.amountSoldPaise)}</p>
                            {sp.soldAt && (
                              <p className="text-[10px] text-[#64748b]">
                                {new Date(sp.soldAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </DrawerSection>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function EmployeesPage() {
  const { token, user } = useTrading()
  const isAdmin = ['admin', 'super_admin'].includes(user?.role)
  const [salesSelection, setSalesSelection] = useState(null)

  // ── Tab: 'employees' | 'applications' ──

  // ── Employees state ──
  const [employees, setEmployees]       = useState([])
  const [summary, setSummary]           = useState({ totalPlanSoldPaise: 0, totalSoldPlansCount: 0 })
  const [showCreate, setShowCreate]     = useState(false)
  const [drawerState, setDrawerState]   = useState({ employee: null, edit: false })
  const [error, setError]               = useState('')
  const [actionMsg, setActionMsg]       = useState('')

  // ── Career Applications state ──
  const [applications, setApplications]   = useState([])
  const [appSearch, setAppSearch]         = useState('')
  const [appLoading, setAppLoading]       = useState(false)
  const [appFeedback, setAppFeedback]     = useState({ type: '', msg: '' })

  const loadApplications = async () => {
    setAppLoading(true)
    try {
      const qs = new URLSearchParams()
      qs.set('pageSize', '100')
      qs.set('page', '1')
      const res = await api.admin.careers.list(token, qs.toString())
      const records = [...(res.data?.applications || [])]
      const pages = res.data?.pagination?.pages || 1
      for (let n = 2; n <= pages; n++) {
        qs.set('page', String(n))
        const next = await api.admin.careers.list(token, qs.toString())
        records.push(...(next.data?.applications || []))
      }
      setApplications(records)
    } catch (err) {
      setAppFeedback({ type: 'error', msg: err?.message || 'Failed to load applications.' })
    } finally {
      setAppLoading(false)
    }
  }

  const handleAppDelete = async (app) => {
    if (!window.confirm(`Delete application for "${app.fullName}"?`)) return
    try {
      await api.admin.careers.remove(app.id, token)
      setAppFeedback({ type: 'success', msg: `Application ${app.applicationNumber} deleted.` })
      await loadApplications()
    } catch (err) {
      setAppFeedback({ type: 'error', msg: err?.message || 'Could not delete.' })
    }
  }

  useEffect(() => {
    if (token) loadApplications()
  }, [token])

  const fetchEmployees = async () => {
    setError('')
    try {
      const params = new URLSearchParams({ page: 1, pageSize: 100 })
      const res = await api.admin.employees.list(token, params.toString())
      const records = [...(res.data.employees || [])]
      for (let n = 2; n <= (res.data.pagination.pages || 1); n++) {
        params.set('page', String(n))
        const next = await api.admin.employees.list(token, params.toString())
        records.push(...(next.data.employees || []))
      }
      setEmployees(records)
      setSummary(res.data.summary || { totalPlanSoldPaise: 0, totalSoldPlansCount: 0 })
    } catch (e) {
      setError(e.message || 'Failed to load employees')
    }
  }

  useEffect(() => { if (token) fetchEmployees() }, [token])

  const handleToggleStatus = async (emp) => {
    const newStatus = !emp.isActive
    setActionMsg('')
    try {
      await api.admin.employees.setStatus(emp.id, newStatus, token)
      setActionMsg(`Employee account ${newStatus ? 'activated' : 'deactivated'} successfully`)
      await fetchEmployees()
    } catch (e) {
      setError(e.message || 'Failed to update employee status')
    }
  }

  const handleDeleteStaff = async (emp) => {
    if (!window.confirm(`Delete employee record for ${emp.fullName}? The linked user account will be retained.`)) return
    try {
      await api.admin.employees.remove(emp.id, token)
      setActionMsg('Employee record deleted.')
      await fetchEmployees()
    } catch (err) { setError(err.message || 'Could not delete employee.') }
  }


  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header + Tabs */}
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <h1 className="text-lg sm:text-2xl font-extrabold text-[#0f172a] tracking-tight">Employees</h1>
            <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
              Manage employees and employee documents
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {true && (
              <>
                <div className="px-3.5 py-2 rounded-xl bg-blue-50 border border-blue-200 text-xs">
                  <span className="text-[#64748b] font-semibold">Team Plans Sold: </span>
                  <strong className="text-[#1d4ed8] font-black">{fmtINR(summary.totalPlanSoldPaise)}</strong>
                  <span className="text-[#64748b] ml-1">({summary.totalSoldPlansCount || 0})</span>
                </div>
                <Button size="md" onClick={() => setShowCreate(true)} className="w-full sm:w-auto justify-center">
                  <Plus className="h-4 w-4" /> Add Employee
                </Button>
              </>
            )}
          </div>
        </div>


      </div>

      {error && (
        <div className="px-5 py-4 rounded-xl bg-red-50 border border-red-200 text-sm font-semibold text-red-700">
          ⚠ {error}
        </div>
      )}
      {actionMsg && (
        <div className="px-5 py-4 rounded-xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-[#059669]">
          ✓ {actionMsg}
        </div>
      )}

      {/* ── CAREER APPLICATIONS TAB ── */}
      {true && (
        <div className="space-y-4">
          {appFeedback.msg && (
            <div className={`px-4 py-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
              appFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}>
              {appFeedback.type === 'success' ? '✓' : '⚠'} {appFeedback.msg}
            </div>
          )}

          {/* Stats + filter row */}
          <div className="flex flex-col sm:flex-row gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-[#e2e8f0]">
            <div className="flex gap-2 flex-1">
              <input
                value={appSearch}
                onChange={e => setAppSearch(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && loadApplications()}
                placeholder="Search name, mobile, designation…"
                className="flex-1 px-3 py-2 bg-white border border-[#cbd5e1] rounded-xl text-xs text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none focus:border-[#059669]"
              />
              <button type="button" onClick={loadApplications} className="px-3 py-2 bg-white border border-[#cbd5e1] rounded-xl cursor-pointer hover:bg-[#f8fafc]">
                <RefreshCw className={`h-3.5 w-3.5 text-[#64748b] ${appLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Applications list */}
          <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
            {appLoading ? (
              <div className="py-12 flex justify-center">
                <RefreshCw className="h-5 w-5 animate-spin text-[#64748b]" />
              </div>
            ) : applications.length === 0 && employees.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#64748b]">No employees found.</div>
            ) : (
              <div className="divide-y divide-[#f1f5f9]">
                {[...applications
                  .filter(app => !appSearch.trim() || [app.fullName, app.email, app.mobile, app.employeeCode, app.designation].some(v => String(v || '').toLowerCase().includes(appSearch.trim().toLowerCase())))
                  .map(app => {
                    const staff = employees.find(emp =>
                      (app.employeeCode && app.employeeCode === emp.employeeCode) ||
                      (app.email && emp.email && app.email.toLowerCase() === emp.email.toLowerCase()))
                    return { ...app, staffId: staff?.id, source: 'career', isHr: Boolean(staff?.isHr), loginPassword: staff?.loginPassword || null, totalPlanSoldPaise: staff?.totalPlanSoldPaise || 0,
                      assignedClientsCount: staff?.assignedClientsCount || 0, soldPlansCount: staff?.soldPlansCount || 0 }
                  }),
                  ...employees.filter(emp => !applications.some(app =>
                    (app.employeeCode && app.employeeCode === emp.employeeCode) ||
                    (app.email && emp.email && app.email.toLowerCase() === emp.email.toLowerCase())
                  ))
                    .filter(emp => !appSearch || [emp.fullName, emp.email, emp.employeeCode].some(v => String(v || '').toLowerCase().includes(appSearch.toLowerCase())))
                    .map(emp => ({ ...emp, source: 'staff', status: emp.isActive ? 'active' : 'inactive' }))
                ].map(app => (
                  <div key={app.id} className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-[#f8fafc]">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-bold text-sm text-[#0f172a]">{app.fullName}</p>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          app.status === 'active'
                            ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                            : app.status === 'pending'
                            ? 'bg-amber-50 text-amber-700 border-amber-200'
                            : 'bg-[#f1f5f9] text-[#94a3b8] border-[#e2e8f0]'
                        }`}>{app.status?.toUpperCase()}</span>
                        {app.employeeCode && (
                          <span className="font-mono text-[10px] font-bold text-[#059669]">{app.employeeCode}</span>
                        )}
                        {app.isHr && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-50 text-[#b45309] border border-amber-200">
                            HR
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748b] mt-0.5">{app.designation} · {app.department}</p>
                      <p className="text-xs text-[#94a3b8]">{app.mobile || app.phone} · {app.email}</p>
                      {isAdmin && (
                        <EmployeeLoginCell
                          email={app.email}
                          password={app.loginPassword}
                        />
                      )}
                      <p className="text-[10px] text-[#b0bec5] font-mono mt-0.5">{app.applicationNumber}</p>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        ['Plans Sold', fmtINR(app.totalPlanSoldPaise || 0)],
                        ['Clients', app.assignedClientsCount || 0],
                        ['Sold Count', app.soldPlansCount || 0],
                      ].map(([label, value]) => {
                        const content = <><p className="text-[10px] font-bold uppercase text-slate-500">{label}</p>
                          <p className="text-sm font-extrabold text-slate-800">{value}</p></>
                        const classes = "rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left"
                        return label === 'Plans Sold' ? <div key={label} className={classes}>{content}</div>
                          : <button type="button" key={label} className={classes + " cursor-pointer hover:bg-blue-50"}
                              onClick={() => setSalesSelection({ name: app.fullName, staffId: app.source === 'staff' ? app.id : app.staffId, tab: label === 'Clients' ? 'clients' : 'sold' })}>{content}</button>
                      })}
                    </div>

                    <div className="flex flex-wrap gap-2 items-center shrink-0">
                      {app.source === 'career'
                        ? <CareerEmployeeActions employee={app} token={token} onRefresh={loadApplications} onDelete={handleAppDelete} />
                        : <EmployeeDocumentActions source="staff" employee={app} token={token} onRefresh={fetchEmployees}
                            onEdit={() => setDrawerState({ employee: app, edit: true })}
                            onDelete={() => handleDeleteStaff(app)}
                            onToggle={() => handleToggleStatus(app)} />}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {salesSelection && <EmployeeSalesDialog selection={salesSelection} token={token} onClose={() => setSalesSelection(null)} />}
      {showCreate && (
        <CreateEmployeeModal
          token={token}
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); fetchEmployees() }}
        />
      )}

      {drawerState.employee && (
        <EmployeeDetailsDrawer
          employee={drawerState.employee}
          initialEditing={drawerState.edit}
          token={token}
          onClose={() => setDrawerState({ employee: null, edit: false })}
          onUpdated={fetchEmployees}
        />
      )}
    </div>
  )
}

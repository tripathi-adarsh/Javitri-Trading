import { useEffect, useState } from 'react'
import {
  Plus, Search, RefreshCw, UserX, UserCheck, Eye, X, Building2,
  CreditCard, Wallet, User, Edit3, CheckCircle2, AlertCircle
} from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'
import CreateEmployeeModal from '../../components/admin/CreateEmployeeModal.jsx'

function fmtSalary(val) {
  if (val === null || val === undefined || val === '') return 'Not set'
  return `₹${Number(val).toLocaleString('en-IN')}/mo`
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

function EmployeeDetailsDrawer({ employee, token, onClose, onUpdated }) {
  const [detail, setDetail]     = useState(employee)
  const [loading, setLoading]   = useState(true)
  const [editing, setEditing]   = useState(false)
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
      syncForm(employee)
      loadDetail()
    }
  }, [employee?.id])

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

            {/* Salary & Workload Highlight */}
            <div className="grid grid-cols-3 gap-2.5 p-3.5 rounded-2xl bg-gradient-to-br from-[#f8fafc] to-emerald-50/50 border border-[#e2e8f0] text-center">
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
                <p className="text-[10px] font-bold uppercase text-[#64748b]">Plan Requests</p>
                <p className="text-sm sm:text-base font-black text-[#1d4ed8] mt-0.5">
                  {detail.assignedPlanRequestsCount ?? 0}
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

                <DrawerSection icon={Wallet} title="Salary Details">
                  <DetailRow
                    label="Monthly Salary"
                    value={<span className="text-[#059669] font-extrabold">{fmtSalary(detail.salaryINR)}</span>}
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
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default function EmployeesPage() {
  const { token } = useTrading()
  const [employees, setEmployees]       = useState([])
  const [loading, setLoading]           = useState(true)
  const [search, setSearch]             = useState('')
  const [filter, setFilter]             = useState('all')
  const [showCreate, setShowCreate]     = useState(false)
  const [selectedEmp, setSelectedEmp]   = useState(null)
  const [page, setPage]                 = useState(1)
  const [totalPages, setTotalPages]     = useState(1)
  const [total, setTotal]               = useState(0)
  const [actionLoading, setActionLoading] = useState(null)
  const [error, setError]               = useState('')
  const [actionMsg, setActionMsg]       = useState('')

  const fetchEmployees = async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page, pageSize: 20 })
      if (filter !== 'all') params.set('status', filter)
      const res = await api.admin.employees.list(token, params.toString())
      setEmployees(res.data.employees || [])
      setTotalPages(res.data.pagination.pages || 1)
      setTotal(res.data.pagination.total || 0)
    } catch (e) {
      setError(e.message || 'Failed to load employees')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchEmployees() }, [page, filter])

  const handleToggleStatus = async (emp) => {
    const newStatus = !emp.isActive
    setActionLoading(emp.id)
    setActionMsg('')
    try {
      await api.admin.employees.setStatus(emp.id, newStatus, token)
      setActionMsg(`Employee account ${newStatus ? 'activated' : 'deactivated'} successfully`)
      await fetchEmployees()
    } catch (e) {
      setError(e.message || 'Failed to update employee status')
    } finally {
      setActionLoading(null)
    }
  }

  const filtered = employees.filter(e =>
    !search ||
    e.fullName?.toLowerCase().includes(search.toLowerCase()) ||
    e.email?.toLowerCase().includes(search.toLowerCase()) ||
    e.employeeCode?.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#0f172a] tracking-tight">Employee Directory</h1>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            {total} registered personnel · Click View Details to see or update Salary, Bank &amp; Aadhaar/PAN
          </p>
        </div>
        <Button size="md" onClick={() => setShowCreate(true)} className="w-full sm:w-auto justify-center">
          <Plus className="h-4 w-4" /> Add New Employee
        </Button>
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

      {/* Filters and search */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94a3b8]" />
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by name, email, employee code…"
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none focus:border-[#059669] focus:ring-1 focus:ring-[#059669]"
          />
        </div>
        <select
          value={filter}
          onChange={e => { setFilter(e.target.value); setPage(1) }}
          className="px-4 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-sm font-semibold text-[#334155] focus:outline-none focus:border-[#059669] cursor-pointer"
        >
          <option value="all">All Employment Status</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
        <Button variant="secondary" size="md" onClick={() => fetchEmployees()}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </Button>
      </div>

      {/* Table / Mobile Cards */}
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-xs overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-[#f1f5f9]">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 space-y-2 animate-pulse">
                <div className="h-4 w-36 bg-[#f1f5f9] rounded" />
                <div className="h-3 w-48 bg-[#f1f5f9] rounded" />
              </div>
            ))
          ) : filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-[#64748b]">
              No employees matching search criteria
            </div>
          ) : filtered.map(emp => (
            <div key={emp.id} onClick={() => setSelectedEmp(emp)} className="p-4 space-y-2.5 hover:bg-[#f8fafc] cursor-pointer">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-bold text-sm text-[#0f172a] truncate">{emp.fullName}</p>
                  <p className="font-mono text-xs font-bold text-[#059669]">{emp.employeeCode} · {emp.department || 'Operations'}</p>
                  <p className="text-xs text-[#64748b] truncate mt-0.5">{emp.email}</p>
                  <p className="text-xs text-[#64748b]">{emp.phone} · Salary: <strong className="text-[#0b1e3f]">{fmtSalary(emp.salaryINR)}</strong></p>
                </div>
                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${
                  emp.isActive
                    ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                    : 'bg-red-50 text-[#dc2626] border-red-200'
                }`}>
                  {emp.isActive ? 'Active' : 'Deactivated'}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f1f5f9]" onClick={e => e.stopPropagation()}>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => setSelectedEmp(emp)}
                >
                  <Eye className="h-3.5 w-3.5" /> View Details
                </Button>
                <Button
                  size="sm"
                  variant={emp.isActive ? 'danger' : 'outline'}
                  loading={actionLoading === emp.id}
                  onClick={() => handleToggleStatus(emp)}
                >
                  {emp.isActive
                    ? <><UserX className="h-3.5 w-3.5" /> Deactivate</>
                    : <><UserCheck className="h-3.5 w-3.5" /> Activate</>
                  }
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8fafc] text-[#475569] font-bold uppercase tracking-wider border-b border-[#e2e8f0]">
              <tr>
                <th className="py-3.5 px-6">Employee</th>
                <th className="py-3.5 px-6">Staff Code</th>
                <th className="py-3.5 px-6">Contact Info</th>
                <th className="py-3.5 px-6">Dept &amp; Salary</th>
                <th className="py-3.5 px-6">Status</th>
                <th className="py-3.5 px-6">Joined Date</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 7 }).map((_, j) => (
                      <td key={j} className="py-4 px-6">
                        <div className="h-4 bg-[#f1f5f9] rounded animate-pulse" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-sm text-[#64748b]">
                    No employees matching search criteria
                  </td>
                </tr>
              ) : filtered.map(emp => (
                <tr key={emp.id} onClick={() => setSelectedEmp(emp)} className="hover:bg-[#f8fafc] transition-colors cursor-pointer">
                  <td className="py-4 px-6">
                    <p className="font-bold text-[#0f172a] text-sm">{emp.fullName}</p>
                    <p className="text-[11px] text-[#64748b]">{emp.city || 'India'}</p>
                  </td>
                  <td className="py-4 px-6 font-mono font-bold text-[#059669] text-xs">
                    {emp.employeeCode}
                  </td>
                  <td className="py-4 px-6">
                    <p className="text-[#0f172a] font-medium">{emp.email}</p>
                    <p className="text-[11px] text-[#64748b]">{emp.phone}</p>
                  </td>
                  <td className="py-4 px-6">
                    <p className="text-[#334155] font-semibold">{emp.department || 'Operations'}</p>
                    <p className="text-[11px] font-bold text-[#059669]">{fmtSalary(emp.salaryINR)}</p>
                  </td>
                  <td className="py-4 px-6">
                    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      emp.isActive
                        ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                        : 'bg-red-50 text-[#dc2626] border-red-200'
                    }`}>
                      {emp.isActive ? 'Active' : 'Deactivated'}
                    </span>
                  </td>
                  <td className="py-4 px-6 text-[#64748b]">
                    {emp.createdAt ? new Date(emp.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                  </td>
                  <td className="py-4 px-6 text-right" onClick={e => e.stopPropagation()}>
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setSelectedEmp(emp)}
                      >
                        <Eye className="h-3.5 w-3.5" /> View Details
                      </Button>
                      <Button
                        size="sm"
                        variant={emp.isActive ? 'danger' : 'outline'}
                        loading={actionLoading === emp.id}
                        onClick={() => handleToggleStatus(emp)}
                      >
                        {emp.isActive
                          ? <><UserX className="h-3.5 w-3.5" /> Deactivate</>
                          : <><UserCheck className="h-3.5 w-3.5" /> Activate</>
                        }
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-t border-[#e2e8f0] bg-[#f8fafc]">
            <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>
              Previous
            </Button>
            <span className="text-xs font-bold text-[#64748b]">Page {page} of {totalPages}</span>
            <Button variant="secondary" size="sm" disabled={page === totalPages} onClick={() => setPage(p => p + 1)}>
              Next
            </Button>
          </div>
        )}
      </div>

      {showCreate && (
        <CreateEmployeeModal
          token={token}
          onClose={() => setShowCreate(false)}
          onCreated={() => { setShowCreate(false); fetchEmployees() }}
        />
      )}

      {selectedEmp && (
        <EmployeeDetailsDrawer
          employee={selectedEmp}
          token={token}
          onClose={() => setSelectedEmp(null)}
          onUpdated={fetchEmployees}
        />
      )}
    </div>
  )
}

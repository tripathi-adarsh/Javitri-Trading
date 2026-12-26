import React, { useEffect, useState } from 'react'
import {
  Briefcase, RefreshCw, Search, Pencil, Trash2, Mail, Send,
  Download, CheckCircle2, AlertCircle, X, Save, Loader2, IdCard, CreditCard, FileText, Upload
} from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const STATUS_BADGE = {
  pending: 'amber',
  active: 'emerald',
  inactive: 'gray',
}

function fmtDate(iso) {
  if (!iso) return '—'
  try {
    const str = String(iso).slice(0, 10)
    return new Date(`${str}T00:00:00Z`).toLocaleDateString('en-IN', {
      timeZone: 'UTC', day: '2-digit', month: 'short', year: 'numeric',
    })
  } catch {
    return iso
  }
}

export default function CareersPage() {
  const { token } = useTrading()
  const [applications, setApplications] = useState([])
  const [counts, setCounts] = useState({ all: 0, pending: 0, active: 0, inactive: 0 })
  const [emailConfigured, setEmailConfigured] = useState(false)
  const [senderEmail, setSenderEmail] = useState('info@javitritrading.com')
  const [loading, setLoading] = useState(true)
  const [statusFilter, setStatusFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState({ type: '', msg: '' })

  // Edit modal state
  const [editing, setEditing] = useState(null)
  const [editPhoto, setEditPhoto] = useState(null)
  const [savingEdit, setSavingEdit] = useState(false)

  const loadApplications = async (overrideStatus = statusFilter, overrideSearch = search) => {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (overrideStatus && overrideStatus !== 'all') qs.set('status', overrideStatus)
      if (overrideSearch.trim()) qs.set('search', overrideSearch.trim())
      qs.set('pageSize', '100')
      const res = await api.admin.careers.list(token, qs.toString())
      setApplications(res.data?.applications || [])
      setCounts(res.data?.counts || { all: 0, pending: 0, active: 0, inactive: 0 })
      setEmailConfigured(Boolean(res.data?.emailConfigured))
      setSenderEmail(res.data?.senderEmail || 'info@javitritrading.com')
    } catch (err) {
      setFeedback({ type: 'error', msg: err?.message || 'Failed to load career applications.' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) loadApplications()
  }, [token, statusFilter])

  const handleSearchSubmit = (e) => {
    e.preventDefault()
    loadApplications(statusFilter, search)
  }

  const handleQuickStatus = async (app, nextStatus) => {
    setBusy(`st-${app.id}`)
    setFeedback({ type: '', msg: '' })
    try {
      await api.admin.careers.update(app.id, { status: nextStatus }, token)
      setFeedback({ type: 'success', msg: `${app.fullName} status changed to ${nextStatus.toUpperCase()}.` })
      await loadApplications()
    } catch (err) {
      setFeedback({ type: 'error', msg: err?.message || 'Failed to update status.' })
    } finally {
      setBusy('')
    }
  }

  const handleDelete = async (app) => {
    if (!window.confirm(`Permanently delete application for "${app.fullName}" (${app.applicationNumber})?`)) return
    setBusy(`del-${app.id}`)
    setFeedback({ type: '', msg: '' })
    try {
      await api.admin.careers.remove(app.id, token)
      setFeedback({ type: 'success', msg: `Application ${app.applicationNumber} deleted.` })
      await loadApplications()
    } catch (err) {
      setFeedback({ type: 'error', msg: err?.message || 'Could not delete application.' })
    } finally {
      setBusy('')
    }
  }

  const triggerDownload = async (url, filename, key) => {
    setBusy(key)
    setFeedback({ type: '', msg: '' })
    try {
      const res = await fetch(`${url}&_=${Date.now()}`, { credentials: 'include', cache: 'no-store' })
      if (!res.ok) {
        const d = await res.json().catch(() => ({}))
        throw new Error(d.message || 'Download failed')
      }
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = objectUrl
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(objectUrl), 3000)
    } catch (err) {
      setFeedback({ type: 'error', msg: err?.message || 'Could not download PDF.' })
    } finally {
      setBusy('')
    }
  }

  const handleSendOfferEmail = async (app) => {
    if (!window.confirm(`Send Offer Letter + Employee ID Card PDF to ${app.email}? (This can only be sent once — the Send Mail button will be removed after sending.)`)) return
    setBusy(`offer-${app.id}`)
    setFeedback({ type: '', msg: '' })
    try {
      const res = await api.admin.careers.sendOfferEmail(app.id, { recipientEmail: app.email }, token)
      setFeedback({ type: 'success', msg: res?.message || `Offer Letter & ID Card sent to ${app.email}.` })
      await loadApplications()
    } catch (err) {
      setFeedback({ type: 'error', msg: err?.message || 'Failed to send Offer Letter & ID Card email.' })
    } finally {
      setBusy('')
    }
  }

  const handleSendVisitingCardEmail = async (app) => {
    if (!window.confirm(`Send Official Visiting Card PDF to ${app.email}?`)) return
    setBusy(`vc-${app.id}`)
    setFeedback({ type: '', msg: '' })
    try {
      const res = await api.admin.careers.sendVisitingCardEmail(app.id, { recipientEmail: app.email }, token)
      setFeedback({ type: 'success', msg: res?.message || `Visiting Card sent to ${app.email}.` })
      await loadApplications()
    } catch (err) {
      setFeedback({ type: 'error', msg: err?.message || 'Failed to send Visiting Card email.' })
    } finally {
      setBusy('')
    }
  }

  const openEdit = (app) => {
    setEditing({ ...app })
    setEditPhoto(null)
    setFeedback({ type: '', msg: '' })
  }

  const handleSaveEdit = async (e) => {
    e.preventDefault()
    if (!editing) return
    setSavingEdit(true)
    setFeedback({ type: '', msg: '' })
    try {
      const fields = [
        'status', 'salutation', 'fullName', 'email', 'mobile', 'designation', 'department',
        'employeeCode', 'offerRefNo', 'qualification', 'experience', 'address', 'city', 'state',
        'postalCode', 'aadhaarNumber', 'panNumber', 'bankAccountHolder', 'bankName',
        'bankAccountNumber', 'bankIfscCode', 'workArrangement', 'joiningDate', 'monthlySalaryINR',
        'workingSchedule', 'weeklyOff', 'probationPeriod', 'offerValidTill', 'noticePeriod',
        'customResponsibilities', 'adminNotes',
      ]

      let payload
      if (editPhoto) {
        const fd = new FormData()
        fields.forEach(k => fd.append(k, editing[k] ?? ''))
        fd.append('photo', editPhoto)
        payload = fd
      } else {
        payload = {}
        fields.forEach(k => { payload[k] = editing[k] ?? '' })
      }

      await api.admin.careers.update(editing.id, payload, token)
      setFeedback({ type: 'success', msg: `${editing.fullName} details updated successfully.` })
      setEditing(null)
      setEditPhoto(null)
      await loadApplications()
    } catch (err) {
      alert(err?.message || 'Failed to update application.')
    } finally {
      setSavingEdit(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#0b1e3f] tracking-tight flex items-center gap-2">
            <Briefcase className="h-6 w-6 text-[#1d4ed8]" /> Careers &amp; Employee Applications
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            Review applications, update details/status, send Offer Letter + ID Card (once), and send Visiting Card from {senderEmail}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold border ${
            emailConfigured
              ? 'bg-emerald-50 text-[#059669] border-emerald-200'
              : 'bg-amber-50 text-[#b45309] border-amber-200'
          }`}>
            <Mail className="h-3.5 w-3.5" />
            {emailConfigured ? `SMTP Ready (${senderEmail})` : 'SMTP Credentials Needed'}
          </span>
          <Button variant="secondary" size="sm" onClick={() => loadApplications()}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      {feedback.msg && (
        <div className={`rounded-2xl p-3.5 border flex items-center gap-2 text-xs sm:text-sm font-semibold ${
          feedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-red-50 border-red-200 text-red-700'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertCircle className="h-4 w-4 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { key: 'all', label: `All (${counts.all})` },
            { key: 'pending', label: `Pending (${counts.pending})` },
            { key: 'active', label: `Active (${counts.active})` },
            { key: 'inactive', label: `Inactive (${counts.inactive})` },
          ].map(t => (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatusFilter(t.key)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                statusFilter === t.key
                  ? 'bg-[#0b1e3f] !text-white border-[#0b1e3f]'
                  : 'bg-white text-[#475569] border-[#cbd5e1] hover:bg-[#f8fafc]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full lg:w-80">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-[#94a3b8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search name, email, mobile, role…"
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs border border-[#cbd5e1]"
            />
          </div>
          <Button type="submit" size="sm" variant="secondary">Go</Button>
        </form>
      </div>

      {/* Applications List */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-28 bg-white rounded-2xl border border-[#e2e8f0] animate-pulse" />)}
        </div>
      ) : applications.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-12 text-center text-sm text-[#64748b]">
          No career applications found for this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map(app => {
            const offerSent = Number(app.offerEmailCount || 0) >= 1
            const safeName = String(app.fullName || 'Candidate').replace(/[^a-zA-Z0-9]+/g, '-')
            return (
              <div key={app.id} className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5 shadow-xs space-y-3.5">
                {/* Top row */}
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-black text-[#0b1e3f]">
                        {app.salutation ? `${app.salutation} ` : ''}{app.fullName}
                      </h3>
                      <Badge color={STATUS_BADGE[app.status] || 'gray'}>
                        {app.status}
                      </Badge>
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-blue-50 text-[#1d4ed8] border border-blue-200">
                        {app.applicationNumber}
                      </span>
                      {app.employeeCode && (
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-[#0b1e3f] border border-slate-200">
                          ID: {app.employeeCode}
                        </span>
                      )}
                      {offerSent && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-[#059669] border border-emerald-200">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Offer &amp; ID Sent ({fmtDate(app.offerEmailSentAt)})
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-bold text-[#047857]">
                      {app.designation} <span className="text-[#94a3b8] font-medium">· {app.department}</span>
                    </p>
                    <p className="text-xs text-[#475569] flex flex-wrap gap-x-4 gap-y-0.5">
                      <span>📞 {app.mobile}</span>
                      <span>✉ {app.email}</span>
                      <span>📅 Applied: {fmtDate(app.createdAt)}</span>
                      {app.monthlySalaryINR ? <span className="font-bold text-[#0b1e3f]">💰 ₹{Number(app.monthlySalaryINR).toLocaleString('en-IN')}/mo</span> : null}
                      {app.joiningDate ? <span className="font-bold text-[#1d4ed8]">🗓 DOJ: {fmtDate(app.joiningDate)}</span> : null}
                    </p>
                  </div>

                  {/* Status Switcher + Edit + Delete */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={app.status}
                      disabled={busy === `st-${app.id}`}
                      onChange={e => handleQuickStatus(app, e.target.value)}
                      className="rounded-xl px-3 py-1.5 text-xs font-bold border border-[#cbd5e1] bg-white cursor-pointer"
                    >
                      <option value="pending">Pending</option>
                      <option value="active">Active</option>
                      <option value="inactive">Inactive</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => openEdit(app)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#eff6ff] text-[#1d4ed8] border border-blue-200 hover:bg-blue-100 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" /> Edit / Update
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(app)}
                      disabled={busy === `del-${app.id}`}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>

                {/* Documents & Email Action Strip */}
                <div className="pt-3 border-t border-[#f1f5f9] flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => triggerDownload(api.admin.careers.offerLetterPdfUrl(app.id, token), `Offer-Letter-${safeName}.pdf`, `dl-ol-${app.id}`)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#f8fafc] border border-[#cbd5e1] text-[#0b1e3f] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                    >
                      {busy === `dl-ol-${app.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                      Offer Letter PDF
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => triggerDownload(api.admin.careers.idCardPdfUrl(app.id, token), `ID-Card-${safeName}.pdf`, `dl-id-${app.id}`)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#f8fafc] border border-[#cbd5e1] text-[#0b1e3f] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                    >
                      {busy === `dl-id-${app.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <IdCard className="h-3 w-3" />}
                      ID Card PDF
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => triggerDownload(api.admin.careers.visitingCardPdfUrl(app.id, token), `Visiting-Card-${safeName}.pdf`, `dl-vc-${app.id}`)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#f8fafc] border border-[#cbd5e1] text-[#0b1e3f] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                    >
                      {busy === `dl-vc-${app.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <CreditCard className="h-3 w-3" />}
                      Visiting Card PDF
                    </button>
                    {app.hasResume && (
                      <a
                        href={api.admin.careers.resumeUrl(app.id, token)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-amber-50 border border-amber-200 text-[#92400e] hover:bg-amber-100"
                      >
                        <FileText className="h-3 w-3" /> View Resume
                      </a>
                    )}
                  </div>

                  {/* Email Buttons — Hide "Send Offer & ID Mail" permanently once sent! */}
                  <div className="flex flex-wrap items-center gap-2">
                    {!offerSent ? (
                      <button
                        type="button"
                        disabled={Boolean(busy)}
                        onClick={() => handleSendOfferEmail(app)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#059669] hover:bg-[#047857] !text-white shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        {busy === `offer-${app.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                        <span>Send Mail (Offer Letter + ID Card)</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-bold bg-emerald-50 text-[#065f46] border border-emerald-200">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Sent to {app.offerEmailSentTo || app.email}
                      </span>
                    )}

                    <button
                      type="button"
                      disabled={Boolean(busy)}
                      onClick={() => handleSendVisitingCardEmail(app)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-[#0b1e3f] hover:bg-[#1d4ed8] !text-white shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      {busy === `vc-${app.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CreditCard className="h-3.5 w-3.5" />}
                      <span>
                        {Number(app.visitingCardEmailCount || 0) > 0 ? 'Resend Visiting Card' : 'Send Visiting Card'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Edit / Update Modal */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
          onClick={() => setEditing(null)}
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={e => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[92vh] bg-white rounded-2xl border border-[#e2e8f0] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center justify-between bg-[#f8fafc] shrink-0">
              <div>
                <h2 className="text-base font-black text-[#0b1e3f]">Update Application &amp; Offer Details</h2>
                <p className="text-xs text-[#64748b]">{editing.applicationNumber} · Changes reflect directly in Offer Letter, ID Card &amp; Visiting Card PDFs</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#e2e8f0] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Status</label>
                  <select
                    value={editing.status}
                    onChange={e => setEditing(p => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-bold bg-white"
                  >
                    <option value="pending">Pending</option>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Employee ID</label>
                  <input
                    value={editing.employeeCode || ''}
                    onChange={e => setEditing(p => ({ ...p, employeeCode: e.target.value.toUpperCase() }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Offer Letter Ref No</label>
                  <input
                    value={editing.offerRefNo || ''}
                    onChange={e => setEditing(p => ({ ...p, offerRefNo: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Title</label>
                  <select
                    value={editing.salutation || ''}
                    onChange={e => setEditing(p => ({ ...p, salutation: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] bg-white"
                  >
                    <option value="">None</option>
                    <option value="Mr.">Mr.</option>
                    <option value="Ms.">Ms.</option>
                    <option value="Mrs.">Mrs.</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Full Name *</label>
                  <input
                    required
                    value={editing.fullName || ''}
                    onChange={e => setEditing(p => ({ ...p, fullName: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Mobile *</label>
                  <input
                    required
                    value={editing.mobile || ''}
                    onChange={e => setEditing(p => ({ ...p, mobile: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Email *</label>
                  <input
                    required
                    type="email"
                    value={editing.email || ''}
                    onChange={e => setEditing(p => ({ ...p, email: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">ID Card Photo</label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-[#cbd5e1] bg-[#f8fafc] cursor-pointer truncate">
                    <Upload className="h-3.5 w-3.5 text-[#1d4ed8] shrink-0" />
                    <span className="truncate">{editPhoto ? editPhoto.name : (editing.hasPhoto ? 'Replace Photo' : 'Upload Photo')}</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => setEditPhoto(e.target.files?.[0] || null)} />
                  </label>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Designation</label>
                  <input
                    value={editing.designation || ''}
                    onChange={e => setEditing(p => ({ ...p, designation: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Department / Division</label>
                  <input
                    value={editing.department || ''}
                    onChange={e => setEditing(p => ({ ...p, department: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Work Arrangement</label>
                  <input
                    value={editing.workArrangement || ''}
                    onChange={e => setEditing(p => ({ ...p, workArrangement: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Date of Joining</label>
                  <input
                    type="date"
                    value={editing.joiningDate || ''}
                    onChange={e => setEditing(p => ({ ...p, joiningDate: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Fixed Monthly Salary (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={editing.monthlySalaryINR ?? ''}
                    onChange={e => setEditing(p => ({ ...p, monthlySalaryINR: e.target.value }))}
                    placeholder="e.g. 25000"
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Offer Valid Till</label>
                  <input
                    type="date"
                    value={editing.offerValidTill || ''}
                    onChange={e => setEditing(p => ({ ...p, offerValidTill: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Working Schedule &amp; Timings</label>
                  <input
                    value={editing.workingSchedule || ''}
                    onChange={e => setEditing(p => ({ ...p, workingSchedule: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Probation Period</label>
                  <input
                    value={editing.probationPeriod || ''}
                    onChange={e => setEditing(p => ({ ...p, probationPeriod: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Weekly Off &amp; Holidays</label>
                  <input
                    value={editing.weeklyOff || ''}
                    onChange={e => setEditing(p => ({ ...p, weeklyOff: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Notice Period</label>
                  <input
                    value={editing.noticePeriod || ''}
                    onChange={e => setEditing(p => ({ ...p, noticePeriod: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Aadhaar</label>
                  <input value={editing.aadhaarNumber || ''} onChange={e => setEditing(p => ({ ...p, aadhaarNumber: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">PAN</label>
                  <input value={editing.panNumber || ''} onChange={e => setEditing(p => ({ ...p, panNumber: e.target.value.toUpperCase() }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Bank Name</label>
                  <input value={editing.bankName || ''} onChange={e => setEditing(p => ({ ...p, bankName: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Account Holder</label>
                  <input value={editing.bankAccountHolder || ''} onChange={e => setEditing(p => ({ ...p, bankAccountHolder: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Account Number</label>
                  <input value={editing.bankAccountNumber || ''} onChange={e => setEditing(p => ({ ...p, bankAccountNumber: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-mono" />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">IFSC Code</label>
                  <input value={editing.bankIfscCode || ''} onChange={e => setEditing(p => ({ ...p, bankIfscCode: e.target.value.toUpperCase() }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1] font-mono" />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Address</label>
                  <input value={editing.address || ''} onChange={e => setEditing(p => ({ ...p, address: e.target.value }))} className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]" />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Custom Offer Letter Responsibilities (Optional — 1 per line, format "Heading: Description")</label>
                  <textarea
                    rows={3}
                    value={editing.customResponsibilities || ''}
                    onChange={e => setEditing(p => ({ ...p, customResponsibilities: e.target.value }))}
                    placeholder="Leave blank to use automatic role-based responsibilities"
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold text-[#475569] mb-1">Admin / HR Notes</label>
                  <textarea
                    rows={2}
                    value={editing.adminNotes || ''}
                    onChange={e => setEditing(p => ({ ...p, adminNotes: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 border border-[#cbd5e1]"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#e2e8f0] bg-[#f8fafc] flex justify-end gap-2 shrink-0">
              <Button type="button" variant="secondary" size="sm" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" size="sm" loading={savingEdit}>
                <Save className="h-3.5 w-3.5" /> Save Changes
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

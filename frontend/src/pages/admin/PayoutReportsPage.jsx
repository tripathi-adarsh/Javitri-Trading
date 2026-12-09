import React, { useEffect, useState } from 'react'
import { RefreshCw, Wallet, Calendar, User, FileText, Search, Download } from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

function fmt(paise) {
  if (!paise) return '₹0'
  return '₹' + (Number(paise) / 100).toLocaleString('en-IN')
}

export default function PayoutReportsPage() {
  const { token } = useTrading()
  const [report, setReport]       = useState(null)
  const [clients, setClients]     = useState([])
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState('')
  const [clientId, setClientId]   = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate]     = useState('')
  const [search, setSearch]       = useState('')

  useEffect(() => {
    if (!token) return
    api.admin.clients.options(token)
      .then(res => setClients(res.data?.clients || []))
      .catch(() => {})
  }, [token])

  const fetchReport = async (cId = clientId, s = startDate, e = endDate) => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams()
      if (cId) qs.set('clientId', cId)
      if (s) qs.set('startDate', s)
      if (e) qs.set('endDate', e)
      const res = await api.admin.planRequests.payoutReport(token, qs.toString())
      setReport(res.data)
    } catch (err) {
      setError(err.message || 'Failed to load payout report')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchReport() }, [clientId])

  const handleDownloadPdf = () => {
    const qs = new URLSearchParams()
    if (clientId) qs.set('clientId', clientId)
    if (startDate) qs.set('startDate', startDate)
    if (endDate) qs.set('endDate', endDate)
    if (search.trim()) qs.set('search', search.trim())
    const url = api.admin.planRequests.payoutReportPdfUrl(token, qs.toString())
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const records = report?.records || report?.recentPayouts || []
  const filtered = records.filter(r => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      r.clientName?.toLowerCase().includes(q) ||
      r.registrationId?.toLowerCase().includes(q) ||
      r.clientMobile?.includes(q) ||
      r.employeeName?.toLowerCase().includes(q) ||
      r.employeeCode?.toLowerCase().includes(q) ||
      r.planName?.toLowerCase().includes(q) ||
      r.requestNumber?.toLowerCase().includes(q) ||
      r.transactionRef?.toLowerCase().includes(q)
    )
  })

  // Compute chronological running totals for passbook view
  const runningMap = new Map()
  let runningTotal = 0
  const chrono = [...filtered].sort((a, b) => String(a.payoutDate || '').localeCompare(String(b.payoutDate || '')))
  for (const rec of chrono) {
    runningTotal += Number(rec.amount || 0)
    runningMap.set(rec.id, runningTotal)
  }

  const clientProfile = report?.clientProfile || null

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#0f172a] tracking-tight">Payout Reports &amp; Passbook Ledger</h1>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            Filter by paid client or date range and export a passbook-style payout ledger PDF
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="md" onClick={handleDownloadPdf} className="flex-1 sm:flex-none justify-center">
            <Download className="h-4 w-4" />
            {clientProfile ? 'Passbook PDF' : 'Ledger PDF'}
          </Button>
          <Button variant="secondary" size="md" onClick={() => fetchReport()} className="flex-1 sm:flex-none justify-center">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 p-3.5 sm:p-4 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs items-end">
        <div className="lg:col-span-4">
          <label className="block text-xs font-bold text-[#475569] mb-1">Filter by Paid Client (Passbook)</label>
          <select
            value={clientId}
            onChange={e => setClientId(e.target.value)}
            className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
          >
            <option value="">All Paid Clients ({clients.length})</option>
            {clients.map(c => (
              <option key={c.id} value={c.id}>
                {c.fullName} ({c.registrationId} · {c.mobile})
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <label className="block text-xs font-bold text-[#475569] mb-1">Search Records</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94a3b8]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Client, employee, plan, UTR…"
              className="w-full pl-9 pr-3.5 py-2 rounded-xl text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
            />
          </div>
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-bold text-[#475569] mb-1">Start Date</label>
          <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
            className="w-full rounded-xl px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]" />
        </div>
        <div className="lg:col-span-2">
          <label className="block text-xs font-bold text-[#475569] mb-1">End Date</label>
          <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
            className="w-full rounded-xl px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]" />
        </div>
        <div className="lg:col-span-1 flex gap-1.5">
          <Button size="sm" onClick={() => fetchReport()} className="w-full">Apply</Button>
          {(clientId || startDate || endDate || search) && (
            <Button variant="secondary" size="sm" onClick={() => { setClientId(''); setStartDate(''); setEndDate(''); setSearch(''); fetchReport('', '', '') }}>
              Clear
            </Button>
          )}
        </div>
      </div>

      {/* Selected Client Passbook Header Card */}
      {clientProfile && (
        <div className="bg-gradient-to-r from-[#eff6ff] via-white to-emerald-50/60 border border-[#bfdbfe] rounded-2xl p-5 shadow-xs flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-black uppercase tracking-wider text-[#1d4ed8]">Client Passbook Ledger</span>
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white border border-[#cbd5e1] text-[#0b1e3f]">
                {clientProfile.registrationId}
              </span>
            </div>
            <h2 className="text-lg font-black text-[#0b1e3f]">{clientProfile.fullName}</h2>
            <p className="text-xs text-[#475569]">
              {clientProfile.mobile}{clientProfile.email ? ` · ${clientProfile.email}` : ''}
              {clientProfile.activePlansLabel ? ` · Active Plan: ${clientProfile.activePlansLabel}` : ''}
            </p>
            {clientProfile.bankInfo && (
              <p className="text-[11px] font-mono text-[#334155]">
                Bank: {clientProfile.bankInfo.bankName} · A/C: {clientProfile.bankInfo.accountNumber} · IFSC: {clientProfile.bankInfo.ifscCode}
              </p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 text-center shrink-0">
            <div className="bg-white rounded-xl border border-[#e2e8f0] px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase text-[#64748b]">Total Credited</p>
              <p className="text-sm font-black text-[#1d4ed8]">{fmt(clientProfile.totalEarningPaise)}</p>
            </div>
            <div className="bg-white rounded-xl border border-[#e2e8f0] px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase text-[#64748b]">Total Paid</p>
              <p className="text-sm font-black text-[#059669]">{fmt(report?.totalAmount || 0)}</p>
            </div>
            <div className="bg-white rounded-xl border border-[#e2e8f0] px-3.5 py-2.5">
              <p className="text-[10px] font-bold uppercase text-[#64748b]">Wallet Balance</p>
              <p className="text-sm font-black text-[#0b1e3f]">{fmt(clientProfile.walletBalancePaise)}</p>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl p-4 text-sm font-semibold bg-red-50 border border-red-200 text-red-700">
          ⚠ {error}
        </div>
      )}

      {/* Summary stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatBox icon={Wallet} label="Total Payout Amount" value={fmt(report?.totalAmount || 0)} color="#059669" />
        <StatBox icon={FileText} label="Total Payout Records" value={report?.totalEntries || 0} color="#1a3c8f" />
        <StatBox icon={Calendar} label="Payout Dates" value={report?.activeDatesCount ?? 0} color="#0891b2" />
        <StatBox icon={User} label="Clients Benefited" value={report?.clientsBenefitedCount ?? 0} color="#7c3aed" />
      </div>

      {/* Payout Records Table */}
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#e2e8f0] flex items-center justify-between">
          <h2 className="text-xs sm:text-sm font-extrabold text-[#0f172a] uppercase tracking-wider">Payout Records</h2>
          <span className="text-xs font-semibold text-[#64748b]">{filtered.length} record{filtered.length === 1 ? '' : 's'}</span>
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-[#f1f5f9]">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 space-y-2 animate-pulse">
                <div className="h-4 w-36 bg-[#f1f5f9] rounded" />
                <div className="h-3 w-52 bg-[#f1f5f9] rounded" />
                <div className="h-8 bg-[#f1f5f9] rounded" />
              </div>
            ))
          ) : filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-[#64748b]">
              No payout records found for the selected filter.
            </div>
          ) : filtered.map(p => (
            <div key={p.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-extrabold text-sm text-[#0f172a] truncate">{p.clientName}</p>
                  <p className="text-[11px] font-mono font-bold text-[#059669]">{p.registrationId} · {p.payoutDate || '—'}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-extrabold text-sm text-[#059669]">{fmt(p.amount)}</p>
                  <p className="text-[10px] font-bold text-[#0b1e3f]">Cum: {fmt(runningMap.get(p.id) || 0)}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase text-[#64748b]">Plan &amp; Req</p>
                  <p className="font-bold text-[#0f172a] truncate">{p.planName || '—'}</p>
                  <p className="text-[10px] font-mono text-[#1d4ed8] truncate">{p.requestNumber || '—'}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase text-[#64748b]">Employee / Mode</p>
                  <p className="font-bold text-[#059669] truncate">{p.employeeCode || p.employeeName || 'Direct'}</p>
                  <p className="text-[10px] font-mono text-[#64748b] truncate">
                    {p.transactionRef ? `UTR: ${p.transactionRef}` : (p.paymentMethod?.replace('_', ' ') || '—')}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8fafc] text-[#475569] font-bold uppercase tracking-wider border-b border-[#e2e8f0]">
              <tr>
                <th className="py-3.5 px-6">Date</th>
                <th className="py-3.5 px-6">Client Info</th>
                <th className="py-3.5 px-6">Employee</th>
                <th className="py-3.5 px-6">Plan &amp; Request</th>
                <th className="py-3.5 px-6">Amount</th>
                <th className="py-3.5 px-6">Cumulative Paid</th>
                <th className="py-3.5 px-6">Payment / UTR</th>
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
                  <td colSpan={7} className="py-14 text-center text-sm text-[#64748b]">
                    No payout records found for the selected filter.
                  </td>
                </tr>
              ) : filtered.map(p => (
                <tr key={p.id} className="hover:bg-[#f8fafc] transition-colors">
                  <td className="py-4 px-6 font-bold text-[#0f172a] whitespace-nowrap">
                    {p.payoutDate || '—'}
                  </td>
                  <td className="py-4 px-6">
                    <p className="font-bold text-[#0f172a] text-sm">{p.clientName}</p>
                    <p className="text-[11px] font-mono font-bold text-[#059669]">{p.registrationId}</p>
                    {(p.clientMobile || p.clientEmail) && (
                      <p className="text-[11px] text-[#64748b]">
                        {p.clientMobile}{p.clientMobile && p.clientEmail ? ' · ' : ''}{p.clientEmail}
                      </p>
                    )}
                  </td>
                  <td className="py-4 px-6">
                    {p.employeeCode ? (
                      <div>
                        <p className="font-mono text-xs font-bold text-[#059669]">{p.employeeCode}</p>
                        <p className="text-[11px] text-[#475569] font-medium">{p.employeeName}</p>
                      </div>
                    ) : (
                      <span className="text-[#94a3b8]">{p.employeeName || 'Direct / Unassigned'}</span>
                    )}
                  </td>
                  <td className="py-4 px-6">
                    <p className="font-bold text-[#0f172a]">{p.planName || '—'}</p>
                    <p className="text-[11px] font-mono text-[#1d4ed8] font-semibold">{p.requestNumber || '—'}</p>
                  </td>
                  <td className="py-4 px-6 font-extrabold text-sm text-[#059669] whitespace-nowrap">
                    {fmt(p.amount)}
                  </td>
                  <td className="py-4 px-6 font-bold text-xs text-[#0b1e3f] whitespace-nowrap">
                    {fmt(runningMap.get(p.id) || 0)}
                  </td>
                  <td className="py-4 px-6">
                    {p.paymentMethod && (
                      <p className="text-[11px] font-bold uppercase text-[#0f172a]">
                        {p.paymentMethod.replace('_', ' ')}
                      </p>
                    )}
                    {p.transactionRef && (
                      <p className="text-[11px] font-mono text-[#64748b]">UTR: {p.transactionRef}</p>
                    )}
                    {p.notes && (
                      <p className="text-[11px] text-[#64748b] truncate max-w-[200px]" title={p.notes}>
                        {p.notes}
                      </p>
                    )}
                    {!p.paymentMethod && !p.transactionRef && !p.notes && (
                      <span className="text-[#94a3b8]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

function StatBox({ icon: Icon, label, value, color }) {
  return (
    <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 shadow-xs">
      <div className="flex items-center gap-2 mb-2">
        <Icon size={18} style={{ color }} />
        <p className="text-xs font-bold uppercase tracking-wider text-[#64748b]">{label}</p>
      </div>
      <p className="text-2xl font-extrabold text-[#0f172a] tracking-tight">{value}</p>
    </div>
  )
}

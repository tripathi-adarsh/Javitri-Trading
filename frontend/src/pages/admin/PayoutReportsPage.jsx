import React, { useEffect, useState } from 'react'
import { RefreshCw, Wallet, Calendar, User, FileText, Search } from 'lucide-react'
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
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate]     = useState('')
  const [search, setSearch]       = useState('')

  const fetchReport = async (s = startDate, e = endDate) => {
    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams()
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

  useEffect(() => { fetchReport() }, [])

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0f172a] tracking-tight">Payout Reports</h1>
          <p className="text-sm text-[#64748b] font-medium mt-1">
            Complete payout records with date, client, employee, plan, and settlement details
          </p>
        </div>
        <Button variant="secondary" size="md" onClick={() => fetchReport()}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 p-4 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs sm:items-end flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <label className="block text-xs font-bold text-[#475569] mb-1">Search Records</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94a3b8]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search client, employee, plan, request #, UTR…"
              className="w-full pl-9 pr-3.5 py-2 rounded-xl text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-bold text-[#475569] mb-1">Start Date</label>
          <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
            className="rounded-xl px-3.5 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]" />
        </div>
        <div>
          <label className="block text-xs font-bold text-[#475569] mb-1">End Date</label>
          <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
            className="rounded-xl px-3.5 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]" />
        </div>
        <div className="flex gap-2">
          <Button size="md" onClick={() => fetchReport()}>Apply Filter</Button>
          {(startDate || endDate || search) && (
            <Button variant="secondary" size="md" onClick={() => { setStartDate(''); setEndDate(''); setSearch(''); fetchReport('', '') }}>
              Clear
            </Button>
          )}
        </div>
      </div>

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
        <div className="px-6 py-4 border-b border-[#e2e8f0] flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-[#0f172a] uppercase tracking-wider">Payout Records</h2>
          <span className="text-xs font-semibold text-[#64748b]">{filtered.length} record{filtered.length === 1 ? '' : 's'}</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8fafc] text-[#475569] font-bold uppercase tracking-wider border-b border-[#e2e8f0]">
              <tr>
                <th className="py-3.5 px-6">Date</th>
                <th className="py-3.5 px-6">Client Info</th>
                <th className="py-3.5 px-6">Employee</th>
                <th className="py-3.5 px-6">Plan &amp; Request</th>
                <th className="py-3.5 px-6">Amount</th>
                <th className="py-3.5 px-6">Payment / UTR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 6 }).map((_, j) => (
                      <td key={j} className="py-4 px-6">
                        <div className="h-4 bg-[#f1f5f9] rounded animate-pulse" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-sm text-[#64748b]">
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

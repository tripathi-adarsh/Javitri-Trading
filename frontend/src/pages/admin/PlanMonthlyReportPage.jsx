import React, { useEffect, useState, useCallback } from 'react'
import {
  BarChart3, Download, RefreshCw, ChevronDown, ChevronUp,
  TrendingUp, Clock, CheckCircle2, ArrowUpCircle, Users,
  Calendar, CreditCard, Filter, X
} from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

/* ── Formatters ─────────────────────────────────────────────────────────────── */
function fmt(paise) {
  if (!paise) return '₹0'
  return '₹' + (Number(paise) / 100).toLocaleString('en-IN')
}

function fmtDate(iso) {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return iso }
}

function fmtDateTime(iso) {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) +
      ' ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  } catch { return iso }
}

/* ── Summary Card ─────────────────────────────────────────────────────────── */
function SummaryCard({ icon: Icon, iconColor, bgColor, label, count, amount, badge }) {
  return (
    <div className={`rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 flex flex-col gap-2 shadow-xs`}>
      <div className="flex items-center justify-between">
        <div className={`h-10 w-10 rounded-xl flex items-center justify-center ${bgColor}`}>
          <Icon className={`h-5 w-5 ${iconColor}`} />
        </div>
        {badge && <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">{badge}</span>}
      </div>
      <div>
        <div className="text-2xl font-black text-[#0b1e3f]">{count}</div>
        <div className="text-xs font-semibold text-[#64748b] mt-0.5">{label}</div>
        <div className="text-sm font-bold text-[#1d4ed8] mt-1">{fmt(amount)}</div>
      </div>
    </div>
  )
}

/* ── Month Row (collapsible) ─────────────────────────────────────────────── */
function MonthBlock({ month, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)

  const paidPct = month.totalRequests > 0
    ? Math.round((month.paidRequests / month.totalRequests) * 100)
    : 0

  return (
    <div className="rounded-2xl border border-[#e2e8f0] bg-white overflow-hidden shadow-xs">
      {/* Month header */}
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 sm:p-5 hover:bg-[#f8fafc] transition-colors cursor-pointer text-left"
      >
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-blue-50 flex items-center justify-center shrink-0">
            <Calendar className="h-5 w-5 text-blue-600" />
          </div>
          <div>
            <div className="text-sm font-black text-[#0b1e3f]">{month.monthLabel}</div>
            <div className="text-xs text-[#64748b] font-semibold mt-0.5">
              {month.totalRequests} request{month.totalRequests !== 1 ? 's' : ''} ·{' '}
              {month.newRequests} new · {month.upgradedRequests} upgraded
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <div className="text-right">
            <div className="text-xs text-[#64748b] font-semibold">Plan Amount Total</div>
            <div className="text-sm font-black text-[#0b1e3f]">{fmt(month.totalDealAmount)}</div>
            {month.totalReceivedAmount > 0 && (
              <div className="text-xs font-bold text-emerald-700">Received: {fmt(month.totalReceivedAmount)}</div>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5 items-center">
            {month.paidRequests > 0 && (
              <Badge color="emerald">{month.paidRequests} Paid · {fmt(month.paidReceivedAmount || month.paidDealAmount)}</Badge>
            )}
            {month.pendingRequests > 0 && (
              <Badge color="amber">{month.pendingRequests} Pending · {fmt(month.pendingDealAmount)}</Badge>
            )}
            {month.cancelledRequests > 0 && (
              <Badge color="red">{month.cancelledRequests} Failed/Cancelled</Badge>
            )}
          </div>

          {/* Progress bar */}
          <div className="hidden sm:flex flex-col items-end gap-1 min-w-[60px]">
            <div className="text-[10px] font-bold text-emerald-600">{paidPct}% paid</div>
            <div className="w-16 h-1.5 rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all"
                style={{ width: `${paidPct}%` }}
              />
            </div>
          </div>

          {open ? <ChevronUp size={16} className="text-[#64748b]" /> : <ChevronDown size={16} className="text-[#64748b]" />}
        </div>
      </button>

      {/* Entries table */}
      {open && (
        <div className="border-t border-[#f1f5f9] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#f8fafc] border-b border-[#e2e8f0]">
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Date</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Req #</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Client</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Plan</th>
                <th className="px-3 py-2.5 text-right font-bold text-[#64748b] whitespace-nowrap">Plan Amt</th>
                <th className="px-3 py-2.5 text-right font-bold text-[#64748b] whitespace-nowrap">Received Amt</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Type</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Payment</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Status</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Employee</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">Referral</th>
                <th className="px-3 py-2.5 text-left font-bold text-[#64748b] whitespace-nowrap">UTR/Txn</th>
              </tr>
            </thead>
            <tbody>
              {month.entries.map((e, i) => (
                <tr
                  key={e.id}
                  className={`border-b border-[#f1f5f9] hover:bg-blue-50/30 transition-colors ${i % 2 === 0 ? 'bg-white' : 'bg-[#fafafa]'}`}
                >
                  <td className="px-3 py-2 whitespace-nowrap text-[#475569] font-semibold">
                    {fmtDate(e.createdAt)}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap font-mono text-[#1d4ed8] font-bold text-[11px]">
                    {e.requestNumber}
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-bold text-[#0f172a]">{e.clientName}</div>
                    <div className="text-[10px] text-[#94a3b8] font-semibold">{e.registrationId} · {e.clientMobile}</div>
                  </td>
                  <td className="px-3 py-2">
                    <div className="font-bold text-[#0f172a]">{e.planName}</div>
                    {e.isUpgrade && e.upgradeDiffAmount > 0 && (
                      <div className="text-[10px] text-violet-600 font-bold">+{fmt(e.upgradeDiffAmount)} diff</div>
                    )}
                  </td>
                  {/* Plan Amount = listed price on website */}
                  <td className="px-3 py-2 text-right font-bold text-[#64748b] whitespace-nowrap">
                    {fmt(e.dealAmount)}
                  </td>
                  {/* Received Amount = actual company deal amount (payment_amount if paid, else pending) */}
                  <td className="px-3 py-2 text-right whitespace-nowrap">
                    {e.paymentStatus === 'success' && e.paymentAmount > 0 ? (
                      <div>
                        <div className="font-extrabold text-emerald-700">{fmt(e.paymentAmount)}</div>
                        {e.gstApplied && e.gstAmountPaise > 0 && (
                          <div className="text-[10px] text-amber-600 font-semibold">incl. {fmt(e.gstAmountPaise)} GST</div>
                        )}
                      </div>
                    ) : e.paymentStatus === 'pending' ? (
                      <span className="text-amber-600 font-bold text-[10px]">Pending</span>
                    ) : (
                      <span className="text-red-500 font-bold text-[10px]">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {e.isUpgrade ? (
                      <Badge color="violet">Upgrade</Badge>
                    ) : (
                      <Badge color="blue">New</Badge>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Badge color={e.paymentStatus === 'success' ? 'emerald' : e.paymentStatus === 'failed' ? 'red' : 'amber'}>
                      {e.paymentStatus === 'success' ? 'Paid' : e.paymentStatus === 'failed' ? 'Failed' : 'Pending'}
                    </Badge>
                    {e.paymentMarkedAt && (
                      <div className="text-[10px] text-[#94a3b8] mt-0.5">{fmtDate(e.paymentMarkedAt)}</div>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <Badge color={e.status === 'active' ? 'emerald' : e.status === 'completed' ? 'blue' : e.status === 'cancelled' ? 'red' : 'amber'}>
                      {e.status}
                    </Badge>
                  </td>
                  <td className="px-3 py-2">
                    {e.assignedEmployeeName ? (
                      <div>
                        <div className="font-bold text-[#0f172a]">{e.assignedEmployeeName}</div>
                        <div className="text-[10px] text-[#94a3b8] font-semibold">{e.assignedEmployeeCode}</div>
                      </div>
                    ) : (
                      <span className="text-[#94a3b8]">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {e.hasReferral ? (
                      <Badge color="amber">Referral</Badge>
                    ) : (
                      <span className="text-[#94a3b8]">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap font-mono text-[10px] text-[#475569] max-w-[120px] truncate" title={e.transactionId || ''}>
                    {e.transactionId || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/* ── CSV Download ─────────────────────────────────────────────────────────── */
function downloadCSV(months, filterYear) {
  const rows = []
  const headers = [
    'Month', 'Date', 'Request #', 'Client Name', 'Registration ID', 'Mobile',
    'Plan Name', 'Plan Slug', 'Plan Amount (INR)', 'Received Amount (INR)', 'Daily Amount (INR)',
    'Type', 'Payment Status', 'Status', 'GST Amount (INR)',
    'Tax Type', 'UTR / Txn ID', 'Payment Confirmed At', 'Employee', 'Employee Code',
    'Referral', 'Submitted At'
  ]
  rows.push(headers.join(','))

  for (const m of months) {
    for (const e of m.entries) {
      const row = [
        m.monthLabel,
        fmtDate(e.createdAt),
        e.requestNumber,
        `"${(e.clientName || '').replace(/"/g, '""')}"`,
        e.registrationId,
        e.clientMobile,
        `"${(e.planName || '').replace(/"/g, '""')}"`,
        e.planSlug,
        (Number(e.dealAmount || 0) / 100).toFixed(2),
        e.paymentStatus === 'success' && e.paymentAmount > 0 ? (Number(e.paymentAmount) / 100).toFixed(2) : '',
        (Number(e.dailyAmount || 0) / 100).toFixed(2),
        e.isUpgrade ? 'Upgrade' : 'New',
        e.paymentStatus,
        e.status,
        (Number(e.gstAmountPaise || 0) / 100).toFixed(2),
        e.taxType || '',
        `"${(e.transactionId || '').replace(/"/g, '""')}"`,
        e.paymentMarkedAt ? fmtDateTime(e.paymentMarkedAt) : '',
        `"${(e.assignedEmployeeName || '').replace(/"/g, '""')}"`,
        e.assignedEmployeeCode || '',
        e.hasReferral ? 'Yes' : 'No',
        fmtDateTime(e.createdAt),
      ]
      rows.push(row.join(','))
    }
  }

  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `Plan-Report${filterYear ? `-${filterYear}` : ''}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

/* ── Main Page ─────────────────────────────────────────────────────────────── */
export default function PlanMonthlyReportPage() {
  const { token } = useTrading()
  const [data,       setData]       = useState(null)
  const [loading,    setLoading]    = useState(true)
  const [error,       setError]       = useState('')
  const [filterYear,  setFilterYear]  = useState('')
  const [filterMonth, setFilterMonth] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (filterYear)  params.set('year',  filterYear)
      if (filterMonth) params.set('month', filterMonth)
      const res = await api.admin.planRequests.monthlyReport(token, params.toString())
      setData(res.data)
    } catch (err) {
      setError(err?.message || 'Could not load report.')
    } finally {
      setLoading(false)
    }
  }, [token, filterYear, filterMonth])

  // Reset month when year changes
  const handleYearChange = (y) => {
    setFilterYear(y)
    setFilterMonth('')
  }

  useEffect(() => { load() }, [load])

  const summary        = data?.summary        || {}
  const months         = data?.months         || []
  const years          = data?.availableYears || []
  const availMonths    = data?.availableMonths || []

  const pdfQs = () => {
    const p = new URLSearchParams()
    if (filterYear)  p.set('year',  filterYear)
    if (filterMonth) p.set('month', filterMonth)
    return p.toString()
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* ── Page Header ── */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-xl font-black text-[#0b1e3f] flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#1d4ed8]" />
            Monthly Plan Report
          </h1>
          <p className="text-xs text-[#64748b] font-semibold mt-1">
            Month-wise breakdown — new, upgraded, paid, pending
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Year filter */}
          {years.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-[#64748b]" />
              <select
                value={filterYear}
                onChange={e => handleYearChange(e.target.value)}
                className="rounded-xl border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-bold text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Years</option>
                {years.map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          )}

          {/* Month filter — only when year selected */}
          {filterYear && availMonths.length > 0 && (
            <div className="flex items-center gap-1.5">
              <select
                value={filterMonth}
                onChange={e => setFilterMonth(e.target.value)}
                className="rounded-xl border border-[#e2e8f0] bg-white px-3 py-1.5 text-xs font-bold text-[#0f172a] focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">All Months</option>
                {availMonths.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          )}

          {/* Clear filters */}
          {(filterYear || filterMonth) && (
            <button
              type="button"
              onClick={() => { setFilterYear(''); setFilterMonth('') }}
              className="h-7 w-7 rounded-full flex items-center justify-center hover:bg-slate-100 text-[#64748b]"
              title="Clear filters"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          {/* Download PDF */}
          {months.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => window.open(api.admin.planRequests.monthlyReportPdfUrl(token, pdfQs()), '_blank')}
            >
              <Download className="h-3.5 w-3.5 mr-1.5" />
              Download PDF
            </Button>
          )}

          {/* Refresh */}
          <Button variant="secondary" size="sm" onClick={load} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* ── Summary Cards — always show all-time totals ── */}
      {data && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <SummaryCard
            icon={CheckCircle2}
            iconColor="text-emerald-600"
            bgColor="bg-emerald-50"
            label="Total Received (All Paid Plans)"
            count={summary.totalPaidPlans ?? 0}
            amount={summary.totalReceivedAmount ?? 0}
          />
          <SummaryCard
            icon={Calendar}
            iconColor="text-blue-600"
            bgColor="bg-blue-50"
            label="This Month Received (Paid Only)"
            count={summary.currentMonthPlans ?? 0}
            amount={summary.currentMonthReceivedAmount ?? 0}
            badge="Current"
          />
          <SummaryCard
            icon={Clock}
            iconColor="text-amber-600"
            bgColor="bg-amber-50"
            label="Pending Payment (Plan Amt)"
            count={summary.pendingPaymentPlans ?? 0}
            amount={summary.pendingPaymentAmount ?? 0}
            badge="Action needed"
          />
        </div>
      )}

      {/* ── Error ── */}
      {error && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-5 py-4 text-sm font-semibold text-red-700">
          {error}
        </div>
      )}

      {/* ── Loading ── */}
      {loading && !data && (
        <div className="flex items-center justify-center py-20 text-sm font-semibold text-[#64748b]">
          <RefreshCw className="h-5 w-5 mr-2 animate-spin text-[#1d4ed8]" />
          Loading report…
        </div>
      )}

      {/* ── Empty ── */}
      {!loading && !error && months.length === 0 && (
        <div className="rounded-2xl bg-white border border-[#e2e8f0] px-6 py-16 text-center">
          <BarChart3 className="h-10 w-10 mx-auto text-[#cbd5e1] mb-3" />
          <p className="text-sm font-bold text-[#64748b]">
            No plan requests found{filterYear ? ` for ${filterYear}` : ''}{filterMonth ? ` / month ${filterMonth}` : ''}.
          </p>
        </div>
      )}

      {/* ── Month Blocks ── */}
      {!loading && months.length > 0 && (
        <div className="space-y-3">
          {/* Quick summary bar */}
          <div className="flex flex-wrap items-center gap-3 px-4 py-3 rounded-2xl bg-white border border-[#e2e8f0] text-xs font-semibold text-[#475569] shadow-xs">
            <span className="font-black text-[#0f172a]">{months.length} month{months.length !== 1 ? 's' : ''}</span>
            <span>·</span>
            <span>{months.reduce((s, m) => s + m.totalRequests, 0)} total requests</span>
            <span>·</span>
            <span className="text-emerald-700 font-bold">
              {months.reduce((s, m) => s + m.paidRequests, 0)} paid ·{' '}
              {fmt(months.reduce((s, m) => s + (m.paidReceivedAmount || m.paidDealAmount || 0), 0))} received
            </span>
            <span>·</span>
            <span className="text-amber-700">{months.reduce((s, m) => s + m.pendingRequests, 0)} pending</span>
            <span>·</span>
            <span className="text-violet-700">{months.reduce((s, m) => s + m.upgradedRequests, 0)} upgrades</span>
          </div>

          {months.map((m, idx) => (
            <MonthBlock key={m.month} month={m} defaultOpen={idx === 0} />
          ))}
        </div>
      )}
    </div>
  )
}

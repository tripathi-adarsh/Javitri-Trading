import React, { useEffect, useState } from 'react'
import { Wallet, TrendingUp, UserCheck, Layers, Receipt, Users, RefreshCw, Download, ChevronDown, Search, FileText, X } from 'lucide-react'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const money = paise => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })

function fmtDate(iso) {
  if (!iso) return '—'
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
    })
  } catch { return iso }
}

function DateRow({ label, value, color = 'text-slate-700' }) {
  return (
    <div>
      <p className="text-[10px] font-bold text-slate-400 uppercase">{label}</p>
      <p className={`font-bold text-xs ${color}`}>{fmtDate(value)}</p>
    </div>
  )
}

const cards = [
  ['Overall Investment Received', 'investmentPaise', Wallet,   true],
  ['Overall Payout (Returns)',    'returnPaise',     TrendingUp, true],
  ['Total Active Clients',        'activeClients',   UserCheck],
  ['Total Plans',                 'totalPlans',      Layers],
  ['Total Payment Requests',      'totalPaymentRequests', Receipt],
  ['Total Employees',             'totalEmployees',  Users],
]

const todayLabels = [
  'Investment Received Today',
  'Returns Credited Today',
  'New Active Clients Today',
  'Plans Created Today',
  'Payment Requests Today',
  'Employees Added Today',
]

const colors = [
  'text-blue-700',
  'text-emerald-700',
  'text-violet-700',
  'text-cyan-700',
  'text-amber-700',
  'text-rose-700',
]

const cardBg = [
  'bg-blue-50 border-blue-200',
  'bg-emerald-50 border-emerald-200',
  'bg-violet-50 border-violet-200',
  'bg-cyan-50 border-cyan-200',
  'bg-amber-50 border-amber-200',
  'bg-rose-50 border-rose-200',
]

function MetricGrid({ items }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-xl border border-slate-200 bg-[#f8fafc] p-3">
          <p className="text-xs text-slate-500 font-semibold">{label}</p>
          <p className="text-sm font-black text-slate-900 break-words mt-1">{value}</p>
        </div>
      ))}
    </div>
  )
}

export default function DashboardPage() {
  const { token } = useTrading()
  const [summary,     setSummary]     = useState(null)
  const [reports,     setReports]     = useState([])
  const [count,       setCount]       = useState(0)
  const [page,        setPage]        = useState(1)
  const [input,       setInput]       = useState('')
  const [search,      setSearch]      = useState('')
  const [loading,     setLoading]     = useState(true)
  const [error,       setError]       = useState('')
  const [refresh,     setRefresh]     = useState(0)
  const [expanded,    setExpanded]    = useState(null)
  const [downloading, setDownloading] = useState(null)   // clientId being downloaded

  useEffect(() => {
    if (!token) return
    let current = true
    setLoading(true)
    setError('')
    Promise.all([
      api.admin.dashboard.summary(token),
      api.admin.dashboard.clients(token, { page, limit: 20, search }),
    ]).then(([s, r]) => {
      if (!current) return
      setSummary(s.data)
      setReports(r.data.reports)
      setCount(r.data.count)
    }).catch(e => {
      if (current) setError(e.message || 'Could not load dashboard.')
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [token, page, search, refresh])

  // Per-client payout ledger PDF download
  function handleClientPdf(clientId, registrationId) {
    setDownloading(clientId)
    const qs = new URLSearchParams({ clientId })
    const url = api.admin.planRequests.payoutReportPdfUrl(token, qs.toString())
    window.open(url, '_blank', 'noopener,noreferrer')
    setTimeout(() => setDownloading(null), 2000)
  }

  const totalPages = Math.max(1, Math.ceil(count / 20))

  return (
    <div className="space-y-6">
      {/* ── Header ── */}
      <header className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#0b1e3f]">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1 font-semibold">Investment overview and client reports</p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => setRefresh(v => v + 1)}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 text-blue-900 px-4 py-2 font-bold text-sm disabled:opacity-60 hover:bg-slate-50 transition-colors"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </header>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 text-red-700 p-3 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* ── Today's Overview ── */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-lg font-black text-violet-700">Today's Overview</h2>
          <span className="text-xs font-bold text-slate-400 bg-slate-100 px-3 py-1 rounded-full">
            {summary?.today?.date || 'IST'}
          </span>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {cards.map(([, key, Icon, currency], index) => (
            <div key={key} className={`rounded-xl border p-3 ${cardBg[index]}`}>
              <Icon size={18} className={colors[index]} />
              <p className="text-xs font-semibold text-slate-500 mt-2">{todayLabels[index]}</p>
              <p className={`text-lg font-black break-words mt-0.5 ${colors[index]}`}>
                {!summary?.today
                  ? '—'
                  : currency
                    ? money(summary.today[key])
                    : Number(summary.today[key] || 0).toLocaleString('en-IN')}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* ── Overall Overview ── */}
      <div>
        <h2 className="text-xl font-black text-blue-700 mb-3">Overall Overview</h2>
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          {cards.map(([label, key, Icon, currency], index) => (
            <div key={key} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
              <div className={`h-10 w-10 rounded-xl flex items-center justify-center mb-3 ${cardBg[index]}`}>
                <Icon size={20} className={colors[index]} />
              </div>
              <p className="text-xs sm:text-sm font-semibold text-slate-500">{label}</p>
              <p className={`text-xl sm:text-2xl font-black break-words mt-1 ${colors[index]}`}>
                {!summary
                  ? '—'
                  : currency
                    ? money(summary[key])
                    : Number(summary[key] || 0).toLocaleString('en-IN')}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Client Investment Reports ── */}
      <section className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="p-4 sm:p-6 border-b border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-1">
            <h2 className="text-lg font-black text-emerald-700">Client Investment Reports</h2>
            <span className="text-xs font-semibold text-slate-400">{count} clients total</span>
          </div>
          <p className="text-xs text-slate-500 font-semibold mb-4">
            View earnings, wallet, referrals and plan history. Download per-client payout passbook PDF.
          </p>
          {/* Search */}
          <form
            className="flex gap-2"
            onSubmit={e => { e.preventDefault(); setPage(1); setSearch(input.trim()) }}
          >
            <div className="relative flex-1 min-w-0">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Search by name or registration ID…"
                className="w-full rounded-xl border border-slate-300 pl-8 pr-3 py-2 text-sm focus:outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-blue-700 text-white px-4 py-2 text-sm font-bold inline-flex items-center gap-1 hover:bg-blue-800 transition-colors"
            >
              <Search size={14} /> Search
            </button>
            {search && (
              <button
                type="button"
                onClick={() => { setInput(''); setSearch(''); setPage(1) }}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-bold text-slate-600 inline-flex items-center gap-1 hover:bg-slate-50"
              >
                <X size={14} /> Clear
              </button>
            )}
          </form>
        </div>

        {/* Client list */}
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-400 font-semibold">
            <RefreshCw size={18} className="animate-spin mx-auto mb-2 text-blue-500" />
            Loading reports…
          </div>
        ) : reports.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-400 font-semibold">No clients found.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {reports.map(report => (
              <article key={report.id} className="p-4 sm:p-6 space-y-3 hover:bg-slate-50/50 transition-colors">
                {/* Client header row */}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-black text-[#0b1e3f] text-sm">{report.name}</h3>
                    <p className="text-xs text-slate-400 font-semibold mt-0.5">
                      {report.registrationId}
                      <span className={`ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        report.status === 'active'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}>
                        {report.status}
                      </span>
                    </p>
                  </div>
                  {/* Per-client PDF button */}
                  <button
                    type="button"
                    disabled={downloading === report.id}
                    onClick={() => handleClientPdf(report.id, report.registrationId)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 text-blue-700 bg-blue-50 px-3 py-1.5 text-xs font-bold hover:bg-blue-100 transition-colors disabled:opacity-50 shrink-0"
                  >
                    <FileText size={13} />
                    {downloading === report.id ? 'Opening…' : 'Payout Ledger PDF'}
                  </button>
                </div>

                {/* Metrics */}
                <MetricGrid items={[
                  ['Investment Received', money(report.investmentPaise)],
                  ['Earned Returns',      money(report.earnedPaise)],
                  ['Wallet Balance',      money(report.walletPaise)],
                  ['Daily Return',        money(report.dailyPaise)],
                  ['Referral Credited',   money(report.referralPaise)],
                ]} />

                {/* Plan history toggle */}
                <button
                  type="button"
                  onClick={() => setExpanded(expanded === report.id ? null : report.id)}
                  className="text-xs font-bold text-blue-700 inline-flex items-center gap-1 hover:underline"
                >
                  <ChevronDown
                    size={14}
                    className={`transition-transform ${expanded === report.id ? 'rotate-180' : ''}`}
                  />
                  Plan history ({report.plans.length})
                </button>

                {expanded === report.id && (
                  <div className="space-y-2 pt-1">
                    {!report.plans.length ? (
                      <p className="text-xs text-slate-400 font-semibold">No paid plans.</p>
                    ) : (
                      report.plans.map(plan => (
                        <div key={plan.id} className="rounded-xl border border-slate-200 bg-[#f8fafc] p-3 text-xs space-y-2">
                          {/* Plan header */}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-black text-sm text-[#0b1e3f]">{plan.name}</span>
                              {plan.requestNumber && (
                                <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                                  {plan.requestNumber}
                                </span>
                              )}
                              {plan.upgradedFromId && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                                  ↑ Upgraded Plan
                                </span>
                              )}
                              {plan.upgradedToId && (
                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                  → Upgraded Away
                                </span>
                              )}
                            </div>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              plan.status === 'active'
                                ? 'bg-emerald-100 text-emerald-700'
                                : plan.status === 'completed'
                                  ? 'bg-blue-100 text-blue-700'
                                  : 'bg-slate-100 text-slate-500'
                            }`}>
                              {plan.status}
                            </span>
                          </div>

                          {/* Amounts row */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            <div className="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                              <p className="text-[10px] font-bold text-slate-400 uppercase">Plan Amount</p>
                              <p className="font-black text-slate-800 text-xs">{money(plan.amountPaise)}</p>
                            </div>
                            <div className="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                              <p className="text-[10px] font-bold text-slate-400 uppercase">Received</p>
                              <p className="font-black text-emerald-700 text-xs">{money(plan.investedPaise)}</p>
                            </div>
                            <div className="bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
                              <p className="text-[10px] font-bold text-slate-400 uppercase">Daily Return</p>
                              <p className="font-black text-blue-700 text-xs">{money(plan.dailyPaise)}</p>
                            </div>
                          </div>

                          {/* Dates grid */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1.5 pt-1 border-t border-slate-200">
                            <DateRow label="Plan Submitted" value={plan.submittedDate} />
                            <DateRow label="Payment Confirmed" value={plan.paymentDate} color="text-emerald-700" />
                            <DateRow label="Plan Activated" value={plan.activationDate} color="text-blue-700" />
                            <DateRow label="Plan Expires" value={plan.deactivationDate} color={plan.status === 'completed' ? 'text-slate-400' : 'text-amber-700'} />
                            {plan.upgradedAt && (
                              <DateRow label="Upgraded On" value={plan.upgradedAt} color="text-violet-700" />
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}

        {/* Pagination */}
        <div className="border-t border-slate-200 p-4 flex items-center justify-between text-sm bg-[#f8fafc]">
          <span className="text-slate-500 font-semibold text-xs">
            {count} clients · Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              disabled={loading || page <= 1}
              onClick={() => setPage(p => p - 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-bold disabled:opacity-40 hover:bg-slate-100 transition-colors"
            >
              Previous
            </button>
            <button
              disabled={loading || page >= totalPages}
              onClick={() => setPage(p => p + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-bold disabled:opacity-40 hover:bg-slate-100 transition-colors"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  )
}

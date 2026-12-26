import React, { useEffect, useState } from 'react'
import { Wallet, TrendingUp, UserCheck, Layers, Receipt, Users, RefreshCw, Download, ChevronDown, Search } from 'lucide-react'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const money = paise => '₹' + (Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })
const cards = [
  ['Overall investment', 'investmentPaise', Wallet, true],
  ['Overall return', 'returnPaise', TrendingUp, true],
  ['Total active clients', 'activeClients', UserCheck],
  ['Total plans', 'totalPlans', Layers],
  ['Total payment requests', 'totalPaymentRequests', Receipt],
  ['Total employees', 'totalEmployees', Users],
]
const colors = ['text-blue-700', 'text-emerald-700', 'text-violet-700', 'text-cyan-700', 'text-amber-700', 'text-rose-700']

function Metrics({ items }) {
  return <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
    {items.map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 p-3">
      <p className="text-xs text-slate-600 font-semibold">{label}</p>
      <p className="text-base font-bold text-slate-900 break-words">{value}</p>
    </div>)}
  </div>
}

export default function DashboardPage() {
  const { token } = useTrading()
  const [summary, setSummary] = useState(null)
  const [reports, setReports] = useState([])
  const [count, setCount] = useState(0)
  const [page, setPage] = useState(1)
  const [input, setInput] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [expanded, setExpanded] = useState(null)
  const [downloading, setDownloading] = useState(null)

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
      if (current) setError(e.message || 'Could not load dashboard report.')
    }).finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [token, page, search, refresh])

  async function download() {
    setDownloading(true)
    setError('')
    try {
      const blob = await api.admin.dashboard.pdf(token)
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'overall-client-investment-report.pdf'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch {
      setError('Could not download the overall report PDF.')
    } finally { setDownloading(null) }
  }

  return <div className="space-y-6">
    <header className="text-[#0b1e3f] py-2 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl sm:text-3xl font-black">Dashboard</h1>
        <p className="text-sm text-slate-600 mt-1">Investment overview and client reports</p>
      </div>
      <button type="button" disabled={loading} onClick={() => setRefresh(v => v + 1)} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 text-blue-900 px-4 py-2 font-bold text-sm disabled:opacity-60">
        <RefreshCw size={16} className={loading ? 'animate-spin' : ''} /> Refresh
      </button>
    </header>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 text-red-700 p-3 text-sm">{error}</div>}
    <section className="rounded-2xl border border-slate-200 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <h2 className="text-xl font-black text-violet-700">Today’s Overview</h2>
        <span className="text-sm font-semibold text-slate-500">{summary?.today?.date || 'IST'}</span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {cards.map(([label, key, Icon, currency], index) => <div key={key} className="rounded-xl border border-slate-200 p-3">
          <Icon size={20} className={colors[index]} />
          <p className="text-xs font-semibold text-slate-600 mt-2">{['Investment received', 'Returns credited', 'New active clients', 'Plans created', 'Payment requests', 'Employees added'][index]}</p>
          <p className={'text-lg sm:text-xl font-black break-words ' + colors[index]}>{!summary?.today ? '—' : currency ? money(summary.today[key]) : Number(summary.today[key] || 0).toLocaleString('en-IN')}</p>
        </div>)}
      </div>
    </section>
    <h2 className="text-xl font-black text-blue-700">Overall Overview</h2>
    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
      {cards.map(([label, key, Icon, currency], index) => <div key={key} className="rounded-2xl border border-slate-200 p-4 sm:p-5">
        <div className={'h-10 w-10 flex items-center justify-center mb-3 ' + colors[index]}><Icon size={21} /></div>
        <p className="text-xs sm:text-sm font-semibold text-slate-600">{label}</p>
        <p className={'text-xl sm:text-2xl font-black break-words ' + colors[index]}>{!summary ? '—' : currency ? money(summary[key]) : Number(summary[key] || 0).toLocaleString('en-IN')}</p>
      </div>)}
    </div>
    <section className="rounded-2xl border border-slate-200 overflow-hidden">
      <div className="p-4 sm:p-6 border-b border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-black text-emerald-700">Client Investment Reports</h2>
          <button type="button" disabled={!!downloading} onClick={download} className="rounded-xl border border-emerald-300 text-emerald-700 px-3 py-2 text-sm font-bold inline-flex items-center gap-2 disabled:opacity-50">
            <Download size={16} /> {downloading ? 'Downloading…' : 'Download Overall PDF'}
          </button>
        </div>
        <p className="text-sm text-slate-600 mt-1">View earnings, wallet, referrals and plan history. Overall PDF includes all clients.</p>
        <form className="flex gap-2 mt-4" onSubmit={e => { e.preventDefault(); setPage(1); setSearch(input.trim()) }}>
          <input value={input} onChange={e => setInput(e.target.value)} placeholder="Search name or registration ID" className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
          <button className="rounded-xl bg-blue-700 text-white px-3 py-2 inline-flex items-center gap-1 text-sm font-bold"><Search size={16} /> Search</button>
          {search && <button type="button" onClick={() => { setInput(''); setSearch(''); setPage(1) }} className="text-sm font-semibold text-blue-700">Clear</button>}
        </form>
      </div>
      {loading ? <p className="p-6 text-sm text-slate-500">Loading reports…</p> : reports.length === 0 ? <p className="p-6 text-sm text-slate-500">No clients found.</p> :
        <div className="divide-y divide-slate-200">
          {reports.map(report => <article key={report.id} className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="font-bold text-[#0b1e3f]">{report.name}</h3><p className="text-xs text-slate-500">{report.registrationId} · {report.status}</p></div>
            </div>
            <Metrics items={[
              ['Investment', money(report.investmentPaise)], ['Earned returns', money(report.earnedPaise)],
              ['Wallet balance', money(report.walletPaise)], ['Daily return', money(report.dailyPaise)],
              ['Referral credited', money(report.referralPaise)],
            ]} />
            <button type="button" onClick={() => setExpanded(expanded === report.id ? null : report.id)} className="text-sm font-bold text-blue-700 inline-flex items-center gap-1">
              <ChevronDown size={16} className={expanded === report.id ? 'rotate-180' : ''} /> Plan history ({report.plans.length})
            </button>
            {expanded === report.id && <div className="space-y-2">
              {!report.plans.length && <p className="text-sm text-slate-500">No paid plans.</p>}
              {report.plans.map(plan => <div key={plan.id} className="rounded-xl border border-slate-200 p-3 text-sm text-slate-700">
                <p className="font-bold text-slate-900">{plan.name} ({money(plan.amountPaise)}) · {plan.status}</p>
                <div className="grid sm:grid-cols-2 gap-1 mt-2">
                  <span>Invested: {money(plan.investedPaise)}</span><span>Daily return: {money(plan.dailyPaise)}</span>
                  <span>Activated: {plan.activationDate || 'Unavailable'}</span><span>Deactivation / expiry: {plan.deactivationDate || 'Unavailable'}</span>
                </div>
              </div>)}
            </div>}
          </article>)}
        </div>}
      <div className="border-t border-slate-200 p-4 flex items-center justify-between text-sm">
        <span className="text-slate-600">{count} clients · Page {page} of {Math.max(1, Math.ceil(count / 20))}</span>
        <div className="flex gap-2">
          <button disabled={loading || page <= 1} onClick={() => setPage(p => p - 1)} className="rounded-lg border px-3 py-1 disabled:opacity-40">Previous</button>
          <button disabled={loading || page * 20 >= count} onClick={() => setPage(p => p + 1)} className="rounded-lg border px-3 py-1 disabled:opacity-40">Next</button>
        </div>
      </div>
    </section>
  </div>
}

import React, { useEffect, useMemo, useState } from 'react'
import {
  Award, Briefcase, CheckCircle2, Gift, IndianRupee,
  RefreshCw, Search, TrendingUp, Users, Target, Wallet, Calendar,
} from 'lucide-react'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

function fmtINR(inr) {
  return `₹${Number(inr || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

function fmtPaise(paise) {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export default function EmployeePortalPage() {
  const { token } = useTrading()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [tab, setTab] = useState('clients') // 'clients' | 'sales' | 'incentives'
  const [clientSearch, setClientSearch] = useState('')

  const loadPortal = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.admin.employees.myPortal(token)
      setData(res.data || null)
    } catch (err) {
      setError(err.message || 'Could not load your employee portal.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) loadPortal()
  }, [token])

  const filteredClients = useMemo(() => {
    const list = data?.clients || []
    const q = clientSearch.trim().toLowerCase()
    if (!q) return list
    return list.filter(c =>
      [c.fullName, c.registrationId, c.mobile, c.email, c.city]
        .some(v => String(v || '').toLowerCase().includes(q))
    )
  }, [data, clientSearch])

  if (loading) {
    return (
      <div className="py-20 flex flex-col items-center justify-center gap-3">
        <RefreshCw className="h-6 w-6 animate-spin text-[#1d4ed8]" />
        <p className="text-xs font-bold text-[#64748b]">Loading your performance dashboard…</p>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="bg-white border border-red-200 rounded-2xl p-6 text-center space-y-3">
        <p className="text-sm font-bold text-red-700">{error || 'Employee profile not found.'}</p>
        <button
          type="button"
          onClick={loadPortal}
          className="px-4 py-2 rounded-xl text-xs font-bold bg-[#0b1e3f] text-white cursor-pointer"
        >
          Retry
        </button>
      </div>
    )
  }

  const { employee, applicableSlabs, currentMonth, summary, monthlyIncentives, soldPlans, rewards } = data
  const nextMin = currentMonth.nextSlab?.minAmountInr || currentMonth.matchedSlab?.maxAmountInr || 100000
  const progressPct = nextMin > 0
    ? Math.min(100, Math.round((currentMonth.businessInr / nextMin) * 100))
    : 100

  return (
    <div className="space-y-5">
      {/* Executive Profile Header */}
      <div className="bg-gradient-to-r from-[#071326] via-[#0b1e3f] to-[#1d4ed8] text-white rounded-2xl p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-amber-400/20 text-amber-300 border border-amber-300/30">
                {employee.employeeCode}
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-400/20 text-emerald-200 border border-emerald-300/30">
                {employee.isActive ? 'Active Employee' : 'Inactive'}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">{employee.fullName}</h1>
            <p className="text-xs text-white/80 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-1"><Briefcase className="h-3.5 w-3.5" /> {employee.designation || 'Sales Executive'}</span>
              {employee.department && <span>· {employee.department}</span>}
              {employee.joiningDate && (
                <span className="inline-flex items-center gap-1"><Calendar className="h-3.5 w-3.5" /> Joined {employee.joiningDate}</span>
              )}
            </p>
          </div>

          <div className="flex items-center gap-3">
            <div className="bg-white/10 border border-white/20 rounded-xl px-4 py-2.5 text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-amber-200">Fixed Monthly Salary</p>
              <p className="text-lg font-black text-white">
                {employee.salaryINR !== null && employee.salaryINR !== undefined ? `${fmtINR(employee.salaryINR)}/mo` : 'As per Offer'}
              </p>
            </div>
            <button
              type="button"
              onClick={loadPortal}
              className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className="h-4 w-4 text-white" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">This Month Sales</p>
            <TrendingUp className="h-4 w-4 text-[#1d4ed8]" />
          </div>
          <p className="text-xl font-black text-[#0b1e3f] mt-1.5">{fmtPaise(currentMonth.businessPaise)}</p>
          <p className="text-[11px] text-[#64748b] mt-0.5">{currentMonth.soldCount} plan(s) · {currentMonth.month}</p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">This Month Incentive</p>
            <IndianRupee className="h-4 w-4 text-[#059669]" />
          </div>
          <p className="text-xl font-black text-[#059669] mt-1.5">{fmtPaise(currentMonth.incentivePaise)}</p>
          <p className="text-[11px] text-[#64748b] mt-0.5">
            {currentMonth.matchedSlab ? `${currentMonth.matchedSlab.title} (${currentMonth.ratePercent}%)` : 'Target not yet reached'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">Total Incentive Paid</p>
            <Wallet className="h-4 w-4 text-[#b45309]" />
          </div>
          <p className="text-xl font-black text-[#0b1e3f] mt-1.5">{fmtPaise(summary.totalIncentivePaidPaise)}</p>
          <p className="text-[11px] text-[#64748b] mt-0.5">
            Total Earned: {fmtPaise(summary.totalIncentiveEarnedPaise)}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748b]">My Clients &amp; All-Time Sales</p>
            <Users className="h-4 w-4 text-[#1d4ed8]" />
          </div>
          <p className="text-xl font-black text-[#0b1e3f] mt-1.5">{summary.totalClientsCount} Clients</p>
          <p className="text-[11px] text-[#64748b] mt-0.5">
            Total Business: {fmtPaise(summary.totalBusinessPaise)}
          </p>
        </div>
      </div>

      {/* Monthly Target & Slab Progress */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-[#0b1e3f] flex items-center gap-2">
              <Target className="h-4 w-4 text-[#1d4ed8]" /> Monthly Target &amp; Incentive Slabs ({currentMonth.month})
            </h2>
            <p className="text-xs text-[#64748b] mt-0.5">
              {currentMonth.nextSlab
                ? `Sell ${fmtINR(Math.max(0, currentMonth.nextSlab.minAmountInr - currentMonth.businessInr))} more this month to unlock ${currentMonth.nextSlab.ratePercent}% (${currentMonth.nextSlab.title}).`
                : 'Congratulations! You have reached the highest incentive slab for this month.'}
            </p>
          </div>
          <span className="text-xs font-black text-[#1d4ed8]">{progressPct}% of {fmtINR(nextMin)}</span>
        </div>

        <div className="w-full h-2.5 bg-[#f1f5f9] rounded-full overflow-hidden">
          <div
            className="h-full bg-gradient-to-r from-[#1d4ed8] to-[#059669] rounded-full transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          {applicableSlabs.map(slab => {
            const isCurrent = currentMonth.matchedSlab?.id === slab.id
            return (
              <div
                key={slab.id}
                className={`rounded-xl border p-3 transition-all ${
                  isCurrent
                    ? 'border-[#059669] bg-emerald-50/70 ring-1 ring-[#059669]'
                    : 'border-[#e2e8f0] bg-[#f8fafc]'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#0b1e3f]">{slab.title}</span>
                  {isCurrent && <CheckCircle2 className="h-4 w-4 text-[#059669]" />}
                </div>
                <p className="text-[11px] text-[#64748b] mt-0.5">
                  {fmtINR(slab.minAmountInr)} – {slab.maxAmountInr ? fmtINR(slab.maxAmountInr) : 'Above'}
                </p>
                <p className="text-sm font-black text-[#059669] mt-1.5">{slab.ratePercent}% Incentive</p>
              </div>
            )
          })}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 bg-white p-2 rounded-2xl border border-[#e2e8f0]">
        {[
          { id: 'clients',    label: `My Clients (${data.clients.length})`,                 icon: Users },
          { id: 'sales',      label: `My Sales (${soldPlans.length})`,                      icon: TrendingUp },
          { id: 'incentives', label: `Incentives & Gifts (${rewards.length})`,              icon: Award },
        ].map(({ id, label, icon: Icon }) => (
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

      {/* TAB: MY CLIENTS */}
      {tab === 'clients' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2 bg-white p-3.5 rounded-2xl border border-[#e2e8f0]">
            <Search className="h-4 w-4 text-[#64748b] shrink-0" />
            <input
              value={clientSearch}
              onChange={e => setClientSearch(e.target.value)}
              placeholder="Search your clients by name, registration ID, mobile, or city…"
              className="flex-1 text-xs text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none"
            />
          </div>

          <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
            {filteredClients.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#64748b]">No clients assigned to you yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Contact</th>
                      <th className="py-3 px-4">KYC Status</th>
                      <th className="py-3 px-4">Plans</th>
                      <th className="py-3 px-4 text-right">Total Business</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f1f5f9]">
                    {filteredClients.map(c => (
                      <tr key={c.id} className="hover:bg-[#f8fafc]">
                        <td className="py-3 px-4">
                          <p className="font-bold text-[#0f172a]">{c.fullName}</p>
                          <p className="font-mono text-[10px] font-bold text-[#1d4ed8]">{c.registrationId}</p>
                        </td>
                        <td className="py-3 px-4 text-[#475569]">
                          <p>{c.mobile}</p>
                          <p className="text-[11px] text-[#94a3b8]">{c.email}</p>
                        </td>
                        <td className="py-3 px-4">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                            c.kycStatus === 'verified'
                              ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                              : c.kycStatus === 'rejected'
                              ? 'bg-red-50 text-red-600 border-red-200'
                              : 'bg-amber-50 text-[#b45309] border-amber-200'
                          }`}>
                            {c.kycStatus}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-bold text-[#0b1e3f]">{c.plansCount}</td>
                        <td className="py-3 px-4 text-right font-extrabold text-[#059669]">
                          {fmtPaise(c.totalBusinessPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: MY SALES */}
      {tab === 'sales' && (
        <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
          {soldPlans.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#64748b]">No verified plan sales recorded yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                    <th className="py-3 px-4">Request ID</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {soldPlans.map(s => (
                    <tr key={s.id} className="hover:bg-[#f8fafc]">
                      <td className="py-3 px-4 font-mono font-bold text-[#1d4ed8]">{s.requestNumber || '—'}</td>
                      <td className="py-3 px-4">
                        <p className="font-bold text-[#0f172a]">{s.clientName}</p>
                        <p className="text-[10px] text-[#64748b] font-mono">{s.registrationId}</p>
                      </td>
                      <td className="py-3 px-4 font-semibold text-[#334155]">{s.planName}</td>
                      <td className="py-3 px-4 text-[#64748b]">
                        {s.soldAt ? new Date(s.soldAt).toLocaleDateString('en-IN') : '—'}
                      </td>
                      <td className="py-3 px-4 text-right font-extrabold text-[#059669]">
                        {fmtPaise(s.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: MONTHLY INCENTIVES & GIFTS */}
      {tab === 'incentives' && (
        <div className="space-y-5">
          {/* Monthly Incentives Table */}
          <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#e2e8f0]">
              <h3 className="text-sm font-black text-[#0b1e3f]">Monthly Incentive History</h3>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#e2e8f0] text-[10px] font-bold uppercase tracking-wider text-[#64748b]">
                    <th className="py-3 px-4">Month</th>
                    <th className="py-3 px-4">Verified Sales</th>
                    <th className="py-3 px-4">Achieved Slab</th>
                    <th className="py-3 px-4">Earned Incentive</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {monthlyIncentives.map(m => (
                    <tr key={m.month} className="hover:bg-[#f8fafc]">
                      <td className="py-3 px-4 font-bold text-[#0b1e3f]">{m.month}</td>
                      <td className="py-3 px-4 font-semibold text-[#334155]">
                        {fmtPaise(m.businessPaise)} <span className="text-[#64748b]">({m.soldCount})</span>
                      </td>
                      <td className="py-3 px-4">
                        {m.matchedSlab ? `${m.matchedSlab.title} (${m.ratePercent}%)` : 'Below Target'}
                      </td>
                      <td className="py-3 px-4 font-black text-[#059669]">{fmtPaise(m.incentivePaise)}</td>
                      <td className="py-3 px-4">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                          m.payoutStatus === 'paid'
                            ? 'bg-emerald-50 text-[#059669] border-emerald-200'
                            : m.payoutStatus === 'approved'
                            ? 'bg-blue-50 text-[#1d4ed8] border-blue-200'
                            : 'bg-amber-50 text-[#b45309] border-amber-200'
                        }`}>
                          {m.payoutStatus}
                        </span>
                        {m.paymentReference && (
                          <p className="text-[10px] text-[#64748b] font-mono mt-0.5">Ref: {m.paymentReference}</p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Gifts & Prizes */}
          <div className="bg-white border border-[#e2e8f0] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#e2e8f0] flex items-center gap-2">
              <Gift className="h-4 w-4 text-[#b45309]" />
              <h3 className="text-sm font-black text-[#0b1e3f]">My Gifts, Prizes &amp; Bonuses</h3>
            </div>
            {rewards.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#64748b]">No gifts or prizes awarded yet.</div>
            ) : (
              <div className="divide-y divide-[#f1f5f9]">
                {rewards.map(r => (
                  <div key={r.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-sm text-[#0b1e3f]">{r.title}</p>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-50 text-[#b45309] border border-amber-200">
                          {r.rewardType}
                        </span>
                      </div>
                      <p className="text-xs text-[#64748b] mt-0.5">Month: {r.month}{r.reason ? ` · ${r.reason}` : ''}</p>
                    </div>
                    <div className="text-right">
                      {r.valueInr > 0 && <p className="font-black text-sm text-[#059669]">{fmtINR(r.valueInr)}</p>}
                      <span className="text-[10px] font-bold uppercase text-[#64748b]">{r.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

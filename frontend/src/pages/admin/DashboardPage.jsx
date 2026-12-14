import React, { useEffect, useState } from 'react'
import {
  Users, UserCheck, FileSearch, TrendingUp, CheckCircle2,
  XCircle, Clock, Wallet, MessageSquare, RefreshCw,
  ArrowRight, Shield, AlertCircle, ChevronRight, Activity, Calendar,
  Sparkles, IndianRupee, FileSpreadsheet
} from 'lucide-react'
import StatCard from '../../components/ui/StatCard.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'
import { Link } from 'react-router-dom'

function fmtINR(paise) {
  if (paise === null || paise === undefined) return '₹0'
  return `₹${(Number(paise) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

export default function DashboardPage() {
  const { token, user } = useTrading()
  const [stats,          setStats]          = useState(null)
  const [todayStats,     setTodayStats]     = useState(null)
  const [recentRequests, setRecentRequests] = useState([])
  const [loading,        setLoading]        = useState(true)
  const [refreshing,     setRefreshing]     = useState(false)
  const [error,          setError]          = useState('')

  const isEmployee = user?.role === 'employee'

  const fetchData = async () => {
    if (!token) return
    setError('')
    try {
      const [statsRes, reqsRes, payRes] = await Promise.all([
        api.admin.stats(token),
        api.admin.planRequests.list(token, 'pageSize=6').catch(() => null),
        api.admin.paymentRequests.list(token, 'pageSize=1').catch(() => null),
      ])
      setStats(statsRes.data || null)
      if (reqsRes) {
        setRecentRequests(reqsRes.data?.requests || [])
      }
      if (payRes) {
        setTodayStats(payRes.data?.todayStats || null)
      }
    } catch {
      setError('Could not load dashboard statistics. Please check your network connection.')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [token])

  const handleRefresh = () => {
    setRefreshing(true)
    fetchData()
  }

  // Calculations for Payment Distribution Chart
  const successP = Number(stats?.successPayments || 0)
  const pendingP = Number(stats?.pendingPayments || 0)
  const failedP  = Number(stats?.failedPayments || 0)
  const totalP   = successP + pendingP + failedP || 1

  const successPercent = Math.round((successP / totalP) * 100)
  const pendingPercent = Math.round((pendingP / totalP) * 100)
  const failedPercent  = Math.max(0, 100 - successPercent - pendingPercent)

  const todayFormatted = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Kolkata',
  })

  const displayName = user?.fullName
    || [user?.first_name || user?.firstName, user?.last_name || user?.lastName].filter(Boolean).join(' ')
    || user?.email
    || 'Administrator'

  return (
    <div className="space-y-5 sm:space-y-7">

      {/* ── Executive Hero Banner ── */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#0b1e3f] via-[#132d5e] to-[#1d4ed8] text-white p-5 sm:p-7 shadow-lg border border-blue-900/40">
        <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-white/5 blur-2xl pointer-events-none" />
        <div className="absolute -left-10 -bottom-16 h-44 w-44 rounded-full bg-amber-400/10 blur-2xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div className="space-y-2 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-amber-200 backdrop-blur-xs">
              <Calendar className="h-3.5 w-3.5 text-amber-300 shrink-0" />
              <span className="truncate">{todayFormatted}</span>
            </div>

            <h1 className="text-xl sm:text-3xl font-black tracking-tight text-white">
              Welcome back, {displayName}
            </h1>
            <p className="text-xs sm:text-sm text-blue-100/90 max-w-2xl leading-relaxed">
              Live operations overview for <span className="font-bold text-white">Javitri Trading Service Pvt. Ltd.</span> — track client enrollments, today&apos;s payout settlements, and KYC compliance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <Link
              to="/admin/payment-requests"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0b1e3f] text-xs font-black shadow-md transition-all"
            >
              <Wallet className="h-4 w-4" />
              <span>Today&apos;s Payouts</span>
              {todayStats?.todayPendingCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-[#0b1e3f] text-amber-300 text-[10px] font-black">
                  {todayStats.todayPendingCount}
                </span>
              )}
            </Link>

            <Link
              to="/admin/payout-reports"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/20 text-xs font-bold backdrop-blur-xs transition-all"
            >
              <FileSpreadsheet className="h-4 w-4" />
              <span>Passbook Ledger</span>
            </Link>

            <button
              onClick={handleRefresh}
              disabled={refreshing || loading}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white text-[#0b1e3f] hover:bg-blue-50 text-xs font-extrabold shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#1d4ed8] ${refreshing ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl p-4 bg-red-50 border border-red-200 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-red-700">Notice</p>
            <p className="text-xs text-red-600 mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {/* ── Today's Live Payout Settlement Pulse ── */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3.5 mb-3.5 border-b border-[#f1f5f9]">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <h2 className="text-xs sm:text-sm font-black text-[#0b1e3f] uppercase tracking-wider">
              Today&apos;s Client Payment Requests ({todayStats?.todayDate || 'Today'})
            </h2>
          </div>
          <Link
            to="/admin/payment-requests"
            className="text-xs font-extrabold text-[#1d4ed8] hover:text-[#0b1e3f] inline-flex items-center gap-1"
          >
            <span>Open Payment Queue</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-[#f8fafc] border border-blue-200 p-3.5">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#1d4ed8]">Wallet Credited Today</p>
            <p className="text-lg sm:text-2xl font-black text-[#0b1e3f] mt-1">
              {todayStats ? `${todayStats.todayWalletCreditedClientsCount} / ${todayStats.totalClientsCount} Clients` : '—'}
            </p>
            <p className="text-[11px] font-bold text-[#1d4ed8] mt-0.5 truncate">
              {todayStats ? fmtINR(todayStats.todayWalletCreditedAmountPaise) : 'Loading…'}
            </p>
          </div>

          <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-3.5">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#0f172a]">Requests Received</p>
            <p className="text-lg sm:text-2xl font-black text-[#0b1e3f] mt-1">
              {todayStats ? `${todayStats.todayRequestedClientsCount} Clients` : '—'}
            </p>
            <p className="text-[11px] font-medium text-[#64748b] mt-0.5 truncate">
              {todayStats ? `${todayStats.todayTotalCount} req (${todayStats.todayPendingCount} unpaid)` : 'Loading…'}
            </p>
          </div>

          <Link
            to="/admin/payment-requests?view=awaiting"
            className="rounded-xl bg-gradient-to-br from-amber-50 to-orange-50/70 border border-amber-300 p-3.5 hover:shadow-md transition-all"
          >
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-amber-800">Pending (Wallet Added)</p>
            <p className="text-lg sm:text-2xl font-black text-amber-950 mt-1">
              {todayStats ? `${todayStats.todayAwaitingRequestClientsCount} Clients` : '—'}
            </p>
            <p className="text-[11px] font-bold text-amber-800 mt-0.5 truncate">
              {todayStats
                ? `${fmtINR(todayStats.todayAwaitingRequestAmountPaise)} · Request not submitted`
                : 'Loading…'}
            </p>
          </Link>

          <div className="rounded-xl bg-emerald-50/60 border border-emerald-200 p-3.5">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#059669]">Today Paid</p>
            <p className="text-lg sm:text-2xl font-black text-[#0b1e3f] mt-1">
              {todayStats ? `${todayStats.todayPaidCount} Req` : '—'}
            </p>
            <p className="text-[11px] font-bold text-[#059669] mt-0.5 truncate">
              {todayStats ? fmtINR(todayStats.todayPaidAmountPaise) : 'Loading…'}
            </p>
          </div>
        </div>
      </div>

      {/* ── Top Summary Grid ── */}
      <div>
        <div className="flex items-center justify-between mb-3.5">
          <h2 className="text-xs sm:text-sm font-black text-[#0b1e3f] uppercase tracking-wider flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#1d4ed8]" /> Key Performance Metrics
          </h2>
          <span className="text-[11px] font-semibold text-[#64748b] hidden sm:inline">Real-Time Database Sync</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          <StatCard icon={UserCheck}    label="Total Clients"       value={stats?.totalClients}      color="teal"    loading={loading} subtitle="Registered" />
          <StatCard icon={TrendingUp}   label="Plan Requests"       value={stats?.totalPlanRequests} color="blue"    loading={loading} subtitle="Subscribed" />
          <StatCard icon={CheckCircle2} label="Payment Success"     value={stats?.successPayments}   color="emerald" loading={loading} subtitle="Settled" />
          <StatCard icon={Clock}        label="Pending Payment"     value={stats?.pendingPayments}   color="amber"   loading={loading} subtitle="Awaiting" />
          <StatCard icon={XCircle}      label="Payment Failed"      value={stats?.failedPayments}    color="red"     loading={loading} subtitle="Declined" />
          <StatCard icon={FileSearch}   label="Pending KYC"         value={stats?.pendingKyc}        color="amber"   loading={loading} subtitle="Review" />
          <StatCard icon={IndianRupee}  label="Daily Payouts"       value={stats?.totalDailyPayouts} color="emerald" loading={loading} subtitle="Disbursed" />
          <StatCard icon={Wallet}       label="Client Pay Req"      value={stats?.pendingClientPaymentRequests} color="amber" loading={loading} subtitle="Open Queue" />
          {!isEmployee && (
            <StatCard icon={Users}      label="Active Employees"    value={stats?.activeEmployees}   color="blue"    loading={loading} subtitle="Staff" />
          )}
          {!isEmployee && (
            <StatCard icon={MessageSquare} label="New Messages"     value={stats?.newContactMessages} color="violet" loading={loading} subtitle="Enquiries" />
          )}
        </div>
      </div>

      {/* ── Charts & Visual Analytics Section ── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">

        {/* 1. Payment Distribution Donut Chart */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#f1f5f9]">
              <h3 className="text-xs sm:text-sm font-black text-[#0f172a] uppercase tracking-wider">Payment Status Ratio</h3>
              <span className="text-[11px] font-bold text-[#059669] bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                {stats?.totalPlanRequests || 0} Orders
              </span>
            </div>

            <div className="flex items-center justify-center py-3">
              <div className="relative w-36 h-36 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <circle cx="18" cy="18" r="15.915" fill="none" stroke="#f1f5f9" strokeWidth="3.5" />
                  <circle cx="18" cy="18" r="15.915" fill="none" stroke="#059669" strokeWidth="3.5"
                    strokeDasharray={`${successPercent} ${100 - successPercent}`}
                    strokeDashoffset="0" strokeLinecap="round" />
                  <circle cx="18" cy="18" r="15.915" fill="none" stroke="#d97706" strokeWidth="3.5"
                    strokeDasharray={`${pendingPercent} ${100 - pendingPercent}`}
                    strokeDashoffset={`-${successPercent}`} strokeLinecap="round" />
                  <circle cx="18" cy="18" r="15.915" fill="none" stroke="#dc2626" strokeWidth="3.5"
                    strokeDasharray={`${failedPercent} ${100 - failedPercent}`}
                    strokeDashoffset={`-${successPercent + pendingPercent}`} strokeLinecap="round" />
                </svg>
                <div className="absolute text-center">
                  <span className="text-2xl font-black text-[#0f172a]">{successPercent}%</span>
                  <p className="text-[10px] text-[#64748b] font-bold uppercase">Success</p>
                </div>
              </div>
            </div>

            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-[#059669]" />
                  <span className="font-semibold text-[#334155]">Successful Payments</span>
                </div>
                <span className="font-bold text-[#0f172a]">{successP} ({successPercent}%)</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-[#d97706]" />
                  <span className="font-semibold text-[#334155]">Pending Approvals</span>
                </div>
                <span className="font-bold text-[#0f172a]">{pendingP} ({pendingPercent}%)</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full bg-[#dc2626]" />
                  <span className="font-semibold text-[#334155]">Failed / Rejected</span>
                </div>
                <span className="font-bold text-[#0f172a]">{failedP} ({failedPercent}%)</span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#f1f5f9]">
            <Link to="/admin/plan-requests" className="text-xs font-bold text-[#1d4ed8] hover:text-[#0b1e3f] hover:underline flex items-center justify-between">
              <span>View All Plan Subscriptions</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* 2. Operations Breakdown Bar Chart */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#f1f5f9]">
              <h3 className="text-xs sm:text-sm font-black text-[#0b1e3f] uppercase tracking-wider">Operational Pipeline</h3>
              <span className="text-[11px] font-semibold text-[#64748b]">Workload</span>
            </div>

            <div className="space-y-4 pt-1">
              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-[#334155]">Clients Enrolled</span>
                  <span className="text-[#0b1e3f] font-bold">{stats?.totalClients || 0}</span>
                </div>
                <div className="h-2.5 w-full bg-[#f1f5f9] rounded-full overflow-hidden">
                  <div className="h-full bg-[#1d4ed8] rounded-full transition-all" style={{ width: `${Math.min(100, ((stats?.totalClients || 0) / 50) * 100)}%` }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-[#334155]">Active Subscriptions</span>
                  <span className="text-[#0b1e3f] font-bold">{stats?.successPayments || 0}</span>
                </div>
                <div className="h-2.5 w-full bg-[#f1f5f9] rounded-full overflow-hidden">
                  <div className="h-full bg-[#059669] rounded-full transition-all" style={{ width: `${Math.min(100, ((stats?.successPayments || 0) / Math.max(1, stats?.totalPlanRequests || 1)) * 100)}%` }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-[#334155]">Pending KYC Documents</span>
                  <span className="text-[#d97706] font-bold">{stats?.pendingKyc || 0}</span>
                </div>
                <div className="h-2.5 w-full bg-[#f1f5f9] rounded-full overflow-hidden">
                  <div className="h-full bg-[#d97706] rounded-full transition-all" style={{ width: `${Math.min(100, ((stats?.pendingKyc || 0) / Math.max(1, stats?.totalClients || 1)) * 100)}%` }} />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold mb-1.5">
                  <span className="text-[#334155]">Daily Payout Cycles Disbursed</span>
                  <span className="text-[#0b1e3f] font-bold">{stats?.totalDailyPayouts || 0}</span>
                </div>
                <div className="h-2.5 w-full bg-[#f1f5f9] rounded-full overflow-hidden">
                  <div className="h-full bg-[#0b1e3f] rounded-full transition-all" style={{ width: `${Math.min(100, ((stats?.totalDailyPayouts || 0) / 100) * 100)}%` }} />
                </div>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#f1f5f9]">
            <Link to="/admin/kyc-review" className="text-xs font-bold text-[#1d4ed8] hover:text-[#0b1e3f] hover:underline flex items-center justify-between">
              <span>Review Pending KYC Queue</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* 3. System Health & Compliance Card */}
        <div className="bg-white border border-[#e2e8f0] rounded-2xl p-5 sm:p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#f1f5f9]">
              <h3 className="text-xs sm:text-sm font-black text-[#0b1e3f] uppercase tracking-wider">Compliance &amp; Security</h3>
              <Shield className="h-4 w-4 text-[#1d4ed8]" />
            </div>

            <div className="space-y-3 pt-1">
              <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0] flex items-start gap-3">
                <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-[#0b1e3f]">Daily Wallet Engine Active</p>
                  <p className="text-[11px] text-[#64748b]">Auto-credits 9:00 AM IST returns for active plans &amp; upgrades.</p>
                </div>
              </div>

              <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0] flex items-start gap-3">
                <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold text-[#0b1e3f]">Audit &amp; Passbook Ledger Sync</p>
                  <p className="text-[11px] text-[#64748b]">Every paid payout &amp; plan upgrade maintains full trail.</p>
                </div>
              </div>

              <div className="p-3 bg-[#f8fafc] rounded-xl border border-[#e2e8f0] flex items-start gap-3">
                <Sparkles className="h-4 w-4 text-[#b45309] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#0b1e3f]">CIN &amp; GST Compliance</p>
                  <p className="text-[11px] text-[#64748b] break-all">U66190GJ2026PTC183862 | 09AAHCJ6166E1ZD</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Recent Plan Requests Table & Mobile Cards ── */}
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-xs overflow-hidden">
        <div className="p-4 sm:p-6 border-b border-[#e2e8f0] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base font-black text-[#0b1e3f] tracking-tight">Recent Client Plan Requests</h2>
            <p className="text-xs text-[#64748b] font-medium mt-0.5">Latest investment enrollments and payment submissions</p>
          </div>
          <Link
            to="/admin/plan-requests"
            className="text-xs font-bold text-[#1d4ed8] hover:text-[#0b1e3f] hover:underline flex items-center gap-1 shrink-0"
          >
            <span>View All</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        {recentRequests.length === 0 ? (
          <div className="p-10 sm:p-12 text-center text-sm text-[#64748b]">
            <TrendingUp className="h-8 w-8 text-[#94a3b8] mx-auto mb-2 opacity-50" />
            <p className="font-semibold text-[#0b1e3f]">No recent plan requests available</p>
            <p className="text-xs text-[#94a3b8] mt-1">New requests submitted from the public site will appear here.</p>
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[#f1f5f9]">
              {recentRequests.map((req) => {
                const statusColors = {
                  success: 'bg-emerald-50 text-[#059669] border-emerald-200',
                  pending: 'bg-amber-50 text-amber-800 border-amber-200',
                  failed:  'bg-red-50 text-[#dc2626] border-red-200',
                }
                const pillClass = statusColors[req.paymentStatus] || 'bg-gray-100 text-gray-700 border-gray-200'
                return (
                  <div key={req.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-black text-sm text-[#0b1e3f] truncate">{req.clientName || 'Client'}</p>
                        <p className="text-[11px] font-mono text-[#059669] font-bold">
                          {req.requestNumber || req.id.slice(0, 8)} · {req.clientMobile || req.clientEmail || '—'}
                        </p>
                      </div>
                      <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold border capitalize shrink-0 ${pillClass}`}>
                        {req.paymentStatus || 'pending'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="font-bold text-[#0b1e3f]">
                        {req.planName || 'Plan'} ({fmtINR(req.dealAmount)})
                      </span>
                      <span className="text-[#64748b]">
                        {req.createdAt ? new Date(req.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }) : '—'}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f8fafc] text-[#0b1e3f] font-black uppercase tracking-wider border-b border-[#e2e8f0]">
                  <tr>
                    <th className="py-3.5 px-6">Client / Investor</th>
                    <th className="py-3.5 px-6">Request #</th>
                    <th className="py-3.5 px-6">Selected Plan</th>
                    <th className="py-3.5 px-6">Plan Amount</th>
                    <th className="py-3.5 px-6">Payment Status</th>
                    <th className="py-3.5 px-6">Date</th>
                    <th className="py-3.5 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#f1f5f9]">
                  {recentRequests.map((req) => {
                    const statusColors = {
                      success: 'bg-emerald-50 text-[#059669] border-emerald-200',
                      pending: 'bg-amber-50 text-amber-800 border-amber-200',
                      failed:  'bg-red-50 text-[#dc2626] border-red-200',
                    }
                    const pillClass = statusColors[req.paymentStatus] || 'bg-gray-100 text-gray-700 border-gray-200'

                    return (
                      <tr key={req.id} className="hover:bg-[#f8fafc] transition-colors">
                        <td className="py-4 px-6">
                          <p className="font-black text-[#0b1e3f] text-sm">{req.clientName || 'Client'}</p>
                          <p className="text-[11px] text-[#64748b]">{req.clientMobile || req.clientEmail || '—'}</p>
                        </td>
                        <td className="py-4 px-6 font-mono font-bold text-[#059669]">
                          {req.requestNumber || req.id.slice(0, 8)}
                        </td>
                        <td className="py-4 px-6 font-bold text-[#0b1e3f]">
                          {req.planName || 'Plan'}
                        </td>
                        <td className="py-4 px-6 font-extrabold text-[#0b1e3f]">
                          {fmtINR(req.dealAmount)}
                        </td>
                        <td className="py-4 px-6">
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-bold border capitalize ${pillClass}`}>
                            {req.paymentStatus || 'pending'}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-[#64748b]">
                          {req.createdAt ? new Date(req.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                        </td>
                        <td className="py-4 px-6 text-right">
                          <Link
                            to="/admin/plan-requests"
                            className="inline-flex items-center gap-1 text-xs font-bold text-[#1d4ed8] hover:text-[#0b1e3f] hover:underline"
                          >
                            Manage <ChevronRight className="h-3 w-3" />
                          </Link>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* ── Quick Administrative Actions ── */}
      <div>
        <h2 className="text-xs sm:text-sm font-black text-[#0b1e3f] uppercase tracking-wider mb-3.5">
          Administrative Shortcuts
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          <QuickAction
            to="/admin/plan-requests"
            title="Plan Requests & Settlements"
            desc="Manage client investment requests, verify payment status, and track plan upgrades."
            color="blue"
            icon={TrendingUp}
          />
          <QuickAction
            to="/admin/payment-requests"
            title="Client Payment Requests"
            desc="Review and settle today's pending payout requests submitted by clients."
            color="amber"
            icon={Wallet}
          />
          <QuickAction
            to="/admin/payout-reports"
            title="Payout Reports & Ledger"
            desc="Filter paid clients and export passbook-style payout ledger PDFs."
            color="emerald"
            icon={FileSpreadsheet}
          />
          <QuickAction
            to="/admin/clients"
            title="Client Accounts & KYC"
            desc="Browse client registry, inspect KYC documents, or send welcome emails."
            color="teal"
            icon={UserCheck}
          />
          <QuickAction
            to="/admin/kyc-review"
            title="KYC Document Verification"
            desc="Review submitted identity documents and apply regulatory approval decisions."
            color="amber"
            icon={FileSearch}
          />
          {!isEmployee && (
            <QuickAction
              to="/admin/employees"
              title="Employee Management"
              desc="Create, manage, and configure role authorizations for operations staff."
              color="blue"
              icon={Users}
            />
          )}
          {!isEmployee && (
            <QuickAction
              to="/admin/contact-messages"
              title="Enquiries & Messages"
              desc="View incoming corporate messages from the public contact form."
              color="violet"
              icon={MessageSquare}
            />
          )}
          {!isEmployee && (
            <QuickAction
              to="/admin/plans"
              title="Investment Plans Setup"
              desc="Configure and publish investment plans and compliance parameters."
              color="emerald"
              icon={TrendingUp}
            />
          )}
        </div>
      </div>

    </div>
  )
}

function QuickAction({ to, title, desc, color, icon: Icon }) {
  const colors = {
    blue:    { icon: '#1d4ed8', bg: '#eff6ff', border: '#bfdbfe' },
    emerald: { icon: '#059669', bg: '#ecfdf5', border: '#d1fae5' },
    teal:    { icon: '#0d9488', bg: '#f0fdfa', border: '#ccfbf1' },
    amber:   { icon: '#b45309', bg: '#fffbeb', border: '#fde68a' },
    violet:  { icon: '#0b1e3f', bg: '#f8fafc', border: '#e2e8f0' },
  }
  const c = colors[color] || colors.blue

  return (
    <Link
      to={to}
      className="group block p-4 sm:p-5 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs hover:shadow-md hover:border-[#1d4ed8] transition-all"
    >
      <div className="flex items-start gap-3.5 sm:gap-4">
        <div
          className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105"
          style={{ background: c.bg, border: `1px solid ${c.border}` }}
        >
          <Icon className="h-5 w-5" style={{ color: c.icon }} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-black text-[#0b1e3f] group-hover:text-[#1d4ed8] transition-colors">
            {title}
          </p>
          <p className="text-xs text-[#64748b] mt-1 leading-relaxed font-medium">
            {desc}
          </p>
        </div>
      </div>
    </Link>
  )
}

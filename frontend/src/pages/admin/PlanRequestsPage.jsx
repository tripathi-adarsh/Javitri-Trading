import React, { useEffect, useState } from 'react'
import { RefreshCw, ChevronDown, ChevronUp, Plus, CheckCircle2, XCircle, Clock, TrendingUp, Wallet, User, Calendar, CreditCard, ArrowUpCircle, X, ArrowRight } from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import CompanyBankCard from '../../components/CompanyBankCard.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const PAY_COLOR = { pending: 'amber', success: 'emerald', failed: 'red' }
const STATUS_COLOR = { pending: 'amber', active: 'emerald', completed: 'blue', cancelled: 'red' }

function fmt(paise) {
  if (!paise) return '—'
  return '₹' + (Number(paise) / 100).toLocaleString('en-IN')
}

function fmtDate(iso) {
  if (!iso) return '—'
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return iso
  }
}

/* ── Upgrade Plan Modal (Employee / Admin) ── */
function UpgradePlanModal({ request, token, onClose, onUpgraded }) {
  const [plans, setPlans]               = useState([])
  const [loadingPlans, setLoadingPlans] = useState(true)
  const [targetSlug, setTargetSlug]     = useState('')
  const [txId, setTxId]                 = useState('')
  const [payAmountINR, setPayAmountINR] = useState('')
  const [notes, setNotes]               = useState('')
  const [activateNow, setActivateNow]   = useState(true)
  const [showBank, setShowBank]         = useState(false)
  const [submitting, setSubmitting]     = useState(false)
  const [err, setErr]                   = useState('')

  const currentDealPaise = Number(request?.dealAmount || 0)

  useEffect(() => {
    let active = true
    setLoadingPlans(true)
    api.plans.list()
      .then(res => {
        if (!active) return
        const raw = res?.data?.plans || []
        const higher = raw
          .map(p => ({
            slug: p.slug,
            name: p.name,
            dealPaise: Math.round(Number(p.dealAmountINR || 0) * 100),
            dailyPaise: Math.round(Number(p.associatedValueINR || p.dailyReturn || 0) * 100),
          }))
          .filter(p => p.dealPaise > currentDealPaise)
          .sort((a, b) => a.dealPaise - b.dealPaise)
        setPlans(higher)
        if (higher.length > 0) {
          setTargetSlug(higher[0].slug)
          const diffINR = Math.round((higher[0].dealPaise - currentDealPaise) / 100)
          setPayAmountINR(String(diffINR))
        }
      })
      .catch(() => setErr('Failed to load plans'))
      .finally(() => { if (active) setLoadingPlans(false) })
    return () => { active = false }
  }, [currentDealPaise])

  const selectedTarget = plans.find(p => p.slug === targetSlug) || null
  const diffPaise = selectedTarget ? Math.max(0, selectedTarget.dealPaise - currentDealPaise) : 0

  const handlePlanChange = (slug) => {
    setTargetSlug(slug)
    const found = plans.find(p => p.slug === slug)
    if (found) {
      setPayAmountINR(String(Math.round((found.dealPaise - currentDealPaise) / 100)))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!targetSlug) { setErr('Please select a higher plan to upgrade.'); return }
    setSubmitting(true)
    setErr('')
    try {
      await api.admin.planRequests.upgrade(request.id, {
        targetPlanSlug: targetSlug,
        transactionId: txId.trim() || undefined,
        paymentAmount: payAmountINR !== '' && Number(payAmountINR) >= 0 ? Math.round(Number(payAmountINR) * 100) : undefined,
        markPaymentSuccess: activateNow,
        notes: notes.trim() || undefined,
      }, token)
      onUpgraded()
      onClose()
    } catch (e2) {
      setErr(e2.message || 'Plan upgrade failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" onClick={onClose}>
      <div className="relative w-full max-w-lg rounded-3xl bg-white border border-[#e2e8f0] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2e8f0] bg-white shrink-0">
          <div>
            <h3 className="text-base font-black text-[#0b1e3f] flex items-center gap-2">
              <ArrowUpCircle className="h-4 w-4 text-[#1d4ed8]" /> Upgrade Client Plan
            </h3>
            <p className="text-xs text-[#64748b]">{request.clientName} · {request.requestNumber}</p>
          </div>
          <button type="button" onClick={onClose} className="h-8 w-8 rounded-full flex items-center justify-center text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="rounded-xl p-3.5 bg-[#f8fafc] border border-[#e2e8f0] text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-[#64748b] font-semibold">Current Active Plan</span>
              <span className="font-extrabold text-[#0b1e3f]">{request.planName} ({fmt(request.dealAmount)})</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748b] font-semibold">Current Daily Payout</span>
              <span className="font-bold text-[#059669]">{fmt(request.dailyAmount)} / day</span>
            </div>
            <p className="text-[11px] text-[#475569] pt-1.5 border-t border-[#e2e8f0]">
              ℹ Previous plan record ({request.requestNumber}) and its payout history will remain completely preserved for full audit tracking. You can upgrade further anytime, but downgrades are not allowed.
            </p>
          </div>

          {loadingPlans ? (
            <p className="text-xs text-[#64748b] text-center py-4">Loading higher plans…</p>
          ) : plans.length === 0 ? (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3 font-semibold">
              This client is already on the highest available plan.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-[#0f172a] uppercase mb-1.5">Select Upgrade Plan</label>
                <select
                  value={targetSlug}
                  onChange={e => handlePlanChange(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white border border-[#cbd5e1] text-[#0f172a]"
                >
                  {plans.map(p => (
                    <option key={p.slug} value={p.slug}>
                      {p.name} — Deal: {fmt(p.dealPaise)} · Daily: {fmt(p.dailyPaise)}/day
                    </option>
                  ))}
                </select>
              </div>

              {selectedTarget && (
                <div className="rounded-xl p-3.5 bg-blue-50/70 border border-blue-200 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#475569] font-semibold">New Plan Value</span>
                    <span className="font-extrabold text-[#0b1e3f]">{fmt(selectedTarget.dealPaise)} ({fmt(selectedTarget.dailyPaise)}/day)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#1d4ed8] font-bold">Upgrade Difference</span>
                    <span className="font-black text-[#1d4ed8]">{fmt(diffPaise)}</span>
                  </div>
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={() => setShowBank(v => !v)}
                  className="text-xs font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                >
                  {showBank ? 'Hide Company Bank Details' : 'Show Company Bank Details & WhatsApp Note'}
                </button>
                {showBank && (
                  <div className="mt-2">
                    <CompanyBankCard
                      amountLabel={fmt(diffPaise)}
                      planName={`${selectedTarget?.name || ''} (Upgrade)`}
                      clientName={request.clientName}
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Received Amount (₹)</label>
                  <input
                    type="number"
                    min="0"
                    value={payAmountINR}
                    onChange={e => setPayAmountINR(e.target.value)}
                    placeholder="Difference or paid amount"
                    className="w-full rounded-xl px-3 py-2 text-xs bg-white border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Transaction / UTR ID</label>
                  <input
                    type="text"
                    value={txId}
                    onChange={e => setTxId(e.target.value)}
                    placeholder="Bank UTR / Reference ID"
                    className="w-full rounded-xl px-3 py-2 text-xs font-mono bg-white border border-[#cbd5e1]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Upgrade Notes (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="e.g. Upgraded after 1 week on Plan 1"
                  className="w-full rounded-xl px-3 py-2 text-xs bg-white border border-[#cbd5e1]"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={activateNow}
                  onChange={e => setActivateNow(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#1d4ed8]"
                />
                <span className="text-[#334155]">
                  <strong>Confirm Payment &amp; Activate Upgrade Immediately</strong> (stops future payouts on {request.planName} and starts {selectedTarget?.name || 'new plan'} from today).
                </span>
              </label>

              {err && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">{err}</div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
                <Button type="submit" size="sm" loading={submitting}>
                  {activateNow ? 'Confirm & Upgrade Plan' : 'Create Pending Upgrade'}
                </Button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}

/* ── Single request card ── */
function RequestCard({ r, token, onUpdate, isAdmin, employees = [] }) {
  const [open,        setOpen]        = useState(false)
  const [marking,     setMarking]     = useState(false)
  const [empId,       setEmpId]       = useState(r.assignedEmployeeId || '')
  const [assigning,   setAssigning]   = useState(false)
  const [payNotes,    setPayNotes]    = useState('')
  const [payAmount,   setPayAmount]   = useState(
    r.upgradeDifferenceAmount
      ? Math.round(Number(r.upgradeDifferenceAmount) / 100)
      : (r.dealAmount ? Math.round(Number(r.dealAmount) / 100) : '')
  )
  const [txId,        setTxId]        = useState(r.transactionId || '')
  const [showUpgrade, setShowUpgrade] = useState(false)

  useEffect(() => {
    setEmpId(r.assignedEmployeeId || '')
  }, [r.assignedEmployeeId])

  const assignEmp = async () => {
    setAssigning(true)
    try {
      await api.admin.planRequests.assign(r.id, { employeeId: empId || null }, token)
      onUpdate()
    } catch (e) { alert(e.message || 'Could not assign employee') }
    finally { setAssigning(false) }
  }

  const markPayment = async (status) => {
    setMarking(true)
    try {
      await api.admin.planRequests.markPayment(r.id, {
        paymentStatus: status,
        notes: payNotes,
        paymentAmount: payAmount ? Math.round(Number(payAmount) * 100) : undefined,
        transactionId: txId || undefined,
      }, token)
      onUpdate()
    } catch (e) { alert(e.message) }
    finally { setMarking(false) }
  }

  return (
    <div className="rounded-2xl overflow-hidden bg-white border border-[#e2e8f0] shadow-xs hover:border-[#cbd5e1] transition-all">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 px-4 sm:px-6 py-3.5 sm:py-4 cursor-pointer hover:bg-[#f8fafc] transition-colors"
        onClick={() => setOpen(v => !v)}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <p className="font-extrabold text-sm text-[#0f172a] truncate">{r.clientName}</p>
              {r.requestNumber && (
                <span className="font-mono text-[11px] sm:text-xs font-bold text-[#059669] bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                  {r.requestNumber}
                </span>
              )}
            </div>
            <p className="text-xs text-[#64748b] font-medium mt-0.5 truncate">
              {r.clientMobile} · {r.registrationId}
            </p>
            {r.payoutStartDate && r.payoutEndDate && (
              <p className="text-[11px] font-semibold text-[#0b1e3f] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="text-[#059669]">Start: {fmtDate(r.payoutStartDate)}</span>
                <span className="text-[#94a3b8]">·</span>
                <span className={r.status === 'completed' ? 'text-[#64748b]' : 'text-[#b45309]'}>
                  {r.status === 'completed' ? 'Deactivated' : 'Auto-Deactivate'}: {fmtDate(r.payoutEndDate)}
                </span>
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 sm:ml-3 flex-wrap justify-between sm:justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-[#f1f5f9]">
          {Array.isArray(r.upgradeTrack) && r.upgradeTrack.length > 1 ? (
            <div className="flex items-center gap-1 flex-wrap px-2.5 py-1 rounded-full bg-blue-50/80 border border-blue-200 text-[11px]">
              {r.upgradeTrack.map((stepItem, idx) => {
                const isLast = idx === r.upgradeTrack.length - 1
                return (
                  <React.Fragment key={stepItem.id}>
                    <span className={isLast ? 'font-black text-[#1d4ed8]' : 'font-semibold text-[#475569]'}>
                      {stepItem.planName}
                    </span>
                    {!isLast && <ArrowRight className="h-3 w-3 text-[#94a3b8] shrink-0" />}
                  </React.Fragment>
                )
              })}
            </div>
          ) : r.upgradedFrom ? (
            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] border border-blue-200">
              Upgrade from {r.upgradedFrom.planName}
            </span>
          ) : null}
          {r.transactionId && r.paymentStatus === 'pending' && (
            <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-[#92400e] border border-amber-200">
              UTR: {r.transactionId}
            </span>
          )}
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-[#f8fafc] text-[#0f172a] border border-[#e2e8f0]">
            {r.planName}
          </span>
          <Badge color={STATUS_COLOR[r.status] || 'gray'}>{r.status}</Badge>
          <Badge color={PAY_COLOR[r.paymentStatus]}>{r.paymentStatus}</Badge>
          {open ? <ChevronUp size={16} className="text-[#64748b]" /> : <ChevronDown size={16} className="text-[#64748b]" />}
        </div>
      </div>

      {/* Expanded details */}
      {open && (
        <div className="px-4 sm:px-6 py-4 sm:py-5 border-t border-[#f1f5f9] space-y-5 bg-[#fafafa]">

          {/* Info grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs bg-white p-3.5 sm:p-4 rounded-xl border border-[#e2e8f0]">
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Request Identifier</span>
              <span className="font-mono font-bold text-[#0f172a] break-all">{r.requestNumber || r.id.slice(0, 8)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Plan Investment Amount</span>
              <span className="font-extrabold text-[#0f172a]">{fmt(r.dealAmount)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Estimated Daily Payout</span>
              <span className="font-extrabold text-[#059669]">{fmt(r.dailyAmount)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Request Lifecycle</span>
              <Badge color={STATUS_COLOR[r.status]}>{r.status}</Badge>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Date Submitted</span>
              <span className="text-[#0f172a] font-medium">{new Date(r.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
            </div>
            {r.payoutStartDate && r.payoutEndDate && (
              <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
                <span className="text-[#64748b] font-semibold">Plan Period (Auto-Deactivate)</span>
                <span className="font-bold text-[#059669]">
                  {fmtDate(r.payoutStartDate)} → {fmtDate(r.payoutEndDate)}
                </span>
              </div>
            )}
            {r.nomineeInfo && (
              <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
                <span className="text-[#64748b] font-semibold">Nominee</span>
                <span className="text-[#0f172a] font-medium break-words">{r.nomineeInfo}</span>
              </div>
            )}
            <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-1">
              <span className="text-[#64748b] font-semibold">Assigned Account Manager</span>
              <span className="font-bold text-[#059669]">
                {r.isReferredClient
                  ? 'Referral Client'
                  : `${r.assignedEmployeeCode || '—'} ${r.assignedEmployeeName ? `(${r.assignedEmployeeName})` : '(Direct)'}`}
              </span>
            </div>
            {r.transactionId && (
              <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-1 border-t border-[#f1f5f9]">
                <span className="text-[#64748b] font-semibold">Client / Payment Transaction UTR ID</span>
                <span className="font-mono font-bold text-[#1d4ed8] break-all">{r.transactionId}</span>
              </div>
            )}
            {r.upgradedFrom && (
              <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-1 border-t border-[#f1f5f9]">
                <span className="text-[#64748b] font-semibold">Upgraded From (Preserved Record)</span>
                <span className="font-bold text-[#1d4ed8]">
                  {r.upgradedFrom.planName} ({r.upgradedFrom.requestNumber}) · Diff: {fmt(r.upgradeDifferenceAmount)}
                </span>
              </div>
            )}
            {r.upgradedTo && (
              <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-1 border-t border-[#f1f5f9]">
                <span className="text-[#64748b] font-semibold">Upgraded To</span>
                <span className="font-bold text-purple-700">
                  {r.upgradedTo.planName} ({r.upgradedTo.requestNumber})
                  {r.upgradedAt ? ` on ${new Date(r.upgradedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Full Upgrade Track (when upgraded 1 or more times) */}
          {Array.isArray(r.upgradeTrack) && r.upgradeTrack.length > 1 && (
            <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-blue-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#0b1e3f]">
                  Plan Upgrade Track
                </p>
                <span className="text-[11px] font-bold text-[#1d4ed8]">
                  {r.upgradeTrack.map(s => s.planName).join(' → ')}
                </span>
              </div>
              <div className="space-y-2">
                {r.upgradeTrack.map((stepItem, idx) => {
                  const isCurrent = idx === r.upgradeTrack.length - 1
                  return (
                    <div
                      key={stepItem.id}
                      className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 px-3 py-2 rounded-lg border text-xs ${
                        isCurrent
                          ? 'bg-blue-50/60 border-blue-200'
                          : 'bg-[#f8fafc] border-[#e2e8f0]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className={`h-5 w-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                          isCurrent ? 'bg-[#1d4ed8] text-white' : 'bg-[#e2e8f0] text-[#475569]'
                        }`}>
                          {idx + 1}
                        </span>
                        <span className="font-extrabold text-[#0b1e3f]">{stepItem.planName}</span>
                        <span className="font-mono text-[11px] text-[#64748b]">{stepItem.requestNumber}</span>
                        <Badge color={STATUS_COLOR[stepItem.status] || 'gray'}>
                          {stepItem.status === 'active' ? 'Active' : stepItem.status}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-[#475569]">
                        <span>Deal: <strong className="text-[#0b1e3f]">{fmt(stepItem.dealAmount)}</strong></span>
                        <span>Daily: <strong className="text-[#059669]">{fmt(stepItem.dailyAmount)}</strong></span>
                        {stepItem.upgradeDifferenceAmount > 0 && (
                          <span className="text-[#1d4ed8]">Diff Paid: {fmt(stepItem.upgradeDifferenceAmount)}</span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Admin: manually assign employee (blocked for referral-registered clients) */}
          {isAdmin && (
            r.isReferredClient ? (
              <div className="flex items-center justify-between gap-2 bg-amber-50/70 p-3.5 rounded-xl border border-amber-200 text-xs">
                <span className="font-bold text-[#92400e]">Assigned : Admin - Referral Client</span>
                <span className="text-[11px] font-semibold text-[#b45309]">Cannot be assigned to an employee</span>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white p-3.5 rounded-xl border border-[#e2e8f0]">
                <span className="text-xs font-bold text-[#475569] shrink-0">Assign Employee:</span>
                <select value={empId} onChange={e => setEmpId(e.target.value)}
                  className="w-full sm:flex-1 min-w-0 rounded-lg px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]">
                  <option value=""> Admin - Referal </option>
                  {employees.map(e => (
                    <option key={e.id} value={e.id}>
                      {e.employeeCode} — {e.fullName}
                    </option>
                  ))}
                </select>
                <button type="button" onClick={assignEmp} disabled={assigning}
                  className="w-full sm:w-auto px-4 py-2 rounded-lg text-xs font-bold transition-all bg-[#2563eb] hover:bg-[#1d4ed8] text-white disabled:opacity-50 cursor-pointer shrink-0">
                  {assigning ? 'Saving…' : 'Assign'}
                </button>
              </div>
            )
          )}

          {/* Payment status action */}
          {r.paymentStatus === 'pending' && (
            <div className="space-y-3 bg-white p-3.5 sm:p-4 rounded-xl border border-[#e2e8f0]">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0f172a]">
                Update Payment Status
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Received Amount (₹)</label>
                  <input type="number" value={payAmount} onChange={e => setPayAmount(e.target.value)}
                    placeholder="Amount in Rupees"
                    className="w-full rounded-lg px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[#475569] mb-1">Transaction / Reference ID</label>
                  <input value={txId} onChange={e => setTxId(e.target.value)}
                    placeholder="Razorpay ID or Bank UTR"
                    className="w-full rounded-lg px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]" />
                </div>
              </div>
              <input value={payNotes} onChange={e => setPayNotes(e.target.value)}
                placeholder="Payment settlement notes (optional)"
                className="w-full rounded-lg px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]" />
              <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 pt-1">
                <button onClick={() => markPayment('success')} disabled={marking}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition-all bg-[#2563eb] hover:bg-[#1d4ed8] text-white disabled:opacity-50 cursor-pointer shadow-xs">
                  <CheckCircle2 size={14} /> Confirm Payment (Success)
                </button>
                <button onClick={() => markPayment('failed')} disabled={marking}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold transition-all bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 disabled:opacity-50 cursor-pointer">
                  <XCircle size={14} /> Mark Payment Failed
                </button>
              </div>
            </div>
          )}

          {r.paymentStatus === 'success' && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-[#059669] shrink-0" />
                  <span className="text-xs font-bold text-[#059669]">
                    Payment Verified {r.paymentMarkedAt ? `on ${new Date(r.paymentMarkedAt).toLocaleDateString('en-IN')}` : ''}
                  </span>
                </div>
                {r.transactionId && (
                  <span className="font-mono text-xs text-[#0f172a] sm:ml-auto font-bold break-all">
                    Ref: {r.transactionId}
                  </span>
                )}
                {r.status === 'active' && !r.upgradedToRequestId && (
                  <button
                    type="button"
                    onClick={() => setShowUpgrade(true)}
                    className="w-full sm:w-auto sm:ml-auto inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white cursor-pointer shadow-xs"
                  >
                    <ArrowUpCircle className="h-3.5 w-3.5" /> Upgrade Plan
                  </button>
                )}
              </div>
              {r.upgradedTo && (
                <div className="p-3 rounded-xl bg-purple-50 border border-purple-200 text-xs font-semibold text-purple-800 flex items-center justify-between gap-2">
                  <span>
                    ✓ Upgraded to <strong>{r.upgradedTo.planName}</strong> ({r.upgradedTo.requestNumber}) — Previous plan payouts remain preserved.
                  </span>
                </div>
              )}
            </div>
          )}

          {r.paymentStatus === 'failed' && (
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-red-50 border border-red-200">
              <XCircle size={16} className="text-red-600 shrink-0" />
              <span className="text-xs font-bold text-red-700">Payment failed or declined</span>
              <button onClick={() => markPayment('pending')} disabled={marking}
                className="ml-auto text-xs font-bold underline text-[#64748b] hover:text-[#0f172a] cursor-pointer">
                Reset to Pending
              </button>
            </div>
          )}
        </div>
      )}

      {showUpgrade && (
        <UpgradePlanModal
          request={r}
          token={token}
          onClose={() => setShowUpgrade(false)}
          onUpgraded={onUpdate}
        />
      )}
    </div>
  )
}

/* ── Main Page ── */
export default function PlanRequestsPage() {
  const { token, user } = useTrading()
  const [requests,    setRequests]    = useState([])
  const [loading,     setLoading]     = useState(true)
  const [page,        setPage]        = useState(1)
  const [totalPages,  setTotalPages]  = useState(1)
  const [total,       setTotal]       = useState(0)
  const [employees,   setEmployees]   = useState([])

  const isAdmin = ['admin', 'super_admin'].includes(user?.role)

  const getPlanRequestRank = (r) => {
    if (r.paymentStatus === 'failed' || r.status === 'cancelled') return 2
    if (r.paymentStatus === 'pending') return 0
    return 1
  }

  const fetchRequests = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page, pageSize: 20 })
      const res = await api.admin.planRequests.list(token, params.toString())
      const rows = (res.data.requests || []).slice().sort((a, b) => getPlanRequestRank(a) - getPlanRequestRank(b))
      setRequests(rows)
      setTotalPages(res.data.pagination.pages || 1)
      setTotal(res.data.pagination.total || 0)
    } catch { /* handled */ }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchRequests() }, [page])
  useEffect(() => {
    if (!isAdmin || !token) return
    api.admin.employees.list(token, 'pageSize=100&status=active')
      .then(res => setEmployees(res.data?.employees || []))
      .catch(() => {})
  }, [isAdmin, token])

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#0f172a] tracking-tight">Plan Requests</h1>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            {total} total subscriptions · Payment settlement verification and daily returns management
          </p>
        </div>
        <Button variant="secondary" size="md" onClick={fetchRequests} className="w-full sm:w-auto justify-center">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Content */}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 rounded-2xl bg-white border border-[#e2e8f0] animate-pulse" />
          ))}
        </div>
      ) : requests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-16 text-center shadow-xs">
          <TrendingUp size={36} className="mx-auto mb-3 text-[#94a3b8] opacity-50" />
          <p className="text-base font-bold text-[#0f172a]">No plan requests in this category</p>
          <p className="text-xs text-[#64748b] mt-1">Client plan requests will appear here as they sign up.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map(r => (
            <RequestCard key={r.id} r={r} token={token} onUpdate={fetchRequests} isAdmin={isAdmin} employees={employees} />
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-6 py-4 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs">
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
  )
}

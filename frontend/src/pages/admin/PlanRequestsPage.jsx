import React, { useEffect, useState } from 'react'
import { RefreshCw, ChevronDown, ChevronUp, Plus, CheckCircle2, XCircle, Clock, TrendingUp, Wallet, User, Calendar, CreditCard, ArrowUpCircle, X, ArrowRight } from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import CompanyBankCard from '../../components/CompanyBankCard.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'
import { calculatePlanGst } from '../../utils/tradingCalculations.js'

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
  const { gstSettings, setGstSettings } = useTrading()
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
        const latestGst = res?.data?.gstSettings || gstSettings
        if (res?.data?.gstSettings) setGstSettings(res.data.gstSettings)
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
          setPayAmountINR(String(calculatePlanGst(diffINR, latestGst).totalPayable))
        }
      })
      .catch(() => setErr('Failed to load plans'))
      .finally(() => { if (active) setLoadingPlans(false) })
    return () => { active = false }
  }, [currentDealPaise])

  const selectedTarget = plans.find(p => p.slug === targetSlug) || null
  const diffPaise = selectedTarget ? Math.max(0, selectedTarget.dealPaise - currentDealPaise) : 0
  const upgradeGst = calculatePlanGst(diffPaise / 100, gstSettings)

  const handlePlanChange = (slug) => {
    setTargetSlug(slug)
    const found = plans.find(p => p.slug === slug)
    if (found) {
      const diffINR = Math.round((found.dealPaise - currentDealPaise) / 100)
      setPayAmountINR(String(calculatePlanGst(diffINR, gstSettings).totalPayable))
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
                    <span className="text-[#475569] font-semibold">Upgrade Difference (Base)</span>
                    <span className="font-bold text-[#0b1e3f]">{upgradeGst.baseFormatted}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92400e] font-semibold">
                      {upgradeGst.isGstApplicable ? `GST (${upgradeGst.gstRatePercent}%)` : 'Tax Status'}
                    </span>
                    <span className="font-bold text-[#92400e]">
                      {upgradeGst.isGstApplicable ? upgradeGst.gstFormatted : 'Non-GST (₹0)'}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-blue-200">
                    <span className="text-[#1d4ed8] font-bold">Total Upgrade Payable</span>
                    <span className="font-black text-[#1d4ed8]">{upgradeGst.totalPayableFormatted}</span>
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
                      amountLabel={upgradeGst.totalPayableFormatted}
                      planName={`${selectedTarget?.name || ''} (Upgrade)`}
                      clientName={request.clientName}
                      gstBreakdown={upgradeGst}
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

/* ── Helpers for client grouping & sorting ── */
function getPlanRequestRank(r) {
  if (r.paymentStatus === 'failed' || r.status === 'cancelled') return 3
  if (r.paymentStatus === 'pending') return 0
  if (r.status === 'active') return 1
  return 2
}

function getClientGroupRank(plans) {
  if (plans.some(p => p.paymentStatus === 'pending')) return 0
  if (plans.some(p => p.status === 'active' || p.status === 'completed')) return 1
  return 2
}

function isUpgradedPlanEntry(p) {
  return Boolean(
    (Array.isArray(p.upgradeTrack) && p.upgradeTrack.length > 1) ||
    p.upgradedFrom ||
    p.upgradedTo
  )
}

function groupRequestsByClient(rows = []) {
  const map = new Map()
  for (const r of rows) {
    const key = r.clientId || r.registrationId || r.clientMobile || r.id
    if (!map.has(key)) {
      map.set(key, {
        key,
        clientId: r.clientId,
        clientName: r.clientName || 'Client',
        clientMobile: r.clientMobile || '',
        clientEmail: r.clientEmail || '',
        registrationId: r.registrationId || '',
        isReferredClient: Boolean(r.isReferredClient),
        nomineeInfo: r.nomineeInfo || null,
        plans: [],
        latestCreatedTs: 0,
      })
    }
    const group = map.get(key)
    group.plans.push(r)
    if (!group.nomineeInfo && r.nomineeInfo) group.nomineeInfo = r.nomineeInfo
    if (r.isReferredClient) group.isReferredClient = true
    const ts = r.createdAt ? new Date(r.createdAt).getTime() : 0
    if (ts > group.latestCreatedTs) group.latestCreatedTs = ts
  }

  return [...map.values()]
    .map(group => {
      const sortedPlans = group.plans.slice().sort((a, b) => {
        const rd = getPlanRequestRank(a) - getPlanRequestRank(b)
        if (rd !== 0) return rd
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      })
      const oldestPlan = group.plans.slice().sort(
        (a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
      )[0]
      const activePlans = sortedPlans.filter(p => p.status === 'active' && p.paymentStatus === 'success')
      const pendingCount = sortedPlans.filter(p => p.paymentStatus === 'pending').length
      const upgradedCount = sortedPlans.filter(isUpgradedPlanEntry).length
      const completedCount = sortedPlans.filter(p => p.status === 'completed').length
      const failedCount = sortedPlans.filter(p => p.paymentStatus === 'failed' || p.status === 'cancelled').length
      const activeDealTotal = activePlans.reduce((sum, p) => sum + Number(p.dealAmount || 0), 0)
      const activeDailyTotal = activePlans.reduce((sum, p) => sum + Number(p.dailyAmount || 0), 0)
      const pendingUtrPlan = sortedPlans.find(p => p.paymentStatus === 'pending' && p.transactionId)

      return {
        ...group,
        plans: sortedPlans,
        oldestPlanId: oldestPlan?.id || null,
        rank: getClientGroupRank(sortedPlans),
        activeCount: activePlans.length,
        pendingCount,
        upgradedCount,
        completedCount,
        failedCount,
        activeDealTotal,
        activeDailyTotal,
        hasPendingUtr: Boolean(pendingUtrPlan),
      }
    })
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank
      return b.latestCreatedTs - a.latestCreatedTs
    })
}

/* ── Single plan entry inside a client's grouped section ── */
function PlanEntryCard({ r, token, onUpdate, isAdmin, employees = [], planLabel = null }) {
  const { gstSettings } = useTrading()
  const baseInr = r.upgradeDifferenceAmount
    ? Number(r.upgradeDifferenceAmount) / 100
    : (r.dealAmount ? Number(r.dealAmount) / 100 : 0)
  const isPaid = r.paymentStatus === 'success'
  const savedIsGst = r.taxType ? r.taxType === 'gst' : r.gstApplied
  const configuredRate = Number(r.gstRatePercent || 0) > 0
    ? Number(r.gstRatePercent)
    : (Number(gstSettings?.gstRatePercent || 18) > 0 ? Number(gstSettings.gstRatePercent) : 18)
  const initialTaxType = (savedIsGst !== null && savedIsGst !== undefined)
    ? (savedIsGst ? 'gst' : 'non_gst')
    : (isPaid ? 'non_gst' : (gstSettings?.isGstApplicable ? 'gst' : 'non_gst'))
  const effectiveIsGst = initialTaxType === 'gst'
  const effectiveGstConfig = {
    gstEnabled: effectiveIsGst,
    gstEffectiveFrom: null,
    gstRatePercent: effectiveIsGst ? configuredRate : 0,
    isGstApplicable: effectiveIsGst && configuredRate > 0,
  }
  const gstBreakdown = baseInr > 0 ? calculatePlanGst(baseInr, effectiveGstConfig) : null
  const expectedPayable = isPaid && r.paymentAmount && Number(r.paymentAmount) > 0
    ? Math.round(Number(r.paymentAmount) / 100)
    : (gstBreakdown ? gstBreakdown.totalPayable : '')
  const [marking,         setMarking]         = useState(false)
  const [empId,           setEmpId]           = useState(r.assignedEmployeeId || '')
  const [assigning,       setAssigning]       = useState(false)
  const [payNotes,        setPayNotes]        = useState('')
  const [selectedTaxType, setSelectedTaxType] = useState(initialTaxType)
  const [payAmount,       setPayAmount]       = useState(expectedPayable)
  const [txId,            setTxId]            = useState(r.transactionId || '')
  const [showUpgrade,     setShowUpgrade]     = useState(false)

  // Referral bonus state
  const [showRefBonus,  setShowRefBonus]  = useState(false)
  const [refBonusAmt,   setRefBonusAmt]   = useState('')
  const [refBonusBusy,  setRefBonusBusy]  = useState(false)
  const [refBonusMsg,   setRefBonusMsg]   = useState({ type: '', text: '' })

  const handleCreditReferralBonus = async () => {
    const amt = Number(refBonusAmt)
    if (!Number.isFinite(amt) || amt <= 0) {
      setRefBonusMsg({ type: 'error', text: 'Valid amount required' })
      return
    }
    setRefBonusBusy(true)
    setRefBonusMsg({ type: '', text: '' })
    try {
      const res = await api.admin.referrals.creditManualBonus(r.id, { amountINR: amt }, token)
      setRefBonusMsg({ type: 'success', text: res.message || `₹${amt.toLocaleString('en-IN')} credited to referrer wallet.` })
      setRefBonusAmt('')
      onUpdate()
    } catch (e) {
      setRefBonusMsg({ type: 'error', text: e.message || 'Could not credit bonus' })
    } finally {
      setRefBonusBusy(false)
    }
  }

  useEffect(() => {
    setSelectedTaxType(initialTaxType)
  }, [r.id, initialTaxType])

  useEffect(() => {
    setPayAmount(expectedPayable)
  }, [r.id, expectedPayable])

  const handleSelectTaxType = (nextType) => {
    setSelectedTaxType(nextType)
    if (baseInr > 0) {
      if (nextType === 'gst') {
        const calc = calculatePlanGst(baseInr, {
          gstEnabled: true,
          gstEffectiveFrom: null,
          gstRatePercent: configuredRate,
          isGstApplicable: true,
        })
        setPayAmount(calc.totalPayable)
      } else {
        setPayAmount(Math.round(baseInr))
      }
    }
  }

  useEffect(() => {
    setEmpId(r.assignedEmployeeId || '')
  }, [r.assignedEmployeeId])

  useEffect(() => {
    setTxId(r.transactionId || '')
  }, [r.transactionId])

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
        taxType: selectedTaxType,
      }, token)
      onUpdate()
    } catch (e) { alert(e.message) }
    finally { setMarking(false) }
  }

  const hasUpgradeChain = Array.isArray(r.upgradeTrack) && r.upgradeTrack.length > 1
  const borderTone = r.paymentStatus === 'pending'
    ? 'border-amber-200 bg-amber-50/20'
    : (r.status === 'active' && r.paymentStatus === 'success')
      ? 'border-emerald-200 bg-white'
      : (r.paymentStatus === 'failed' || r.status === 'cancelled')
        ? 'border-red-200 bg-red-50/10'
        : 'border-[#e2e8f0] bg-white'

  return (
    <div className={`rounded-xl border ${borderTone} p-3.5 sm:p-4 space-y-3`}>
      {/* Plan entry top header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <span className="text-sm font-black text-[#0b1e3f]">{r.planName}</span>
          {r.requestNumber && (
            <span className="font-mono text-[11px] font-bold text-[#059669] bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
              {r.requestNumber}
            </span>
          )}
          {hasUpgradeChain ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
              <ArrowUpCircle className="h-3 w-3" /> Upgraded Plan
            </span>
          ) : planLabel ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] border border-blue-200">
              {planLabel}
            </span>
          ) : null}
          {hasUpgradeChain && (
            <span className="inline-flex items-center gap-1 flex-wrap px-2 py-0.5 rounded-full bg-blue-50/80 border border-blue-200 text-[10px]">
              {r.upgradeTrack.map((stepItem, idx) => {
                const isLast = idx === r.upgradeTrack.length - 1
                return (
                  <React.Fragment key={stepItem.id}>
                    <span className={isLast ? 'font-black text-[#1d4ed8]' : 'font-semibold text-[#475569]'}>
                      {stepItem.planName}
                    </span>
                    {!isLast && <ArrowRight className="h-2.5 w-2.5 text-[#94a3b8] shrink-0" />}
                  </React.Fragment>
                )
              })}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          {gstBreakdown && (
            <Badge color={gstBreakdown.isGstApplicable ? 'emerald' : 'gray'}>
              {gstBreakdown.isGstApplicable ? `GST ${gstBreakdown.gstRatePercent}%` : 'Non-GST'}
            </Badge>
          )}
          <Badge color={STATUS_COLOR[r.status] || 'gray'}>
            {r.status === 'active' ? 'Active' : r.status}
          </Badge>
          <Badge color={PAY_COLOR[r.paymentStatus]}>{r.paymentStatus}</Badge>
        </div>
      </div>

      {/* Info grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1.5 text-xs bg-[#f8fafc] p-3 rounded-lg border border-[#e2e8f0]">
        <div className="flex flex-wrap justify-between gap-2 py-0.5 border-b border-[#e2e8f0]/70">
          <span className="text-[#64748b] font-semibold">Plan Amount (Listed)</span>
          <span className="font-extrabold text-[#0f172a]">{fmt(r.dealAmount)}</span>
        </div>
        {r.paymentStatus === 'success' && r.paymentAmount && Number(r.paymentAmount) > 0 && (
          <div className="flex flex-wrap justify-between gap-2 py-0.5 border-b border-[#e2e8f0]/70">
            <span className="text-[#64748b] font-semibold">Received Amount (Company Deal)</span>
            <span className="font-extrabold text-emerald-700">{fmt(r.paymentAmount)}</span>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2 py-0.5 border-b border-[#e2e8f0]/70">
          <span className="text-[#64748b] font-semibold">Estimated Daily Payout</span>
          <span className="font-extrabold text-[#059669]">{fmt(r.dailyAmount)}</span>
        </div>
        {gstBreakdown && (
          <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-0.5 border-b border-[#e2e8f0]/70">
            <span className="text-[#64748b] font-semibold">
              Payable ({r.upgradeDifferenceAmount ? 'Upgrade Diff' : 'Base'} {gstBreakdown.isGstApplicable ? `+ ${gstBreakdown.gstRatePercent}% GST` : '· Non-GST'})
            </span>
            <span className="font-extrabold text-[#1d4ed8]">
              {fmt(expectedPayable ? Number(expectedPayable) * 100 : r.dealAmount)}
              {gstBreakdown.isGstApplicable ? ` (Base ${gstBreakdown.baseFormatted} + GST ${gstBreakdown.gstFormatted})` : ''}
            </span>
          </div>
        )}
        <div className="flex flex-wrap justify-between gap-2 py-0.5 border-b border-[#e2e8f0]/70">
          <span className="text-[#64748b] font-semibold">Date Submitted</span>
          <span className="text-[#0f172a] font-medium">
            {new Date(r.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
          </span>
        </div>
        <div className="flex flex-wrap justify-between gap-2 py-0.5 border-b border-[#e2e8f0]/70">
          <span className="text-[#64748b] font-semibold">Assigned Manager</span>
          <span className="font-bold text-[#059669]">
            {r.assignedEmployeeCode
              ? `${r.assignedEmployeeCode} (${r.assignedEmployeeName || 'Employee'})`
              : r.isReferredClient
                ? 'Referral — Admin'
                : 'Direct — Admin'}
          </span>
        </div>
        {r.payoutStartDate && r.payoutEndDate && (
          <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-0.5 border-b border-[#e2e8f0]/70">
            <span className="text-[#64748b] font-semibold">
              Plan Period ({r.status === 'completed' ? 'Deactivated' : 'Auto-Deactivate'})
            </span>
            <span className={r.status === 'completed' ? 'font-bold text-[#64748b]' : 'font-bold text-[#059669]'}>
              {fmtDate(r.payoutStartDate)} → {fmtDate(r.payoutEndDate)}
            </span>
          </div>
        )}
        {r.transactionId && (
          <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-0.5">
            <span className="text-[#64748b] font-semibold">Client / Payment UTR ID</span>
            <span className="font-mono font-bold text-[#1d4ed8] break-all">{r.transactionId}</span>
          </div>
        )}
      </div>

      {/* Full Upgrade Track (when upgraded 1 or more times) */}
      {hasUpgradeChain && (
        <div className="bg-white p-3 rounded-lg border border-blue-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#0b1e3f]">
              Upgrade History
            </p>
            <span className="text-[11px] font-bold text-[#1d4ed8]">
              {r.upgradeTrack.map(s => s.planName).join(' → ')}
            </span>
          </div>
          <div className="space-y-1.5">
            {r.upgradeTrack.map((stepItem, idx) => {
              const isCurrent = idx === r.upgradeTrack.length - 1
              return (
                <div
                  key={stepItem.id}
                  className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 px-2.5 py-2 rounded-lg border text-xs ${
                    isCurrent
                      ? 'bg-blue-50/60 border-blue-200'
                      : 'bg-[#f8fafc] border-[#e2e8f0]'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <span className={`h-5 w-5 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${
                      isCurrent ? 'bg-[#1d4ed8] text-white' : 'bg-purple-100 text-purple-700'
                    }`}>
                      {idx + 1}
                    </span>
                    <span className="font-extrabold text-[#0b1e3f]">{stepItem.planName}</span>
                    <span className="font-mono text-[10px] text-[#64748b]">{stepItem.requestNumber}</span>
                    {!isCurrent ? (
                      <Badge color="violet">Upgraded</Badge>
                    ) : (
                      <Badge color={STATUS_COLOR[stepItem.status] || 'gray'}>
                        {stepItem.status === 'active' ? 'Active' : stepItem.status}
                      </Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-semibold text-[#475569]">
                    <span>Plan Amt: <strong className="text-[#0b1e3f]">{fmt(stepItem.dealAmount)}</strong></span>
                    <span>Daily: <strong className="text-[#059669]">{fmt(stepItem.dailyAmount)}</strong></span>
                    {stepItem.upgradeDifferenceAmount > 0 && (
                      <span className="text-[#1d4ed8]">Upgrade Diff: {fmt(stepItem.upgradeDifferenceAmount)}</span>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Admin: manually assign employee */}
      {isAdmin && (
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 bg-white p-2.5 rounded-lg border border-[#e2e8f0]">
          <span className="text-xs font-bold text-[#475569] shrink-0">Assign Employee:</span>
          <select value={empId} onChange={e => setEmpId(e.target.value)}
            className="w-full sm:flex-1 min-w-0 rounded-lg px-3 py-1.5 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]">
            <option value=""> Admin - Direct </option>
            {employees.map(e => (
              <option key={e.id} value={e.id}>
                {e.employeeCode} — {e.fullName}
              </option>
            ))}
          </select>
          <button type="button" onClick={assignEmp} disabled={assigning}
            className="w-full sm:w-auto px-4 py-1.5 rounded-lg text-xs font-bold transition-all bg-[#2563eb] hover:bg-[#1d4ed8] text-white disabled:opacity-50 cursor-pointer shrink-0">
            {assigning ? 'Saving…' : 'Assign'}
          </button>
        </div>
      )}

      {/* Admin: referral bonus credit for referred clients */}
      {isAdmin && r.isReferredClient && r.paymentStatus === 'success' && !r.referral?.manualBonusCredited && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/40 overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <span className="text-xs font-black text-[#92400e]">🎁 Referral Bonus</span>
              {r.referral && (
                <span className="text-[11px] text-[#b45309] font-semibold">
                  Referred by: <strong>{r.referral.referrerName || r.referral.referrerRegistrationId || 'Unknown'}</strong>
                  {r.referral.manualBonusCredited && (
                    <span className="ml-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200">
                      ✓ Credited ₹{(r.referral.manualBonusPaise / 100).toLocaleString('en-IN')}
                    </span>
                  )}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => { setShowRefBonus(v => !v); setRefBonusMsg({ type: '', text: '' }) }}
              className="text-xs font-bold text-amber-700 hover:text-amber-900 cursor-pointer"
            >
              {showRefBonus ? 'Hide' : (r.referral?.manualBonusCredited ? 'Credit Again' : 'Credit Bonus')}
            </button>
          </div>

          {showRefBonus && (
            <div className="px-3.5 pb-3.5 space-y-2.5 border-t border-amber-200 pt-2.5">
              {r.referral?.originalRewardPaise > 0 && (
                <p className="text-[11px] text-[#b45309] font-semibold">
                  Original referral amount (auto): ₹{(r.referral.originalRewardPaise / 100).toLocaleString('en-IN')}
                  {r.referral.creditedAt && ` — credited on ${new Date(r.referral.creditedAt).toLocaleDateString('en-IN')}`}
                </p>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={refBonusAmt}
                  onChange={e => setRefBonusAmt(e.target.value)}
                  placeholder="Enter amount in ₹"
                  className="flex-1 rounded-lg px-3 py-1.5 text-xs font-bold bg-white border border-amber-300 focus:outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  onClick={handleCreditReferralBonus}
                  disabled={refBonusBusy || !refBonusAmt}
                  className="px-4 py-1.5 rounded-lg text-xs font-black bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {refBonusBusy ? 'Crediting…' : 'Credit to Referrer'}
                </button>
              </div>
              {refBonusMsg.text && (
                <p className={`text-[11px] font-bold ${refBonusMsg.type === 'success' ? 'text-emerald-700' : 'text-red-600'}`}>
                  {refBonusMsg.text}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Payment status action */}
      {r.paymentStatus === 'pending' && (
        <div className="space-y-2.5 bg-white p-3 rounded-lg border border-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold uppercase tracking-wider text-[#0f172a]">
              Update Payment Status
            </p>
            <div className="inline-flex items-center rounded-lg border border-[#cbd5e1] bg-[#f8fafc] p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => handleSelectTaxType('gst')}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  selectedTaxType === 'gst'
                    ? 'bg-[#059669] !text-white shadow-2xs'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                GST ({configuredRate}%)
              </button>
              <button
                type="button"
                onClick={() => handleSelectTaxType('non_gst')}
                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                  selectedTaxType === 'non_gst'
                    ? 'bg-[#0b1e3f] !text-white shadow-2xs'
                    : 'text-[#475569] hover:text-[#0f172a]'
                }`}
              >
                Non-GST
              </button>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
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
          <div className="flex flex-col sm:flex-row gap-2 pt-0.5">
            <button onClick={() => markPayment('success')} disabled={marking}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all bg-[#2563eb] hover:bg-[#1d4ed8] text-white disabled:opacity-50 cursor-pointer shadow-xs">
              <CheckCircle2 size={14} /> Confirm Payment (Success)
            </button>
            <button onClick={() => markPayment('failed')} disabled={marking}
              className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-bold transition-all bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 disabled:opacity-50 cursor-pointer">
              <XCircle size={14} /> Mark Payment Failed
            </button>
          </div>
        </div>
      )}

      {r.paymentStatus === 'success' && (
        <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={15} className="text-[#059669] shrink-0" />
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
      )}

      {r.paymentStatus === 'failed' && (
        <div className="flex items-center gap-3 p-2.5 rounded-lg bg-red-50 border border-red-200">
          <XCircle size={15} className="text-red-600 shrink-0" />
          <span className="text-xs font-bold text-red-700">Payment failed or declined</span>
          <button onClick={() => markPayment('pending')} disabled={marking}
            className="ml-auto text-xs font-bold underline text-[#64748b] hover:text-[#0f172a] cursor-pointer">
            Reset to Pending
          </button>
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

/* ── Grouped client card containing all active, added, pending, and upgraded plans ── */
function ClientPlanGroupCard({ group, token, onUpdate, isAdmin, employees = [] }) {
  const [open, setOpen] = useState(false)

  return (
    <div className="rounded-2xl overflow-hidden bg-white border border-[#e2e8f0] shadow-xs hover:border-[#cbd5e1] transition-all">
      {/* Client Header row */}
      <div
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 px-4 sm:px-6 py-3.5 sm:py-4 cursor-pointer hover:bg-[#f8fafc] transition-colors"
        onClick={() => setOpen(v => !v)}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <p className="font-extrabold text-sm text-[#0f172a] truncate">{group.clientName}</p>
            {group.registrationId && (
              <span className="font-mono text-[11px] font-bold text-[#1d4ed8] bg-blue-50 px-2 py-0.5 rounded-full border border-blue-200">
                {group.registrationId}
              </span>
            )}
            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f1f5f9] text-[#334155] border border-[#e2e8f0]">
              {group.plans.length} {group.plans.length === 1 ? 'Plan' : 'Plans'}
            </span>
          </div>
          <p className="text-xs text-[#64748b] font-medium mt-0.5 truncate">
            {group.clientMobile}
            {group.activeDealTotal > 0 ? ` · Active Plan: ${fmt(group.activeDealTotal)} (${fmt(group.activeDailyTotal)}/day)` : ''}
          </p>
          {/* Compact per-plan overview strip on collapsed card */}
          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
            {group.plans.map(p => {
              const upgraded = isUpgradedPlanEntry(p)
              const label = upgraded && Array.isArray(p.upgradeTrack) && p.upgradeTrack.length > 1
                ? p.upgradeTrack.map(s => s.planName).join(' → ')
                : p.planName
              const tone = p.paymentStatus === 'pending'
                ? 'bg-amber-50 text-[#92400e] border-amber-200'
                : (p.status === 'active' && p.paymentStatus === 'success')
                  ? 'bg-emerald-50 text-[#065f46] border-emerald-200'
                  : (p.paymentStatus === 'failed' || p.status === 'cancelled')
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-slate-50 text-[#475569] border-[#e2e8f0]'
              return (
                <span
                  key={p.id}
                  className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${tone}`}
                >
                  {label}
                  {upgraded ? ' (Upgraded)' : ''}
                  {p.paymentStatus === 'pending' ? ' · Pending' : p.status === 'active' ? ' · Active' : ''}
                </span>
              )
            })}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 sm:ml-3 flex-wrap justify-between sm:justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-[#f1f5f9]">
          <div className="flex items-center gap-1.5 flex-wrap">
            {group.activeCount > 0 && <Badge color="emerald">{group.activeCount} Active</Badge>}
            {group.pendingCount > 0 && <Badge color="amber">{group.pendingCount} Pending</Badge>}
            {group.upgradedCount > 0 && <Badge color="violet">{group.upgradedCount} Upgraded</Badge>}
            {group.completedCount > 0 && <Badge color="blue">{group.completedCount} Completed</Badge>}
            {group.failedCount > 0 && <Badge color="red">{group.failedCount} Failed</Badge>}
          </div>
          {open ? <ChevronUp size={16} className="text-[#64748b] ml-1" /> : <ChevronDown size={16} className="text-[#64748b] ml-1" />}
        </div>
      </div>

      {/* Expanded client section: all plans together */}
      {open && (
        <div className="px-4 sm:px-6 py-4 border-t border-[#f1f5f9] bg-[#fafafa] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569] bg-white px-3.5 py-2.5 rounded-xl border border-[#e2e8f0]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span><strong className="text-[#0f172a]">Email:</strong> {group.clientEmail || '—'}</span>
              {group.nomineeInfo && (
                <span><strong className="text-[#0f172a]">Nominee:</strong> {group.nomineeInfo}</span>
              )}
            </div>
            {group.isReferredClient && (
              <Badge color="amber">Referral Client</Badge>
            )}
          </div>

          <div className="space-y-3">
            {group.plans.map(p => {
              const planLabel = group.plans.length > 1 && !isUpgradedPlanEntry(p)
                ? (p.id === group.oldestPlanId ? 'Primary Plan' : 'Added Plan')
                : null
              return (
                <PlanEntryCard
                  key={p.id}
                  r={p}
                  token={token}
                  onUpdate={onUpdate}
                  isAdmin={isAdmin}
                  employees={employees}
                  planLabel={planLabel}
                />
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/* ── Main Page ── */
export default function PlanRequestsPage() {
  const { token, user, setGstSettings } = useTrading()
  const [groups,       setGroups]       = useState([])
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState('')
  const [page,         setPage]         = useState(1)
  const [totalPages,   setTotalPages]   = useState(1)
  const [total,        setTotal]        = useState(0)
  const [totalClients, setTotalClients] = useState(0)
  const [employees,    setEmployees]    = useState([])

  const isAdmin = ['admin', 'super_admin'].includes(user?.role)

  const fetchRequests = async () => {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams({ page, pageSize: 20, groupByClient: 'true' })
      const [res, gstRes] = await Promise.all([
        api.admin.planRequests.list(token, params.toString()),
        api.public.gstSettings().catch(() => null),
      ])
      if (gstRes?.data?.gstSettings) setGstSettings(gstRes.data.gstSettings)
      const rows = res.data?.requests || []
      const grouped = groupRequestsByClient(rows)
      setGroups(grouped)
      setTotalPages(res.data?.pagination?.pages || 1)
      setTotal(res.data?.pagination?.total || rows.length)
      setTotalClients(res.data?.pagination?.totalClients ?? grouped.length)
    } catch (err) {
      setError(err?.message || 'Could not load plan requests. Please try refreshing.')
    }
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
            {totalClients} {totalClients === 1 ? 'client' : 'clients'} · {total} total plans · Grouped per client (active, added &amp; upgraded plans together)
          </p>
        </div>
        <Button variant="secondary" size="md" onClick={fetchRequests} className="w-full sm:w-auto justify-center">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Content */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-2xl p-4 text-xs font-bold text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <Button variant="secondary" size="sm" onClick={fetchRequests}>Retry</Button>
        </div>
      )}
      {loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-16 rounded-2xl bg-white border border-[#e2e8f0] animate-pulse" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-16 text-center shadow-xs">
          <TrendingUp size={36} className="mx-auto mb-3 text-[#94a3b8] opacity-50" />
          <p className="text-base font-bold text-[#0f172a]">No plan requests in this category</p>
          <p className="text-xs text-[#64748b] mt-1">Client plan requests will appear here as they sign up.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(group => (
            <ClientPlanGroupCard
              key={group.key}
              group={group}
              token={token}
              onUpdate={fetchRequests}
              isAdmin={isAdmin}
              employees={employees}
            />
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

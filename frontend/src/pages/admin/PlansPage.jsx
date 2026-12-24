import React, { useEffect, useState } from 'react'
import { RefreshCw, AlertTriangle, CheckCircle2, Edit2, ShieldCheck, Tag, Receipt, Calendar } from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import MarketHolidaysSection from '../../components/admin/MarketHolidaysSection.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'
import { getISTDateISOClient, formatGstDateLabel } from '../../utils/tradingCalculations.js'

const VALUE_TYPE_LABELS = {
  not_configured:        { label: 'Not Configured', color: 'red' },
  service_fee:           { label: 'Service Fee',      color: 'teal' },
  commission:            { label: 'Commission',       color: 'blue' },
  illustrative_estimate: { label: 'Illustrative Estimate', color: 'amber' },
  other_approved:        { label: 'Other Approved',   color: 'emerald' },
}

const fmt = (paise) => paise != null
  ? `₹${(paise / 100).toLocaleString('en-IN')}`
  : '—'

export default function AdminPlansPage() {
  const { token, gstSettings, setGstSettings } = useTrading()
  const [plans, setPlans]       = useState([])
  const [loading, setLoading]   = useState(true)
  const [editing, setEditing]   = useState(null)
  const [saving, setSaving]     = useState(false)

  const getInitialMode = (s) => {
    if (!s || s.gstEnabled === false) return 'disabled'
    return s.isGstApplicable || !s.gstEffectiveFrom ? 'active' : 'scheduled'
  }

  // Dynamic GST configuration state
  const [gstMode, setGstMode] = useState(() => getInitialMode(gstSettings))
  const [gstEffectiveFrom, setGstEffectiveFrom] = useState(gstSettings?.gstEffectiveFrom || '2027-01-01')
  const [gstRatePercent, setGstRatePercent] = useState(String(gstSettings?.gstRatePercent ?? 18))
  const [savingGst, setSavingGst] = useState(false)
  const [gstMsg, setGstMsg] = useState('')

  const syncLocalGstState = (s) => {
    if (!s) return
    setGstSettings(s)
    setGstMode(getInitialMode(s))
    setGstEffectiveFrom(s.gstEffectiveFrom || '')
    setGstRatePercent(String(s.gstRatePercent ?? 18))
  }

  const fetchPlans = async () => {
    setLoading(true)
    try {
      const [res, gstRes] = await Promise.all([
        api.admin.plans.listAll(token),
        api.admin.plans.getGstSettings(token).catch(() => null),
      ])
      setPlans(res.data.plans || [])
      if (gstRes?.data?.gstSettings) {
        syncLocalGstState(gstRes.data.gstSettings)
      }
    } catch { /* handled */ }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchPlans() }, [])

  const saveGstConfig = async (overrides = {}) => {
    setSavingGst(true)
    setGstMsg('')
    try {
      const nextMode = overrides.mode || gstMode
      const payload = {
        gstEnabled: overrides.gstEnabled !== undefined ? overrides.gstEnabled : nextMode !== 'disabled',
        gstEffectiveFrom: overrides.gstEffectiveFrom !== undefined
          ? overrides.gstEffectiveFrom
          : (nextMode === 'scheduled' ? (gstEffectiveFrom || '2027-01-01') : null),
        gstRatePercent: overrides.gstRatePercent !== undefined ? Number(overrides.gstRatePercent) : Number(gstRatePercent || 0),
      }
      const res = await api.admin.plans.updateGstSettings(payload, token)
      if (res?.data?.gstSettings) {
        syncLocalGstState(res.data.gstSettings)
      }
      setGstMsg(res?.message || 'GST settings saved successfully.')
    } catch (err) {
      alert(err?.message || 'Failed to save GST settings')
    } finally {
      setSavingGst(false)
    }
  }

  const handleSave = async () => {
    if (!editing) return
    const cleanName = String(editing.name || '').trim()
    if (!cleanName) {
      alert('Plan name cannot be empty')
      return
    }
    setSaving(true)
    try {
      const rawRef = editing.referral_bonus_inr
      const referralBonusINR = rawRef !== undefined && rawRef !== null && String(rawRef).trim() !== ''
        ? Number(rawRef)
        : null
      if (referralBonusINR !== null && (!Number.isFinite(referralBonusINR) || referralBonusINR < 0)) {
        alert('Referral amount must be 0 or a positive number')
        setSaving(false)
        return
      }
      await api.admin.plans.update(editing.id, {
        name:                 cleanName,
        associatedValueType:  editing.associated_value_type,
        associatedValueLabel: editing.associated_value_label,
        complianceStatus:     editing.compliance_status,
        isActive:             editing.is_active,
        riskDisclosure:       editing.risk_disclosure,
        referralBonusINR,
        syncExistingRequests: Boolean(editing.sync_existing_requests),
      }, token)
      setEditing(null)
      fetchPlans()
    } catch (err) {
      alert(err.message || 'Failed to save plan configuration')
    } finally { setSaving(false) }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-2xl font-extrabold text-[#0f172a] tracking-tight">Investment Plans Configuration</h1>
          <p className="text-sm text-[#64748b] font-medium mt-1">
            Configure investment plans, per-plan referral rewards, dynamic GST schedule, and statutory risk disclosures
          </p>
        </div>
        <Button variant="secondary" size="md" onClick={fetchPlans}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Dynamic GST Billing Configuration */}
      <div className="bg-white border-2 border-amber-200 rounded-2xl p-5 sm:p-6 shadow-xs space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 pb-3 border-b border-[#f1f5f9]">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-[#0b1e3f] text-[#f3d476] flex items-center justify-center shrink-0">
              <Receipt className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold text-[#0b1e3f]">Dynamic GST Billing Control</h2>
                <Badge color={gstSettings?.isGstApplicable ? 'emerald' : gstSettings?.gstEnabled ? 'amber' : 'gray'}>
                  {gstSettings?.isGstApplicable
                    ? `Active Now (${gstSettings.effectiveGstPercent}% GST Charged)`
                    : gstSettings?.gstEnabled && gstSettings?.gstEffectiveFrom
                      ? `Scheduled (${gstSettings.gstRatePercent}% from ${formatGstDateLabel(gstSettings.gstEffectiveFrom)})`
                      : 'GST Disabled (0%)'}
                </Badge>
              </div>
              <p className="text-xs text-[#64748b] mt-0.5">
                Control exactly when GST starts applying to client plan payments &amp; upgrades. Until that date (or while disabled), clients pay Base Amount with 0% GST.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={savingGst}
              onClick={() => saveGstConfig({ mode: 'active', gstEnabled: true, gstEffectiveFrom: null })}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 !text-white cursor-pointer disabled:opacity-50"
            >
              Turn GST ON Now
            </button>
            <button
              type="button"
              disabled={savingGst}
              onClick={() => saveGstConfig({ mode: 'scheduled', gstEnabled: true, gstEffectiveFrom: '2027-01-01' })}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-amber-50 hover:bg-amber-100 text-[#92400e] border border-amber-300 cursor-pointer disabled:opacity-50"
            >
              Schedule 1 Jan 2027
            </button>
            <button
              type="button"
              disabled={savingGst}
              onClick={() => saveGstConfig({ mode: 'disabled', gstEnabled: false, gstEffectiveFrom: null })}
              className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-slate-200 text-[#475569] border border-slate-300 cursor-pointer disabled:opacity-50"
            >
              Turn GST OFF
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
          <div>
            <label className="block text-xs font-bold text-[#0f172a] uppercase tracking-wider mb-1.5">
              GST Mode
            </label>
            <select
              value={gstMode}
              onChange={e => {
                const next = e.target.value
                setGstMode(next)
                if (next === 'scheduled' && !gstEffectiveFrom) {
                  setGstEffectiveFrom('2027-01-01')
                }
              }}
              className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs font-bold text-[#0f172a]"
            >
              <option value="active">GST ON Now (Active Immediately)</option>
              <option value="scheduled">GST Scheduled (From Date)</option>
              <option value="disabled">GST OFF (0% Non-GST)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0f172a] uppercase tracking-wider mb-1.5">
              Effective From Date (IST)
            </label>
            <div className="relative">
              <Calendar className="h-3.5 w-3.5 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={gstMode === 'scheduled' ? gstEffectiveFrom : ''}
                onChange={e => setGstEffectiveFrom(e.target.value)}
                disabled={gstMode !== 'scheduled'}
                className="w-full pl-9 pr-3 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs font-bold text-[#0f172a] disabled:bg-slate-100 disabled:text-[#64748b]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#0f172a] uppercase tracking-wider mb-1.5">
              GST Rate (%)
            </label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={gstRatePercent}
              onChange={e => setGstRatePercent(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs font-bold text-[#0f172a]"
            />
          </div>

          <div>
            <Button
              size="md"
              loading={savingGst}
              onClick={() => saveGstConfig()}
              className="w-full justify-center"
            >
              <CheckCircle2 className="h-4 w-4" /> Save GST Settings
            </Button>
          </div>
        </div>

        {gstMsg && (
          <p className="text-xs font-bold text-[#059669]">{gstMsg}</p>
        )}
      </div>

      {/* Market Holiday Configuration */}
      <MarketHolidaysSection token={token} compact />

      <div className="space-y-4">
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-[#e2e8f0] rounded-2xl animate-pulse" />
          ))
        ) : plans.map(plan => {
          const vtInfo = VALUE_TYPE_LABELS[plan.associated_value_type] || VALUE_TYPE_LABELS.not_configured
          const isEditingThis = editing?.id === plan.id
          return (
            <div key={plan.id} className="bg-white border border-[#e2e8f0] rounded-2xl p-6 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <p className="text-base font-extrabold text-[#0f172a]">{plan.name}</p>
                    <span className="font-mono text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-[#64748b] border border-slate-200">
                      {plan.slug}
                    </span>
                    <Badge color={plan.is_active ? 'emerald' : 'gray'}>
                      {plan.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                    <Badge color={plan.compliance_status === 'approved' ? 'emerald' : plan.compliance_status === 'suspended' ? 'red' : 'amber'}>
                      {plan.compliance_status?.replace('_', ' ')}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-6 text-xs text-[#64748b] font-medium">
                    <span>Investment Amount: <span className="text-[#0f172a] font-bold">{fmt(plan.deal_amount_paise)}</span></span>
                    <span>
                      Associated Value: <span className="text-[#059669] font-bold">{fmt(plan.associated_value_paise)}</span>
                      {' '}<Badge color={vtInfo.color} className="ml-1.5">{vtInfo.label}</Badge>
                    </span>
                    <span>
                      Referral Amount:{' '}
                      <span className={Number(plan.referral_bonus_paise || 0) > 0 ? 'text-[#b45309] font-extrabold' : 'text-[#94a3b8] font-semibold'}>
                        {Number(plan.referral_bonus_paise || 0) > 0 ? fmt(plan.referral_bonus_paise) : 'Not Set'}
                      </span>
                    </span>
                    {plan.associated_value_label && (
                      <span>Display Tag: <span className="text-[#0f172a] font-semibold">{plan.associated_value_label}</span></span>
                    )}
                  </div>
                </div>
                {!isEditingThis && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setEditing({
                      ...plan,
                      original_name: plan.name,
                      sync_existing_requests: true,
                      referral_bonus_inr: plan.referral_bonus_paise ? String(Number(plan.referral_bonus_paise) / 100) : '',
                    })}
                  >
                    <Edit2 className="h-3.5 w-3.5" /> Configure Plan
                  </Button>
                )}
              </div>

              {/* Inline editor */}
              {isEditingThis && (
                <div className="mt-5 pt-5 border-t border-[#f1f5f9] grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#f8fafc] p-5 rounded-xl border border-[#e2e8f0]">
                  <div className="sm:col-span-2 space-y-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#475569]">
                      Plan Name (shown everywhere on website &amp; dashboards) <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={editing.name || ''}
                      onChange={e => setEditing(prev => ({ ...prev, name: e.target.value }))}
                      placeholder="e.g. Starter Plan, Silver Plan, Gold Plan"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-sm font-bold text-[#0f172a] focus:outline-none focus:border-[#059669]"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748b]">
                      <span>Internal ID (unchanged): <strong className="font-mono text-[#334155]">{plan.slug}</strong></span>
                      {String(editing.name || '').trim() !== String(editing.original_name || '') && (
                        <label className="inline-flex items-center gap-1.5 font-semibold text-[#0b1e3f] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(editing.sync_existing_requests)}
                            onChange={e => setEditing(prev => ({ ...prev, sync_existing_requests: e.target.checked }))}
                            className="rounded border-[#cbd5e1] text-[#059669] focus:ring-[#059669] h-3.5 w-3.5"
                          />
                          <span>Also update existing client requests ({editing.original_name} → {String(editing.name || '').trim() || '…'})</span>
                        </label>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                      Associated Value Type <span className="text-red-500">*</span>
                    </label>
                    <select
                      value={editing.associated_value_type}
                      onChange={e => setEditing(prev => ({ ...prev, associated_value_type: e.target.value }))}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs font-semibold text-[#0f172a] focus:outline-none focus:border-[#059669]"
                    >
                      <option value="not_configured">Not Configured — DO NOT ACTIVATE</option>
                      <option value="service_fee">Service Fee</option>
                      <option value="commission">Commission</option>
                      <option value="illustrative_estimate">Illustrative Estimate (non-guaranteed)</option>
                      <option value="other_approved">Other Approved Value</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                      Display Label (shown on cards)
                    </label>
                    <input
                      value={editing.associated_value_label || ''}
                      onChange={e => setEditing(prev => ({ ...prev, associated_value_label: e.target.value }))}
                      placeholder="e.g. Service Fee, Platform Commission"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs text-[#0f172a] focus:outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                      Compliance Status
                    </label>
                    <select
                      value={editing.compliance_status}
                      onChange={e => setEditing(prev => ({ ...prev, compliance_status: e.target.value }))}
                      className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs font-semibold text-[#0f172a] focus:outline-none focus:border-[#059669]"
                    >
                      <option value="pending_review">Pending Review</option>
                      <option value="approved">Approved (Compliance Cleared)</option>
                      <option value="suspended">Suspended</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-3 pt-5">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editing.is_active}
                        onChange={e => setEditing(prev => ({ ...prev, is_active: e.target.checked }))}
                        disabled={editing.associated_value_type === 'not_configured' || editing.compliance_status !== 'approved'}
                        className="rounded border-[#cbd5e1] text-[#059669] focus:ring-[#059669] h-4 w-4"
                      />
                      <span className="text-sm font-bold text-[#0f172a]">Publish Active</span>
                    </label>
                    {(editing.associated_value_type === 'not_configured' || editing.compliance_status !== 'approved') && (
                      <span className="text-xs text-amber-600 font-semibold">Requires value type & approval first</span>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                      Referral Amount (₹) for this Plan
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={editing.referral_bonus_inr ?? ''}
                      onChange={e => setEditing(prev => ({ ...prev, referral_bonus_inr: e.target.value }))}
                      placeholder="Enter referral amount in ₹ (blank or 0 = no bonus)"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs font-bold text-[#0f172a] focus:outline-none focus:border-[#059669]"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-[#475569] mb-1.5">
                      Mandatory Risk Disclosure Text
                    </label>
                    <textarea
                      value={editing.risk_disclosure || ''}
                      onChange={e => setEditing(prev => ({ ...prev, risk_disclosure: e.target.value }))}
                      rows={2}
                      placeholder="Enter applicable statutory risk disclosures…"
                      className="w-full px-3.5 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs text-[#0f172a] focus:outline-none focus:border-[#059669] resize-none"
                    />
                  </div>
                  <div className="sm:col-span-2 flex gap-3 pt-2">
                    <Button variant="secondary" size="md" onClick={() => setEditing(null)}>Cancel</Button>
                    <Button size="md" loading={saving} onClick={handleSave}>
                      <CheckCircle2 className="h-4 w-4" /> Save Configuration
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

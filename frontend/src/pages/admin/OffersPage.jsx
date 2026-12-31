import React, { useEffect, useState } from 'react'
import {
  Sparkles, Plus, Pencil, Trash2, ToggleLeft, ToggleRight,
  RefreshCw, Clock, AlertCircle, CheckCircle2, X, Eye, EyeOff,
  Calendar, Tag, Info
} from 'lucide-react'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

/* ── Helpers ── */
function fmtLocal(isoUTC) {
  if (!isoUTC) return '—'
  return new Date(isoUTC).toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: true,
  }) + ' IST'
}

/** Convert UTC ISO string → "YYYY-MM-DDTHH:MM" for <input type="datetime-local"> (IST) */
function utcToLocalInput(isoUTC) {
  if (!isoUTC) return ''
  const ist = new Date(new Date(isoUTC).getTime() + 5.5 * 60 * 60 * 1000)
  return ist.toISOString().slice(0, 16)
}

/** Convert "YYYY-MM-DDTHH:MM" (IST) → UTC ISO string */
function localInputToUTC(localDT) {
  if (!localDT) return ''
  return new Date(new Date(localDT).getTime() - 5.5 * 60 * 60 * 1000).toISOString()
}

function isLive(offer) {
  if (!offer.isActive) return false
  const now = Date.now()
  return new Date(offer.startsAt) <= now && new Date(offer.endsAt) >= now
}

function StatusPill({ offer }) {
  if (isLive(offer)) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
        LIVE
      </span>
    )
  }
  if (!offer.isActive) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-slate-100 text-slate-500 border border-slate-200">
        Inactive
      </span>
    )
  }
  const now = Date.now()
  if (new Date(offer.startsAt) > now) {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-blue-50 text-blue-700 border border-blue-200">
        <Clock className="h-3 w-3" /> Scheduled
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-rose-50 text-rose-700 border border-rose-200">
      Expired
    </span>
  )
}

/* ── Empty Form ── */
const EMPTY = {
  title:        '',
  discountText: '',
  subtitle:     'on All Investment Plans',
  offerCode:    '',
  note:         '',
  startsAt:     '',
  endsAt:       '',
  isActive:     false,
  emoji:        '🎉',
  themeColor:   '#1d4ed8',
}

/* ── Preset quick-fills ── */
const PRESETS = [
  { label: 'New Year',       emoji: '🎉', title: 'New Year Special Offer',     discount: '10% OFF', code: 'NEWYEAR2027' },
  { label: 'Diwali',         emoji: '🪔', title: 'Diwali Celebration Offer',    discount: '15% OFF', code: 'DIWALI2027'  },
  { label: 'Independence',   emoji: '🇮🇳', title: 'Independence Day Offer',     discount: '10% OFF', code: 'INDIA2027'   },
  { label: 'Republic Day',   emoji: '🏛️', title: 'Republic Day Special Offer', discount: '8% OFF',  code: 'REPUBLIC27'  },
  { label: 'Holi',           emoji: '🌈', title: 'Holi Festival Offer',         discount: '12% OFF', code: 'HOLI2027'    },
  { label: 'Custom',         emoji: '✨', title: '',                            discount: '',        code: ''            },
]

export default function OffersPage() {
  const { token } = useTrading()
  const [offers, setOffers]       = useState([])
  const [loading, setLoading]     = useState(true)
  const [error, setError]         = useState('')
  const [success, setSuccess]     = useState('')
  const [showForm, setShowForm]   = useState(false)
  const [editing, setEditing]     = useState(null)   // offer id being edited
  const [form, setForm]           = useState(EMPTY)
  const [saving, setSaving]       = useState(false)
  const [deleting, setDeleting]   = useState(null)
  const [confirmDel, setConfirmDel] = useState(null)

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await api.admin.offers.list(token)
      setOffers(res.data?.offers || [])
    } catch (e) {
      setError(e.message || 'Could not load offers')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { if (token) load() }, [token])

  const flash = (msg, isErr = false) => {
    if (isErr) setError(msg)
    else { setSuccess(msg); setTimeout(() => setSuccess(''), 3000) }
  }

  const openCreate = (preset) => {
    setEditing(null)
    setForm(preset
      ? { ...EMPTY, title: preset.title, discountText: preset.discount, emoji: preset.emoji, offerCode: preset.code }
      : EMPTY
    )
    setShowForm(true)
  }

  const openEdit = (offer) => {
    setEditing(offer.id)
    setForm({
      title:        offer.title,
      discountText: offer.discountText,
      subtitle:     offer.subtitle,
      offerCode:    offer.offerCode || '',
      note:         offer.note || '',
      startsAt:     utcToLocalInput(offer.startsAt),
      endsAt:       utcToLocalInput(offer.endsAt),
      isActive:     offer.isActive,
      emoji:        offer.emoji || '🎉',
      themeColor:   offer.themeColor || '#1d4ed8',
    })
    setShowForm(true)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditing(null)
    setForm(EMPTY)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const payload = {
        ...form,
        startsAt:  localInputToUTC(form.startsAt),
        endsAt:    localInputToUTC(form.endsAt),
      }
      if (editing) {
        await api.admin.offers.update(editing, payload, token)
        flash('Offer updated successfully.')
      } else {
        await api.admin.offers.create(payload, token)
        flash('Offer created successfully.')
      }
      closeForm()
      load()
    } catch (e) {
      setError(e.message || 'Save failed')
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (offer) => {
    try {
      await api.admin.offers.update(offer.id, { isActive: !offer.isActive }, token)
      flash(`Offer ${offer.isActive ? 'deactivated' : 'activated'}.`)
      load()
    } catch (e) {
      flash(e.message || 'Toggle failed', true)
    }
  }

  const handleDelete = async (id) => {
    setDeleting(id)
    try {
      await api.admin.offers.remove(id, token)
      flash('Offer deleted.')
      setConfirmDel(null)
      load()
    } catch (e) {
      flash(e.message || 'Delete failed', true)
    } finally {
      setDeleting(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#0b1e3f]">Offer Management</h1>
          <p className="text-sm text-[#64748b] mt-1">Create & manage promotional offers shown as homepage popup and client dashboard banner.</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#e2e8f0] text-[#0b1e3f] text-sm font-bold hover:bg-[#f8fafc] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button
            onClick={() => openCreate(null)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-bold shadow-sm cursor-pointer"
          >
            <Plus className="h-4 w-4" /> New Offer
          </button>
        </div>
      </div>

      {/* Feedback */}
      {error && (
        <div className="rounded-xl p-3.5 bg-red-50 border border-red-200 flex items-center gap-2 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          <button onClick={() => setError('')} className="ml-auto cursor-pointer"><X className="h-4 w-4" /></button>
        </div>
      )}
      {success && (
        <div className="rounded-xl p-3.5 bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {success}
        </div>
      )}

      {/* Quick Presets */}
      {!showForm && (
        <div className="rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5">
          <p className="text-xs font-black uppercase tracking-wide text-[#64748b] mb-3 flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 text-amber-500" /> Quick Start Presets
          </p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                onClick={() => openCreate(p.label === 'Custom' ? null : p)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#f8fafc] border border-[#e2e8f0] hover:border-[#1d4ed8] hover:bg-blue-50 text-[#0b1e3f] transition-all cursor-pointer"
              >
                <span>{p.emoji}</span>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Create / Edit Form */}
      {showForm && (
        <div className="rounded-2xl border-2 border-[#1d4ed8]/20 bg-white shadow-lg overflow-hidden">
          {/* Form header */}
          <div className="flex items-center justify-between gap-2 px-5 py-4 bg-gradient-to-r from-[#0b1e3f] to-[#1d4ed8]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-300" />
              <h2 className="text-base font-black text-white">
                {editing ? 'Edit Offer' : 'Create New Offer'}
              </h2>
            </div>
            <button onClick={closeForm} className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">

            {/* Title */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">
                Offer Title <span className="text-red-500">*</span>
              </label>
              <input
                required
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="e.g. New Year 2027 Special Offer"
                className="w-full rounded-xl px-4 py-2.5 text-sm border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/10"
              />
            </div>

            {/* Discount + Subtitle */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">
                Discount Text <span className="text-red-500">*</span>
              </label>
              <input
                required
                value={form.discountText}
                onChange={e => setForm(f => ({ ...f, discountText: e.target.value }))}
                placeholder="e.g. 10% OFF"
                className="w-full rounded-xl px-4 py-2.5 text-sm border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/10"
              />
            </div>
            <div>
              <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">Subtitle</label>
              <input
                value={form.subtitle}
                onChange={e => setForm(f => ({ ...f, subtitle: e.target.value }))}
                placeholder="on All Investment Plans"
                className="w-full rounded-xl px-4 py-2.5 text-sm border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/10"
              />
            </div>

            {/* Offer Code */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">Offer Code (optional)</label>
              <input
                value={form.offerCode}
                onChange={e => setForm(f => ({ ...f, offerCode: e.target.value.toUpperCase() }))}
                placeholder="e.g. NEWYEAR2027"
                className="w-full rounded-xl px-4 py-2.5 text-sm font-mono border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/10"
              />
            </div>

            {/* Emoji + Theme Color */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">Emoji</label>
                <input
                  value={form.emoji}
                  onChange={e => setForm(f => ({ ...f, emoji: e.target.value }))}
                  placeholder="🎉"
                  className="w-full rounded-xl px-4 py-2.5 text-lg border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">Theme Color</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={form.themeColor}
                    onChange={e => setForm(f => ({ ...f, themeColor: e.target.value }))}
                    className="h-10 w-12 rounded-xl border border-[#cbd5e1] cursor-pointer p-0.5"
                  />
                  <input
                    value={form.themeColor}
                    onChange={e => setForm(f => ({ ...f, themeColor: e.target.value }))}
                    className="flex-1 rounded-xl px-3 py-2.5 text-xs font-mono border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Note */}
            <div className="sm:col-span-2">
              <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">Note / Small Print</label>
              <textarea
                rows={2}
                value={form.note}
                onChange={e => setForm(f => ({ ...f, note: e.target.value }))}
                placeholder="e.g. Contact us on WhatsApp to avail discount on plan registration."
                className="w-full rounded-xl px-4 py-2.5 text-sm border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/10 resize-none"
              />
            </div>

            {/* Start & End (IST) */}
            <div>
              <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">
                Starts At (IST) <span className="text-red-500">*</span>
              </label>
              <input
                required
                type="datetime-local"
                value={form.startsAt}
                onChange={e => setForm(f => ({ ...f, startsAt: e.target.value }))}
                className="w-full rounded-xl px-4 py-2.5 text-sm border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/10"
              />
              <p className="text-[10px] text-[#64748b] mt-1">Enter time in IST — will be converted to UTC internally</p>
            </div>
            <div>
              <label className="block text-xs font-black uppercase tracking-wide text-[#475569] mb-1.5">
                Ends At (IST) <span className="text-red-500">*</span>
              </label>
              <input
                required
                type="datetime-local"
                value={form.endsAt}
                onChange={e => setForm(f => ({ ...f, endsAt: e.target.value }))}
                className="w-full rounded-xl px-4 py-2.5 text-sm border border-[#cbd5e1] focus:border-[#1d4ed8] focus:outline-none focus:ring-2 focus:ring-[#1d4ed8]/10"
              />
              <p className="text-[10px] text-[#64748b] mt-1">Offer auto-hides on website after this time</p>
            </div>

            {/* Active toggle */}
            <div className="sm:col-span-2 flex items-center gap-3 p-3.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <button
                type="button"
                onClick={() => setForm(f => ({ ...f, isActive: !f.isActive }))}
                className="cursor-pointer"
              >
                {form.isActive
                  ? <ToggleRight className="h-8 w-8 text-emerald-500" />
                  : <ToggleLeft  className="h-8 w-8 text-[#94a3b8]" />}
              </button>
              <div>
                <p className="text-sm font-black text-[#0b1e3f]">
                  {form.isActive ? 'Active — will show within date window' : 'Inactive — hidden from website'}
                </p>
                <p className="text-[11px] text-[#64748b]">
                  Toggle to activate/deactivate without deleting. Offer shows only when both Active and within date window.
                </p>
              </div>
            </div>

            {/* Actions */}
            <div className="sm:col-span-2 flex gap-3 justify-end pt-2">
              <button type="button" onClick={closeForm} className="px-5 py-2.5 rounded-xl border border-[#e2e8f0] text-sm font-bold text-[#475569] hover:bg-[#f8fafc] cursor-pointer">
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-6 py-2.5 rounded-xl bg-[#1d4ed8] hover:bg-[#1e40af] text-white text-sm font-black disabled:opacity-60 cursor-pointer shadow-sm"
              >
                {saving ? 'Saving…' : editing ? 'Update Offer' : 'Create Offer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* How it works info box */}
      <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 flex items-start gap-3">
        <Info className="h-5 w-5 text-[#1d4ed8] shrink-0 mt-0.5" />
        <div className="text-xs text-[#1d4ed8] space-y-1">
          <p className="font-black text-[#0b1e3f]">How Offers Work</p>
          <p>An offer shows on the website (homepage popup + client dashboard banner) <strong>only when:</strong></p>
          <ul className="list-disc list-inside space-y-0.5 ml-1">
            <li><strong>Active</strong> toggle is ON, AND</li>
            <li>Current time is within <strong>Starts At → Ends At</strong> window.</li>
          </ul>
          <p>After expiry it auto-hides. Only the latest live offer is shown at a time.</p>
        </div>
      </div>

      {/* Offers List */}
      {loading ? (
        <div className="text-center py-16 text-[#64748b]">
          <RefreshCw className="h-7 w-7 animate-spin mx-auto text-[#1d4ed8] mb-2" />
          <p className="text-sm font-bold">Loading offers…</p>
        </div>
      ) : offers.length === 0 ? (
        <div className="text-center py-16 text-[#64748b] border-2 border-dashed border-[#e2e8f0] rounded-2xl">
          <Sparkles className="h-10 w-10 mx-auto text-[#cbd5e1] mb-3" />
          <p className="text-sm font-bold">No offers yet.</p>
          <p className="text-xs mt-1">Use a preset above or click "New Offer" to create one.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {offers.map(offer => (
            <div
              key={offer.id}
              className={`rounded-2xl border bg-white overflow-hidden transition-all ${
                isLive(offer) ? 'border-emerald-300 shadow-md shadow-emerald-50' : 'border-[#e2e8f0]'
              }`}
            >
              {/* Live indicator bar */}
              {isLive(offer) && (
                <div className="h-1 bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-500" />
              )}

              <div className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">

                  {/* Left: offer info */}
                  <div className="flex items-start gap-3 flex-1 min-w-0">
                    {/* Emoji badge */}
                    <div
                      className="h-12 w-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 shadow-sm border"
                      style={{ background: offer.themeColor + '18', borderColor: offer.themeColor + '40' }}
                    >
                      {offer.emoji}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <StatusPill offer={offer} />
                        <span
                          className="text-xs font-black px-2 py-0.5 rounded-full border"
                          style={{ color: offer.themeColor, background: offer.themeColor + '12', borderColor: offer.themeColor + '40' }}
                        >
                          {offer.discountText}
                        </span>
                        {offer.offerCode && (
                          <span className="text-[11px] font-mono font-black px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-[#b45309]">
                            {offer.offerCode}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-black text-[#0b1e3f] truncate">{offer.title}</p>
                      <p className="text-[11px] text-[#64748b]">{offer.subtitle}</p>
                      {offer.note && (
                        <p className="text-[11px] text-[#94a3b8] mt-0.5 italic">{offer.note}</p>
                      )}
                    </div>
                  </div>

                  {/* Right: actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    {/* Toggle active */}
                    <button
                      type="button"
                      onClick={() => toggleActive(offer)}
                      title={offer.isActive ? 'Deactivate' : 'Activate'}
                      className="cursor-pointer"
                    >
                      {offer.isActive
                        ? <ToggleRight className="h-7 w-7 text-emerald-500 hover:text-emerald-600" />
                        : <ToggleLeft  className="h-7 w-7 text-[#94a3b8] hover:text-[#475569]"  />}
                    </button>
                    <button
                      onClick={() => openEdit(offer)}
                      className="h-8 w-8 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-center text-[#475569] hover:text-[#1d4ed8] hover:border-[#1d4ed8] transition-colors cursor-pointer"
                      title="Edit"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => setConfirmDel(offer.id)}
                      className="h-8 w-8 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] flex items-center justify-center text-[#475569] hover:text-red-500 hover:border-red-200 transition-colors cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Date window */}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-[#64748b] border-t border-[#f1f5f9] pt-3">
                  <span className="flex items-center gap-1 font-semibold">
                    <Calendar className="h-3.5 w-3.5" /> Start: {fmtLocal(offer.startsAt)}
                  </span>
                  <span className="flex items-center gap-1 font-semibold">
                    <Clock className="h-3.5 w-3.5" /> End: {fmtLocal(offer.endsAt)}
                  </span>
                </div>
              </div>

              {/* Delete confirmation */}
              {confirmDel === offer.id && (
                <div className="px-5 pb-4 pt-0">
                  <div className="rounded-xl bg-red-50 border border-red-200 p-3 flex flex-wrap items-center justify-between gap-3">
                    <p className="text-xs font-bold text-red-700">Delete "{offer.title}"? This cannot be undone.</p>
                    <div className="flex gap-2">
                      <button onClick={() => setConfirmDel(null)} className="px-3 py-1.5 rounded-lg border border-[#e2e8f0] text-xs font-bold cursor-pointer">Cancel</button>
                      <button
                        onClick={() => handleDelete(offer.id)}
                        disabled={deleting === offer.id}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                      >
                        {deleting === offer.id ? 'Deleting…' : 'Yes, Delete'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

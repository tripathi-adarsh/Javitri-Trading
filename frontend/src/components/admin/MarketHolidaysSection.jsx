import React, { useEffect, useState } from 'react'
import { CalendarOff, Check, Pencil, Trash2, X, RefreshCw, Save, Power } from 'lucide-react'
import Button from '../ui/Button.jsx'
import Badge from '../ui/Badge.jsx'
import { api } from '../../utils/api.js'

export default function MarketHolidaysSection({ token, onCountChange = null, compact = false }) {
  const [holidays, setHolidays] = useState([])
  const [loading, setLoading] = useState(true)
  const [holidayDate, setHolidayDate] = useState('')
  const [holidayNameEn, setHolidayNameEn] = useState('')
  const [holidayNameHi, setHolidayNameHi] = useState('')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState('')
  const [errMsg, setErrMsg] = useState('')

  // Inline edit state for updating any existing holiday (custom or NSE override)
  const [editingKey, setEditingKey] = useState(null)
  const [editForm, setEditForm] = useState({
    id: null,
    holidayDate: '',
    nameEn: '',
    nameHi: '',
    isActive: true,
    source: 'admin',
  })
  const [updating, setUpdating] = useState(false)

  const loadHolidays = async () => {
    setLoading(true)
    try {
      const res = await api.market.holidays(true)
      const list = res.data?.holidays || []
      setHolidays(list)
      if (typeof onCountChange === 'function') onCountChange(list.filter(h => h.isActive !== false).length)
    } catch {
      /* handled silently */
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) loadHolidays()
  }, [token])

  const handleAddHoliday = async (e) => {
    e.preventDefault()
    if (!holidayDate || !holidayNameEn.trim()) return
    setSaving(true)
    setMsg('')
    setErrMsg('')
    try {
      const res = await api.admin.marketHolidays.create({
        holidayDate,
        nameEn: holidayNameEn.trim(),
        nameHi: holidayNameHi.trim() || undefined,
        isActive: true,
      }, token)
      setHolidayDate('')
      setHolidayNameEn('')
      setHolidayNameHi('')
      setMsg(res?.message || 'Market holiday saved. Client profile popup will show automatically on that day and wallet payout will be skipped.')
      await loadHolidays()
    } catch (err) {
      setErrMsg(err?.message || 'Could not save holiday')
    } finally {
      setSaving(false)
    }
  }

  const startEdit = (h) => {
    setEditingKey(h.id || h.date)
    setEditForm({
      id: h.id || null,
      holidayDate: h.date,
      nameEn: h.nameEn || '',
      nameHi: h.nameHi || '',
      isActive: h.isActive !== false,
      source: h.source || 'nse',
    })
    setMsg('')
    setErrMsg('')
  }

  const cancelEdit = () => {
    setEditingKey(null)
    setErrMsg('')
  }

  const handleUpdateHoliday = async (e) => {
    e.preventDefault()
    if (!editForm.holidayDate || !editForm.nameEn.trim()) return
    setUpdating(true)
    setMsg('')
    setErrMsg('')
    try {
      if (editForm.id) {
        await api.admin.marketHolidays.update(editForm.id, {
          holidayDate: editForm.holidayDate,
          nameEn: editForm.nameEn.trim(),
          nameHi: editForm.nameHi.trim() || null,
          isActive: Boolean(editForm.isActive),
        }, token)
      } else {
        // Override built-in NSE holiday by creating an admin record for that date
        await api.admin.marketHolidays.create({
          holidayDate: editForm.holidayDate,
          nameEn: editForm.nameEn.trim(),
          nameHi: editForm.nameHi.trim() || undefined,
          isActive: Boolean(editForm.isActive),
        }, token)
      }
      setEditingKey(null)
      setMsg('Holiday updated successfully. Popup notice and daily wallet skip rules are synced.')
      await loadHolidays()
    } catch (err) {
      setErrMsg(err?.message || 'Failed to update holiday')
    } finally {
      setUpdating(false)
    }
  }

  const handleToggleActive = async (h) => {
    setMsg('')
    setErrMsg('')
    const nextActive = h.isActive === false
    try {
      if (h.id) {
        await api.admin.marketHolidays.update(h.id, { isActive: nextActive }, token)
      } else {
        await api.admin.marketHolidays.create({
          holidayDate: h.date,
          nameEn: h.nameEn,
          nameHi: h.nameHi || undefined,
          isActive: nextActive,
        }, token)
      }
      setMsg(nextActive
        ? `Holiday "${h.nameEn}" (${h.date}) enabled — wallet payout will pause & popup will show on that day.`
        : `Holiday "${h.nameEn}" (${h.date}) disabled — treated as a regular trading day.`)
      await loadHolidays()
    } catch (err) {
      setErrMsg(err?.message || 'Failed to update holiday status')
    }
  }

  const handleDeleteHoliday = async (h) => {
    if (!h.id) return
    const label = h.overridesNse
      ? `Remove your custom override for "${h.nameEn}" (${h.date}) and restore default NSE holiday?`
      : `Remove custom holiday "${h.nameEn}" (${h.date})?`
    if (!window.confirm(label)) return
    setMsg('')
    setErrMsg('')
    try {
      await api.admin.marketHolidays.remove(h.id, token)
      if (editingKey === h.id) setEditingKey(null)
      setMsg('Custom holiday removed.')
      await loadHolidays()
    } catch (err) {
      setErrMsg(err?.message || 'Failed to delete holiday')
    }
  }

  return (
    <div className="space-y-4">
      <div className={`bg-white border ${compact ? 'border-[#e2e8f0]' : 'border-[#e2e8f0]'} rounded-2xl p-4 sm:p-5 shadow-xs space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <CalendarOff className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-extrabold text-[#0b1e3f]">
                Market Holiday Configuration
              </h2>
              <p className="text-xs text-[#64748b] mt-0.5">
                On active holidays, clients automatically see a closure popup in their profile (just like Saturday &amp; Sunday) and no daily wallet payout is credited.
              </p>
            </div>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={loadHolidays}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>

        <form onSubmit={handleAddHoliday} className="pt-2 border-t border-[#f1f5f9] grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">Holiday Date *</label>
            <input
              type="date"
              required
              value={holidayDate}
              onChange={e => setHolidayDate(e.target.value)}
              className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1] bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">Holiday Reason (English) *</label>
            <input
              required
              value={holidayNameEn}
              onChange={e => setHolidayNameEn(e.target.value)}
              placeholder="e.g. NSE Special Holiday / Diwali"
              className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1] bg-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">Holiday Reason (Hindi)</label>
            <input
              value={holidayNameHi}
              onChange={e => setHolidayNameHi(e.target.value)}
              placeholder="e.g. दिवाली अवकाश"
              className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1] bg-white"
            />
          </div>
          <Button type="submit" size="sm" disabled={saving} className="justify-center">
            <Check className="h-3.5 w-3.5" /> {saving ? 'Saving…' : 'Add / Update Holiday'}
          </Button>
        </form>

        {msg && <p className="text-xs font-bold text-[#059669]">{msg}</p>}
        {errMsg && <p className="text-xs font-bold text-red-600">{errMsg}</p>}
      </div>

      <div className="bg-white rounded-2xl border border-[#e2e8f0] divide-y divide-[#f1f5f9] overflow-hidden shadow-xs">
        {loading ? (
          <div className="p-6 text-xs text-[#64748b]">Loading holidays…</div>
        ) : holidays.length === 0 ? (
          <div className="p-6 text-xs text-[#64748b]">No market holidays configured.</div>
        ) : holidays.map(h => {
          const rowKey = h.id || h.date
          const isEditing = editingKey === rowKey
          const isActive = h.isActive !== false

          if (isEditing) {
            return (
              <form key={rowKey} onSubmit={handleUpdateHoliday} className="p-4 bg-[#f8fafc] space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold text-[#0b1e3f]">
                    Update Holiday {editForm.id ? '' : '(Creates Admin Override for NSE Holiday)'}
                  </p>
                  <button
                    type="button"
                    onClick={cancelEdit}
                    className="p-1 rounded-lg text-[#64748b] hover:bg-[#e2e8f0] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] mb-1">Holiday Date *</label>
                    <input
                      type="date"
                      required
                      value={editForm.holidayDate}
                      disabled={!editForm.id && editForm.source === 'nse'}
                      onChange={e => setEditForm(f => ({ ...f, holidayDate: e.target.value }))}
                      className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1] bg-white disabled:bg-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] mb-1">Reason (English) *</label>
                    <input
                      required
                      value={editForm.nameEn}
                      onChange={e => setEditForm(f => ({ ...f, nameEn: e.target.value }))}
                      className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1] bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] mb-1">Reason (Hindi)</label>
                    <input
                      value={editForm.nameHi}
                      onChange={e => setEditForm(f => ({ ...f, nameHi: e.target.value }))}
                      className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1] bg-white"
                    />
                  </div>
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0f172a] pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editForm.isActive}
                      onChange={e => setEditForm(f => ({ ...f, isActive: e.target.checked }))}
                    />
                    Active (Close Market)
                  </label>
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" size="sm" onClick={cancelEdit}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={updating}>
                    <Save className="h-3.5 w-3.5" /> {updating ? 'Updating…' : 'Update Holiday'}
                  </Button>
                </div>
              </form>
            )
          }

          return (
            <div key={rowKey} className={`px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs ${!isActive ? 'opacity-65 bg-slate-50/70' : ''}`}>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="font-mono font-extrabold text-[#0b1e3f] bg-[#f8fafc] px-2.5 py-1 rounded-lg border border-[#e2e8f0]">
                  {h.date}
                </span>
                <span className={`font-bold text-[#0f172a] ${!isActive ? 'line-through' : ''}`}>{h.nameEn}</span>
                {h.nameHi && <span className="text-[#64748b] font-medium">({h.nameHi})</span>}
                <Badge color={h.source === 'admin' ? 'amber' : 'blue'}>
                  {h.source === 'admin' ? (h.overridesNse ? 'Updated NSE Holiday' : 'Custom Admin Holiday') : 'NSE Holiday'}
                </Badge>
                {!isActive && (
                  <Badge color="gray">Disabled (Open)</Badge>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => startEdit(h)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#eff6ff] text-[#1d4ed8] border border-blue-200 hover:bg-blue-100 cursor-pointer"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleActive(h)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                    isActive
                      ? 'bg-slate-50 text-[#475569] border-slate-200 hover:bg-slate-100'
                      : 'bg-emerald-50 text-[#059669] border-emerald-200 hover:bg-emerald-100'
                  }`}
                >
                  <Power className="h-3 w-3" /> {isActive ? 'Disable' : 'Enable'}
                </button>
                {h.source === 'admin' && h.id && (
                  <button
                    type="button"
                    onClick={() => handleDeleteHoliday(h)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" /> Remove
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

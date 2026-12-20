import React, { useEffect, useState } from 'react'
import {
  HelpCircle, CalendarOff, Plus, Pencil, Trash2, Check, X,
  RefreshCw, ShieldAlert, AlertTriangle, Save
} from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const EMPTY_FORM = {
  category: 'Plan & Schedule',
  questionEn: '',
  questionHi: '',
  answerEn: '',
  answerHi: '',
  hasFinancialDisclaimer: false,
  needsConfirmation: false,
  sortOrder: 10,
  isActive: true,
}

export default function FaqHolidaysPage() {
  const { token } = useTrading()
  const [tab, setTab] = useState('faqs') // 'faqs' | 'holidays'

  // FAQ state
  const [faqs, setFaqs] = useState([])
  const [loadingFaqs, setLoadingFaqs] = useState(true)
  const [editingId, setEditingId] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [form, setForm] = useState(EMPTY_FORM)
  const [savingFaq, setSavingFaq] = useState(false)
  const [faqMsg, setFaqMsg] = useState('')

  // Holidays state
  const [holidays, setHolidays] = useState([])
  const [loadingHolidays, setLoadingHolidays] = useState(true)
  const [holidayDate, setHolidayDate] = useState('')
  const [holidayNameEn, setHolidayNameEn] = useState('')
  const [holidayNameHi, setHolidayNameHi] = useState('')
  const [savingHoliday, setSavingHoliday] = useState(false)
  const [holidayMsg, setHolidayMsg] = useState('')

  const loadFaqs = async () => {
    setLoadingFaqs(true)
    try {
      const res = await api.admin.faqs.listAll(token)
      setFaqs(res.data?.faqs || [])
    } catch { /* handled */ }
    finally { setLoadingFaqs(false) }
  }

  const loadHolidays = async () => {
    setLoadingHolidays(true)
    try {
      const res = await api.market.holidays()
      setHolidays(res.data?.holidays || [])
    } catch { /* handled */ }
    finally { setLoadingHolidays(false) }
  }

  useEffect(() => {
    if (token) {
      loadFaqs()
      loadHolidays()
    }
  }, [token])

  const openCreate = () => {
    setEditingId(null)
    setForm({ ...EMPTY_FORM, sortOrder: faqs.length + 1 })
    setFormOpen(true)
    setFaqMsg('')
  }

  const openEdit = (item) => {
    setEditingId(item.id)
    setForm({
      category: item.category || 'General',
      questionEn: item.questionEn || '',
      questionHi: item.questionHi || '',
      answerEn: item.answerEn || '',
      answerHi: item.answerHi || '',
      hasFinancialDisclaimer: Boolean(item.hasFinancialDisclaimer),
      needsConfirmation: Boolean(item.needsConfirmation),
      sortOrder: Number(item.sortOrder || 0),
      isActive: Boolean(item.isActive),
    })
    setFormOpen(true)
    setFaqMsg('')
  }

  const handleSaveFaq = async (e) => {
    e.preventDefault()
    setSavingFaq(true)
    setFaqMsg('')
    try {
      if (editingId) {
        await api.admin.faqs.update(editingId, form, token)
        setFaqMsg('FAQ updated successfully.')
      } else {
        await api.admin.faqs.create(form, token)
        setFaqMsg('New FAQ added successfully.')
      }
      setFormOpen(false)
      setEditingId(null)
      await loadFaqs()
    } catch (err) {
      alert(err?.message || 'Failed to save FAQ')
    } finally {
      setSavingFaq(false)
    }
  }

  const handleDeleteFaq = async (item) => {
    if (!window.confirm(`Delete FAQ: "${item.questionEn}"?`)) return
    try {
      await api.admin.faqs.remove(item.id, token)
      await loadFaqs()
    } catch (err) {
      alert(err?.message || 'Failed to delete FAQ')
    }
  }

  const handleResetDefaults = async () => {
    if (!window.confirm('Replace current FAQs with the latest default 10 company FAQs?')) return
    setLoadingFaqs(true)
    setFaqMsg('')
    try {
      await api.admin.faqs.resetDefaults(token)
      setFaqMsg('Default 10 FAQs restored successfully.')
      await loadFaqs()
    } catch (err) {
      alert(err?.message || 'Failed to reset default FAQs')
    } finally {
      setLoadingFaqs(false)
    }
  }

  const handleAddHoliday = async (e) => {
    e.preventDefault()
    if (!holidayDate || !holidayNameEn.trim()) return
    setSavingHoliday(true)
    setHolidayMsg('')
    try {
      await api.admin.marketHolidays.create({
        holidayDate,
        nameEn: holidayNameEn.trim(),
        nameHi: holidayNameHi.trim() || undefined,
      }, token)
      setHolidayDate('')
      setHolidayNameEn('')
      setHolidayNameHi('')
      setHolidayMsg('Market holiday saved. Clients will automatically see a 1-day advance and same-day notice.')
      await loadHolidays()
    } catch (err) {
      alert(err?.message || 'Could not add holiday')
    } finally {
      setSavingHoliday(false)
    }
  }

  const handleDeleteHoliday = async (h) => {
    if (!h.id) return
    if (!window.confirm(`Remove custom holiday "${h.nameEn}" (${h.date})?`)) return
    try {
      await api.admin.marketHolidays.remove(h.id, token)
      await loadHolidays()
    } catch (err) {
      alert(err?.message || 'Failed to delete holiday')
    }
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#0b1e3f] tracking-tight">
            FAQs &amp; Market Holidays
          </h1>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            Edit bilingual website FAQs (English &amp; Hindi) and manage market closure holidays for client payout notices
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('faqs')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'faqs'
                ? 'bg-[#0b1e3f] !text-white border-[#0b1e3f]'
                : 'bg-white text-[#475569] border-[#cbd5e1] hover:bg-[#f8fafc]'
            }`}
          >
            <HelpCircle className="h-3.5 w-3.5" /> FAQs ({faqs.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('holidays')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer inline-flex items-center gap-1.5 ${
              tab === 'holidays'
                ? 'bg-[#0b1e3f] !text-white border-[#0b1e3f]'
                : 'bg-white text-[#475569] border-[#cbd5e1] hover:bg-[#f8fafc]'
            }`}
          >
            <CalendarOff className="h-3.5 w-3.5" /> Market Holidays ({holidays.length})
          </button>
        </div>
      </div>

      {tab === 'faqs' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {faqMsg ? (
              <p className="text-xs font-bold text-[#059669]">{faqMsg}</p>
            ) : (
              <p className="text-xs text-[#64748b]">All active FAQs appear immediately in the website FAQ accordion.</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleResetDefaults}>
                Restore Default 10
              </Button>
              <Button variant="secondary" size="sm" onClick={loadFaqs}>
                <RefreshCw className={`h-3.5 w-3.5 ${loadingFaqs ? 'animate-spin' : ''}`} /> Refresh
              </Button>
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" /> Add New FAQ
              </Button>
            </div>
          </div>

          {formOpen && (
            <form onSubmit={handleSaveFaq} className="bg-white rounded-2xl border-2 border-[#d4af37]/60 p-4 sm:p-6 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#f1f5f9] pb-3">
                <h2 className="text-sm sm:text-base font-extrabold text-[#0b1e3f]">
                  {editingId ? 'Edit Bilingual FAQ' : 'Add Bilingual FAQ'}
                </h2>
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0f172a] mb-1">Category</label>
                  <input
                    value={form.category}
                    onChange={e => setForm(f => ({ ...f, category: e.target.value }))}
                    placeholder="e.g. Plan & Schedule"
                    className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0f172a] mb-1">Sort Order</label>
                  <input
                    type="number"
                    value={form.sortOrder}
                    onChange={e => setForm(f => ({ ...f, sortOrder: Number(e.target.value) }))}
                    className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4 pt-5 text-xs font-semibold text-[#334155]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.isActive}
                      onChange={e => setForm(f => ({ ...f, isActive: e.target.checked }))}
                    />
                    Active
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.hasFinancialDisclaimer}
                      onChange={e => setForm(f => ({ ...f, hasFinancialDisclaimer: e.target.checked }))}
                    />
                    Disclaimer
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.needsConfirmation}
                      onChange={e => setForm(f => ({ ...f, needsConfirmation: e.target.checked }))}
                    />
                    Confirmation Tag
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[#0f172a] mb-1">Question (English) *</label>
                  <input
                    required
                    value={form.questionEn}
                    onChange={e => setForm(f => ({ ...f, questionEn: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0f172a] mb-1">Question (Hindi / हिन्दी) *</label>
                  <input
                    required
                    value={form.questionHi}
                    onChange={e => setForm(f => ({ ...f, questionHi: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0f172a] mb-1">Answer (English) *</label>
                  <textarea
                    required
                    rows={4}
                    value={form.answerEn}
                    onChange={e => setForm(f => ({ ...f, answerEn: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#0f172a] mb-1">Answer (Hindi / हिन्दी) *</label>
                  <textarea
                    required
                    rows={4}
                    value={form.answerHi}
                    onChange={e => setForm(f => ({ ...f, answerHi: e.target.value }))}
                    className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={() => setFormOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={savingFaq}>
                  <Save className="h-3.5 w-3.5" /> {savingFaq ? 'Saving…' : 'Save FAQ'}
                </Button>
              </div>
            </form>
          )}

          {loadingFaqs ? (
            <div className="space-y-3">
              {[1, 2, 3].map(i => <div key={i} className="h-20 rounded-2xl bg-white border border-[#e2e8f0] animate-pulse" />)}
            </div>
          ) : (
            <div className="space-y-3">
              {faqs.map(item => (
                <div key={item.id} className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-xs space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-[#f1f5f9] text-[#0b1e3f]">
                          #{item.sortOrder}
                        </span>
                        <Badge color="amber">{item.category}</Badge>
                        <Badge color={item.isActive ? 'emerald' : 'gray'}>
                          {item.isActive ? 'Active' : 'Hidden'}
                        </Badge>
                        {item.hasFinancialDisclaimer && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-[#92400e] border border-amber-200">
                            <ShieldAlert className="h-3 w-3" /> Disclaimer
                          </span>
                        )}
                        {item.needsConfirmation && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] border border-blue-200">
                            <AlertTriangle className="h-3 w-3" /> Confirmation Tag
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-extrabold text-[#0b1e3f]">{item.questionEn}</p>
                      <p className="text-xs font-bold text-[#475569]">{item.questionHi}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-[#eff6ff] text-[#1d4ed8] border border-blue-200 hover:bg-blue-100 cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFaq(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" /> Delete
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-2 border-t border-[#f1f5f9] text-xs text-[#475569]">
                    <p><strong className="text-[#0b1e3f]">EN:</strong> {item.answerEn}</p>
                    <p><strong className="text-[#92400e]">HI:</strong> {item.answerHi}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'holidays' && (
        <div className="space-y-4">
          <form onSubmit={handleAddHoliday} className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5 shadow-xs space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[#0b1e3f]">
              Add Custom Market Holiday / Non-Trading Closure
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Holiday Date *</label>
                <input
                  type="date"
                  required
                  value={holidayDate}
                  onChange={e => setHolidayDate(e.target.value)}
                  className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Holiday Reason (English) *</label>
                <input
                  required
                  value={holidayNameEn}
                  onChange={e => setHolidayNameEn(e.target.value)}
                  placeholder="e.g. NSE Special Holiday / Diwali"
                  className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Holiday Reason (Hindi)</label>
                <input
                  value={holidayNameHi}
                  onChange={e => setHolidayNameHi(e.target.value)}
                  placeholder="e.g. दिवाली अवकाश"
                  className="w-full rounded-xl px-3 py-2 text-xs border border-[#cbd5e1]"
                />
              </div>
              <Button type="submit" size="sm" disabled={savingHoliday} className="justify-center">
                <Check className="h-3.5 w-3.5" /> {savingHoliday ? 'Saving…' : 'Add Holiday'}
              </Button>
            </div>
            {holidayMsg && <p className="text-xs font-bold text-[#059669]">{holidayMsg}</p>}
          </form>

          <div className="bg-white rounded-2xl border border-[#e2e8f0] divide-y divide-[#f1f5f9] overflow-hidden shadow-xs">
            {loadingHolidays ? (
              <div className="p-6 text-xs text-[#64748b]">Loading holidays…</div>
            ) : holidays.map(h => (
              <div key={h.date} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-mono font-extrabold text-[#0b1e3f] bg-[#f8fafc] px-2.5 py-1 rounded-lg border border-[#e2e8f0]">
                    {h.date}
                  </span>
                  <span className="font-bold text-[#0f172a]">{h.nameEn}</span>
                  {h.nameHi && <span className="text-[#64748b] font-medium">({h.nameHi})</span>}
                  <Badge color={h.source === 'admin' ? 'amber' : 'blue'}>
                    {h.source === 'admin' ? 'Custom Admin Holiday' : 'NSE Holiday'}
                  </Badge>
                </div>
                {h.source === 'admin' && h.id && (
                  <button
                    type="button"
                    onClick={() => handleDeleteHoliday(h)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 cursor-pointer self-start sm:self-auto"
                  >
                    <Trash2 className="h-3 w-3" /> Remove
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

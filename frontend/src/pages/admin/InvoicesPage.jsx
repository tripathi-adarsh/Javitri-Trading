import React, { useEffect, useState, useMemo } from 'react'
import {
  FileText, Download, Mail, RefreshCw, Search, CheckCircle2,
  AlertCircle, Loader2, Sparkles, Send, Lock, Trash2
} from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const CO = {
  name:          'JAVITRI TRADING SERVICE PRIVATE LIMITED',
  short:         'Javitri Trading Service Pvt. Ltd.',
  address:       'Main Bazar, Khakhreru, Fatehpur, Uttar Pradesh – 212656',
  phone:         '+91 9022487800',
  email:         'info@javitritrading.com',
  website:       'www.javitritrading.com',
  cin:           'U66190GJ2026PTC183862',
  gstin:         '09AAHCJ6166E1ZD',
  pan:           'AAHCJ6166E',
  dpiit:         'DIPP291171',
  state:         'Uttar Pradesh',
  stateCode:     '09',
  bankName:      'HDFC Bank',
  accountHolder: 'JAVITRI TRADING SERVICE PRIVATE LIMITED',
  accountNumber: '50200119474362',
  ifsc:          'HDFC0004484',
  branch:        'KHAGA',
  accountType:   'Current Account',
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
]
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety']

function numToWords(n) {
  n = Math.floor(n)
  if (n === 0) return 'Zero'
  let words = ''
  if (n >= 10000000) { words += `${numToWords(Math.floor(n / 10000000))} Crore `; n %= 10000000 }
  if (n >= 100000)   { words += `${numToWords(Math.floor(n / 100000))} Lakh `;   n %= 100000 }
  if (n >= 1000)     { words += `${numToWords(Math.floor(n / 1000))} Thousand `; n %= 1000 }
  if (n >= 100)      { words += `${ONES[Math.floor(n / 100)]} Hundred `;         n %= 100 }
  if (n >= 20)       { words += `${TENS[Math.floor(n / 10)]} `;                  n %= 10 }
  if (n > 0)         { words += `${ONES[n]} ` }
  return words.trim()
}

function amountInWordsPaise(paise) {
  const totalPaise = Math.max(0, Math.round(Number(paise || 0)))
  const rupees = Math.floor(totalPaise / 100)
  const remPaise = totalPaise % 100
  let str = `Indian Rupees ${numToWords(rupees)}`
  if (remPaise > 0) str += ` and ${numToWords(remPaise)} Paise`
  return `${str} Only`
}

function getPreviewTerms(isGst) {
  return [
    '1. Policy Validity (3-Month Tenure): This investment plan policy is valid strictly for 3 months from the date of plan activation.',
    '2. 15-Day Discontinuation Policy: If you wish to discontinue the plan early, cancellation is allowed only within 15 days of investment. Any daily payout already credited/paid will be deducted and the remaining principal balance will be refunded.',
    '3. Lock-In After 15 Days: After 15 days from the investment date, discontinuation or premature withdrawal is not permitted and the plan will continue for the full 3-month tenure.',
    '4. Payout Schedule: Daily payouts are credited Monday to Friday (working days) only. Saturday and Sunday remain closed with no payout added.',
    '5. Plan Completion & Upgrade: After completion of the 3-month tenure, daily payouts conclude. The base amount paid for the plan is not returned separately after 3 months (your returns are received through the scheduled daily payouts). You may opt to upgrade or renew into another plan.',
    isGst
      ? '6. Tax & Jurisdiction: Tax is not payable under Reverse Charge Mechanism (RCM). Computer-generated invoice with authorised signature, subject to Fatehpur, Uttar Pradesh jurisdiction.'
      : '6. Legal & Jurisdiction: Computer-generated payment invoice with authorised digital signature, subject to Fatehpur, Uttar Pradesh jurisdiction.',
  ]
}

function fmtINR(paise) {
  const n = Number(paise || 0) / 100
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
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

function todayISO() {
  return new Date().toISOString().slice(0, 10)
}

function calcPreviewAmounts({ amountINR, invoiceType, taxMode, gstSupplyType, gstRatePercent = 18 }) {
  const n = Number(amountINR)
  if (!Number.isFinite(n) || n <= 0) {
    return { basePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, totalPaise: 0 }
  }
  const enteredPaise = Math.round(n * 100)
  const cleanRate = Number.isFinite(Number(gstRatePercent)) && Number(gstRatePercent) > 0
    ? Number(gstRatePercent)
    : 18
  if (invoiceType !== 'gst' || cleanRate <= 0) {
    return { basePaise: enteredPaise, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, totalPaise: enteredPaise }
  }
  let basePaise = enteredPaise
  let taxPaise = 0
  if (taxMode === 'inclusive') {
    basePaise = Math.round((enteredPaise * 100) / (100 + cleanRate))
    taxPaise = enteredPaise - basePaise
  } else {
    taxPaise = Math.round((basePaise * cleanRate) / 100)
  }
  let cgstPaise = 0
  let sgstPaise = 0
  let igstPaise = 0
  if (gstSupplyType === 'inter_state') {
    cgstPaise = Math.floor(taxPaise / 2)
    igstPaise = taxPaise - cgstPaise
  } else {
    cgstPaise = Math.floor(taxPaise / 2)
    sgstPaise = taxPaise - cgstPaise
  }
  return {
    basePaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalPaise: basePaise + cgstPaise + sgstPaise + igstPaise,
  }
}

function resolveSourceTaxInfo(s, fallbackRatePct = 18) {
  if (!s) return { isGst: false, type: 'non_gst', baseINR: 0, paidINR: 0, amountINR: 0, taxMode: 'exclusive' }
  const baseINR = Number(s.baseAmountINR || 0)
  const paidINR = Number(s.amountINR || baseINR || 0)
  const paidExceedsBase = baseINR > 0 && paidINR > baseINR + 1
  const savedType = s.taxType === 'gst' || s.taxType === 'non_gst' ? s.taxType : null
  // Strictly classify from THAT payment's own saved taxType / paid amount / existing invoice (never from current global GST toggle)
  const isGst = paidExceedsBase
    ? true
    : (savedType ? savedType === 'gst' : s.suggestedInvoiceType === 'gst')
  const type = isGst ? 'gst' : 'non_gst'
  const ratePct = Number(s.suggestedGstRatePercent || fallbackRatePct || 18) || 18
  const expectedExcl = baseINR > 0 ? Math.round(baseINR * (1 + ratePct / 100)) : 0
  const matchesExcl = paidExceedsBase && Math.abs(paidINR - expectedExcl) <= 2
  const amountINR = isGst
    ? (paidExceedsBase
        ? (matchesExcl ? baseINR : (s.suggestedAmountINR && s.suggestedAmountINR !== paidINR ? s.suggestedAmountINR : paidINR))
        : (s.suggestedAmountINR || baseINR || paidINR))
    : (s.suggestedAmountINR || paidINR)
  const taxMode = isGst
    ? (paidExceedsBase
        ? (matchesExcl ? 'exclusive' : (s.suggestedTaxMode || 'inclusive'))
        : (s.suggestedTaxMode || 'exclusive'))
    : 'exclusive'
  return { isGst, type, baseINR, paidINR, amountINR, taxMode }
}

const EMPTY_FORM = {
  clientId: '',
  planRequestId: '',
  invoiceType: 'gst',
  taxMode: 'exclusive',
  gstSupplyType: 'intra_state',
  invoiceDate: todayISO(),
  clientName: '',
  clientEmail: '',
  clientMobile: '',
  clientRegistrationId: '',
  clientAddress: '',
  clientState: 'Uttar Pradesh',
  clientGstin: '',
  planName: '',
  planRequestNumber: '',
  sacCode: '997159',
  description: 'Investment Plan Subscription & Portfolio Advisory Service',
  paymentMode: 'Bank Transfer',
  transactionId: '',
  amountINR: '',
  notes: '',
}

export default function InvoicesPage() {
  const { token, gstSettings, setGstSettings } = useTrading()

  const [sources, setSources]               = useState([])
  const [emailConfigured, setEmailConfigured] = useState(false)
  const [senderEmail, setSenderEmail]       = useState(CO.email)
  const [invoices, setInvoices]             = useState([])
  const [loading, setLoading]               = useState(true)
  const [search, setSearch]                 = useState('')

  const [selectedSourceId, setSelectedSourceId] = useState('')
  const [manualTypeSelected, setManualTypeSelected] = useState(false)
  const [form, setForm]                         = useState(() => ({
    ...EMPTY_FORM,
    invoiceType: gstSettings?.isGstApplicable ? 'gst' : 'non_gst',
  }))
  const [busyAction, setBusyAction]             = useState('') // 'download' | 'email' | invoiceId
  const [feedback, setFeedback]                 = useState({ type: '', msg: '' })

  useEffect(() => {
    if (!selectedSourceId && !manualTypeSelected) {
      const targetType = gstSettings?.isGstApplicable ? 'gst' : 'non_gst'
      setForm(prev => (prev.invoiceType === targetType ? prev : { ...prev, invoiceType: targetType }))
    }
  }, [gstSettings?.isGstApplicable, selectedSourceId, manualTypeSelected])

  const loadData = async () => {
    setLoading(true)
    try {
      const [srcRes, listRes] = await Promise.all([
        api.admin.invoices.sources(token),
        api.admin.invoices.list(token, 'pageSize=50'),
      ])
      if (srcRes.data?.gstSettings) {
        setGstSettings(srcRes.data.gstSettings)
      }
      setSources(srcRes.data?.payments || [])
      setEmailConfigured(Boolean(srcRes.data?.emailConfigured))
      setSenderEmail(srcRes.data?.senderEmail || CO.email)
      setInvoices(listRes.data?.invoices || [])
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to load invoice data.' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const setField = (key, val) => {
    if (key === 'invoiceType' && selectedSourceId) return
    if (key === 'invoiceType') setManualTypeSelected(true)
    setForm(prev => {
      const next = { ...prev, [key]: val }
      if (key === 'clientState') {
        const trimmed = String(val || '').trim()
        if (trimmed) {
          const isOutOfUP = !/uttar\s*pradesh|^up$/i.test(trimmed)
          next.gstSupplyType = isOutOfUP ? 'inter_state' : 'intra_state'
        }
      }
      return next
    })
    setFeedback({ type: '', msg: '' })
  }

  const handleSelectPaymentSource = (planReqId) => {
    setSelectedSourceId(planReqId)
    setManualTypeSelected(false)
    setFeedback({ type: '', msg: '' })
    if (!planReqId) {
      setForm({
        ...EMPTY_FORM,
        invoiceType: gstSettings?.isGstApplicable ? 'gst' : 'non_gst',
      })
      return
    }
    const p = sources.find(s => s.planRequestId === planReqId)
    if (!p) return

    const isOutOfUP = p.clientState && !/uttar\s*pradesh|^up$/i.test(p.clientState.trim())
    const info = resolveSourceTaxInfo(p, gstSettings?.gstRatePercent || 18)
    const resolvedAmt = info.amountINR || p.amountINR
    setForm(prev => ({
      ...prev,
      invoiceType: info.type,
      taxMode: info.taxMode,
      clientId: p.clientId || '',
      planRequestId: p.planRequestId,
      invoiceDate: p.paymentDate || todayISO(),
      clientName: p.clientName || '',
      clientEmail: p.clientEmail || '',
      clientMobile: p.clientMobile || '',
      clientRegistrationId: p.registrationId || '',
      clientAddress: p.clientAddress || '',
      clientState: p.clientState || 'Uttar Pradesh',
      gstSupplyType: isOutOfUP ? 'inter_state' : 'intra_state',
      planName: p.planName || '',
      planRequestNumber: p.requestNumber || '',
      transactionId: p.transactionId || '',
      amountINR: resolvedAmt ? String(resolvedAmt) : '',
    }))
  }

  const selectedSourceObj = sources.find(s => s.planRequestId === selectedSourceId) || null
  const activeGstRatePct = selectedSourceObj?.suggestedGstRatePercent > 0
    ? Number(selectedSourceObj.suggestedGstRatePercent)
    : (Number(gstSettings?.gstRatePercent || 18) > 0 ? Number(gstSettings.gstRatePercent) : 18)
  const halfGstRatePct = +(activeGstRatePct / 2).toFixed(2)

  useEffect(() => {
    if (!selectedSourceObj) return
    const info = resolveSourceTaxInfo(selectedSourceObj, activeGstRatePct)
    setForm(prev => (
      prev.invoiceType === info.type && prev.taxMode === info.taxMode
        ? prev
        : { ...prev, invoiceType: info.type, taxMode: info.taxMode, amountINR: info.amountINR ? String(info.amountINR) : prev.amountINR }
    ))
  }, [selectedSourceObj, activeGstRatePct])

  const preview = useMemo(
    () => calcPreviewAmounts({ ...form, gstRatePercent: activeGstRatePct }),
    [form, activeGstRatePct]
  )

  const triggerPdfDownload = async (invoiceId, invoiceNumber) => {
    const res = await fetch(`${api.admin.invoices.pdfUrl(invoiceId, token)}&_=${Date.now()}`, {
      credentials: 'include',
      cache: 'no-store',
    })
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      throw new Error(errData.message || 'Could not download invoice PDF.')
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `Invoice-${invoiceNumber}.pdf`
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  }

  const validateForm = (requireEmail = false) => {
    if (!form.clientName.trim()) return 'Client name is required.'
    if (!form.planName.trim()) return 'Plan name is required.'
    const amt = Number(form.amountINR)
    if (!Number.isFinite(amt) || amt <= 0) return 'Please enter a valid positive investment amount.'
    if (requireEmail && (!form.clientEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.clientEmail.trim()))) {
      return 'Please enter a valid client email address to send the PDF.'
    }
    return null
  }

  const handleSaveAndDownload = async () => {
    const errMsg = validateForm(false)
    if (errMsg) { setFeedback({ type: 'error', msg: errMsg }); return }

    setBusyAction('download')
    setFeedback({ type: '', msg: '' })
    try {
      const createdRes = await api.admin.invoices.create({ ...form, gstRatePercent: activeGstRatePct }, token)
      const inv = createdRes.data?.invoice
      if (!inv?.id) throw new Error('Invoice creation failed.')
      await triggerPdfDownload(inv.id, inv.invoiceNumber)
      setFeedback({ type: 'success', msg: `Invoice ${inv.invoiceNumber} created and downloaded.` })
      loadData()
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to generate invoice.' })
    } finally {
      setBusyAction('')
    }
  }

  const handleSaveAndEmail = async () => {
    const errMsg = validateForm(true)
    if (errMsg) { setFeedback({ type: 'error', msg: errMsg }); return }

    setBusyAction('email')
    setFeedback({ type: '', msg: '' })
    try {
      const createdRes = await api.admin.invoices.create({ ...form, gstRatePercent: activeGstRatePct }, token)
      const inv = createdRes.data?.invoice
      if (!inv?.id) throw new Error('Invoice creation failed.')
      const emailRes = await api.admin.invoices.sendEmail(inv.id, { recipientEmail: form.clientEmail.trim() }, token)
      setFeedback({ type: 'success', msg: emailRes.message || `Invoice ${inv.invoiceNumber} emailed to ${form.clientEmail}.` })
      loadData()
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to send invoice email.' })
    } finally {
      setBusyAction('')
    }
  }

  const handleRowDownload = async (inv) => {
    setBusyAction(`dl-${inv.id}`)
    setFeedback({ type: '', msg: '' })
    try {
      await triggerPdfDownload(inv.id, inv.invoiceNumber)
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Download failed.' })
    } finally {
      setBusyAction('')
    }
  }

  const handleRowEmail = async (inv) => {
    let targetEmail = inv.clientEmail?.trim() || ''
    if (!targetEmail) {
      const entered = window.prompt('Enter client email address to send this invoice PDF:')
      if (!entered) return
      targetEmail = entered.trim()
    }
    setBusyAction(`mail-${inv.id}`)
    setFeedback({ type: '', msg: '' })
    try {
      const res = await api.admin.invoices.sendEmail(inv.id, { recipientEmail: targetEmail }, token)
      setFeedback({ type: 'success', msg: res.message || `Invoice emailed to ${targetEmail}.` })
      loadData()
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Could not send invoice email.' })
    } finally {
      setBusyAction('')
    }
  }

  const handleRowDelete = async (inv) => {
    const confirmed = window.confirm(
      `Invoice ${inv.invoiceNumber} delete karna chahte hain?\n\nClient: ${inv.clientName}\nAmount: ${fmtINR(inv.totalAmountPaise)}\n\nYeh action undo nahi hogi.`
    )
    if (!confirmed) return
    setBusyAction(`del-${inv.id}`)
    setFeedback({ type: '', msg: '' })
    try {
      const res = await api.admin.invoices.remove(inv.id, token)
      setFeedback({ type: 'success', msg: res.message || `Invoice ${inv.invoiceNumber} deleted.` })
      loadData()
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Could not delete invoice.' })
    } finally {
      setBusyAction('')
    }
  }

  const filteredInvoices = invoices.filter(inv => {
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      inv.invoiceNumber?.toLowerCase().includes(q) ||
      inv.clientName?.toLowerCase().includes(q) ||
      inv.clientEmail?.toLowerCase().includes(q) ||
      inv.planName?.toLowerCase().includes(q) ||
      inv.transactionId?.toLowerCase().includes(q)
    )
  })

  const isGst = form.invoiceType === 'gst'
  const isTypeLocked = Boolean(selectedSourceObj)
  const isSourceAlreadyEmailed = Boolean(
    selectedSourceObj?.alreadyEmailed ||
    (form.planRequestId && invoices.some(inv => inv.planRequestId === form.planRequestId && Number(inv.emailCount || 0) > 0))
  )

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#0f172a] tracking-tight">GST &amp; Non-GST Invoices</h1>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            Generate official investment payment invoices (confirmed success payments only) and email once from {senderEmail}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] sm:text-xs font-bold border ${
            emailConfigured
              ? 'bg-emerald-50 text-[#059669] border-emerald-200'
              : 'bg-amber-50 text-[#b45309] border-amber-200'
          }`}>
            <Mail className="h-3.5 w-3.5 shrink-0" />
            {emailConfigured ? `SMTP Ready (${senderEmail})` : 'SMTP Credentials Needed'}
          </span>
          <Button variant="secondary" size="md" onClick={loadData}>
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      {feedback.msg && (
        <div className={`rounded-2xl p-3.5 sm:p-4 border flex items-center gap-2.5 text-xs sm:text-sm font-semibold ${
          feedback.type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-red-50 border-red-200 text-red-700'
        }`}>
          {feedback.type === 'success' ? <CheckCircle2 className="h-5 w-5 shrink-0" /> : <AlertCircle className="h-5 w-5 shrink-0" />}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* Load Client Investment Payment */}
      <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[#1d4ed8]" />
            <h2 className="text-xs sm:text-sm">Select Client</h2>
          </div>
          {selectedSourceId && (
            <button
              type="button"
              onClick={() => handleSelectPaymentSource('')}
              className="text-xs font-bold text-[#64748b] hover:text-[#0f172a] underline cursor-pointer"
            >
              Clear &amp; Enter Manually
            </button>
          )}
        </div>
        <select
          value={selectedSourceId}
          onChange={e => handleSelectPaymentSource(e.target.value)}
          className="w-full rounded-xl px-3.5 sm:px-4 py-2.5 text-xs sm:text-sm font-semibold bg-white border border-[#cbd5e1]"
        >
          <option value="">Select a Client Plan Request ({sources.filter(s => !s.hasInvoice).length})</option>
          {sources.filter(s => !s.hasInvoice).map(s => {
            const info = resolveSourceTaxInfo(s, gstSettings?.gstRatePercent || 18)
            const gstDetail = info.isGst
              ? (info.baseINR > 0 && info.paidINR > info.baseINR + 1
                  ? ` (Base ₹${Number(info.baseINR).toLocaleString('en-IN')} + GST)`
                  : ' (GST)')
              : ' (Non-GST)'
            return (
              <option key={s.planRequestId} value={s.planRequestId}>
                {s.clientName} ({s.registrationId}) — {s.planName} · Paid ₹{Number(info.paidINR || 0).toLocaleString('en-IN')}{gstDetail}
              </option>
            )
          })}
        </select>
      </div>

      {/* Builder + Live Invoice Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 sm:gap-6 items-start">

        {/* Left: Form */}
        <div className="xl:col-span-5 bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-6 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#f1f5f9]">
            <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#0f172a]">
              Invoice Configuration
            </h2>
            <Badge color={gstSettings?.isGstApplicable ? 'emerald' : 'gray'}>
              {gstSettings?.isGstApplicable
                ? `GST Active Today (${gstSettings.effectiveGstPercent}%)`
                : 'Non-GST Active'}
            </Badge>
          </div>

          {/* Invoice Type Toggle */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {[
                { val: 'gst', label: 'GST Tax Invoice', sub: `CGST+SGST / IGST (${activeGstRatePct}%)` },
                { val: 'non_gst', label: 'Non-GST Invoice', sub: 'Direct Payment Receipt' },
              ].map(opt => {
                const isSelected = form.invoiceType === opt.val
                return (
                  <button
                    key={opt.val}
                    type="button"
                    disabled={isTypeLocked}
                    onClick={() => setField('invoiceType', opt.val)}
                    className={`p-3 rounded-xl border text-left transition-all ${
                      isTypeLocked ? 'cursor-not-allowed' : 'cursor-pointer'
                    } ${
                      isSelected
                        ? 'border-[#1d4ed8] bg-blue-50/70'
                        : isTypeLocked
                          ? 'border-[#e2e8f0] bg-slate-50 opacity-50'
                          : 'border-[#e2e8f0] bg-white hover:bg-[#f8fafc]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <p className={`text-xs font-extrabold ${isSelected ? 'text-[#1d4ed8]' : 'text-[#0f172a]'}`}>
                        {opt.label}
                      </p>
                      {isTypeLocked && isSelected && (
                        <Lock className="h-3.5 w-3.5 text-[#1d4ed8] shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-[#64748b] mt-0.5">{opt.sub}</p>
                  </button>
                )
              })}
            </div>
            {isTypeLocked && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] font-semibold text-[#92400e]">
                <span className="inline-flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  {isGst
                    ? 'Auto-locked to GST Tax Invoice (saved from client plan GST setting).'
                    : 'Auto-locked to Non-GST Invoice (saved from client plan Non-GST setting).'}
                </span>
        
              </div>
            )}
          </div>

          {isGst && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0]">
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">GST Calculation</label>
                <select
                  value={form.taxMode}
                  onChange={e => setField('taxMode', e.target.value)}
                  className="w-full rounded-lg px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="exclusive">Add {activeGstRatePct}% GST Extra</option>
                  <option value="inclusive">GST Included in Amount</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-[#475569] mb-1">Supply Type</label>
                <select
                  value={form.gstSupplyType}
                  onChange={e => setField('gstSupplyType', e.target.value)}
                  className="w-full rounded-lg px-2.5 py-2 text-xs font-semibold"
                >
                  <option value="intra_state">Intra-State (CGST {halfGstRatePct}% + SGST {halfGstRatePct}%)</option>
                  <option value="inter_state">Inter-State (CGST {halfGstRatePct}% + IGST {halfGstRatePct}%)</option>
                </select>
              </div>
            </div>
          )}

          {/* Client Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Client Name *</label>
              <input
                value={form.clientName}
                onChange={e => setField('clientName', e.target.value)}
                placeholder="Investor full name"
                className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Client Email (for 1-click send)</label>
              <input
                type="email"
                value={form.clientEmail}
                onChange={e => setField('clientEmail', e.target.value)}
                placeholder="client@example.com"
                className="w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Mobile</label>
              <input
                value={form.clientMobile}
                onChange={e => setField('clientMobile', e.target.value)}
                placeholder="10-digit mobile"
                className="w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Registration ID</label>
              <input
                value={form.clientRegistrationId}
                onChange={e => setField('clientRegistrationId', e.target.value)}
                placeholder="JVT-..."
                className="w-full rounded-xl px-3.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Client State</label>
              <input
                value={form.clientState}
                onChange={e => setField('clientState', e.target.value)}
                placeholder="Uttar Pradesh"
                className="w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Client Address</label>
              <input
                value={form.clientAddress}
                onChange={e => setField('clientAddress', e.target.value)}
                placeholder="City, State, PIN"
                className="w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>
            {isGst && (
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Client GSTIN (Optional)</label>
                <input
                  value={form.clientGstin}
                  onChange={e => setField('clientGstin', e.target.value.toUpperCase())}
                  placeholder="15-digit GSTIN (if business)"
                  className="w-full rounded-xl px-3.5 py-2 text-xs font-mono"
                />
              </div>
            )}
          </div>

          {/* Investment & Payment Details */}
          <div className="pt-2 border-t border-[#f1f5f9] grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Plan Name *</label>
              <input
                value={form.planName}
                onChange={e => setField('planName', e.target.value)}
                placeholder="e.g. Plan 3"
                className="w-full rounded-xl px-3.5 py-2 text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Amount (₹) *</label>
              <input
                type="number"
                min="1"
                step="0.01"
                value={form.amountINR}
                onChange={e => setField('amountINR', e.target.value)}
                placeholder="50000"
                className="w-full rounded-xl px-3.5 py-2 text-xs font-extrabold"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Payment Mode</label>
              <select
                value={form.paymentMode}
                onChange={e => setField('paymentMode', e.target.value)}
                className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                <option value="Bank Transfer">Bank Transfer (NEFT / IMPS / RTGS)</option>
                <option value="UPI">UPI</option>
                <option value="Razorpay">Razorpay</option>
                <option value="Cash">Cash</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Transaction / UTR ID</label>
              <input
                value={form.transactionId}
                onChange={e => setField('transactionId', e.target.value)}
                placeholder="UTR / Payment Ref"
                className="w-full rounded-xl px-3.5 py-2 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Invoice Date</label>
              <input
                type="date"
                value={form.invoiceDate}
                onChange={e => setField('invoiceDate', e.target.value)}
                className="w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>
            {isGst && (
              <div>
                <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">SAC / HSN Code</label>
                <input
                  value={form.sacCode}
                  onChange={e => setField('sacCode', e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2 text-xs font-mono"
                />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Service Description</label>
              <input
                value={form.description}
                onChange={e => setField('description', e.target.value)}
                className="w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Notes (Optional)</label>
              <input
                value={form.notes}
                onChange={e => setField('notes', e.target.value)}
                placeholder="Any remarks shown on invoice"
                className="w-full rounded-xl px-3.5 py-2 text-xs"
              />
            </div>
          </div>

          {/* Primary Actions */}
          <div className={`pt-2 grid grid-cols-1 ${isSourceAlreadyEmailed ? '' : 'sm:grid-cols-2'} gap-2.5`}>
            <button
              type="button"
              onClick={handleSaveAndDownload}
              disabled={Boolean(busyAction)}
              className="py-3 px-4 rounded-xl text-xs font-extrabold bg-[#0b1e3f] hover:bg-[#1d4ed8] !text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {busyAction === 'download' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              <span>Save &amp; Download PDF</span>
            </button>
            {!isSourceAlreadyEmailed && (
              <button
                type="button"
                onClick={handleSaveAndEmail}
                disabled={Boolean(busyAction)}
                className="py-3 px-4 rounded-xl text-xs font-extrabold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {busyAction === 'email' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                <span>Save &amp; Email PDF</span>
              </button>
            )}
          </div>
          {isSourceAlreadyEmailed && (
            <p className="text-[11px] font-bold text-[#059669] bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              Invoice email has already been sent for this plan request. You can still download the PDF.
            </p>
          )}
        </div>

        {/* Right: Live Executive Corporate Invoice Preview (Matches Downloaded PDF) */}
        <div className="xl:col-span-7 bg-white rounded-2xl border border-[#cbd5e1] shadow-xs overflow-hidden">
          <div className="p-4 sm:p-7 space-y-4 text-xs">
            {/* Header (No top bar / no divider line) */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-2">
              <div className="flex items-start gap-3">
                <div className="p-1 rounded-md border border-[#e2e8f0] bg-white shrink-0">
                  <img src="/logo.jpeg" alt="Javitri" className="h-12 w-12 object-contain" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-extrabold text-[#0b1e3f] tracking-tight">{CO.name}</h3>
                  <p className="text-[11px] text-[#64748b] mt-0.5">{CO.address}</p>
                  <p className="text-[11px] text-[#64748b]">{CO.phone} · {CO.email} · {CO.website}</p>
                  <p className="text-[10px] font-bold text-[#334155] mt-1">
                    CIN: {CO.cin} · GSTIN: {CO.gstin}
                  </p>
                  <p className="text-[10px] text-[#64748b]">
                    PAN: {CO.pan} · DPIIT Startup ID: {CO.dpiit}
                  </p>
                </div>
              </div>
              <div className="sm:text-right shrink-0 space-y-1">
                <p className="text-xl font-black text-[#0b1e3f] tracking-wider">
                  {isGst ? 'TAX INVOICE' : 'INVOICE'}
                </p>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748b]">Original for Recipient</p>
                <span className="inline-block px-2.5 py-0.5 rounded bg-[#ecfdf5] border border-[#a7f3d0] text-[#065f46] text-[10px] font-bold uppercase tracking-wide">
                  Payment Confirmed
                </span>
              </div>
            </div>

            {/* 4-Column Metadata Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border border-[#cbd5e1] bg-[#f8fafc] divide-y sm:divide-y-0 sm:divide-x divide-[#cbd5e1]">
              <div className="px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-wider text-[#64748b]">Invoice Number</p>
                <p className="text-[11px] font-bold text-[#0f172a] font-mono mt-0.5">Auto-Generated</p>
              </div>
              <div className="px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-wider text-[#64748b]">Invoice Date</p>
                <p className="text-[11px] font-bold text-[#0f172a] mt-0.5">{fmtDate(form.invoiceDate)}</p>
              </div>
              <div className="px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-wider text-[#64748b]">Payment Mode</p>
                <p className="text-[11px] font-bold text-[#0f172a] mt-0.5 truncate">{form.paymentMode || 'Bank Transfer'}</p>
              </div>
              <div className="px-3 py-2">
                <p className="text-[9px] font-bold uppercase tracking-wider text-[#64748b]">
                  {isGst ? 'Place of Supply' : 'Plan Request Ref.'}
                </p>
                <p className="text-[11px] font-bold text-[#0f172a] mt-0.5 truncate">
                  {isGst ? (form.clientState || CO.state) : (form.planRequestNumber || 'Direct Investment')}
                </p>
              </div>
            </div>

            {/* Billed To + Transaction Reference Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="border border-[#cbd5e1]">
                <div className="px-3 py-1.5 bg-[#f1f5f9] border-b border-[#cbd5e1]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0b1e3f]">Billed To (Recipient)</p>
                </div>
                <div className="p-3 space-y-1">
                  <p className="text-sm font-bold text-[#0f172a]">{form.clientName || 'Client Name'}</p>
                  {form.clientRegistrationId && <p className="text-[11px] text-[#334155]">Client ID: <span className="font-mono font-semibold">{form.clientRegistrationId}</span></p>}
                  {form.clientMobile && <p className="text-[11px] text-[#334155]">Mobile: {form.clientMobile}</p>}
                  {form.clientEmail && <p className="text-[11px] text-[#334155]">Email: {form.clientEmail}</p>}
                  {form.clientAddress && <p className="text-[11px] text-[#334155]">{form.clientAddress}</p>}
                  {isGst && form.clientGstin && <p className="text-[11px] font-mono font-bold text-[#0b1e3f]">Customer GSTIN: {form.clientGstin}</p>}
                </div>
              </div>

              <div className="border border-[#cbd5e1]">
                <div className="px-3 py-1.5 bg-[#f1f5f9] border-b border-[#cbd5e1]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0b1e3f]">Transaction &amp; Plan Reference</p>
                </div>
                <div className="p-3 space-y-1.5 divide-y divide-[#f1f5f9]">
                  <div className="flex justify-between pt-0.5"><span className="text-[#64748b]">Investment Plan</span><span className="font-bold text-[#0f172a]">{form.planName || '—'}</span></div>
                  <div className="flex justify-between pt-1"><span className="text-[#64748b]">Plan Request No.</span><span className="font-mono font-bold text-[#0f172a]">{form.planRequestNumber || '—'}</span></div>
                  <div className="flex justify-between pt-1"><span className="text-[#64748b]">Transaction / UTR</span><span className="font-mono font-bold text-[#0f172a]">{form.transactionId || '—'}</span></div>
                  <div className="flex justify-between pt-1">
                    <span className="text-[#64748b]">Tax Category</span>
                    <span className="font-bold text-[#0f172a]">
                      {isGst ? `${activeGstRatePct}% GST (${form.taxMode === 'inclusive' ? 'Inclusive' : 'Exclusive'})` : 'Non-GST Receipt'}
                    </span>
                  </div>
                  <div className="flex justify-between pt-1">
                    <span className="text-[#64748b]">Supplier State</span>
                    <span className="font-bold text-[#0f172a]">{CO.state} (Code: {CO.stateCode})</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Item Table */}
            <div className="border border-[#cbd5e1] overflow-hidden">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f1f5f9] border-b border-[#cbd5e1] text-[#0b1e3f] font-bold uppercase text-[10px]">
                  <tr>
                    <th className="py-2.5 px-2.5 text-center w-9">#</th>
                    <th className="py-2.5 px-3">Description of Services</th>
                    {isGst && <th className="py-2.5 px-2.5 text-center">SAC</th>}
                    <th className="py-2.5 px-2.5 text-center">Qty</th>
                    <th className="py-2.5 px-3 text-right">{isGst ? 'Taxable Value' : 'Amount (INR)'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#cbd5e1]">
                  <tr className="divide-x divide-[#e2e8f0]">
                    <td className="py-3.5 px-2.5 text-center font-bold text-[#64748b] align-top">01</td>
                    <td className="py-3.5 px-3">
                      <p className="font-bold text-[#0f172a]">{form.planName || 'Investment Plan'}</p>
                      <p className="text-[11px] text-[#334155] mt-0.5">{form.description}</p>
                      {form.transactionId && <p className="text-[10px] text-[#64748b] mt-1 font-mono">Ref UTR: {form.transactionId}</p>}
                    </td>
                    {isGst && <td className="py-3.5 px-2.5 text-center font-mono text-[#334155] align-top">{form.sacCode || '997159'}</td>}
                    <td className="py-3.5 px-2.5 text-center text-[#334155] align-top">1</td>
                    <td className="py-3.5 px-3 text-right font-bold text-[#0f172a] align-top">{fmtINR(preview.basePaise)}</td>
                  </tr>
                </tbody>
                <tfoot className="bg-[#f8fafc] border-t border-[#cbd5e1] font-bold text-[11px] text-[#334155]">
                  <tr>
                    <td colSpan={2} className="py-2 px-3 text-[#64748b]">Total Service Items: 1</td>
                    <td colSpan={isGst ? 2 : 1} className="py-2 px-3 text-right">{isGst ? 'Total Taxable Value' : 'Subtotal Amount'}</td>
                    <td className="py-2 px-3 text-right text-[#0f172a]">{fmtINR(preview.basePaise)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Lower Summary: Tax Breakdown + Amount in Words | Totals Card */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
              <div className="lg:col-span-7 space-y-2.5">
                {isGst && (
                  <div className="border border-[#cbd5e1] overflow-hidden">
                    <table className="w-full text-[10px]">
                      <thead className="bg-[#f1f5f9] border-b border-[#cbd5e1] text-[#0b1e3f] font-bold uppercase">
                        <tr>
                          <th className="py-1.5 px-2 text-left">SAC</th>
                          <th className="py-1.5 px-2 text-right">Taxable</th>
                          <th className="py-1.5 px-2 text-right">CGST ({halfGstRatePct}%)</th>
                          <th className="py-1.5 px-2 text-right">
                            {form.gstSupplyType === 'inter_state' ? `IGST (${halfGstRatePct}%)` : `SGST (${halfGstRatePct}%)`}
                          </th>
                          <th className="py-1.5 px-2 text-right">Total Tax</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="text-[#334155]">
                          <td className="py-1.5 px-2 font-mono">{form.sacCode || '997159'}</td>
                          <td className="py-1.5 px-2 text-right">{fmtINR(preview.basePaise)}</td>
                          <td className="py-1.5 px-2 text-right">{fmtINR(preview.cgstPaise)}</td>
                          <td className="py-1.5 px-2 text-right">
                            {fmtINR(form.gstSupplyType === 'inter_state' ? preview.igstPaise : preview.sgstPaise)}
                          </td>
                          <td className="py-1.5 px-2 text-right font-bold text-[#0f172a]">
                            {fmtINR(preview.cgstPaise + preview.sgstPaise + preview.igstPaise)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                <div className="border border-[#cbd5e1] bg-[#f8fafc] px-3 py-2">
                  <p className="text-[9px] font-bold uppercase tracking-wider text-[#64748b]">Amount in Words</p>
                  <p className="text-[11px] font-bold text-[#0f172a] mt-0.5">
                    {amountInWordsPaise(preview.totalPaise)}
                  </p>
                </div>

                {form.notes?.trim() && (
                  <div className="border border-[#cbd5e1] px-3 py-2">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-[#64748b]">Remarks / Notes</p>
                    <p className="text-[11px] text-[#334155] mt-0.5">{form.notes.trim()}</p>
                  </div>
                )}

                <div className="border border-[#cbd5e1] overflow-hidden">
                  <div className="px-3 py-1 bg-[#f1f5f9] border-b border-[#cbd5e1]">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-[#0b1e3f]">Company Bank Account Details</p>
                  </div>
                  <div className="px-3 py-2 text-[10px] space-y-0.5 text-[#334155]">
                    <p className="font-bold text-[#0f172a]">A/C Holder: {CO.accountHolder}</p>
                    <p>Bank: {CO.bankName} ({CO.accountType}) · Branch: {CO.branch}</p>
                    <p className="font-mono font-bold text-[#0b1e3f]">A/C No.: {CO.accountNumber} · IFSC: {CO.ifsc}</p>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 border border-[#cbd5e1] text-xs">
                <div className="p-3 space-y-1.5">
                  <div className="flex justify-between text-[#64748b]">
                    <span>{isGst ? 'Taxable Amount' : 'Subtotal'}</span>
                    <span className="font-bold text-[#0f172a]">{fmtINR(preview.basePaise)}</span>
                  </div>
                  {isGst && (
                    <>
                      <div className="flex justify-between text-[#64748b]">
                        <span>CGST @ {halfGstRatePct}%</span>
                        <span className="font-bold text-[#0f172a]">{fmtINR(preview.cgstPaise)}</span>
                      </div>
                      <div className="flex justify-between text-[#64748b]">
                        <span>{form.gstSupplyType === 'inter_state' ? `IGST @ ${halfGstRatePct}%` : `SGST @ ${halfGstRatePct}%`}</span>
                        <span className="font-bold text-[#0f172a]">
                          {fmtINR(form.gstSupplyType === 'inter_state' ? preview.igstPaise : preview.sgstPaise)}
                        </span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-[#64748b]">
                    <span>Round Off</span>
                    <span className="font-bold text-[#0f172a]">₹0.00</span>
                  </div>
                </div>
                <div className="flex justify-between items-center px-3 py-2.5 bg-[#f1f5f9] border-t border-[#cbd5e1] text-[#0f172a] text-sm font-black">
                  <span>GRAND TOTAL</span>
                  <span>{fmtINR(preview.totalPaise)}</span>
                </div>
              </div>
            </div>

            {/* Terms, Conditions & Authorised Signatory (Matches PDF) */}
            <div className="grid grid-cols-1 sm:grid-cols-12 border border-[#cbd5e1]">
              <div className="sm:col-span-8 sm:border-r border-b sm:border-b-0 border-[#cbd5e1]">
                <div className="px-3 py-1.5 bg-[#f1f5f9] border-b border-[#cbd5e1]">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0b1e3f]">
                    Terms, Conditions &amp; Policy Declaration
                  </p>
                </div>
                <div className="p-3 space-y-1.5 text-[10px] leading-relaxed text-[#334155]">
                  {getPreviewTerms(isGst).map((line, i) => (
                    <p key={i}>{line}</p>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-4 flex flex-col">
                <div className="px-3 py-1.5 bg-[#f1f5f9] border-b border-[#cbd5e1] text-center">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#0b1e3f]">
                    Authorised Signatory
                  </p>
                </div>
                <div className="p-3 flex-1 flex flex-col items-center justify-center text-center">
                  <div className="flex items-center justify-center gap-2 mb-1.5">
                    <img src="/stamp.png" alt="Company Stamp" className="h-16 w-16 object-contain opacity-90" />
                    <img src="/signature.png" alt="Authorised Signatory" className="h-12 max-w-[110px] object-contain" />
                  </div>
                  <div className="w-36 border-t border-[#cbd5e1] pt-1.5">
                    <p className="text-[11px] font-bold text-[#0b1e3f]">For {CO.short}</p>
                    <p className="text-[10px] text-[#64748b]">Authorised Signatory</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Clean Text Footer (No bottom line) */}
            <p className="text-center text-[10px] text-[#64748b] pt-1">
              Computer-Generated Document • {CO.website} • {CO.email} • CIN: {CO.cin} • GSTIN: {CO.gstin}
            </p>
          </div>
        </div>
      </div>

      {/* Generated Invoices History Table & Mobile Cards */}
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-xs overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#e2e8f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-extrabold text-[#0f172a] uppercase tracking-wider">Generated Invoices</h2>
            <p className="text-xs text-[#64748b] mt-0.5">{filteredInvoices.length} invoice(s) saved</p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94a3b8]" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search invoice #, client, email, UTR…"
              className="w-full pl-9 pr-3 py-2 rounded-xl text-xs"
            />
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#f1f5f9]">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 space-y-2 animate-pulse">
                <div className="h-4 w-36 bg-[#f1f5f9] rounded" />
                <div className="h-3 w-48 bg-[#f1f5f9] rounded" />
              </div>
            ))
          ) : filteredInvoices.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-[#64748b]">
              No invoices generated yet. Select a confirmed success payment above to create an invoice.
            </div>
          ) : filteredInvoices.map(inv => {
            const alreadySent = Number(inv.emailCount || 0) > 0
            return (
              <div key={inv.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-xs text-[#1d4ed8]">{inv.invoiceNumber}</p>
                    <p className="font-bold text-sm text-[#0f172a] truncate">{inv.clientName}</p>
                    <p className="text-[11px] text-[#64748b] truncate">{inv.planName} · {fmtDate(inv.invoiceDate)}</p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-extrabold text-sm text-[#059669]">{fmtINR(inv.totalAmountPaise)}</p>
                    <Badge color={inv.invoiceType === 'gst' ? 'blue' : 'emerald'}>
                      {inv.invoiceType === 'gst' ? 'GST' : 'Non-GST'}
                    </Badge>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#f1f5f9]">
                  {alreadySent ? (
                    <span className="text-[11px] font-bold text-[#059669]">✓ Email Sent</span>
                  ) : (
                    <span className="text-[11px] text-[#94a3b8]">Not emailed</span>
                  )}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRowDownload(inv)}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#f8fafc] border border-[#cbd5e1] text-[#0b1e3f] cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === `dl-${inv.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                      PDF
                    </button>
                    {!alreadySent && (
                      <button
                        type="button"
                        onClick={() => handleRowEmail(inv)}
                        disabled={Boolean(busyAction)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#1d4ed8] !text-white cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === `mail-${inv.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
                        Email
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleRowDelete(inv)}
                      disabled={Boolean(busyAction)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-red-50 border border-red-200 text-red-600 cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === `del-${inv.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8fafc] text-[#475569] font-bold uppercase tracking-wider border-b border-[#e2e8f0]">
              <tr>
                <th className="py-3.5 px-5">Invoice #</th>
                <th className="py-3.5 px-5">Date</th>
                <th className="py-3.5 px-5">Client</th>
                <th className="py-3.5 px-5">Type</th>
                <th className="py-3.5 px-5">Plan &amp; Ref</th>
                <th className="py-3.5 px-5">Total</th>
                <th className="py-3.5 px-5">Email Status</th>
                <th className="py-3.5 px-5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 8 }).map((_, j) => (
                      <td key={j} className="py-4 px-5"><div className="h-4 bg-[#f1f5f9] rounded animate-pulse" /></td>
                    ))}
                  </tr>
                ))
              ) : filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-sm text-[#64748b]">
                    No invoices generated yet. Select a client payment above to create your first invoice.
                  </td>
                </tr>
              ) : filteredInvoices.map(inv => {
                const alreadySent = Number(inv.emailCount || 0) > 0
                return (
                  <tr key={inv.id} className="hover:bg-[#f8fafc]">
                    <td className="py-3.5 px-5 font-mono font-bold text-[#1d4ed8] whitespace-nowrap">{inv.invoiceNumber}</td>
                    <td className="py-3.5 px-5 whitespace-nowrap font-medium text-[#0f172a]">{fmtDate(inv.invoiceDate)}</td>
                    <td className="py-3.5 px-5">
                      <p className="font-bold text-[#0f172a]">{inv.clientName}</p>
                      {inv.clientEmail && <p className="text-[11px] text-[#64748b]">{inv.clientEmail}</p>}
                    </td>
                    <td className="py-3.5 px-5">
                      <Badge color={inv.invoiceType === 'gst' ? 'blue' : 'emerald'}>
                        {(() => {
                          if (inv.invoiceType !== 'gst') return 'Non-GST'
                          const tPaise = Number(inv.cgstPaise || 0) + Number(inv.sgstPaise || 0) + Number(inv.igstPaise || 0)
                          const bPaise = Number(inv.baseAmountPaise || 0)
                          const pct = bPaise > 0 && tPaise > 0 ? Math.round((tPaise * 1000) / bPaise) / 10 : 18
                          return `GST (${pct}%)`
                        })()}
                      </Badge>
                    </td>
                    <td className="py-3.5 px-5">
                      <p className="font-bold text-[#0f172a]">{inv.planName}</p>
                      <p className="text-[11px] font-mono text-[#64748b]">{inv.transactionId || inv.paymentMode}</p>
                    </td>
                    <td className="py-3.5 px-5 font-extrabold text-[#059669] whitespace-nowrap">{fmtINR(inv.totalAmountPaise)}</td>
                    <td className="py-3.5 px-5">
                      {alreadySent ? (
                        <div>
                          <span className="text-[11px] font-bold text-[#059669]">✓ Sent</span>
                          <p className="text-[10px] text-[#64748b] truncate max-w-[140px]">{inv.lastEmailedTo}</p>
                        </div>
                      ) : (
                        <span className="text-[11px] text-[#94a3b8]">Not emailed</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRowDownload(inv)}
                          disabled={Boolean(busyAction)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#f8fafc] border border-[#cbd5e1] text-[#0b1e3f] hover:bg-slate-100 cursor-pointer disabled:opacity-50"
                        >
                          {busyAction === `dl-${inv.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}
                          PDF
                        </button>
                        {!alreadySent && (
                          <button
                            type="button"
                            onClick={() => handleRowEmail(inv)}
                            disabled={Boolean(busyAction)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#1d4ed8] !text-white hover:bg-[#1e40af] cursor-pointer disabled:opacity-50"
                          >
                            {busyAction === `mail-${inv.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Mail className="h-3 w-3" />}
                            Email
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRowDelete(inv)}
                          disabled={Boolean(busyAction)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-red-50 border border-red-200 text-red-600 hover:bg-red-100 cursor-pointer disabled:opacity-50"
                        >
                          {busyAction === `del-${inv.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

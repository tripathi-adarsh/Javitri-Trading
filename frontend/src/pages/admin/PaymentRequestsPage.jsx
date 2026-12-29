import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RefreshCw, ChevronDown, ChevronUp, CheckCircle2, XCircle, Clock, Wallet, MessageSquareWarning, Send, Copy, Check, Search, Download, ArrowLeft } from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const STATUS_BADGE = {
  pending:  'amber',
  approved: 'blue',
  paid:     'emerald',
  rejected: 'red',
}

function fmtINR(paise) {
  if (paise === null || paise === undefined) return '—'
  return `₹${(Number(paise) / 100).toLocaleString('en-IN')}`
}

function fmtDate(iso) {
  if (!iso) return '—'
  try {
    return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch {
    return iso
  }
}

function fmtDateTimeIST(val) {
  if (!val) return '—'
  try {
    return new Date(val).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    })
  } catch {
    return '—'
  }
}

function getTodayISTISO() {
  try {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
  } catch {
    return new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
  }
}

function CopyChip({ value, label = 'Copy' }) {
  const [copied, setCopied] = useState(false)
  if (!value) return null
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        navigator.clipboard?.writeText(String(value)).catch(() => {})
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white hover:bg-emerald-50 text-[#1d4ed8] hover:text-[#059669] border border-blue-200 text-[10px] font-bold cursor-pointer"
      title={`Copy ${label}`}
    >
      {copied ? <><Check size={10} className="text-[#059669]" /> Copied</> : <><Copy size={10} /> {label}</>}
    </button>
  )
}

function PaymentRequestCard({ r, token, onUpdate }) {
  const [open, setOpen]       = useState(Boolean(r.hasOpenIssue))
  const [saving, setSaving]   = useState(false)
  const [amt, setAmt]         = useState(r.approvedAmountPaise ? Math.round(r.approvedAmountPaise / 100) : Math.round(r.amountPaise / 100))
  const [txRef, setTxRef]     = useState(r.adminTransactionRef || '')
  const [notes, setNotes]     = useState(r.adminNotes || '')
  const [replyText, setReplyText] = useState('')

  const walletBalPaise = Number(r.clientWalletBalancePaise || 0)
  const reservedPaise  = Number(r.clientReservedPaise || 0)
  const availablePaise = Number(r.clientAvailableWalletPaise || 0)
  const enteredPaise   = Number.isFinite(Number(amt)) && Number(amt) > 0 ? Math.round(Number(amt) * 100) : 0
  const exceedsWallet  = r.status !== 'paid' && enteredPaise > walletBalPaise

  const updateStatus = async (status) => {
    if (status === 'rejected' && !notes.trim()) {
      alert('Please enter a reason in Admin Notes before rejecting.')
      return
    }
    if (status === 'paid' && enteredPaise <= 0) {
      alert('Please enter a valid positive Paid Amount before marking Paid.')
      return
    }
    if (status === 'paid' && exceedsWallet) {
      alert(`Paid amount (${fmtINR(enteredPaise)}) exceeds the client's current wallet balance (${fmtINR(walletBalPaise)}).`)
      return
    }
    setSaving(true)
    try {
      await api.admin.paymentRequests.updateStatus(r.id, {
        status,
        approvedAmountINR: amt !== '' ? Number(amt) : undefined,
        adminTransactionRef: txRef || undefined,
        adminNotes: notes || undefined,
        replyMessage: replyText.trim() || undefined,
        resolveIssue: status === 'paid' || Boolean(replyText.trim()),
      }, token)
      setReplyText('')
      onUpdate()
    } catch (e) {
      alert(e.message || 'Could not update payment request')
    } finally {
      setSaving(false)
    }
  }

  const sendReplyOnly = async () => {
    if (!replyText.trim()) return
    setSaving(true)
    try {
      await api.admin.paymentRequests.updateStatus(r.id, {
        replyMessage: replyText.trim(),
        resolveIssue: true,
      }, token)
      setReplyText('')
      onUpdate()
    } catch (e) {
      alert(e.message || 'Could not send reply')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={`rounded-2xl overflow-hidden bg-white border shadow-xs transition-all ${
      r.hasOpenIssue ? 'border-amber-400 ring-2 ring-amber-200/60' : 'border-[#e2e8f0] hover:border-[#cbd5e1]'
    }`}>
      <div
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3 px-4 sm:px-6 py-3.5 sm:py-4 cursor-pointer hover:bg-[#f8fafc] transition-colors"
        onClick={() => setOpen(v => !v)}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <p className="font-extrabold text-sm text-[#0f172a] truncate">{r.clientName}</p>
            <span className="font-mono text-[11px] sm:text-xs font-bold text-[#1d4ed8] bg-blue-50 px-2 sm:px-2.5 py-0.5 rounded-full border border-blue-200">
              {r.requestNumber}
            </span>
            {r.payoutDate && (
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f1f5f9] text-[#334155]">
                {fmtDate(r.payoutDate)}
              </span>
            )}
            {r.hasOpenIssue && (
              <span className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-300">
                <MessageSquareWarning size={12} /> Client Query
              </span>
            )}
          </div>
          <p className="text-xs text-[#64748b] font-medium mt-1 break-words">
            {r.registrationId} · {r.clientMobile} · Wallet: <strong className="text-[#059669]">{fmtINR(walletBalPaise)}</strong>
            {reservedPaise > 0 ? ` (Avail: ${fmtINR(availablePaise)})` : ''}
            {r.createdAt ? ` · Req: ${fmtDateTimeIST(r.createdAt)}` : ''}
          </p>
          {Array.isArray(r.activePlans) && r.activePlans.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {r.activePlans.map(ap => (
                <span key={ap.id} className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200">
                  {ap.planName} · {fmtINR(ap.dealAmountPaise)}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#f1f5f9]">
          <div className="sm:text-right">
            <p className="text-sm font-black text-[#0b1e3f]">{fmtINR(r.amountPaise)}</p>
            <p className="text-[10px] text-[#64748b] uppercase font-bold">{r.paymentMode.replace('_', ' ')}</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge color={STATUS_BADGE[r.status] || 'gray'}>{r.status}</Badge>
            {open ? <ChevronUp size={16} className="text-[#64748b]" /> : <ChevronDown size={16} className="text-[#64748b]" />}
          </div>
        </div>
      </div>

      {open && (
        <div className="px-3.5 sm:px-6 py-4 sm:py-5 border-t border-[#f1f5f9] space-y-4 bg-[#fafafa]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-xs bg-white p-3.5 sm:p-4 rounded-xl border border-[#e2e8f0]">
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Client Email</span>
              <span className="font-bold text-[#0f172a] break-all text-right">{r.clientEmail}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Plan &amp; Request No.</span>
              <span className="font-bold text-[#0f172a] text-right">
                {r.planName ? `${r.planName}${r.planDealAmountPaise ? ` (${fmtINR(r.planDealAmountPaise)})` : ''} ${r.planRequestNumber ? `· ${r.planRequestNumber}` : ''}` : '—'}
              </span>
            </div>
            {Array.isArray(r.activePlans) && r.activePlans.length > 0 && (
              <div className="col-span-1 sm:col-span-2 flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
                <span className="text-[#64748b] font-semibold">All Active Plans</span>
                <span className="font-bold text-[#059669] text-right">
                  {r.activePlans.map(ap => `${ap.planName} (${fmtINR(ap.dealAmountPaise)})`).join(', ')}
                </span>
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Payout Date</span>
              <span className="font-bold text-[#0b1e3f]">{fmtDate(r.payoutDate)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Request Date &amp; Time</span>
              <span className="font-bold text-[#0b1e3f]">{fmtDateTimeIST(r.createdAt)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Requested Amount</span>
              <span className="font-extrabold text-[#1d4ed8]">{fmtINR(r.amountPaise)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Client Wallet Balance</span>
              <span className="font-extrabold text-[#059669]">{fmtINR(walletBalPaise)}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 py-1 border-b border-[#f1f5f9]">
              <span className="text-[#64748b] font-semibold">Reserved / Available</span>
              <span className="font-bold text-[#0f172a] text-right">
                {fmtINR(reservedPaise)} / <span className="text-[#059669]">{fmtINR(availablePaise)}</span>
              </span>
            </div>
            {r.bankInfo && (
              <div className="col-span-1 sm:col-span-2 flex flex-wrap items-center justify-between gap-2 py-2 px-3 rounded-lg bg-blue-50/70 border border-blue-200 mt-1">
                <span className="font-bold text-[#0b1e3f]">
                  Bank: {r.bankInfo.bankName} ({r.bankInfo.accountHolderName})
                </span>
                <span className="font-mono font-bold text-[#1d4ed8] inline-flex flex-wrap items-center gap-2">
                  <span>A/C: {r.bankInfo.accountNumber || r.bankInfo.accountNumberMasked}</span>
                  <CopyChip value={r.bankInfo.accountNumber || r.bankInfo.accountNumberMasked} label="A/C" />
                  <span>· IFSC: {r.bankInfo.ifscCode}</span>
                  <CopyChip value={r.bankInfo.ifscCode} label="IFSC" />
                </span>
              </div>
            )}
            {r.clientReference && (
              <div className="flex justify-between py-1 border-b border-[#f1f5f9]">
                <span className="text-[#64748b] font-semibold">Client UPI / Ref</span>
                <span className="font-mono font-bold text-[#0f172a]">{r.clientReference}</span>
              </div>
            )}
            {r.clientNotes && (
              <div className="col-span-1 sm:col-span-2 py-1">
                <span className="text-[#64748b] font-semibold block mb-0.5">Client Notes</span>
                <p className="text-[#0f172a] bg-[#f8fafc] p-2.5 rounded-lg border border-[#e2e8f0]">{r.clientNotes}</p>
              </div>
            )}
          </div>

          {/* Client / Admin Issue Thread */}
          {(r.issueMessages?.length > 0 || r.hasOpenIssue) && (
            <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black text-[#92400e] flex items-center gap-1.5">
                  <MessageSquareWarning size={14} /> Client Payment Query Thread
                </span>
                {r.hasOpenIssue && (
                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-200 text-amber-900">
                    Open Issue
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                {r.issueMessages?.map((m, idx) => (
                  <div key={idx} className={`p-2.5 rounded-lg text-xs border ${
                    m.sender === 'admin'
                      ? 'bg-blue-50 border-blue-200 text-[#0b1e3f]'
                      : 'bg-white border-amber-200 text-[#78350f]'
                  }`}>
                    <div className="flex justify-between text-[10px] font-bold mb-0.5">
                      <span>{m.sender === 'admin' ? `Admin (${m.senderName})` : `Client (${m.senderName})`}</span>
                      <span className="text-[#64748b]">
                        {m.createdAt ? new Date(m.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    <p>{m.message}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <input
                  value={replyText}
                  onChange={e => setReplyText(e.target.value)}
                  placeholder="Reply to client query (e.g. Payment transferred via NEFT UTR...)…"
                  className="w-full sm:flex-1 min-w-0 rounded-lg px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={sendReplyOnly}
                  disabled={saving || !replyText.trim()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#0b1e3f] !text-white hover:bg-[#1d4ed8] disabled:opacity-50 cursor-pointer shrink-0"
                >
                  <Send size={12} className="!text-white" /> <span className="!text-white">Send Reply</span>
                </button>
              </div>
            </div>
          )}

          {/* Admin Process Panel */}
          <div className="bg-white p-4 rounded-xl border border-[#e2e8f0] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-[#0f172a]">
                Approve / Send Payout &amp; Mark Paid (Deducts from Client Wallet)
              </p>
              <span className="text-[11px] font-bold text-[#059669] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                Wallet Balance: {fmtINR(walletBalPaise)}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Approved / Paid Amount (₹)</label>
                <input
                  type="number"
                  value={amt}
                  disabled={r.status === 'paid'}
                  onChange={e => setAmt(e.target.value)}
                  className="w-full rounded-lg px-3 py-2 text-xs disabled:bg-[#f1f5f9]"
                />
                {exceedsWallet && (
                  <p className="text-[11px] font-bold text-red-600 mt-1">
                    Amount exceeds client&apos;s wallet balance ({fmtINR(walletBalPaise)}).
                  </p>
                )}
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Admin UTR / Transaction Reference</label>
                <input
                  value={txRef}
                  onChange={e => setTxRef(e.target.value)}
                  placeholder="Enter NEFT / IMPS / UPI UTR"
                  className="w-full rounded-lg px-3 py-2 text-xs"
                />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[#475569] mb-1">Admin Notes / Remarks (visible to client)</label>
              <input
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Payment settlement remarks or rejection reason"
                className="w-full rounded-lg px-3 py-2 text-xs"
              />
            </div>

            {r.status === 'paid' ? (
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                <span className="font-bold text-emerald-800">
                  ✓ Already marked Paid ({fmtINR(r.approvedAmountPaise ?? r.amountPaise)}) and deducted from client wallet.
                </span>
                <button
                  type="button"
                  onClick={() => updateStatus(undefined)}
                  disabled={saving}
                  className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#0b1e3f] !text-white hover:bg-[#1d4ed8] disabled:opacity-50 cursor-pointer"
                >
                  Save UTR / Notes
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => updateStatus('approved')}
                  disabled={saving}
                  className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-blue-50 text-[#1d4ed8] border border-blue-200 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                >
                  <Clock size={14} /> Approve Request
                </button>
                <button
                  type="button"
                  onClick={() => updateStatus('paid')}
                  disabled={saving || exceedsWallet || enteredPaise <= 0}
                  className="flex-1 min-w-[160px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                >
                  <CheckCircle2 size={14} className="!text-white" /> <span className="!text-white">Mark Paid &amp; Deduct Wallet</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateStatus('rejected')}
                  disabled={saving}
                  className="flex-1 min-w-[130px] flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-bold bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 disabled:opacity-50 cursor-pointer"
                >
                  <XCircle size={14} /> Reject
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function PaymentRequestsPage() {
  const { token } = useTrading()
  const [searchParams, setSearchParams] = useSearchParams()
  const todayISO = getTodayISTISO()
  const [requests, setRequests]     = useState([])
  const [clients, setClients]       = useState([])
  const [loading, setLoading]       = useState(true)
  const [clientId, setClientId]     = useState('')
  const [search, setSearch]         = useState('')
  const [startDate, setStartDate]   = useState(todayISO)
  const [endDate, setEndDate]       = useState(todayISO)
  const [ledgerSummary, setLedgerSummary] = useState(null)
  const [todayStats, setTodayStats]       = useState(null)
  const [awaitingClients, setAwaitingClients] = useState([])
  const [viewAwaiting, setViewAwaiting] = useState(() => searchParams.get('view') === 'awaiting')
  const [page, setPage]             = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal]           = useState(0)

  const toggleAwaitingView = (nextVal) => {
    const target = typeof nextVal === 'boolean' ? nextVal : !viewAwaiting
    setViewAwaiting(target)
    const nextParams = new URLSearchParams(searchParams)
    if (target) nextParams.set('view', 'awaiting')
    else nextParams.delete('view')
    setSearchParams(nextParams, { replace: true })
  }

  useEffect(() => {
    if (!token) return
    api.admin.clients.options(token)
      .then(res => setClients(res.data?.clients || []))
      .catch(() => {})
  }, [token])

  const fetchRequests = async (overrides = {}) => {
    setLoading(true)
    try {
      const activePage   = overrides.page ?? page
      const activeClient = overrides.clientId !== undefined ? overrides.clientId : clientId
      const activeSearch = overrides.search !== undefined ? overrides.search : search
      const activeStart  = overrides.startDate !== undefined ? overrides.startDate : startDate
      const activeEnd    = overrides.endDate !== undefined ? overrides.endDate : endDate

      const params = new URLSearchParams({
        page: activePage,
        pageSize: activeClient ? 100 : 20,
      })
      if (activeClient) params.set('clientId', activeClient)
      if (activeSearch.trim()) params.set('search', activeSearch.trim())
      if (activeStart) params.set('startDate', activeStart)
      if (activeEnd) params.set('endDate', activeEnd)

      const res = await api.admin.paymentRequests.list(token, params.toString())
      setRequests(res.data?.requests || [])
      setLedgerSummary(res.data?.ledgerSummary || null)
      setTodayStats(res.data?.todayStats || null)
      setAwaitingClients(res.data?.awaitingClients || [])
      setTotalPages(res.data?.pagination?.pages || 1)
      setTotal(res.data?.pagination?.total || 0)
    } catch { /* handled */ }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchRequests() }, [page, clientId])

  const handleDownloadPassbookPdf = () => {
    const qs = new URLSearchParams()
    if (clientId) qs.set('clientId', clientId)
    if (startDate) qs.set('startDate', startDate)
    if (endDate) qs.set('endDate', endDate)
    const url = api.admin.planRequests.payoutReportPdfUrl(token, qs.toString())
    window.open(url, '_blank', 'noopener,noreferrer')
  }

  const selectedClientObj = clients.find(c => c.id === clientId) || null
  const isTodayFilter = startDate === todayISO && endDate === todayISO

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-2xl font-extrabold text-[#0f172a] tracking-tight">Client Payout &amp; Payment Requests</h1>
            {isTodayFilter && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] border border-blue-200">
                Today ({fmtDate(todayISO)})
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            {total} requests · Approve, transfer &amp; mark Paid (auto-syncs Payout Reports)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="md" onClick={handleDownloadPassbookPdf} className="flex-1 sm:flex-none justify-center">
            <Download className="h-4 w-4" />
            {selectedClientObj ? 'Passbook Ledger PDF' : 'Ledger PDF'}
          </Button>
          <Button variant="secondary" size="md" onClick={() => fetchRequests()} className="flex-1 sm:flex-none justify-center">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </Button>
        </div>
      </div>

      {/* Today's Wallet & Overall Financials Overview Cards */}
      <div className="grid grid-cols-1 xs:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-2xl border border-blue-200 p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#1d4ed8]">Wallet Credited Today</p>
            <Wallet className="h-4 w-4 text-[#1d4ed8] shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0b1e3f] mt-1">
            {todayStats ? `${todayStats.todayWalletCreditedClientsCount} / ${todayStats.totalClientsCount} Clients` : '—'}
          </p>
          <p className="text-[11px] font-bold text-[#1d4ed8] mt-0.5 truncate">
            {todayStats ? fmtINR(todayStats.todayWalletCreditedAmountPaise) : 'Loading…'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#0f172a]">Requests Received</p>
            <Clock className="h-4 w-4 text-[#0b1e3f] shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0b1e3f] mt-1">
            {todayStats ? `${todayStats.todayRequestedClientsCount} Clients` : '—'}
          </p>
          <p className="text-[11px] font-semibold text-[#64748b] mt-0.5 truncate">
            {todayStats
              ? `${todayStats.todayTotalCount} req (${todayStats.todayPendingCount} unpaid)`
              : 'Loading…'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => toggleAwaitingView()}
          className={`text-left bg-gradient-to-br from-amber-50 to-orange-50/70 rounded-2xl p-3.5 sm:p-4 shadow-xs transition-all cursor-pointer ${
            viewAwaiting
              ? 'border-2 border-amber-600 ring-2 ring-amber-400/40'
              : 'border border-amber-300 hover:border-amber-500 hover:shadow-md'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-amber-800">Pending (Wallet Added)</p>
            <Clock className="h-4 w-4 text-amber-600 shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-amber-950 mt-1">
            {todayStats ? `${todayStats.todayAwaitingRequestClientsCount} Clients` : '—'}
          </p>
          <p className="text-[11px] font-bold text-amber-800 mt-0.5 truncate">
            {todayStats
              ? `${fmtINR(todayStats.todayAwaitingRequestAmountPaise)} · ${viewAwaiting ? 'Filtered (Click to clear)' : 'Click to view remaining →'}`
              : 'Loading…'}
          </p>
        </button>

        <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#059669]">Overall Paid Amount</p>
            <CheckCircle2 className="h-4 w-4 text-[#059669] shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0b1e3f] mt-1">
            {todayStats ? fmtINR(todayStats.overallPaidAmountPaise) : '—'}
          </p>
          <p className="text-[11px] font-bold text-[#059669] mt-0.5 truncate">
            {todayStats
              ? `${todayStats.overallPaidCount} Paid · Today: ${fmtINR(todayStats.todayPaidAmountPaise)}`
              : 'Loading…'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-3.5 sm:p-4 shadow-xs">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider text-[#1d4ed8]">Total Plan Received</p>
            <Wallet className="h-4 w-4 text-[#1d4ed8] shrink-0" />
          </div>
          <p className="text-xl sm:text-2xl font-black text-[#0b1e3f] mt-1">
            {todayStats ? fmtINR(todayStats.totalPlanReceivedPaise) : '—'}
          </p>
          <p className="text-[11px] font-semibold text-[#64748b] mt-0.5 truncate">
            {todayStats ? `${todayStats.totalPaidPlanCount} Success Plans` : 'Loading…'}
          </p>
        </div>
      </div>

      {/* Client, Date & Search Filter Bar */}
      <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-[#e2e8f0] shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4">
            <label className="block text-xs font-bold text-[#475569] mb-1">Filter by Paid Client (Ledger)</label>
            <select
              value={clientId}
              onChange={e => { setClientId(e.target.value); setPage(1) }}
              className="w-full rounded-xl px-3.5 py-2 text-xs font-semibold bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#1d4ed8]"
            >
              <option value="">All Paid Clients ({clients.length})</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.registrationId} · {c.mobile})
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-xs font-bold text-[#475569] mb-1">Search Request / UTR / Mobile</label>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#94a3b8]" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { setPage(1); fetchRequests({ page: 1 }) } }}
                placeholder="Request #, client, UTR…"
                className="w-full pl-8 pr-3 py-2 rounded-xl text-xs bg-white border border-[#cbd5e1] text-[#0f172a]"
              />
            </div>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-bold text-[#475569] mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full rounded-xl px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a]"
            />
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-bold text-[#475569] mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full rounded-xl px-3 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a]"
            />
          </div>

          <div className="lg:col-span-1 flex gap-1.5">
            <Button size="sm" onClick={() => { setPage(1); fetchRequests({ page: 1 }) }} className="w-full justify-center">
              Apply
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#f1f5f9]">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStartDate(todayISO)
                setEndDate(todayISO)
                setPage(1)
                fetchRequests({ page: 1, startDate: todayISO, endDate: todayISO })
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                isTodayFilter
                  ? 'bg-[#0b1e3f] !text-white border-[#0b1e3f]'
                  : 'bg-[#f8fafc] text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'
              }`}
            >
              Today Only
            </button>
            <button
              type="button"
              onClick={() => {
                setStartDate('')
                setEndDate('')
                setPage(1)
                fetchRequests({ page: 1, startDate: '', endDate: '' })
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                !startDate && !endDate
                  ? 'bg-[#0b1e3f] !text-white border-[#0b1e3f]'
                  : 'bg-[#f8fafc] text-[#475569] border-[#e2e8f0] hover:bg-[#f1f5f9]'
              }`}
            >
              All Dates
            </button>
          </div>
          {(clientId || search || startDate || endDate) && (
            <button
              type="button"
              onClick={() => {
                setClientId('')
                setSearch('')
                setStartDate('')
                setEndDate('')
                setPage(1)
                fetchRequests({ page: 1, clientId: '', search: '', startDate: '', endDate: '' })
              }}
              className="text-xs font-bold text-[#64748b] hover:text-[#0f172a] underline cursor-pointer"
            >
              Reset All Filters
            </button>
          )}
        </div>
      </div>

      {/* Filtered Client / Ledger Summary Strip */}
      {ledgerSummary && (clientId || search || startDate || endDate) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-xs">
            <p className="text-[10px] font-bold uppercase text-[#64748b]">Filtered Requests</p>
            <p className="text-lg font-black text-[#0b1e3f] mt-0.5">{ledgerSummary.totalCount}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-xs">
            <p className="text-[10px] font-bold uppercase text-[#64748b]">Total Requested</p>
            <p className="text-lg font-black text-[#1d4ed8] mt-0.5">{fmtINR(ledgerSummary.totalRequestedPaise)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-xs">
            <p className="text-[10px] font-bold uppercase text-[#64748b]">Total Paid ({ledgerSummary.paidCount})</p>
            <p className="text-lg font-black text-[#059669] mt-0.5">{fmtINR(ledgerSummary.totalPaidPaise)}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 shadow-xs">
            <p className="text-[10px] font-bold uppercase text-[#64748b]">Pending / Approved ({ledgerSummary.pendingCount})</p>
            <p className="text-lg font-black text-[#b45309] mt-0.5">{fmtINR(ledgerSummary.pendingPaise)}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map(i => <div key={i} className="h-16 rounded-2xl bg-white border border-[#e2e8f0] animate-pulse" />)}
        </div>
      ) : viewAwaiting ? (
        (() => {
          const q = search.trim().toLowerCase()
          const filteredAwaiting = awaitingClients.filter(c => {
            if (clientId && c.id !== clientId) return false
            if (!q) return true
            return (
              c.fullName?.toLowerCase().includes(q) ||
              c.registrationId?.toLowerCase().includes(q) ||
              c.mobile?.toLowerCase().includes(q) ||
              c.email?.toLowerCase().includes(q) ||
              c.planName?.toLowerCase().includes(q)
            )
          })
          return (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 bg-amber-50/80 border border-amber-300 rounded-2xl p-4">
                <div>
                  <p className="text-sm font-extrabold text-amber-950">
                    Pending (Wallet Added) — {filteredAwaiting.length} Remaining Client{filteredAwaiting.length === 1 ? '' : 's'}
                  </p>
                  <p className="text-xs text-amber-800 font-medium">
                    In clients ke wallet me aaj ka daily payout credit ho chuka hai, par payout request abhi submit nahi hui hai.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => toggleAwaitingView(false)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-white border border-amber-300 text-amber-950 hover:bg-amber-100 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Payout Requests
                </button>
              </div>

              {filteredAwaiting.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#e2e8f0] p-12 text-center shadow-xs">
                  <CheckCircle2 size={36} className="mx-auto mb-3 text-[#059669] opacity-70" />
                  <p className="text-base font-bold text-[#0f172a]">Koi remaining client pending nahi hai</p>
                  <p className="text-xs text-[#64748b] mt-1">Aaj ke sabhi wallet-credited clients ne request submit kar di hai.</p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {filteredAwaiting.map(c => (
                    <div
                      key={c.id}
                      className="bg-white rounded-2xl border border-amber-200 p-4 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-extrabold text-sm text-[#0f172a]">{c.fullName}</span>
                          {c.registrationId && (
                            <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-[#92400e] border border-amber-200">
                              {c.registrationId}
                            </span>
                          )}
                          <Badge color={c.kycStatus === 'verified' ? 'emerald' : 'amber'}>
                            KYC: {(c.kycStatus || 'not_started').replace(/_/g, ' ')}
                          </Badge>
                          {Array.isArray(c.activePlans) && c.activePlans.length > 0 ? (
                            c.activePlans.map(ap => (
                              <span key={ap.id} className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200">
                                {ap.planName} · {fmtINR(ap.dealAmountPaise)}
                              </span>
                            ))
                          ) : c.planName && (
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#f8fafc] text-[#0b1e3f] border border-[#e2e8f0]">
                              {c.planName}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#64748b] break-all">
                          {c.mobile}{c.email ? ` · ${c.email}` : ''}
                        </p>
                        {c.bankInfo && (
                          <p className="text-[11px] text-[#475569] font-medium">
                            Bank: <strong>{c.bankInfo.bankName}</strong> · A/C: <span className="font-mono font-bold text-[#0f172a]">{c.bankInfo.accountNumber}</span> · IFSC: <span className="font-mono font-bold text-[#1d4ed8]">{c.bankInfo.ifscCode}</span>
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 shrink-0 justify-between lg:justify-end pt-2 lg:pt-0 border-t lg:border-t-0 border-[#f1f5f9]">
                        <div className="text-left lg:text-right">
                          <p className="text-[10px] font-bold uppercase text-amber-700">Today Credited</p>
                          <p className="text-sm font-black text-amber-900">+{fmtINR(c.todayCreditedPaise)}</p>
                        </div>
                        <div className="text-left lg:text-right">
                          <p className="text-[10px] font-bold uppercase text-[#64748b]">Wallet Available</p>
                          <p className="text-sm font-black text-[#059669]">{fmtINR(c.availableWalletPaise)}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setClientId(c.id)
                            setStartDate('')
                            setEndDate('')
                            toggleAwaitingView(false)
                            fetchRequests({ page: 1, clientId: c.id, startDate: '', endDate: '' })
                          }}
                          className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#0b1e3f] !text-white hover:bg-[#1d4ed8] cursor-pointer"
                        >
                          View History
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        })()
      ) : requests.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-16 text-center shadow-xs">
          <Wallet size={36} className="mx-auto mb-3 text-[#94a3b8] opacity-50" />
          <p className="text-base font-bold text-[#0f172a]">No payment requests in this category</p>
          <p className="text-xs text-[#64748b] mt-1">Client daily payout requests and queries will appear here.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map(r => (
            <PaymentRequestCard key={r.id} r={r} token={token} onUpdate={fetchRequests} />
          ))}
        </div>
      )}

      {!viewAwaiting && totalPages > 1 && (
        <div className="flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 rounded-2xl bg-white border border-[#e2e8f0] shadow-xs">
          <Button variant="secondary" size="sm" disabled={page === 1} onClick={() => setPage(p => p - 1)}>
            Previous
          </Button>
          <span className="text-xs font-bold text-[#64748b] text-center">Page {page} of {totalPages}</span>
          <Button variant="secondary" size="sm" disabled={page === totalPages} onClick={() => setPage(p => p + 1)}>
            Next
          </Button>
        </div>
      )}
    </div>
  )
}

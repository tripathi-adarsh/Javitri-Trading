import React, { useEffect, useState, useCallback, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import {
  User, Wallet, TrendingUp, RefreshCw, LogOut, Send, KeyRound,
  AlertCircle, Plus, MessageSquareWarning, ArrowDownLeft, ArrowUpRight,
  Lock, Clock, CheckCircle2, XCircle, ChevronDown, ChevronUp, ArrowUpCircle, X,
  Gift, Copy, Check, Share2, Users, CalendarOff, BellRing, Sparkles, Tag
} from 'lucide-react'
import Badge from '../components/ui/Badge.jsx'
import CompanyBankCard from '../components/CompanyBankCard.jsx'
import { calculatePlanGst, resolveEffectiveGstConfig } from '../utils/tradingCalculations.js'
import { api } from '../utils/api.js'
import { useTrading } from '../context/TradingContext.jsx'
import { getMarketStatus } from '../context/MarketContext.jsx'

/* ─────────────────────────────────────────────────────────────
   NEW YEAR OFFER CLIENT BANNER
   Shows inside client dashboard only while offer is live.
   Auto-dismisses once offer expires. Fetches from API.
───────────────────────────────────────────────────────────── */
function NewYearOfferClientBanner() {
  const [offer, setOffer]       = useState(null)
  const [dismissed, setDismissed] = useState(false)
  const [timeLeft, setTimeLeft] = useState(null)

  useEffect(() => {
    api.public.activeOffer()
      .then(res => {
        const o = res?.data?.offer
        if (o) {
          setOffer(o)
          const diff = new Date(o.endsAt) - new Date()
          if (diff > 0) {
            const s = Math.floor(diff / 1000)
            setTimeLeft({ h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 })
          }
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!offer) return
    const id = setInterval(() => {
      const diff = new Date(offer.endsAt) - new Date()
      if (diff <= 0) { setOffer(null); setTimeLeft(null); clearInterval(id); return }
      const s = Math.floor(diff / 1000)
      setTimeLeft({ h: Math.floor(s / 3600), m: Math.floor((s % 3600) / 60), s: s % 60 })
    }, 1000)
    return () => clearInterval(id)
  }, [offer])

  if (!offer || dismissed) return null

  const pad = n => String(n).padStart(2, '0')
  const color = offer.themeColor || '#1d4ed8'

  return (
    <div className="relative overflow-hidden rounded-2xl border border-amber-300 shadow-md"
      style={{ background: `linear-gradient(90deg, #0b1e3f 0%, ${color} 60%, #0b1e3f 100%)` }}>
      <div className="absolute top-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400" />

      <button
        type="button"
        onClick={() => setDismissed(true)}
        className="absolute top-2.5 right-2.5 h-7 w-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/60 hover:text-white transition-colors cursor-pointer z-10"
      >
        <X className="h-3.5 w-3.5" />
      </button>

      <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="h-10 w-10 rounded-xl bg-amber-400/20 border border-amber-400/30 flex items-center justify-center shrink-0 shadow-md text-xl">
            {offer.emoji}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-widest">
                <Sparkles className="h-3 w-3 shrink-0" /> Special Offer
              </span>
            </div>
            <p className="text-white font-black text-sm sm:text-base leading-tight">
              {offer.emoji} {offer.discountText} {offer.subtitle}
            </p>
            <p className="text-amber-200/80 text-[11px] font-medium mt-0.5">{offer.title}</p>
            {offer.note && <p className="text-white/60 text-[10px] mt-0.5">{offer.note}</p>}
          </div>
        </div>

        <div className="flex flex-col sm:items-end gap-2 shrink-0">
          {timeLeft && (
            <div className="flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="text-[11px] font-black text-amber-300 uppercase tracking-wide">Ends in</span>
              <div className="flex items-center gap-1 font-mono font-black text-white text-sm">
                <span className="bg-white/10 rounded-lg px-2 py-0.5">{pad(timeLeft.h)}</span>
                <span className="text-amber-400">:</span>
                <span className="bg-white/10 rounded-lg px-2 py-0.5">{pad(timeLeft.m)}</span>
                <span className="text-amber-400">:</span>
                <span className="bg-white/10 rounded-lg px-2 py-0.5">{pad(timeLeft.s)}</span>
              </div>
            </div>
          )}
          {offer.offerCode && (
            <div className="flex items-center gap-2 bg-amber-400/15 border border-amber-400/30 rounded-xl px-3 py-1.5">
              <Tag className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span className="text-[11px] font-black text-white uppercase tracking-widest">{offer.offerCode}</span>
            </div>
          )}
        </div>
      </div>

      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400" />
    </div>
  )
}

/* ─────────────────────────────────────────────────────────────
   PAYMENT TIMING CARD
   Colorful highlight showing payment processing window
   3:30 PM – 6:00 PM IST inside Request Payout section
───────────────────────────────────────────────────────────── */
function PaymentTimingCard() {
  return (
    <div className="rounded-2xl overflow-hidden border border-[#e2e8f0] shadow-xs">
      {/* Header */}
      <div className="bg-gradient-to-r from-[#0b1e3f] to-[#1d4ed8] px-4 py-2.5 flex items-center gap-2">
        <Clock className="h-4 w-4 text-amber-300 shrink-0" />
        <span className="text-xs font-black text-white uppercase tracking-wide">Payment Processing Schedule</span>
      </div>

      {/* Timing Rows */}
      <div className="bg-white divide-y divide-[#f1f5f9]">
        {/* Full request window */}
        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
            <span className="text-[11px] font-bold text-[#475569]">Request Window (Mon–Fri)</span>
          </div>
          <span className="text-xs font-black text-[#059669] bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">
            9:00 AM – 6:00 PM IST
          </span>
        </div>

        {/* Payment Processing Window — COLORFUL HIGHLIGHT */}
        <div className="px-4 py-3 flex items-center justify-between gap-3 bg-gradient-to-r from-violet-50 via-fuchsia-50 to-pink-50">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-fuchsia-500 animate-pulse shrink-0" />
            <div>
              <span className="text-[11px] font-black text-fuchsia-800">Payment Processing</span>
              <p className="text-[9px] text-fuchsia-600 font-medium">Admin processes payouts in this window</p>
            </div>
          </div>
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-xs font-black px-3 py-1.5 rounded-xl bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-sm shadow-fuchsia-200">
              3:30 PM – 6:00 PM IST
            </span>
            <span className="text-[9px] font-bold text-fuchsia-500">Peak payout hours</span>
          </div>
        </div>

        {/* Daily Credit */}
        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-blue-500 shrink-0" />
            <span className="text-[11px] font-bold text-[#475569]">Daily Wallet Credit</span>
          </div>
          <span className="text-xs font-black text-[#1d4ed8] bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-xl">
            9:00 AM IST
          </span>
        </div>
      </div>
    </div>
  )
}

function fmtINR(paise) {
  const n = Number(paise || 0) / 100
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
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

function fmtDateTime(val) {
  if (!val) return ''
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
    return ''
  }
}

function getClientPayoutWindowIST() {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000)
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes()
  const beforeOpen = mins < 9 * 60
  const afterCutoff = mins > 18 * 60
  return { open: !beforeOpen && !afterCutoff, beforeOpen, afterCutoff }
}

function getPlanTaxDisplay(plan, liveGstSettings) {
  const basePaise = Number(plan.upgradeDifferencePaise || plan.dealAmountPaise || 0)
  const isGst = plan.taxType
    ? plan.taxType === 'gst'
    : (plan.gstApplied !== null && plan.gstApplied !== undefined
        ? Boolean(plan.gstApplied)
        : (plan.paymentStatus === 'success'
            ? (basePaise > 0 && Number(plan.paymentAmountPaise || 0) > basePaise + 100)
            : Boolean(liveGstSettings?.isGstApplicable)))

  const rate = isGst
    ? (Number(plan.gstRatePercent || 0) > 0 ? Number(plan.gstRatePercent) : Number(liveGstSettings?.gstRatePercent || 18))
    : 0
  const payablePaise = plan.payableAmountPaise > 0
    ? Number(plan.payableAmountPaise)
    : (isGst ? Math.round(basePaise * (1 + rate / 100)) : basePaise)
  const paidPaise = plan.paymentAmountPaise > 0 ? Number(plan.paymentAmountPaise) : payablePaise
  return { isGst, rate, payablePaise, paidPaise }
}

const REQ_BADGE = { pending: 'amber', approved: 'blue', paid: 'emerald', rejected: 'red' }
const PAY_BADGE = { pending: 'amber', success: 'emerald', failed: 'red' }
const KYC_BADGE = { not_started: 'gray', submitted: 'amber', in_review: 'blue', verified: 'emerald', rejected: 'red' }

export default function ClientDashboardPage() {
  const navigate = useNavigate()
  const { token, user, logout, gstSettings, setGstSettings } = useTrading()

  const [data, setData]       = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]     = useState('')
  const [activeTab, setActiveTab]       = useState('requests')
  const [showProfile, setShowProfile]   = useState(true)

  // Payout Request Form State
  const [selectedPlanRequestId, setSelectedPlanRequestId] = useState('')
  const [amountINR, setAmountINR]             = useState('')
  const [paymentMode, setPaymentMode]         = useState('bank_transfer')
  const [clientReference, setClientReference] = useState('')
  const [clientNotes, setClientNotes]         = useState('')
  const [submittingReq, setSubmittingReq]     = useState(false)
  const [reqFeedback, setReqFeedback]         = useState({ type: '', msg: '' })

  // Issue Message State
  const [activeIssueId, setActiveIssueId]   = useState(null)
  const [issueMsgText, setIssueMsgText]     = useState('')
  const [sendingIssue, setSendingIssue]     = useState(false)

  // Change Password State
  const [showPwdForm, setShowPwdForm]         = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword]         = useState('')
  const [pwdBusy, setPwdBusy]                 = useState(false)
  const [pwdFeedback, setPwdFeedback]         = useState({ type: '', msg: '' })

  // Plan Upgrade, Add Plan & Pending Payment UTR State
  const [addPlanOpen, setAddPlanOpen]             = useState(false)
  const [addPlanMsg, setAddPlanMsg]               = useState('')
  const [upgradePlanTarget, setUpgradePlanTarget] = useState(null)
  const [utrEditPlanId, setUtrEditPlanId]         = useState(null)
  const [utrDraft, setUtrDraft]                   = useState('')
  const [utrSaving, setUtrSaving]                 = useState(false)
  const [utrMsg, setUtrMsg]                       = useState('')
  const [copiedRefType, setCopiedRefType]         = useState('')
  const [closurePopupOpen, setClosurePopupOpen]   = useState(false)
  const closurePopupKeyRef                        = useRef('')

  const loadProfile = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setError('')
    try {
      const res = await api.clientPortal.profile(token)
      if (res?.data?.gstSettings) setGstSettings(res.data.gstSettings)
      setData(res.data)
    } catch (err) {
      setError(err.message || 'Unable to load your dashboard. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [token])

  useEffect(() => {
    loadProfile()
  }, [loadProfile])

  const client = data?.client
  const wallet = data?.wallet || {}
  const referral = data?.referral || {}
  const referralsList = referral.referrals || []
  const referralEarningPaise = Number(wallet.referralEarningPaise ?? referral.totalEarnedPaise ?? 0)
  const referralShareUrl = referral.referralCode
    ? `${window.location.origin}/plans?ref=${encodeURIComponent(referral.referralCode)}`
    : ''
  const eligibility = data?.eligibility || {}
  const summary = data?.summary || {}
  const plans = data?.plans || []
  const activePaidPlans = plans.filter(p => p.status === 'active' && p.paymentStatus === 'success' && !p.upgradedToRequestId)
  const paymentRequests = data?.paymentRequests || []
  const walletTransactions = wallet.transactions || []

  const marketNotice = data?.marketNotice || wallet?.marketNotice || null
  const todayClosureNotice = (() => {
    if (marketNotice?.todayNotice) return marketNotice.todayNotice
    const ms = getMarketStatus()
    if (ms.reasonType === 'weekend' || ms.reasonType === 'holiday') {
      const isWeekend = ms.reasonType === 'weekend'
      const dayHi = ms.day === 6 ? 'शनिवार' : ms.day === 0 ? 'रविवार' : ''
      const dayEn = ms.day === 6 ? 'Saturday' : ms.day === 0 ? 'Sunday' : ''
      return {
        type: 'same_day',
        dateISO: ms.istDate,
        formattedDate: fmtDate(ms.istDate),
        reasonType: ms.reasonType,
        reasonEn: ms.closeReason,
        reasonHi: isWeekend ? `साप्ताहिक अवकाश (${dayHi})` : ms.closeReason,
        titleEn: isWeekend ? `Market Closed Today (${dayEn} Off)` : `Market Closed Today — ${ms.closeReason}`,
        titleHi: isWeekend ? `आज बाज़ार बंद है (${dayHi} अवकाश)` : `आज बाज़ार बंद है (${ms.closeReason})`,
        messageEn: `Today (${fmtDate(ms.istDate)}) the market is closed (${ms.closeReason}). Therefore, today's daily payout will not be credited to your wallet.`,
        messageHi: `आज (${fmtDate(ms.istDate)}) मार्केट बंद होने के कारण आपके वॉलेट में आज का दैनिक पेआउट (पैसा) नहीं आएगा।`,
      }
    }
    return null
  })()

  useEffect(() => {
    if (!loading && data && todayClosureNotice) {
      const noticeKey = `${todayClosureNotice.dateISO || ''}:${todayClosureNotice.reasonType || ''}:${todayClosureNotice.titleEn || ''}`
      if (closurePopupKeyRef.current !== noticeKey) {
        closurePopupKeyRef.current = noticeKey
        setClosurePopupOpen(true)
      }
    }
  }, [loading, data, todayClosureNotice])

  useEffect(() => {
    if (activePaidPlans.length > 0 && !activePaidPlans.some(p => p.id === selectedPlanRequestId)) {
      setSelectedPlanRequestId(activePaidPlans[0].id)
    }
  }, [plans, selectedPlanRequestId])

  const walletBalancePaise = Number(wallet.balancePaise || 0)
  const reservedPaise = Number(wallet.reservedPaise || 0)
  const availablePaise = Number(wallet.availablePaise || 0)
  const availableRupees = availablePaise / 100

  const kycVerified = Boolean(eligibility.kycVerified)
  const hasConfirmedPayment = Boolean(eligibility.hasConfirmedPlanPayment)
  const canRequestToday = Boolean(eligibility.canRequestToday)
  const liveWindow = getClientPayoutWindowIST()
  const requestWindowOpen = (eligibility.requestWindowOpen ?? liveWindow.open) && liveWindow.open
  const requestWindowAfterCutoff = Boolean(eligibility.requestWindowAfterCutoff || liveWindow.afterCutoff)
  const requestWindowBeforeOpen = Boolean(eligibility.requestWindowBeforeOpen || liveWindow.beforeOpen)

  const parsedAmountINR = Number(amountINR)
  const enteredPaise = Number.isFinite(parsedAmountINR) && parsedAmountINR > 0
    ? Math.round(parsedAmountINR * 100)
    : 0
  const exceedsAvailable = enteredPaise > availablePaise

  const isEligibleToRequest = kycVerified && hasConfirmedPayment && canRequestToday && requestWindowOpen && availablePaise > 0
  const canSubmit = isEligibleToRequest && enteredPaise > 0 && !exceedsAvailable && !submittingReq

  const handleLogout = async () => {
    try { await api.auth.logout(token) } catch { /* ignore */ }
    logout()
    navigate('/admin/login')
  }

  const handleUseMax = () => {
    if (availablePaise <= 0) return
    const rupees = availablePaise / 100
    setAmountINR(String(Number.isInteger(rupees) ? rupees : rupees.toFixed(2)))
    setReqFeedback({ type: '', msg: '' })
  }

  const handlePaymentRequestSubmit = async (e) => {
    e.preventDefault()
    setReqFeedback({ type: '', msg: '' })

    if (!kycVerified) {
      setReqFeedback({ type: 'error', msg: 'Your KYC verification must be approved before requesting a payout.' })
      return
    }
    if (!hasConfirmedPayment) {
      setReqFeedback({ type: 'error', msg: 'At least one plan payment must be confirmed before requesting a payout.' })
      return
    }
    if (!canRequestToday) {
      setReqFeedback({ type: 'error', msg: 'Only one payout request is allowed per day. Please submit your next request tomorrow.' })
      return
    }
    if (!requestWindowOpen) {
      setReqFeedback({
        type: 'error',
        msg: requestWindowBeforeOpen
          ? 'Payout requests open at 9:00 AM IST. Requests are accepted only between 9:00 AM and 6:00 PM IST.'
          : 'Today’s payout request window (9:00 AM – 6:00 PM IST) is closed. After 6:00 PM, please wait until 9:00 AM the next day.',
      })
      return
    }
    if (!Number.isFinite(parsedAmountINR) || parsedAmountINR <= 0 || enteredPaise <= 0) {
      setReqFeedback({ type: 'error', msg: 'Please enter a valid positive amount in INR.' })
      return
    }
    if (exceedsAvailable) {
      setReqFeedback({ type: 'error', msg: `Amount exceeds available balance (${fmtINR(availablePaise)}).` })
      return
    }

    setSubmittingReq(true)
    try {
      const res = await api.clientPortal.createPaymentRequest({
        requestType: 'payout_request',
        planRequestId: selectedPlanRequestId || activePaidPlans[0]?.id || undefined,
        amountINR: parsedAmountINR,
        paymentMode,
        clientReference: clientReference.trim() || undefined,
        clientNotes: clientNotes.trim() || undefined,
      }, token)
      setReqFeedback({
        type: 'success',
        msg: res.message || `Request ${res.data?.paymentRequest?.requestNumber || ''} submitted successfully.`,
      })
      setAmountINR('')
      setClientReference('')
      setClientNotes('')
      setActiveTab('requests')
      loadProfile()
    } catch (err) {
      setReqFeedback({ type: 'error', msg: err.message || 'Unable to submit payout request.' })
    } finally {
      setSubmittingReq(false)
    }
  }

  const openIssueBox = (pr) => {
    if (activeIssueId === pr.id) {
      setActiveIssueId(null)
      return
    }
    setActiveIssueId(pr.id)
    setIssueMsgText(
      `I submitted payout request ${pr.requestNumber} (${fmtDate(pr.payoutDate)}, ${fmtINR(pr.amountPaise)}), and the payment has not been received yet. Please review and share an update.`
    )
  }

  const handleSendIssueMessage = async (e, reqId) => {
    e.preventDefault()
    if (!issueMsgText.trim()) return
    setSendingIssue(true)
    try {
      await api.clientPortal.reportIssue(reqId, { message: issueMsgText.trim() }, token)
      setActiveIssueId(null)
      setIssueMsgText('')
      loadProfile()
    } catch (err) {
      alert(err.message || 'Could not send message to Admin.')
    } finally {
      setSendingIssue(false)
    }
  }

  const handlePasswordChange = async (e) => {
    e.preventDefault()
    setPwdFeedback({ type: '', msg: '' })
    setPwdBusy(true)
    try {
      await api.auth.changePassword({ currentPassword, newPassword }, token)
      setPwdFeedback({ type: 'success', msg: 'Password updated successfully.' })
      setCurrentPassword('')
      setNewPassword('')
      setTimeout(() => setShowPwdForm(false), 1500)
    } catch (err) {
      setPwdFeedback({
        type: 'error',
        msg: err.errors?.[0]?.message || err.message || 'Password update failed.',
      })
    } finally {
      setPwdBusy(false)
    }
  }

  const getLockMessage = () => {
    if (!kycVerified && !hasConfirmedPayment) {
      return 'Payout requests require both KYC verification and a confirmed plan payment.'
    }
    if (!kycVerified) {
      return `KYC status is "${(client?.kycStatus || 'not_started').replace(/_/g, ' ')}". Payout requests unlock once KYC is verified.`
    }
    if (!hasConfirmedPayment) {
      return 'Your plan payment is pending confirmation. Payout requests unlock once payment is confirmed.'
    }
    if (!canRequestToday) {
      return `Today's request (${eligibility.todayRequestNumber}) is already submitted. You can place your next request tomorrow.`
    }
    return null
  }

  const getSubmitButtonLabel = () => {
    if (submittingReq) return 'Submitting…'
    if (!kycVerified) return 'KYC Verification Required'
    if (!hasConfirmedPayment) return 'Payment Confirmation Required'
    if (!canRequestToday) return 'Daily Limit Used · Try Tomorrow'
    if (!requestWindowOpen) return requestWindowBeforeOpen ? 'Opens at 9:00 AM IST' : 'Closed After 6 PM · Wait Till Tomorrow'
    if (availablePaise <= 0) return 'No Available Balance'
    if (exceedsAvailable) return 'Exceeds Available Balance'
    if (enteredPaise > 0) return `Request ${fmtINR(enteredPaise)}`
    return 'Submit Payout Request'
  }

  const lockMessage = getLockMessage()

  const handleSavePendingUtr = async (e, planId) => {
    e.preventDefault()
    if (!utrDraft.trim()) return
    setUtrSaving(true)
    setUtrMsg('')
    try {
      await api.clientPortal.updatePlanTransaction(planId, { transactionId: utrDraft.trim() }, token)
      setUtrEditPlanId(null)
      setUtrDraft('')
      setUtrMsg('Transaction / UTR ID saved.')
      loadProfile()
    } catch (err) {
      alert(err.message || 'Could not save Transaction / UTR ID')
    } finally {
      setUtrSaving(false)
    }
  }

  const copyReferralText = (text, kind) => {
    if (!text) return
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedRefType(kind)
      setTimeout(() => setCopiedRefType(''), 2000)
    }).catch(() => {})
  }

  const shareReferralWhatsApp = () => {
    if (!referralShareUrl) return
    const msg = [
      `Join *Javitri Trading Service Pvt. Ltd.* using my referral link and explore structured investment plans:`,
      referralShareUrl,
    ].join('\n')
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="min-h-screen bg-[#f8fafc] overflow-x-hidden py-4 sm:py-8 px-3 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6">

        {/* Clean Header Bar */}
        <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5 shadow-xs">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-11 w-11 rounded-xl bg-[#0b1e3f] text-white flex items-center justify-center text-base font-extrabold shrink-0">
                {(client?.fullName || user?.first_name || 'C').charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-base sm:text-xl font-extrabold text-[#0b1e3f] truncate">
                    {client?.fullName || `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || 'Client Portal'}
                  </h1>
                  {client?.registrationId && (
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-[#f8fafc] text-[#475569] border border-[#e2e8f0]">
                      {client.registrationId}
                    </span>
                  )}
                  {client?.kycStatus && (
                    <Badge color={KYC_BADGE[client.kycStatus] || 'gray'}>
                      KYC: {client.kycStatus.replace(/_/g, ' ')}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-[#64748b] mt-0.5 truncate">
                  {client?.email || user?.email} · {client?.mobile || user?.phone}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full md:w-auto">
              {['employee', 'admin', 'super_admin'].includes(user?.role) && (
                <Link
                  to="/admin/dashboard"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-blue-50 border border-blue-200 text-[#1d4ed8] hover:bg-blue-100 cursor-pointer"
                >
                  <span>Staff Portal</span>
                </Link>
              )}
              <button
                type="button"
                onClick={loadProfile}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-[#cbd5e1] text-[#0b1e3f] hover:bg-[#f8fafc] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPwdForm(v => !v)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-[#cbd5e1] text-[#0b1e3f] hover:bg-[#f8fafc] cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>Password</span>
              </button>
              {user?.role === 'employee' && (
                <button
                  type="button"
                  onClick={() => navigate('/admin/my-portal')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[#0b1e3f] text-white hover:bg-[#1d4ed8] cursor-pointer"
                >
                  <span>🏢 Employee Portal</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </div>

          {showPwdForm && (
            <form onSubmit={handlePasswordChange} className="mt-4 pt-4 border-t border-[#f1f5f9] grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">Current Password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={e => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] mb-1">New Password (8+ chars, A-Z, 0-9, symbol)</label>
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="New password"
                  className="w-full rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={pwdBusy}
                className="py-2.5 px-4 rounded-xl text-xs font-bold bg-[#0b1e3f] !text-white hover:bg-[#1d4ed8] cursor-pointer disabled:opacity-50"
              >
                {pwdBusy ? 'Updating…' : 'Update Password'}
              </button>
              {pwdFeedback.msg && (
                <p className={`sm:col-span-3 text-xs font-semibold ${pwdFeedback.type === 'success' ? 'text-emerald-600' : 'text-red-600'}`}>
                  {pwdFeedback.msg}
                </p>
              )}
            </form>
          )}
        </div>

        {error && (
          <div className="rounded-2xl p-3.5 bg-red-50 border border-red-200 flex items-center gap-2.5 text-xs sm:text-sm font-medium text-red-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        

        {/* ── New Year 2027 Offer Banner (auto-hides after expiry) ── */}
        <NewYearOfferClientBanner />

        {/* Summary Grid (including separate Referral Earnings) */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
          <MetricCard
            icon={Wallet}
            label="Wallet Balance"
            value={fmtINR(walletBalancePaise)}
            sub={reservedPaise > 0 ? `Available: ${fmtINR(availablePaise)}` : 'Includes payouts + referrals'}
            accent="text-[#059669]"
          />
          <MetricCard
            icon={Clock}
            label="Daily 9 AM Credit"
            value={wallet.isEligibleForDailyCredit ? `${fmtINR(wallet.dailyEarningPaise)}/day` : 'Inactive'}
            sub={wallet.isEligibleForDailyCredit ? `Mon–Fri · Next: ${fmtDate(wallet.nextCreditDateISO)}` : 'Needs KYC & Payment'}
            accent="text-[#1d4ed8]"
          />
          <MetricCard
            icon={TrendingUp}
            label="My Earning"
            value={fmtINR(wallet.totalEarningPaise ?? wallet.totalCreditedPaise)}
            sub={
              (wallet.totalEarningPaise ?? 0) > (wallet.totalCreditedPaise ?? 0)
                ? `Wallet: ${fmtINR(wallet.totalCreditedPaise)} + Prior: ${fmtINR((wallet.totalEarningPaise ?? 0) - (wallet.totalCreditedPaise ?? 0))}`
                : (wallet.totalDebitedPaise ?? 0) > 0
                  ? `Withdrawn: ${fmtINR(wallet.totalDebitedPaise)}`
                  : 'Total wallet earnings'
            }
          />
          <MetricCard
            icon={Gift}
            label="Referral Earnings"
            value={fmtINR(referralEarningPaise)}
            sub={`${referral.creditedCount ?? 0} credited · ${referral.pendingCount ?? 0} pending`}
            accent="text-[#b45309]"
          />
          <MetricCard
            className="col-span-2 lg:col-span-1"
            icon={CheckCircle2}
            label="Active Plans"
            value={`${summary.activePlans ?? 0} / ${summary.totalPlans ?? 0}`}
            sub={(() => {
              const latestActive = activePaidPlans.find(p => !p.upgradedToRequestId)
              if (latestActive?.payoutEndDate) {
                return `${fmtINR(summary.totalDealAmountPaise)} · Ends ${fmtDate(latestActive.payoutEndDate)}`
              }
              return `Value: ${fmtINR(summary.totalDealAmountPaise)}`
            })()}
          />
        </div>

        {/* Refer & Earn Banner */}
        {referral.referralCode && (
          <div className="bg-gradient-to-r from-amber-50/80 via-white to-blue-50/70 rounded-2xl border border-amber-200 p-4 sm:p-5 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black bg-amber-100 text-[#92400e] border border-amber-300">
                    <Gift className="h-3.5 w-3.5" /> Refer &amp; Earn
                  </span>
                  <span className="text-xs font-extrabold text-[#0b1e3f]">
                    {Array.isArray(referral.planRewards) && referral.planRewards.length > 0
                      ? 'Plan-wise referral rewards on verified enrollment'
                      : 'Referral rewards depend on the enrolled plan'}
                  </span>
                </div>
                {Array.isArray(referral.planRewards) && referral.planRewards.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {referral.planRewards.map(pr => (
                      <span
                        key={pr.slug}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-white text-[#0b1e3f] border border-amber-200"
                      >
                        <span>{pr.name}:</span>
                        <span className="text-[#b45309]">₹{Number(pr.referralBonusINR).toLocaleString('en-IN')} per client</span>
                      </span>
                    ))}
                  </div>
                )}
                <p className="text-xs text-[#475569]">
                  Share your referral link. When your referred friend completes KYC verification and plan payment, the referral amount is automatically credited to your wallet.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                <button
                  type="button"
                  onClick={() => copyReferralText(referralShareUrl, 'link')}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white cursor-pointer"
                >
                  {copiedRefType === 'link' ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
                  <span>{copiedRefType === 'link' ? 'Link Copied!' : 'Copy Referral Link'}</span>
                </button>
                <button
                  type="button"
                  onClick={shareReferralWhatsApp}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 rounded-xl text-xs font-bold bg-[#16a34a] hover:bg-[#15803d] !text-white cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5 shrink-0" />
                  <span>Share</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Plan Validity Strip (Visible right on login) */}
        {activePaidPlans.filter(p => !p.upgradedToRequestId && p.payoutStartDate && p.payoutEndDate).length > 0 && (
          <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 sm:p-4 shadow-xs space-y-2">
            {activePaidPlans
              .filter(p => !p.upgradedToRequestId && p.payoutStartDate && p.payoutEndDate)
              .map(plan => (
                <div key={plan.id} className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-[#0b1e3f] text-sm">{plan.planName}</span>
                    {plan.requestNumber && (
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200">
                        {plan.requestNumber}
                      </span>
                    )}
                    <Badge color={plan.status === 'completed' ? 'blue' : 'emerald'}>
                      {plan.status === 'completed' ? 'Deactivated' : 'Active'}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
                    <span className="text-[#059669]">Start: {fmtDate(plan.payoutStartDate)}</span>
                    <span className="text-[#cbd5e1]">|</span>
                    <span className={plan.status === 'completed' ? 'text-[#64748b]' : 'text-[#b45309]'}>
                      {plan.status === 'completed' ? 'Deactivated on' : 'Auto-Deactivate'}: {fmtDate(plan.payoutEndDate)}
                    </span>
                  </div>
                </div>
              ))}
          </div>
        )}

        {/* Main 2-Column Content */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 items-start">

          {/* Left Column: Request Payout Form + Collapsible Profile */}
          <div className="lg:col-span-5 space-y-4 sm:space-y-5 min-w-0">
            <div className="bg-white rounded-2xl border border-[#e2e8f0] p-4 sm:p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#f1f5f9]">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[#0b1e3f]">Request Payout</h2>
                  <p className="text-[11px] text-[#64748b]">Max 1 request/day · Window: 9:00 AM – 6:00 PM IST</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-semibold uppercase text-[#64748b]">Available</p>
                  <p className="text-sm font-black text-[#059669]">{fmtINR(availablePaise)}</p>
                </div>
              </div>

              {/* ── Payment Timing Highlight ── */}
              <PaymentTimingCard />

              {lockMessage ? (
                <div className="p-3 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs text-[#475569] flex items-start gap-2">
                  <Lock className="h-4 w-4 text-[#b45309] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-medium leading-relaxed">{lockMessage}</p>
                    {client?.kycStatus === 'rejected' && client?.kycRejectionReason && (
                      <p className="text-[11px] font-semibold text-red-600 mt-1">
                        Reason: {client.kycRejectionReason}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <div>
                  
                </div>
              )}

              {plans.length === 0 ? (
                <div className="py-4 text-center text-xs text-[#64748b]">
                  No investment plan found.{' '}
                  <Link to="/plans" className="font-bold text-[#1d4ed8] hover:underline">Explore Plans →</Link>
                </div>
              ) : (
                <form onSubmit={handlePaymentRequestSubmit} className="space-y-3">
                  {activePaidPlans.length > 1 && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Active Plan</label>
                      <select
                        value={selectedPlanRequestId}
                        disabled={!isEligibleToRequest}
                        onChange={e => setSelectedPlanRequestId(e.target.value)}
                        className="w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        {activePaidPlans.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.planName} ({p.requestNumber})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-[#475569] uppercase">Amount (₹)</label>
                      {isEligibleToRequest && (
                        <button
                          type="button"
                          onClick={handleUseMax}
                          className="text-[11px] font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                        >
                          Use Max ({fmtINR(availablePaise)})
                        </button>
                      )}
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="1"
                      max={availableRupees > 0 ? availableRupees : undefined}
                      disabled={!isEligibleToRequest}
                      value={amountINR}
                      onChange={e => {
                        setAmountINR(e.target.value)
                        setReqFeedback({ type: '', msg: '' })
                      }}
                      placeholder={isEligibleToRequest ? `Up to ₹${availableRupees.toLocaleString('en-IN')}` : 'Currently unavailable'}
                      className="w-full rounded-xl px-3.5 py-2.5 text-sm font-bold disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                    {exceedsAvailable && (
                      <p className="text-[11px] font-semibold text-red-600 mt-1">
                        Exceeds available balance ({fmtINR(availablePaise)}).
                        {reservedPaise > 0 ? ` ${fmtINR(reservedPaise)} is reserved in pending requests.` : ''}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Receive Mode</label>
                    <select
                      value={paymentMode}
                      disabled={!isEligibleToRequest}
                      onChange={e => setPaymentMode(e.target.value)}
                      className="w-full rounded-xl px-3.5 py-2.5 text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="bank_transfer">Bank Transfer (NEFT / IMPS)</option>
                      <option value="upi">UPI</option>
                      <option value="cash">Cash</option>
                      <option value="cheque">Cheque</option>
                    </select>
                  </div>

                  {paymentMode === 'bank_transfer' && client?.bankAccounts?.[0] && (
                    <div className="p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-[11px] text-[#475569]">
                      <span className="font-bold text-[#0b1e3f]">{client.bankAccounts[0].bankName}</span>
                      {' · '}
                      <span className="font-mono">{client.bankAccounts[0].accountNumber || client.bankAccounts[0].accountNumberMasked}</span>
                      {' · '}
                      <span className="font-mono text-[#1d4ed8]">{client.bankAccounts[0].ifscCode}</span>
                    </div>
                  )}

                  {paymentMode === 'upi' && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">UPI ID (Optional)</label>
                      <input
                        type="text"
                        disabled={!isEligibleToRequest}
                        value={clientReference}
                        onChange={e => setClientReference(e.target.value)}
                        placeholder="e.g. yourname@upi"
                        className="w-full rounded-xl px-3.5 py-2 text-xs disabled:opacity-60"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-[#475569] uppercase mb-1">Note (Optional)</label>
                    <input
                      type="text"
                      disabled={!isEligibleToRequest}
                      value={clientNotes}
                      onChange={e => setClientNotes(e.target.value)}
                      placeholder="Optional remark for Admin"
                      className="w-full rounded-xl px-3.5 py-2 text-xs disabled:opacity-60"
                    />
                  </div>

                  {reqFeedback.msg && (
                    <div className={`p-3 rounded-xl text-xs font-semibold border ${
                      reqFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-red-50 border-red-200 text-red-700'
                    }`}>
                      {reqFeedback.msg}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={!canSubmit}
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-h-[42px]"
                  >
                    <Send className="h-3.5 w-3.5 shrink-0" />
                    <span>{getSubmitButtonLabel()}</span>
                  </button>
                </form>
              )}
            </div>

            {/* Clean Collapsible Profile & Bank Details */}
            {client && (
              <div className="bg-white rounded-2xl border border-[#e2e8f0] shadow-xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowProfile(v => !v)}
                  className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between text-left hover:bg-[#f8fafc] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 text-xs sm:text-sm font-bold text-[#0b1e3f]">
                    <User className="h-4 w-4 text-[#64748b]" /> Profile &amp; Bank Details
                  </span>
                  {showProfile ? <ChevronUp className="h-4 w-4 text-[#64748b]" /> : <ChevronDown className="h-4 w-4 text-[#64748b]" />}
                </button>
                {showProfile && (
                  <div className="px-4 sm:px-5 pb-4 pt-2 border-t border-[#f1f5f9] space-y-1.5 text-xs">
                    <ProfileRow label="Full Name" value={client.fullName} />
                    <ProfileRow label="Mobile" value={client.mobile} />
                    <ProfileRow label="Email" value={client.email} />
                    <ProfileRow label="Location" value={`${client.city}, ${client.state} – ${client.postalCode}`} />
                    {(client.panNumber || client.panMasked) && <ProfileRow label="PAN" value={<span className="font-mono font-bold">{client.panNumber || client.panMasked}</span>} />}
                    {client.nomineeName && (
                      <ProfileRow label="Nominee" value={`${client.nomineeName} (${client.nomineeRelation || 'Nominee'})`} />
                    )}
                    {client.bankAccounts?.[0] && (
                      <>
                        <ProfileRow label="Bank" value={client.bankAccounts[0].bankName} />
                        <ProfileRow label="Account" value={<span className="font-mono font-bold">{client.bankAccounts[0].accountNumber || client.bankAccounts[0].accountNumberMasked}</span>} />
                        <ProfileRow label="IFSC" value={<span className="font-mono font-bold text-[#1d4ed8]">{client.bankAccounts[0].ifscCode}</span>} />
                        <ProfileRow
                          label="Bank Status"
                          value={
                            <span className={`capitalize font-bold ${
                              (kycVerified || client.bankAccounts[0].verificationStatus === 'verified')
                                ? 'text-[#059669]'
                                : 'text-[#b45309]'
                            }`}>
                              {kycVerified ? 'Verified' : (client.bankAccounts[0].verificationStatus || 'Unverified')}
                            </span>
                          }
                        />
                      </>
                    )}
                    {activePaidPlans.filter(p => !p.upgradedToRequestId && p.payoutEndDate).map(p => (
                      <ProfileRow
                        key={p.id}
                        label={`${p.planName} Period`}
                        value={
                          <span className="font-bold text-[#059669]">
                            {p.payoutStartDate ? `${fmtDate(p.payoutStartDate)} → ` : ''}
                            {fmtDate(p.payoutEndDate)} ({p.status === 'completed' ? 'Deactivated' : 'Auto-Deactivates'})
                          </span>
                        }
                      />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Clean Tabbed Workspace */}
          <div className="lg:col-span-7 min-w-0 bg-white rounded-2xl border border-[#e2e8f0] shadow-xs overflow-hidden">
            {/* Simple Underline Tab Header */}
            <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-[#e2e8f0] bg-[#f8fafc]">
              {[
                { key: 'requests', label: 'Requests', count: paymentRequests.length },
                { key: 'wallet', label: 'Wallet', count: walletTransactions.length },
                { key: 'plans', label: 'Plans', count: plans.length },
                { key: 'referrals', label: 'Referrals', count: referralsList.length },
              ].map(tab => {
                const active = activeTab === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setActiveTab(tab.key)}
                    className={`py-3 px-2 text-xs sm:text-sm font-bold transition-colors cursor-pointer border-b-2 flex items-center justify-center gap-1.5 ${
                      active
                        ? 'border-[#1d4ed8] text-[#1d4ed8] bg-white'
                        : 'border-transparent text-[#64748b] hover:text-[#0b1e3f]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? 'bg-blue-50 text-[#1d4ed8]' : 'bg-[#e2e8f0] text-[#475569]'
                    }`}>
                      {tab.count}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="p-4 sm:p-5">
              {/* Tab 1: Payout Requests */}
              {activeTab === 'requests' && (
                paymentRequests.length === 0 ? (
                  <div className="text-center py-10 text-xs text-[#64748b]">
                    No payout requests submitted yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {paymentRequests.map(pr => (
                      <div key={pr.id} className="rounded-xl border border-[#e2e8f0] p-3.5 space-y-2.5 bg-white">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#0b1e3f]">{pr.requestNumber}</span>
                              <span className="text-[11px] text-[#64748b]">
                                {pr.createdAt ? fmtDateTime(pr.createdAt) : fmtDate(pr.payoutDate)}
                              </span>
                            </div>
                            <p className="text-sm font-extrabold text-[#0b1e3f] mt-0.5">
                              {fmtINR(pr.amountPaise)}
                              <span className="text-xs font-normal text-[#64748b] ml-1.5 uppercase">
                                · {pr.paymentMode.replace('_', ' ')}
                              </span>
                            </p>
                          </div>
                          <Badge color={REQ_BADGE[pr.status] || 'gray'}>{pr.status}</Badge>
                        </div>

                        {(pr.adminTransactionRef || pr.adminNotes) && (
                          <div className="text-[11px] text-[#475569] bg-[#f8fafc] px-3 py-2 rounded-lg border border-[#e2e8f0] flex flex-wrap justify-between gap-2">
                            {pr.adminNotes && <span>{pr.adminNotes}</span>}
                            {pr.adminTransactionRef && <span className="font-mono font-bold text-[#0b1e3f]">UTR: {pr.adminTransactionRef}</span>}
                          </div>
                        )}

                        {pr.issueMessages?.length > 0 && (
                          <div className="space-y-1.5 bg-[#f8fafc] p-2.5 rounded-lg border border-[#e2e8f0]">
                            {pr.issueMessages.map((m, i) => (
                              <div key={i} className="text-[11px]">
                                <span className="font-bold text-[#0b1e3f]">
                                  {m.sender === 'admin' ? `Admin (${m.senderName}): ` : 'You: '}
                                </span>
                                <span className="text-[#475569] break-words">{m.message}</span>
                                <span className="text-[10px] text-[#94a3b8] ml-1.5">{fmtDateTime(m.createdAt)}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {pr.status !== 'rejected' && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => openIssueBox(pr)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#64748b] hover:text-[#0b1e3f] cursor-pointer"
                            >
                              <MessageSquareWarning className="h-3.5 w-3.5" />
                              {activeIssueId === pr.id ? 'Close' : 'Payment Not Received?'}
                            </button>
                          </div>
                        )}

                        {activeIssueId === pr.id && (
                          <form onSubmit={(e) => handleSendIssueMessage(e, pr.id)} className="pt-2 border-t border-[#f1f5f9] space-y-2">
                            <textarea
                              rows={2}
                              required
                              value={issueMsgText}
                              onChange={e => setIssueMsgText(e.target.value)}
                              placeholder="Write your payment inquiry for Admin…"
                              className="w-full rounded-xl px-3 py-2 text-xs"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setActiveIssueId(null)}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-[#cbd5e1] text-[#475569] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="submit"
                                disabled={sendingIssue}
                                className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-[#0b1e3f] !text-white hover:bg-[#1d4ed8] cursor-pointer disabled:opacity-50"
                              >
                                {sendingIssue ? 'Sending…' : 'Send Inquiry'}
                              </button>
                            </div>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* Tab 2: Wallet Ledger */}
              {activeTab === 'wallet' && (
                walletTransactions.length === 0 ? (
                  <div className="text-center py-10 text-xs text-[#64748b]">
                    No wallet transactions yet. Daily credits post automatically at 9:00 AM IST once KYC and plan payment are verified.
                  </div>
                ) : (
                  <div className="divide-y divide-[#f1f5f9] max-h-[520px] overflow-y-auto">
                    {walletTransactions.map(wt => {
                      const isCredit = wt.transactionType === 'credit'
                      const isReferral = wt.source === 'referral_bonus'
                      return (
                        <div key={wt.id} className="py-3 flex items-start justify-between gap-3">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 border ${
                              isReferral
                                ? 'bg-amber-50 border-amber-200 text-[#b45309]'
                                : isCredit
                                  ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
                                  : 'bg-slate-50 border-[#e2e8f0] text-[#0b1e3f]'
                            }`}>
                              {isReferral ? <Gift className="h-3.5 w-3.5" /> : isCredit ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-xs font-semibold text-[#0b1e3f] break-words">
                                  {wt.description || (isReferral ? 'Referral Amount' : isCredit ? 'Daily Payout Credit' : 'Payout Withdrawal')}
                                </p>
                                {isReferral && (
                                  <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-amber-50 text-[#b45309] border border-amber-200">
                                    Referral Amount
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-[#64748b] mt-0.5">
                                {wt.creditDate ? fmtDate(wt.creditDate) : fmtDateTime(wt.createdAt)}
                              </p>
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <p className={`text-xs sm:text-sm font-extrabold ${isReferral ? 'text-[#b45309]' : isCredit ? 'text-[#059669]' : 'text-[#0b1e3f]'}`}>
                              {isCredit ? '+' : '-'}{fmtINR(wt.amountPaise)}
                            </p>
                            <p className="text-[10px] text-[#94a3b8]">Bal: {fmtINR(wt.balanceAfterPaise)}</p>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )
              )}

              {/* Tab 3: Investment Plans */}
              {activeTab === 'plans' && (
                loading ? (
                  <div className="space-y-3">
                    {[1, 2].map(i => <div key={i} className="h-16 rounded-xl bg-[#f1f5f9] animate-pulse" />)}
                  </div>
                ) : plans.length === 0 ? (
                  <div className="text-center py-10 space-y-3 text-xs text-[#64748b]">
                    <p>No investment plans found.</p>
                    <button
                      type="button"
                      onClick={() => { setAddPlanMsg(''); setAddPlanOpen(true) }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white cursor-pointer transition-colors"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add Plan
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] text-[#64748b]">
                        Add another plan (same or different) using your existing profile &amp; ID.
                      </p>
                      <button
                        type="button"
                        onClick={() => { setAddPlanMsg(''); setAddPlanOpen(true) }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe] hover:bg-[#dbeafe] cursor-pointer transition-colors shrink-0"
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Plan
                      </button>
                    </div>
                    {addPlanMsg && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-start gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{addPlanMsg}</span>
                      </div>
                    )}
                    {plans.map(plan => {
                      const pendingUpgrade = plans.find(
                        p => p.upgradedFromRequestId === plan.id && p.status === 'pending'
                      )
                      const canUpgrade = plan.status === 'active' && plan.paymentStatus === 'success' && !plan.upgradedToRequestId && !pendingUpgrade

                      return (
                        <div key={plan.id} className="rounded-xl border border-[#e2e8f0] p-3.5 bg-white space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-extrabold text-[#0b1e3f]">{plan.planName}</span>
                                {plan.requestNumber && (
                                  <span className="font-mono text-[11px] text-[#64748b]">{plan.requestNumber}</span>
                                )}
                                {plan.upgradedFrom && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-[#1d4ed8] border border-blue-200">
                                    Upgraded from {plan.upgradedFrom.planName}
                                  </span>
                                )}
                                {plan.upgradedTo && (
                                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                                    Upgraded → {plan.upgradedTo.planName}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#475569] mt-1">
                                Deal: <strong className="text-[#0b1e3f]">{fmtINR(plan.dealAmountPaise)}</strong>
                                {' · '}Daily: <strong className="text-[#059669]">{fmtINR(plan.dailyAmountPaise)}</strong>
                                {' (Mon–Fri)'}
                              </p>
                              {plan.upgradeDifferencePaise > 0 && (
                                <p className="text-[11px] text-[#1d4ed8] font-semibold mt-0.5">
                                  Upgrade Difference: {fmtINR(plan.upgradeDifferencePaise)}
                                </p>
                              )}
                              {(() => {
                                const tax = getPlanTaxDisplay(plan, gstSettings)
                                if (!plan.dealAmountPaise && !plan.taxType && plan.gstApplied === null) return null
                                return (
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px]">
                                    <span className={`px-2 py-0.5 rounded-full font-bold border ${
                                      tax.isGst
                                        ? 'bg-emerald-50 text-[#065f46] border-emerald-200'
                                        : 'bg-slate-50 text-[#475569] border-[#cbd5e1]'
                                    }`}>
                                      {tax.isGst ? `GST (${tax.rate}%)` : 'Non-GST'}
                                    </span>
                                    {plan.paymentStatus === 'pending' && (
                                      <span className="text-[#0b1e3f] font-bold">
                                        Payable: {fmtINR(tax.payablePaise)}
                                      </span>
                                    )}
                                    {plan.paymentStatus === 'success' && tax.paidPaise > 0 && (
                                      <span className="text-[#475569] font-semibold">
                                        Paid: <strong className="text-[#0b1e3f]">{fmtINR(tax.paidPaise)}</strong>
                                        {tax.isGst ? ` (Incl. ${tax.rate}% GST)` : ' (No GST)'}
                                      </span>
                                    )}
                                  </div>
                                )
                              })()}
                              {plan.payoutStartDate && plan.payoutEndDate && (
                                <p className="text-[11px] text-[#64748b] mt-0.5">
                                  Start: <strong className="text-[#0b1e3f]">{fmtDate(plan.payoutStartDate)}</strong>
                                  {' · '}
                                  {plan.status === 'completed' ? 'Deactivated on' : 'Auto-Deactivates'}:{' '}
                                  <strong className={plan.status === 'completed' ? 'text-[#64748b]' : 'text-[#059669]'}>
                                    {fmtDate(plan.payoutEndDate)}
                                  </strong>
                                  {plan.upgradedTo ? ' · Preserved Historical Record' : ''}
                                </p>
                              )}
                            </div>
                            <Badge color={PAY_BADGE[plan.paymentStatus] || 'gray'}>
                              {plan.paymentStatus}
                            </Badge>
                          </div>

                          {plan.transactionId && (
                            <p className="text-[11px] text-[#64748b] font-mono">UTR / Ref: {plan.transactionId}</p>
                          )}

                          {pendingUpgrade && (
                            <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-[#92400e] font-semibold">
                              Upgrade to <strong>{pendingUpgrade.planName}</strong> ({pendingUpgrade.requestNumber}) is pending payment verification.
                            </div>
                          )}

                          {plan.paymentStatus === 'pending' && (
                            <div className="pt-1 border-t border-[#f1f5f9] space-y-2">
                              <button
                                type="button"
                                onClick={() => {
                                  if (utrEditPlanId === plan.id) {
                                    setUtrEditPlanId(null)
                                  } else {
                                    setUtrEditPlanId(plan.id)
                                    setUtrDraft(plan.transactionId || '')
                                  }
                                }}
                                className="text-[11px] font-bold text-[#1d4ed8] hover:underline cursor-pointer"
                              >
                                {utrEditPlanId === plan.id
                                  ? 'Hide Bank & UTR Details'
                                  : (plan.transactionId ? 'Update Payment UTR / View Bank Details' : 'Pay & Enter Transaction / UTR ID')}
                              </button>

                              {utrEditPlanId === plan.id && (() => {
                                const pendingIsGst = plan.taxType === 'gst'
                                  ? true
                                  : (plan.taxType === 'non_gst'
                                      ? false
                                      : (plan.gstApplied !== null && plan.gstApplied !== undefined ? Boolean(plan.gstApplied) : null))
                                const pendingRate = pendingIsGst
                                  ? (Number(plan.gstRatePercent || 0) > 0 ? Number(plan.gstRatePercent) : Number(gstSettings?.gstRatePercent || 18))
                                  : 0
                                const planEffectiveGst = pendingIsGst !== null
                                  ? {
                                      gstEnabled: pendingIsGst,
                                      gstEffectiveFrom: null,
                                      gstRatePercent: pendingRate,
                                      isGstApplicable: pendingIsGst && pendingRate > 0,
                                    }
                                  : gstSettings
                                const pendingGst = calculatePlanGst(Number(plan.upgradeDifferencePaise || plan.dealAmountPaise || 0) / 100, planEffectiveGst)
                                return (
                                <div className="space-y-3 pt-1">
                                  <CompanyBankCard
                                    amountLabel={pendingGst.totalPayableFormatted}
                                    planName={plan.planName}
                                    clientName={client?.fullName}
                                    gstBreakdown={pendingGst}
                                  />
                                  <form onSubmit={(e) => handleSavePendingUtr(e, plan.id)} className="flex gap-2">
                                    <input
                                      type="text"
                                      required
                                      value={utrDraft}
                                      onChange={e => setUtrDraft(e.target.value)}
                                      placeholder="Enter Transaction / UTR ID"
                                      className="flex-1 rounded-xl px-3 py-2 text-xs font-mono border border-[#cbd5e1]"
                                    />
                                    <button
                                      type="submit"
                                      disabled={utrSaving}
                                      className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#0b1e3f] hover:bg-[#1d4ed8] !text-white cursor-pointer disabled:opacity-50"
                                    >
                                      {utrSaving ? 'Saving…' : 'Save UTR'}
                                    </button>
                                  </form>
                                </div>
                                )
                              })()}
                            </div>
                          )}

                          {canUpgrade && (
                            <div className="pt-2 border-t border-[#f1f5f9] flex justify-end">
                              <button
                                type="button"
                                onClick={() => setUpgradePlanTarget(plan)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#eff6ff] text-[#1d4ed8] border border-[#bfdbfe] hover:bg-[#dbeafe] cursor-pointer transition-colors"
                              >
                                <ArrowUpCircle className="h-3.5 w-3.5" /> Upgrade Plan
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                    {utrMsg && (
                      <p className="text-xs font-semibold text-emerald-700">{utrMsg}</p>
                    )}
                  </div>
                )
              )}

              {/* Tab 4: Referrals */}
              {activeTab === 'referrals' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-2.5">
                    <div className="rounded-xl p-3 bg-amber-50/70 border border-amber-200">
                      <p className="text-[10px] font-bold uppercase text-[#92400e]">Total Earned</p>
                      <p className="text-sm sm:text-base font-black text-[#b45309] mt-0.5">{fmtINR(referralEarningPaise)}</p>
                    </div>
                    <div className="rounded-xl p-3 bg-emerald-50/70 border border-emerald-200">
                      <p className="text-[10px] font-bold uppercase text-[#065f46]">Credited</p>
                      <p className="text-sm sm:text-base font-black text-[#059669] mt-0.5">{referral.creditedCount ?? 0}</p>
                    </div>
                    <div className="rounded-xl p-3 bg-[#f8fafc] border border-[#e2e8f0]">
                      <p className="text-[10px] font-bold uppercase text-[#64748b]">Pending</p>
                      <p className="text-sm sm:text-base font-black text-[#0b1e3f] mt-0.5">{referral.pendingCount ?? 0}</p>
                    </div>
                  </div>

                  {referralsList.length === 0 ? (
                    <div className="text-center py-8 text-xs text-[#64748b] space-y-2">
                      <Users className="h-7 w-7 mx-auto text-[#94a3b8]" />
                      <p>No referrals yet. Share your referral link above to earn plan-wise referral rewards on each verified plan enrollment!</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#f1f5f9]">
                      {referralsList.map(item => (
                        <div key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 sm:gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <p className="text-xs font-extrabold text-[#0b1e3f]">
                                {item.referredClient?.fullName || 'Referred Client'}
                              </p>
                              {item.referredClient?.registrationId && (
                                <span className="font-mono text-[10px] text-[#64748b]">
                                  {item.referredClient.registrationId}
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-[#64748b] mt-0.5">
                              KYC: <strong className="capitalize">{(item.referredClient?.kycStatus || 'not_started').replace(/_/g, ' ')}</strong>
                              {item.planName ? ` · Plan: ${item.planName}` : ' · Plan pending'}
                            </p>
                          </div>
                          <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between gap-1">
                            <Badge color={item.status === 'credited' ? 'emerald' : item.status === 'cancelled' ? 'red' : 'amber'}>
                              {item.status === 'credited' ? `Credited ${fmtINR(item.rewardPaise)}` : item.status}
                            </Badge>
                            {item.creditedAt && (
                              <p className="text-[10px] text-[#94a3b8]">{fmtDateTime(item.creditedAt)}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

        </div>
      </div>

      {closurePopupOpen && todayClosureNotice && (
        <ClientMarketClosureModal
          notice={todayClosureNotice}
          clientName={client?.fullName || `${user?.first_name || ''} ${user?.last_name || ''}`.trim() || 'Valued Client'}
          onClose={() => setClosurePopupOpen(false)}
        />
      )}

      {addPlanOpen && (
        <ClientAddPlanModal
          client={client}
          existingPlans={plans}
          token={token}
          onClose={() => setAddPlanOpen(false)}
          onAdded={(resData) => {
            setAddPlanOpen(false)
            setActiveTab('plans')
            setAddPlanMsg(
              resData?.requestNumber
                ? `New plan request ${resData.requestNumber} (${resData.planName}) added under your ID (${client?.registrationId || 'same account'}). It will activate once payment is verified.`
                : 'New plan request added under your profile.'
            )
            loadProfile()
          }}
        />
      )}

      {upgradePlanTarget && (
        <ClientUpgradeModal
          currentPlan={upgradePlanTarget}
          clientName={client?.fullName}
          token={token}
          onClose={() => setUpgradePlanTarget(null)}
          onUpgraded={() => {
            setUpgradePlanTarget(null)
            loadProfile()
          }}
        />
      )}
    </div>
  )
}

function ClientMarketClosureModal({ notice, clientName = 'Valued Client', onClose }) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  if (!notice) return null

  const isHoliday = notice.reasonType === 'holiday'
  const rawHolidayName = notice.holidayNameEn || String(notice.reasonEn || '').replace(/^Market Holiday:\s*/i, '').trim() || 'Holiday'
  const rawHolidayHi = notice.holidayNameHi || String(notice.reasonHi || '').replace(/^बाज़ार अवकाश:\s*/i, '').trim() || rawHolidayName
  const displayName = String(clientName || 'Valued Client').trim() || 'Valued Client'

  // Guard against stale backend responses where "holi" mistakenly matched inside "holiday"
  const serverGreeting = notice.greeting
  const isStaleHoliMatch = serverGreeting
    && /holi/i.test(serverGreeting.prefixEn || '')
    && !/\bholi\b/i.test(rawHolidayName)
  const validGreeting = serverGreeting && !isStaleHoliMatch ? serverGreeting : null

  const isChristmas = /\b(christmas|x-?mas)\b/i.test(rawHolidayName) && !/\b(before|eve)\b/i.test(rawHolidayName)
  const isSaturday = /saturday/i.test(notice.reasonEn || notice.titleEn || '')
  const isSunday = /sunday/i.test(notice.reasonEn || notice.titleEn || '')
  const weekendDayEn = isSaturday ? 'Saturday' : (isSunday ? 'Sunday' : 'Weekend')
  const weekendDayHi = isSaturday ? 'शुभ शनिवार' : (isSunday ? 'शुभ रविवार' : 'शुभ सप्ताहांत')

  const greeting = isHoliday
    ? (validGreeting || {
        emoji: isChristmas ? '🎄' : '🎉',
        theme: isChristmas ? 'christmas' : 'festive',
        prefixEn: isChristmas
          ? 'Merry Christmas'
          : (/^(happy|merry|warm|blessed|eid)\b/i.test(rawHolidayName) ? rawHolidayName : `Happy ${rawHolidayName}`),
        prefixHi: isChristmas
          ? 'क्रिसमस की हार्दिक शुभकामनाएँ'
          : (rawHolidayHi.includes('शुभकामना') || rawHolidayHi.includes('मुबारक') ? rawHolidayHi : `${rawHolidayHi} की हार्दिक शुभकामनाएँ`),
      })
    : {
        emoji: '📅',
        theme: 'weekend',
        prefixEn: `Happy ${weekendDayEn}`,
        prefixHi: weekendDayHi,
      }
  const isChristmasTheme = greeting.theme === 'christmas'

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-market-closure-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-[calc(100vw-1.5rem)] sm:max-w-sm rounded-2xl bg-white border-2 border-[#d4af37] shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className={`h-1.5 ${
          isChristmasTheme
            ? 'bg-gradient-to-r from-[#065f46] via-[#f3d476] to-[#b91c1c]'
            : 'bg-gradient-to-r from-[#0b1e3f] via-[#d4af37] to-[#b45309]'
        }`} />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close market closure popup"
          className="absolute top-2.5 right-2.5 z-10 h-7 w-7 rounded-full flex items-center justify-center text-white/90 hover:text-white bg-black/25 hover:bg-black/40 transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Compact Personalized Holiday / Weekend Wish */}
        <div className={`px-4 py-4 sm:px-5 sm:py-5 text-center text-white ${
          isChristmasTheme
            ? 'bg-gradient-to-br from-[#064e3b] via-[#0f5132] to-[#7f1d1d]'
            : greeting.theme === 'patriotic'
              ? 'bg-gradient-to-br from-[#0b1e3f] via-[#1e3a8a] to-[#065f46]'
              : 'bg-gradient-to-br from-[#0b1e3f] via-[#1e3a5f] to-[#92400e]'
        }`}>
          <div className="text-3xl sm:text-4xl leading-none mb-1.5 select-none" aria-hidden="true">
            {greeting.emoji}
          </div>
          <h2
            id="client-market-closure-title"
            className="text-base sm:text-lg font-black text-white leading-snug break-words"
          >
            {greeting.prefixEn}, <span className="text-[#fde68a]">{displayName}!</span>
          </h2>
          <p className="text-xs font-bold text-amber-100 mt-1 break-words">
            {displayName} जी, {greeting.prefixHi}!
          </p>
        </div>

        {/* Short 2-3 Line Market Closure Note */}
        <div className="p-4 space-y-3 text-center">
          <div className="rounded-xl bg-rose-50/90 border border-rose-200 px-3.5 py-2.5 space-y-1">
            <p className="text-xs font-extrabold text-rose-900 leading-relaxed">
              आज ({notice.formattedDate || 'Today'}) मार्केट बंद होने के कारण वॉलेट में पैसा नहीं आएगा।
            </p>
            <p className="text-[11px] text-[#475569] leading-snug">
              Market closed today ({isHoliday ? rawHolidayName : `${weekendDayEn} Off`}) · No daily payout credited today.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl text-xs font-extrabold bg-[#0b1e3f] hover:bg-[#1d4ed8] !text-white transition-colors cursor-pointer"
          >
            <span className="!text-white">ठीक है / OK</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function ClientAddPlanModal({ client, existingPlans = [], token, onClose, onAdded }) {
  const { gstSettings, setGstSettings } = useTrading()
  const [modalGst, setModalGst]     = useState(() => resolveEffectiveGstConfig(gstSettings))
  const [plans, setPlans]           = useState([])
  const [loading, setLoading]       = useState(true)
  const [selectedSlug, setSelectedSlug] = useState('')
  const [txId, setTxId]             = useState('')
  const [notes, setNotes]           = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr]               = useState('')

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  useEffect(() => {
    let active = true
    setLoading(true)
    api.plans.list()
      .then(res => {
        if (!active) return
        if (res?.data?.gstSettings) {
          setGstSettings(res.data.gstSettings)
          setModalGst(resolveEffectiveGstConfig(res.data.gstSettings))
        }
        const raw = res?.data?.plans || []
        const formatted = raw
          .map(p => ({
            slug: p.slug,
            name: p.name,
            dealPaise: Math.round(Number(p.dealAmountINR || 0) * 100),
            dailyPaise: Math.round(Number(p.associatedValueINR || p.dailyReturn || 0) * 100),
          }))
          .sort((a, b) => a.dealPaise - b.dealPaise)
        setPlans(formatted)
        if (formatted.length > 0) setSelectedSlug(formatted[0].slug)
      })
      .catch(() => setErr('Unable to load available plans.'))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const ownedCountBySlug = existingPlans.reduce((acc, p) => {
    if (p.status !== 'cancelled' && p.planSlug) {
      acc[p.planSlug] = (acc[p.planSlug] || 0) + 1
    }
    return acc
  }, {})

  const selectedPlan = plans.find(p => p.slug === selectedSlug) || null
  const planGst = calculatePlanGst((selectedPlan?.dealPaise || 0) / 100, modalGst)
  const primaryBank = (client?.bankAccounts || []).find(b => b.isPrimary) || client?.bankAccounts?.[0] || null
  const addressLabel = [client?.city, client?.state, client?.postalCode].filter(Boolean).join(', ')

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!selectedSlug) { setErr('Please select a plan to add.'); return }
    setSubmitting(true)
    setErr('')
    try {
      const res = await api.clientPortal.addPlan({
        planSlug: selectedSlug,
        transactionId: txId.trim() || undefined,
        notes: notes.trim() || undefined,
      }, token)
      onAdded(res?.data || {})
    } catch (e2) {
      setErr(e2.message || 'Could not add plan request.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-add-plan-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-lg rounded-3xl bg-white border border-[#e2e8f0] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2e8f0] bg-white shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 id="client-add-plan-title" className="text-base font-black text-[#0b1e3f] flex items-center gap-2">
                <Plus className="h-4 w-4 text-[#1d4ed8]" /> Add New Plan
              </h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                modalGst.isGstApplicable
                  ? 'bg-emerald-50 text-[#065f46] border-emerald-200'
                  : 'bg-slate-50 text-[#475569] border-[#cbd5e1]'
              }`}>
                {modalGst.isGstApplicable ? `GST ${modalGst.gstRatePercent}% Active` : 'Non-GST (0%)'}
              </span>
            </div>
            <p className="text-xs text-[#64748b]">
              {client?.fullName || 'Client'}
              {client?.registrationId ? ` · ${client.registrationId}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add plan modal"
            className="h-8 w-8 rounded-full flex items-center justify-center text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {/* Prefilled read-only client details summary */}
          <div className="rounded-xl p-3.5 bg-[#f8fafc] border border-[#e2e8f0] text-xs space-y-1.5">
            <p className="text-[11px] font-black uppercase tracking-wider text-[#0b1e3f] flex items-center gap-1.5 pb-1 border-b border-[#e2e8f0]">
              <User className="h-3.5 w-3.5 text-[#1d4ed8]" /> Saved Client Details (No Re-entry Needed)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
              <div><span className="text-[#64748b]">Name:</span> <strong className="text-[#0b1e3f]">{client?.fullName || '—'}</strong></div>
              <div><span className="text-[#64748b]">Client ID:</span> <strong className="font-mono text-[#0b1e3f]">{client?.registrationId || '—'}</strong></div>
              <div><span className="text-[#64748b]">Mobile:</span> <strong className="text-[#0b1e3f]">{client?.mobile || '—'}</strong></div>
              <div className="truncate"><span className="text-[#64748b]">Email:</span> <strong className="text-[#0b1e3f]">{client?.email || '—'}</strong></div>
              {client?.panNumber && (
                <div><span className="text-[#64748b]">PAN:</span> <strong className="font-mono text-[#0b1e3f]">{client.panNumber}</strong></div>
              )}
              {primaryBank && (
                <div className="truncate">
                  <span className="text-[#64748b]">Bank:</span>{' '}
                  <strong className="text-[#0b1e3f]">{primaryBank.bankName}</strong>
                </div>
              )}
              {client?.nomineeName && (
                <div className="truncate">
                  <span className="text-[#64748b]">Nominee:</span>{' '}
                  <strong className="text-[#0b1e3f]">{client.nomineeName}{client.nomineeRelation ? ` (${client.nomineeRelation})` : ''}</strong>
                </div>
              )}
              {addressLabel && (
                <div className="truncate">
                  <span className="text-[#64748b]">Location:</span>{' '}
                  <strong className="text-[#0b1e3f]">{addressLabel}</strong>
                </div>
              )}
            </div>
            <p className="text-[11px] text-[#475569] pt-1.5 border-t border-[#e2e8f0]">
              You can select <strong>any plan — including a plan you already have</strong>. Each added plan is tracked separately with its own Request ID and daily payout schedule.
            </p>
          </div>

          {loading ? (
            <p className="text-xs text-[#64748b] text-center py-4">Loading available plans…</p>
          ) : plans.length === 0 ? (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3 font-semibold">
              No active plans are available right now.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-[#0b1e3f] uppercase mb-1.5">Select Plan</label>
                <select
                  value={selectedSlug}
                  onChange={e => setSelectedSlug(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white border border-[#cbd5e1]"
                >
                  {plans.map(p => {
                    const count = ownedCountBySlug[p.slug] || 0
                    return (
                      <option key={p.slug} value={p.slug}>
                        {p.name} — Deal: {fmtINR(p.dealPaise)} · Daily: {fmtINR(p.dailyPaise)}/day{count > 0 ? ` (Already have ${count})` : ''}
                      </option>
                    )
                  })}
                </select>
                {selectedPlan && (ownedCountBySlug[selectedPlan.slug] || 0) > 0 && (
                  <p className="text-[11px] text-[#1d4ed8] font-semibold mt-1">
                    You already have {ownedCountBySlug[selectedPlan.slug]} {selectedPlan.name} plan{ownedCountBySlug[selectedPlan.slug] > 1 ? 's' : ''}. This will be added as a separate new plan under your same ID.
                  </p>
                )}
              </div>

              {selectedPlan && (
                <div className="rounded-xl p-3.5 bg-blue-50 border border-blue-200 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Daily Payout (Mon–Fri)</span>
                    <span className="font-extrabold text-[#059669]">{fmtINR(selectedPlan.dailyPaise)} / day</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569] font-medium">Plan Amount (Base)</span>
                    <span className="font-bold text-[#0b1e3f]">{planGst.baseFormatted}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92400e] font-semibold">
                      {planGst.isGstApplicable
                        ? `+ GST (${planGst.gstRatePercent}%)`
                        : (planGst.gstEnabled && planGst.gstEffectiveDateLabel
                            ? `+ GST (0% · from ${planGst.gstEffectiveDateLabel})`
                            : '+ GST (0%)')}
                    </span>
                    <span className="font-extrabold text-[#b45309]">{planGst.gstFormatted}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-blue-200">
                    <span className="text-[#1d4ed8] font-bold">
                      {planGst.isGstApplicable ? `Total Payable (Incl. ${planGst.gstRatePercent}% GST)` : 'Total Payable'}
                    </span>
                    <span className="font-black text-[#059669]">{planGst.totalPayableFormatted}</span>
                  </div>
                </div>
              )}

              <CompanyBankCard
                amountLabel={planGst.totalPayableFormatted}
                planName={selectedPlan?.name || ''}
                clientName={client?.fullName}
                gstBreakdown={planGst}
              />

              <div>
                <label className="block text-xs font-bold text-[#0b1e3f] uppercase mb-1">Transaction / UTR ID (Optional)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={txId}
                  onChange={e => setTxId(e.target.value)}
                  placeholder="Enter UTR ID now, or submit and update it later"
                  className="w-full rounded-xl px-3.5 py-2.5 text-xs font-mono border border-[#cbd5e1]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0b1e3f] uppercase mb-1">Note (Optional)</label>
                <input
                  type="text"
                  maxLength={1000}
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full rounded-xl px-3.5 py-2 text-xs border border-[#cbd5e1]"
                />
              </div>

              {err && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">{err}</div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white border border-[#cbd5e1] text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Adding…' : 'Add Plan Request'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}

function ClientUpgradeModal({ currentPlan, clientName, token, onClose, onUpgraded }) {
  const { gstSettings, setGstSettings } = useTrading()
  const [modalGst, setModalGst]     = useState(() => resolveEffectiveGstConfig(gstSettings))
  const [plans, setPlans]           = useState([])
  const [loading, setLoading]       = useState(true)
  const [targetSlug, setTargetSlug] = useState('')
  const [txId, setTxId]             = useState('')
  const [notes, setNotes]           = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [err, setErr]               = useState('')

  const currentDealPaise = Number(currentPlan?.dealAmountPaise || 0)

  useEffect(() => {
    let active = true
    setLoading(true)
    api.plans.list()
      .then(res => {
        if (!active) return
        if (res?.data?.gstSettings) {
          setGstSettings(res.data.gstSettings)
          setModalGst(resolveEffectiveGstConfig(res.data.gstSettings))
        }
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
        if (higher.length > 0) setTargetSlug(higher[0].slug)
      })
      .catch(() => setErr('Unable to load available plans.'))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [currentDealPaise])

  const selectedTarget = plans.find(p => p.slug === targetSlug) || null
  const diffPaise = selectedTarget ? Math.max(0, selectedTarget.dealPaise - currentDealPaise) : 0
  const upgradeGst = calculatePlanGst(diffPaise / 100, modalGst)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!targetSlug) { setErr('Please choose a plan to upgrade.'); return }
    setSubmitting(true)
    setErr('')
    try {
      await api.clientPortal.upgradePlan(currentPlan.id, {
        targetPlanSlug: targetSlug,
        transactionId: txId.trim() || undefined,
        notes: notes.trim() || undefined,
      }, token)
      onUpgraded()
    } catch (e2) {
      setErr(e2.message || 'Could not submit upgrade request.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm" onClick={onClose}>
      <div className="relative w-full max-w-lg rounded-3xl bg-white border border-[#e2e8f0] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#e2e8f0] bg-white shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-black text-[#0b1e3f] flex items-center gap-2">
                <ArrowUpCircle className="h-4 w-4 text-[#1d4ed8]" /> Upgrade Plan
              </h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                modalGst.isGstApplicable
                  ? 'bg-emerald-50 text-[#065f46] border-emerald-200'
                  : 'bg-slate-50 text-[#475569] border-[#cbd5e1]'
              }`}>
                {modalGst.isGstApplicable ? `GST ${modalGst.gstRatePercent}% Active` : 'Non-GST (0%)'}
              </span>
            </div>
            <p className="text-xs text-[#64748b]">Current: {currentPlan.planName} ({currentPlan.requestNumber})</p>
          </div>
          <button type="button" onClick={onClose} className="h-8 w-8 rounded-full flex items-center justify-center text-[#64748b] hover:bg-[#f1f5f9] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="rounded-xl p-3.5 bg-[#f8fafc] border border-[#e2e8f0] text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-[#64748b]">Current Plan</span>
              <span className="font-bold text-[#0b1e3f]">{currentPlan.planName} ({fmtINR(currentDealPaise)})</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64748b]">Current Daily Payout</span>
              <span className="font-bold text-[#059669]">{fmtINR(currentPlan.dailyAmountPaise)} / day</span>
            </div>
            <p className="text-[11px] text-[#475569] pt-1.5 border-t border-[#e2e8f0]">
              Your existing {currentPlan.planName} record and all past payouts will remain unchanged for complete tracking. You can upgrade again to a higher plan anytime, but downgrading to a lower plan is not permitted.
            </p>
          </div>

          {loading ? (
            <p className="text-xs text-[#64748b] text-center py-4">Loading upgrade options…</p>
          ) : plans.length === 0 ? (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3 font-semibold">
              You are already on the highest available plan.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-bold text-[#0b1e3f] uppercase mb-1.5">Select New Plan</label>
                <select
                  value={targetSlug}
                  onChange={e => setTargetSlug(e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-xs font-bold bg-white border border-[#cbd5e1]"
                >
                  {plans.map(p => (
                    <option key={p.slug} value={p.slug}>
                      {p.name} — Deal: {fmtINR(p.dealPaise)} · Daily: {fmtINR(p.dailyPaise)}/day
                    </option>
                  ))}
                </select>
              </div>

              {selectedTarget && (
                <div className="rounded-xl p-3.5 bg-blue-50 border border-blue-200 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#475569]">New Daily Payout (Mon–Fri)</span>
                    <span className="font-extrabold text-[#059669]">{fmtINR(selectedTarget.dailyPaise)} / day</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569] font-medium">Upgrade Balance (Base)</span>
                    <span className="font-bold text-[#0b1e3f]">{upgradeGst.baseFormatted}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#92400e] font-semibold">
                      {upgradeGst.isGstApplicable
                        ? `+ GST (${upgradeGst.gstRatePercent}%)`
                        : (upgradeGst.gstEnabled && upgradeGst.gstEffectiveDateLabel
                            ? `+ GST (0% · from ${upgradeGst.gstEffectiveDateLabel})`
                            : '+ GST (0%)')}
                    </span>
                    <span className="font-extrabold text-[#b45309]">{upgradeGst.gstFormatted}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-blue-200">
                    <span className="text-[#1d4ed8] font-bold">
                      {upgradeGst.isGstApplicable ? `Total Payable (Incl. ${upgradeGst.gstRatePercent}% GST)` : 'Total Payable'}
                    </span>
                    <span className="font-black text-[#059669]">{upgradeGst.totalPayableFormatted}</span>
                  </div>
                </div>
              )}

              <CompanyBankCard
                amountLabel={upgradeGst.totalPayableFormatted}
                planName={`${selectedTarget?.name || ''} (Upgrade from ${currentPlan.planName})`}
                clientName={clientName}
                gstBreakdown={upgradeGst}
              />

              <div>
                <label className="block text-xs font-bold text-[#0b1e3f] uppercase mb-1">Transaction / UTR ID</label>
                <input
                  type="text"
                  maxLength={200}
                  value={txId}
                  onChange={e => setTxId(e.target.value)}
                  placeholder="Enter Transaction / UTR ID after payment"
                  className="w-full rounded-xl px-3.5 py-2.5 text-xs font-mono border border-[#cbd5e1]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#0b1e3f] uppercase mb-1">Note (Optional)</label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="Optional remark"
                  className="w-full rounded-xl px-3.5 py-2 text-xs border border-[#cbd5e1]"
                />
              </div>

              {err && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-semibold">{err}</div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-white border border-[#cbd5e1] text-[#475569] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl text-xs font-bold bg-[#1d4ed8] hover:bg-[#1e40af] !text-white cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Submitting…' : 'Submit Upgrade Request'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  )
}

function MetricCard({ icon: Icon, label, value, sub, accent = 'text-[#0b1e3f]', className = '' }) {
  return (
    <div className={`min-w-0 bg-white rounded-2xl border border-[#e2e8f0] p-3.5 sm:p-4 shadow-xs ${className}`}>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#64748b] truncate">
          {label}
        </span>
        <Icon className="h-4 w-4 text-[#94a3b8] shrink-0" />
      </div>
      <p className={`text-base sm:text-xl font-black tracking-tight truncate ${accent}`}>{value}</p>
      {sub && <p className="text-[10px] sm:text-[11px] text-[#64748b] mt-0.5 truncate">{sub}</p>}
    </div>
  )
}

function ProfileRow({ label, value }) {
  return (
    <div className="flex flex-wrap sm:flex-nowrap justify-between gap-x-3 gap-y-0.5 py-1.5 border-b border-[#f8fafc] last:border-b-0">
      <span className="text-[#64748b] shrink-0">{label}</span>
      <span className="text-right text-[#0b1e3f] font-semibold break-words min-w-0">{value || '—'}</span>
    </div>
  )
}

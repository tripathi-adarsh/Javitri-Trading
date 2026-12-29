import React, { useEffect, useRef, useState } from 'react'
import {
  Search, RefreshCw, Eye, EyeOff, X, CreditCard, Building2, User, UserCheck,
  Upload, FileImage, Loader2, AlertCircle, ChevronRight, ChevronDown, CheckCircle2,
  Wallet, KeyRound, Copy, Check, Mail, Send, TrendingUp, MoreVertical, Gift, Users
} from 'lucide-react'
import Button from '../../components/ui/Button.jsx'
import Badge from '../../components/ui/Badge.jsx'
import { api } from '../../utils/api.js'
import { useTrading } from '../../context/TradingContext.jsx'

const BASE_URL = import.meta.env.VITE_API_URL || '/api/v1'

const KYC_COLOR    = { not_started: 'gray', submitted: 'amber', in_review: 'blue', verified: 'emerald', rejected: 'red' }
const CLIENT_COLOR = { pending_kyc: 'amber', kyc_submitted: 'blue', active: 'emerald', rejected: 'red', inactive: 'gray' }

function fmtINR(paise) {
  return `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
}

function fmtDateTime(dt) {
  if (!dt) return '—'
  return new Date(dt).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  })
}

function CopyButton({ value, title = 'Copy' }) {
  const [copied, setCopied] = useState(false)
  if (!value) return null

  const handleCopy = (e) => {
    e.stopPropagation()
    navigator.clipboard?.writeText(String(value)).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? 'Copied!' : title}
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#f1f5f9] hover:bg-emerald-50 text-[#475569] hover:text-[#059669] border border-[#e2e8f0] text-[10px] font-bold transition-colors cursor-pointer"
    >
      {copied ? <><Check className="h-3 w-3 text-[#059669]" /> Copied</> : <><Copy className="h-3 w-3" /> Copy</>}
    </button>
  )
}

function SendWelcomeEmailModal({ client, token, senderEmail, onClose, onSent }) {
  const initialEmail = client?.loginEmail || client?.email || ''
  const [clientName, setClientName] = useState(client?.fullName || client?.full_name || '')
  const [recipientEmail, setRecipientEmail] = useState(initialEmail)
  const [paymentAmountINR, setPaymentAmountINR] = useState(
    client?.latestPaymentAmountINR ? String(client.latestPaymentAmountINR) : ''
  )
  const [password, setPassword] = useState(client?.portalPassword || '')
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState({ type: '', msg: '' })

  if (!client) return null

  const formattedAmt = Number(paymentAmountINR) > 0
    ? `₹${Number(paymentAmountINR).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : null

  const previewText = [
    `Dear ${clientName.trim() || 'Valued Client'},`,
    '',
    'Greetings from Javitri Trading Service Pvt. Ltd.!',
    '',
    formattedAmt
      ? `We are pleased to inform you that your KYC verification has been successfully approved, and your payment of ${formattedAmt} has also been successfully received.`
      : 'We are pleased to inform you that your KYC verification has been successfully approved, and your payment has also been successfully received.',
    '',
    'Your account has been processed successfully. Please find your website login credentials below:',
    '',
    'Your Login Details:',
    `Login Email: ${recipientEmail.trim() || initialEmail}`,
    `Password: ${password.trim() || '(Will be auto-generated & saved upon sending)'}`,
    '',
    'How to Access Your Account & Request Daily Payouts:',
    '1. Visit our official website: https://www.javitritrading.com',
    '2. Click on the Login button.',
    '3. Enter your registered email ID and password.',
    '4. Access your dashboard to view your account details.',
    '5. From your dashboard, you can submit a request for your available daily payout.',
    '',
    'Once your payout request is submitted, the payment will be processed and credited to your registered bank account within 24 hours, subject to verification and processing.',
    '',
    'We request you to keep your login credentials confidential and avoid sharing them with anyone.',
    '',
    'Thank you for choosing Javitri Trading Service Pvt. Ltd. We truly appreciate your trust and confidence in our services.',
    '',
    'For any assistance, please feel free to contact our support team.',
    '',
    'Warm Regards,',
    'Customer Support Team',
    'JAVITRI TRADING SERVICE PRIVATE LIMITED',
    'Website: www.javitritrading.com',
    'Email: info@javitritrading.com',
    'Contact: +91 90224 87800',
  ].join('\n')

  const handleSend = async (e) => {
    e.preventDefault()
    if (!recipientEmail.trim()) {
      setFeedback({ type: 'error', msg: 'Recipient email address is required.' })
      return
    }
    if (password.trim() && password.trim().length < 8) {
      setFeedback({ type: 'error', msg: 'Password must be at least 8 characters (or leave blank to auto-generate).' })
      return
    }
    setSending(true)
    setFeedback({ type: '', msg: '' })
    try {
      const res = await api.admin.clients.sendWelcomeEmail(
        client.id,
        {
          clientName: clientName.trim() || undefined,
          recipientEmail: recipientEmail.trim(),
          paymentAmountINR: paymentAmountINR !== '' && Number(paymentAmountINR) > 0 ? Number(paymentAmountINR) : undefined,
          password: password.trim() || undefined,
        },
        token
      )
      if (res.data?.portalPassword) {
        setPassword(res.data.portalPassword)
      }
      setFeedback({ type: 'success', msg: res.message || `Email sent to ${recipientEmail.trim()}.` })
      onSent?.()
    } catch (err) {
      setFeedback({ type: 'error', msg: err.message || 'Failed to send welcome email.' })
    } finally {
      setSending(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white border border-[#e2e8f0] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 bg-[#0b1e3f] text-white">
          <div>
            <h3 className="text-base font-extrabold flex items-center gap-2">
              <Mail className="h-4 w-4 text-emerald-400" />
              Send KYC Approval &amp; Login Credentials Email
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              Sending from <span className="font-mono font-semibold text-white">{senderEmail || 'info@javitritrading.com'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSend} className="p-6 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1">Client Name (Greeting)</label>
              <input
                type="text"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                placeholder="e.g. Mr. Jugraj Singh"
                className="w-full rounded-xl px-3.5 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1">Recipient &amp; Login Email *</label>
              <input
                type="email"
                required
                value={recipientEmail}
                onChange={e => setRecipientEmail(e.target.value)}
                placeholder="client@example.com"
                className="w-full rounded-xl px-3.5 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1">Payment Received (₹)</label>
              <input
                type="number"
                min="0"
                step="1"
                value={paymentAmountINR}
                onChange={e => setPaymentAmountINR(e.target.value)}
                placeholder="e.g. 10000"
                className="w-full rounded-xl px-3.5 py-2 text-xs bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#475569] mb-1">Portal Password</label>
              <input
                type="text"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Leave blank to auto-generate"
                className="w-full rounded-xl px-3.5 py-2 text-xs font-mono bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-[#64748b] mb-1.5">
              Email Message Preview
            </label>
            <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#1e293b] bg-[#f8fafc] border border-[#e2e8f0] rounded-xl p-4 max-h-60 overflow-y-auto">
              {previewText}
            </pre>
          </div>

          {feedback.msg && (
            <div className={`p-3 rounded-xl text-xs font-semibold border flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-[#059669]'
                : 'bg-red-50 border-red-200 text-red-700'
            }`}>
              {feedback.type === 'success'
                ? <CheckCircle2 className="h-4 w-4 shrink-0" />
                : <AlertCircle className="h-4 w-4 shrink-0" />}
              <span>{feedback.msg}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#f1f5f9]">
            <Button type="button" variant="secondary" size="md" onClick={onClose}>
              Close
            </Button>
            {feedback.type !== 'success' && (
              <Button type="submit" size="md" loading={sending}>
                <Send className="h-4 w-4" /> Send Email
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  )
}

function PasswordCell({ email, password }) {
  const [visible, setVisible] = useState(false)
  const [copied, setCopied]   = useState(false)

  const handleCopy = (e) => {
    e.stopPropagation()
    if (!password) return
    navigator.clipboard?.writeText(password).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  if (!password) {
    return (
      <span className="text-[11px] font-medium text-[#94a3b8] italic">
        Not stored (open profile to set)
      </span>
    )
  }

  return (
    <div className="space-y-0.5" onClick={e => e.stopPropagation()}>
      <div className="flex items-center gap-1.5">
        <span className="font-mono text-xs font-bold text-[#0f172a] bg-[#f8fafc] px-2 py-0.5 rounded border border-[#e2e8f0]">
          {visible ? password : '••••••••••'}
        </span>
        <button
          type="button"
          onClick={() => setVisible(v => !v)}
          title={visible ? 'Hide password' : 'Show password'}
          className="p-1 rounded hover:bg-[#f1f5f9] text-[#475569] cursor-pointer"
        >
          {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
        <button
          type="button"
          onClick={handleCopy}
          title="Copy password"
          className="p-1 rounded hover:bg-[#f1f5f9] text-[#059669] cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        </button>
      </div>
      {email && <p className="text-[10px] text-[#64748b] truncate max-w-[160px]">{email}</p>}
    </div>
  )
}

/* ── Full-screen image lightbox ─────────────────────────────────────────── */
function ImageLightbox({ src, label, onClose }) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/85 backdrop-blur-sm"
      onClick={onClose}>
      <div className="relative max-w-3xl w-full" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-bold text-white">{label}</p>
          <button onClick={onClose}
            className="text-xs px-3.5 py-1.5 rounded-lg font-bold bg-white/10 hover:bg-white/20 text-white border border-white/20 cursor-pointer">
            Close ✕
          </button>
        </div>
        <img src={src} alt={label}
          className="w-full rounded-2xl object-contain shadow-2xl"
          style={{ maxHeight: '75vh', background: '#0f172a', border: '1px solid rgba(255,255,255,0.1)' }}
          onError={e => {
            e.target.style.display = 'none'
            e.target.nextSibling.style.display = 'flex'
          }}
        />
        <div className="hidden items-center justify-center py-16 rounded-2xl bg-white border border-red-200">
          <p className="text-sm font-semibold text-red-600">Cannot preview — file may be a PDF or corrupted.</p>
        </div>
      </div>
    </div>
  )
}

/* ── Single document view button ────────────────────────────────────────── */
function DocButton({ clientId, docType, label, token }) {
  const [lightbox, setLightbox] = useState(false)
  const imgUrl = `${BASE_URL}/clients/${clientId}/kyc-documents/${docType}?token=${encodeURIComponent(token || '')}`

  return (
    <>
      <button onClick={() => setLightbox(true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors cursor-pointer">
        <Eye className="h-3.5 w-3.5" /> {label}
      </button>
      {lightbox && <ImageLightbox src={imgUrl} label={label} onClose={() => setLightbox(false)} />}
    </>
  )
}

/* ── Admin document upload widget ───────────────────────────────────────── */
function AdminDocUpload({ clientId, token, onUploaded }) {
  const aadhaarRef      = useRef()
  const aadhaarBackRef  = useRef()
  const panRef          = useRef()
  const passRef         = useRef()
  const [files, setFiles]       = useState({ aadhaar: null, aadhaarBack: null, pan: null, passbook: null })
  const [uploading, setUploading] = useState(false)
  const [error, setError]        = useState('')
  const [done, setDone]          = useState(false)

  const hasAny = !!(files.aadhaar || files.aadhaarBack || files.pan || files.passbook)

  const pick = (key, file) => {
    if (!file) return
    setFiles(prev => ({ ...prev, [key]: file }))
    setError('')
  }

  const handleUpload = async () => {
    if (!hasAny) return
    setUploading(true)
    setError('')
    try {
      const fd = new FormData()
      if (files.aadhaar)      fd.append('aadhaarImage',      files.aadhaar,      files.aadhaar.name)
      if (files.aadhaarBack)  fd.append('aadhaarBackImage',  files.aadhaarBack,  files.aadhaarBack.name)
      if (files.pan)          fd.append('panImage',          files.pan,          files.pan.name)
      if (files.passbook)     fd.append('passbookImage',     files.passbook,     files.passbook.name)

      const res = await fetch(`${BASE_URL}/clients/${clientId}/kyc-documents`, {
        method: 'POST',
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.message || `Upload failed (${res.status})`)
      setDone(true)
      setFiles({ aadhaar: null, aadhaarBack: null, pan: null, passbook: null })
      onUploaded()
    } catch (err) {
      setError(err.message || 'Upload failed. Please try again.')
    } finally {
      setUploading(false)
    }
  }

  if (done) return (
    <div className="flex items-center gap-2 py-3 px-4 rounded-xl bg-emerald-50 border border-emerald-200">
      <CheckCircle2 className="h-4 w-4 text-[#059669]" />
      <span className="text-xs font-bold text-[#059669]">Documents uploaded successfully</span>
      <button onClick={() => setDone(false)} className="text-xs font-semibold underline text-[#64748b] ml-auto cursor-pointer">Upload more</button>
    </div>
  )

  return (
    <div className="space-y-3 bg-[#f8fafc] p-4 rounded-xl border border-[#e2e8f0]">
      {[
        { key: 'aadhaar',      label: 'Aadhaar Card (Front)', ref: aadhaarRef },
        { key: 'aadhaarBack',  label: 'Aadhaar Card (Back)',  ref: aadhaarBackRef },
        { key: 'pan',          label: 'PAN Card',              ref: panRef },
        { key: 'passbook',     label: 'Bank Passbook / Cheque', ref: passRef },
      ].map(({ key, label, ref }) => (
        <div key={key} className="flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-[#475569]">{label}</span>
          <div className="flex items-center gap-2">
            {files[key] ? (
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200">
                <FileImage className="h-3 w-3 text-[#059669]" />
                <span className="text-xs max-w-[120px] truncate font-semibold text-[#059669]">{files[key].name}</span>
                <button onClick={() => setFiles(p => ({ ...p, [key]: null }))}
                  className="ml-1 text-red-600 hover:text-red-700 font-bold cursor-pointer">✕</button>
              </div>
            ) : (
              <button onClick={() => ref.current?.click()}
                className="flex items-center gap-1 px-3 py-1 rounded-lg text-xs font-semibold bg-white border border-[#cbd5e1] text-[#334155] hover:bg-[#f1f5f9] cursor-pointer transition-colors">
                <Upload className="h-3 w-3" /> Select File
              </button>
            )}
            <input ref={ref} type="file" className="hidden"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={e => { pick(key, e.target.files?.[0]); e.target.value = '' }}
            />
          </div>
        </div>
      ))}

      {error && (
        <div className="flex gap-2 p-3 rounded-lg bg-red-50 border border-red-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
          <p className="text-xs text-red-700 font-semibold">{error}</p>
        </div>
      )}

      <button onClick={handleUpload} disabled={uploading || !hasAny}
        className="w-full py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50 transition-all bg-[#2563eb] hover:bg-[#1d4ed8] text-white cursor-pointer shadow-xs">
        {uploading ? <><Loader2 className="h-4 w-4 animate-spin" /> Uploading…</> : <><Upload className="h-4 w-4" /> Upload Selected Documents</>}
      </button>
    </div>
  )
}

/* ── Detail Drawer ─────────────────────────────────────────────────────── */
function ClientDrawer({ client, onClose, token, onKycUpdate, userRole, onOpenSendEmail }) {
  const [detail,   setDetail]   = useState(null)
  const [loading,  setLoading]  = useState(true)
  const [updating, setUpdating] = useState(false)
  const [kycNote,  setKycNote]  = useState('')
  const [showUpload, setShowUpload] = useState(false)

  const [employees,   setEmployees]  = useState([])
  const [assignEmpId, setAssignEmpId] = useState('')
  const [assigning,   setAssigning]  = useState(false)
  const [assignMsg,   setAssignMsg]  = useState('')
  const [showPwd,     setShowPwd]    = useState(true)
  const [customPwd,   setCustomPwd]  = useState('')
  const [resettingPwd, setResettingPwd] = useState(false)
  const [pwdMsg,      setPwdMsg]     = useState('')

  const isAdmin = ['admin', 'super_admin'].includes(userRole)

  const handleResetPassword = async (useCustom = false) => {
    if (useCustom && customPwd.trim().length < 8) {
      alert('Custom password must be at least 8 characters.')
      return
    }
    setResettingPwd(true)
    setPwdMsg('')
    try {
      const res = await api.admin.clients.resetPassword(
        client.id,
        useCustom ? { newPassword: customPwd.trim() } : {},
        token
      )
      setCustomPwd('')
      setPwdMsg(`Password updated: ${res.data?.portalPassword || ''}`)
      loadDetail()
      onKycUpdate()
    } catch (e) {
      alert(e.message || 'Could not reset client password')
    } finally {
      setResettingPwd(false)
    }
  }

  const loadDetail = () => {
    setLoading(true)
    api.admin.clients.get(client.id, token)
      .then(r => {
        const c = r.data.client
        setDetail(c)
        setAssignEmpId(c?.originating_employee_id || '')
      })
      .catch(() => setDetail(null))
      .finally(() => setLoading(false))
  }

  useEffect(() => { if (client) loadDetail() }, [client])

  useEffect(() => {
    if (!isAdmin) return
    api.admin.employees.list(token, 'pageSize=100&status=active')
      .then(r => setEmployees(r.data?.employees || []))
      .catch(() => {})
  }, [token, isAdmin])

  const updateKyc = async (status) => {
    if (status === 'rejected' && !kycNote.trim()) { alert('Please enter a rejection reason.'); return }
    setUpdating(true)
    try {
      await api.admin.clients.updateKyc(client.id, { status, rejectionReason: kycNote }, token)
      onKycUpdate()
      onClose()
    } catch (e) { alert(e.message || 'Update failed') }
    finally { setUpdating(false) }
  }

  const assignToEmployee = async () => {
    setAssigning(true)
    setAssignMsg('')
    try {
      const res = await api.admin.clients.assign(
        client.id,
        { employeeId: assignEmpId || null },
        token
      )
      setAssignMsg(res.message || 'Employee assignment updated.')
      loadDetail()
      onKycUpdate()
    } catch (e) { alert(e.message || 'Assign failed') }
    finally { setAssigning(false) }
  }

  if (!client) return null

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs"
      onClick={onClose}>
      <div className="w-full max-w-lg h-full overflow-y-auto bg-white border-l border-[#e2e8f0] shadow-2xl"
        onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 sm:py-5 sticky top-0 z-10 bg-white border-b border-[#e2e8f0]">
          <div className="min-w-0 pr-2">
            <h3 className="text-base sm:text-lg font-extrabold text-[#0f172a] truncate">{client.fullName}</h3>
            <p className="text-xs font-mono font-bold text-[#059669] mt-0.5">{client.registrationId}</p>
          </div>
          <button onClick={onClose}
            className="h-8 w-8 rounded-full flex items-center justify-center bg-[#f8fafc] hover:bg-[#f1f5f9] text-[#64748b] hover:text-[#0f172a] border border-[#e2e8f0] transition-colors cursor-pointer shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <RefreshCw className="h-6 w-6 animate-spin text-[#059669]" />
          </div>
        ) : detail ? (
          <div className="px-4 sm:px-6 py-5 sm:py-6 space-y-5 sm:space-y-6">

            {/* Status badges */}
            <div className="flex flex-wrap gap-2">
              <Badge color={CLIENT_COLOR[detail.status] || 'gray'}>Account: {detail.status?.replace(/_/g, ' ')}</Badge>
              <Badge color={KYC_COLOR[detail.kyc?.verification_status] || 'gray'}>
                KYC: {detail.kyc?.verification_status?.replace(/_/g, ' ') || 'not started'}
              </Badge>
            </div>

            {/* Personal Details */}
            <Section icon={User} title="Personal Details">
              <Row label="Full Name"  value={detail.full_name} />
              <Row label="Mobile"     value={<a href={`tel:${detail.mobile}`} className="text-[#059669] font-bold hover:underline">{detail.mobile}</a>} />
              <Row label="Email"      value={<a href={`mailto:${detail.email}`} className="text-[#059669] font-medium hover:underline break-all">{detail.email}</a>} />
              <Row label="City"       value={detail.city} />
              <Row label="State"      value={detail.state} />
              <Row label="PIN Code"   value={detail.postal_code} />
              {detail.referredBy?.fullName && (
                <Row
                  label="Refer By"
                  value={
                    <span className="inline-flex items-center gap-1 font-bold text-[#92400e] bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                      {detail.referredBy.fullName}
                      {detail.referredBy.registrationId ? ` (${detail.referredBy.registrationId})` : ''}
                    </span>
                  }
                />
              )}
              <Row label="Registered" value={fmtDateTime(detail.created_at)} />
            </Section>

            {/* Wallet Balance & Recent Transactions */}
            {detail.wallet && (
              <Section icon={Wallet} title="Client Payout Wallet">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#f8fafc] p-3 rounded-xl border border-[#e2e8f0] text-center">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#64748b]">Wallet Balance</p>
                    <p className="text-sm font-black text-[#0f172a]">{fmtINR(detail.wallet.balancePaise)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#64748b]">Total Earning</p>
                    <p className="text-sm font-black text-[#1d4ed8]">{fmtINR(detail.wallet.totalEarningPaise ?? detail.wallet.totalCreditedPaise)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#64748b]">Pending Reserved</p>
                    <p className="text-sm font-black text-[#b45309]">{fmtINR(detail.wallet.reservedPaise)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#64748b]">Available</p>
                    <p className="text-sm font-black text-[#059669]">{fmtINR(detail.wallet.availablePaise)}</p>
                  </div>
                </div>
                <Row
                  label="Daily 9 AM Auto-Credit"
                  value={
                    detail.wallet.isEligibleForDailyCredit
                      ? <span className="text-[#059669] font-bold">Active ({fmtINR(detail.wallet.dailyEarningPaise)}/day · Mon–Fri · 3M)</span>
                      : <span className="text-[#64748b]">Inactive (Requires Verified KYC + Active Paid Plan)</span>
                  }
                />
                {detail.wallet.transactions?.length > 0 && (
                  <div className="pt-2 border-t border-[#f1f5f9] space-y-1.5 max-h-40 overflow-y-auto">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748b]">Recent Wallet Activity</p>
                    {detail.wallet.transactions.slice(0, 10).map(wt => (
                      <div key={wt.id} className="flex items-center justify-between text-[11px] py-1 px-2.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0]">
                        <span className="truncate max-w-[230px] text-[#334155] font-medium">{wt.description}</span>
                        <span className={`font-extrabold shrink-0 ml-2 ${wt.transactionType === 'credit' ? 'text-[#059669]' : 'text-[#1d4ed8]'}`}>
                          {wt.transactionType === 'credit' ? '+' : '-'}{fmtINR(wt.amountPaise)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </Section>
            )}

            {/* Referrals & Referral Earnings */}
            {detail.referralSummary && (
              <Section icon={Gift} title="Referrals &amp; Earnings">
                <div className="grid grid-cols-3 gap-2 bg-amber-50/60 p-3 rounded-xl border border-amber-200 text-center">
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#92400e]">Referral Earned</p>
                    <p className="text-sm font-black text-[#b45309]">{fmtINR(detail.referralSummary.totalEarnedPaise)}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#64748b]">Total Referred</p>
                    <p className="text-sm font-black text-[#0f172a]">{detail.referralSummary.totalReferred ?? 0}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase text-[#065f46]">Credited / Pending</p>
                    <p className="text-xs font-black text-[#059669] mt-0.5">
                      {detail.referralSummary.creditedCount ?? 0} / {detail.referralSummary.pendingCount ?? 0}
                    </p>
                  </div>
                </div>

                {detail.referredBy?.fullName && (
                  <Row
                    label="Referred By"
                    value={
                      <span className="font-bold text-[#92400e]">
                        {detail.referredBy.fullName}
                        {detail.referredBy.registrationId ? ` (${detail.referredBy.registrationId})` : ''}
                      </span>
                    }
                  />
                )}

                {detail.referralSummary.referrals?.length > 0 ? (
                  <div className="pt-2 border-t border-[#f1f5f9] space-y-1.5 max-h-48 overflow-y-auto">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748b] flex items-center gap-1">
                      <Users className="h-3 w-3" /> Referred Clients ({detail.referralSummary.referrals.length})
                    </p>
                    {detail.referralSummary.referrals.map(ref => (
                      <div key={ref.id} className="flex items-center justify-between gap-2 text-[11px] py-1.5 px-2.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0]">
                        <div className="min-w-0">
                          <p className="font-bold text-[#0f172a] truncate">
                            {ref.referredClient?.fullName || 'Referred Client'}
                            {ref.referredClient?.registrationId ? (
                              <span className="ml-1.5 font-mono text-[10px] font-semibold text-[#64748b]">
                                {ref.referredClient.registrationId}
                              </span>
                            ) : null}
                          </p>
                          <p className="text-[10px] text-[#64748b] truncate">
                            KYC: <span className="capitalize font-semibold">{(ref.referredClient?.kycStatus || 'not_started').replace(/_/g, ' ')}</span>
                            {ref.planName ? ` · ${ref.planName}` : ' · Plan pending'}
                          </p>
                        </div>
                        <Badge color={ref.status === 'credited' ? 'emerald' : ref.status === 'cancelled' ? 'red' : 'amber'}>
                          {ref.status === 'credited' ? `+${fmtINR(ref.rewardPaise)}` : ref.status}
                        </Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-[#64748b]">No clients referred yet.</p>
                )}
              </Section>
            )}

            {/* Admin-only Client Portal Login Credentials */}
            {isAdmin && (
              <Section icon={KeyRound} title="Client Portal Login Credentials">
                <Row label="Login Email" value={<span className="font-mono font-bold">{detail.loginEmail || detail.email}</span>} />
                <div className="flex justify-between items-center gap-3 text-xs">
                  <span className="text-[#64748b] font-semibold">Login Password</span>
                  {detail.portalPassword ? (
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-[#0f172a] bg-[#f8fafc] px-2.5 py-1 rounded-lg border border-[#e2e8f0]">
                        {showPwd ? detail.portalPassword : '••••••••••••'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPwd(v => !v)}
                        className="p-1.5 rounded-lg bg-[#f8fafc] border border-[#e2e8f0] text-[#475569] cursor-pointer"
                      >
                        {showPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                  ) : (
                    <span className="text-[#94a3b8] italic">Not stored (legacy account)</span>
                  )}
                </div>

                <div className="pt-2 border-t border-[#f1f5f9] space-y-2">
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={customPwd}
                      onChange={e => setCustomPwd(e.target.value)}
                      placeholder="New password (min 8 chars) or leave blank"
                      className="w-full sm:flex-1 min-w-0 rounded-lg px-3 py-2 sm:py-1.5 text-xs bg-white border border-[#cbd5e1]"
                    />
                    <button
                      type="button"
                      disabled={resettingPwd}
                      onClick={() => handleResetPassword(Boolean(customPwd.trim()))}
                      className="w-full sm:w-auto px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold bg-[#0b1e3f] hover:bg-[#1d4ed8] text-white cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {resettingPwd ? 'Saving…' : (customPwd.trim() ? 'Set Password' : 'Generate New')}
                    </button>
                  </div>
                  {pwdMsg && <p className="text-[11px] font-bold text-[#059669]">{pwdMsg}</p>}
                </div>

                <div className="pt-2 border-t border-[#f1f5f9]">
                  {detail.welcomeEmailSent || client.welcomeEmailSent ? (
                    <div className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-emerald-50 text-[#059669] border border-emerald-200 flex items-center justify-center gap-2">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Welcome &amp; Credentials Email Sent
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenSendEmail?.({
                        ...client,
                        id: detail.id,
                        fullName: detail.full_name,
                        email: detail.email,
                        loginEmail: detail.loginEmail || detail.email,
                        portalPassword: detail.portalPassword,
                        latestPaymentAmountINR: detail.latestPaymentAmountINR ?? client.latestPaymentAmountINR,
                      })}
                      className="w-full py-2.5 px-3 rounded-xl text-xs font-bold bg-[#059669] hover:bg-[#047857] text-white flex items-center justify-center gap-2 cursor-pointer shadow-xs transition-colors"
                    >
                      <Mail className="h-3.5 w-3.5" /> Send KYC Approved &amp; Credentials Email
                    </button>
                  )}
                </div>
              </Section>
            )}

            {/* KYC Details */}
            {detail.kyc && (
              <Section icon={CreditCard} title="KYC Verification">
                {(detail.kyc.pan_number || detail.kyc.pan_masked) && (
                  <Row
                    label="PAN Number"
                    value={
                      <span className="inline-flex items-center gap-2">
                        <span className="font-mono font-bold text-[#0f172a]">{detail.kyc.pan_number || detail.kyc.pan_masked}</span>
                        <CopyButton value={detail.kyc.pan_number || detail.kyc.pan_masked} title="Copy PAN Number" />
                      </span>
                    }
                  />
                )}
                <Row label="KYC Status" value={<span className="capitalize font-bold">{detail.kyc.verification_status?.replace(/_/g, ' ')}</span>} />
                {detail.kyc.rejection_reason && (
                  <Row label="Rejection Reason" value={<span className="text-red-600 font-medium">{detail.kyc.rejection_reason}</span>} />
                )}
                {detail.kyc.verified_at && (
                  <Row label="Verified Date" value={new Date(detail.kyc.verified_at).toLocaleDateString('en-IN')} />
                )}

                {/* Document images */}
                <div className="pt-3 mt-1 border-t border-[#f1f5f9]">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#64748b]">Uploaded Documents</p>
                    <button onClick={() => setShowUpload(v => !v)}
                      className="flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg bg-emerald-50 text-[#059669] border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer">
                      <Upload className="h-3 w-3" /> {showUpload ? 'Close' : 'Upload'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2 mb-3">
                    {detail.kyc.hasAadhaarImage
                      ? <DocButton clientId={detail.id} docType="aadhaar"      label="Aadhaar Front" token={token} />
                      : <span className="text-xs px-2.5 py-1 rounded-md bg-[#f1f5f9] text-[#94a3b8] font-medium">No Aadhaar Front</span>}
                    {detail.kyc.hasAadhaarBackImage
                      ? <DocButton clientId={detail.id} docType="aadhaar-back"  label="Aadhaar Back"  token={token} />
                      : <span className="text-xs px-2.5 py-1 rounded-md bg-[#f1f5f9] text-[#94a3b8] font-medium">No Aadhaar Back</span>}
                    {detail.kyc.hasPanImage
                      ? <DocButton clientId={detail.id} docType="pan"          label="PAN Card"     token={token} />
                      : <span className="text-xs px-2.5 py-1 rounded-md bg-[#f1f5f9] text-[#94a3b8] font-medium">No PAN Card</span>}
                    {detail.kyc.hasPassbookImage
                      ? <DocButton clientId={detail.id} docType="passbook"     label="Passbook"     token={token} />
                      : <span className="text-xs px-2.5 py-1 rounded-md bg-[#f1f5f9] text-[#94a3b8] font-medium">No Passbook</span>}
                  </div>

                  {showUpload && (
                    <div className="mt-3">
                      <p className="text-xs text-[#64748b] mb-2 font-medium">Upload replacement documents (JPEG, PNG, WebP, PDF):</p>
                      <AdminDocUpload
                        clientId={detail.id}
                        token={token}
                        onUploaded={() => { setShowUpload(false); loadDetail() }}
                      />
                    </div>
                  )}
                </div>
              </Section>
            )}

            {/* Plan History & Upgrades */}
            {detail.planRequests?.length > 0 && (
              <Section icon={TrendingUp} title="Plan History & Upgrades">
                <div className="space-y-2.5">
                  {detail.planRequests.map(pr => (
                    <div key={pr.id} className="rounded-xl p-3 bg-[#f8fafc] border border-[#e2e8f0] text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-extrabold text-[#0f172a]">{pr.planName}</span>
                          <span className="font-mono text-[10px] text-[#64748b]">{pr.requestNumber}</span>
                          {(pr.taxType === 'gst' || pr.gstApplied === true) && (
                            <Badge color="emerald">GST ({pr.gstRatePercent || 18}%)</Badge>
                          )}
                          {(pr.taxType === 'non_gst' || (pr.taxType == null && pr.gstApplied === false)) && (
                            <Badge color="gray">Non-GST</Badge>
                          )}
                        </div>
                        <Badge color={pr.paymentStatus === 'success' ? 'emerald' : pr.paymentStatus === 'failed' ? 'red' : 'amber'}>
                          {pr.status} · {pr.paymentStatus}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2 text-[11px] text-[#475569]">
                        <span>
                          Deal: <strong className="text-[#0f172a]">{fmtINR(pr.dealAmountPaise)}</strong>
                          {pr.paymentAmountPaise ? <> · Paid: <strong className="text-[#1d4ed8]">{fmtINR(pr.paymentAmountPaise)}</strong></> : ''}
                          {' · '}Daily: <strong className="text-[#059669]">{fmtINR(pr.dailyAmountPaise)}</strong>
                        </span>
                        {pr.transactionId && <span className="font-mono text-[#1d4ed8]">UTR: {pr.transactionId}</span>}
                      </div>
                      {pr.payoutEndDate && (
                        <p className="text-[11px] font-semibold text-[#0b1e3f]">
                          {pr.payoutStartDate
                            ? `Start: ${new Date(`${pr.payoutStartDate}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} · `
                            : ''}
                          <span className={pr.status === 'completed' ? 'text-[#64748b]' : 'text-[#059669]'}>
                            {pr.status === 'completed' ? 'Deactivated on' : 'Auto-Deactivates'}:{' '}
                            {new Date(`${pr.payoutEndDate}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </span>
                        </p>
                      )}
                      {pr.upgradedFrom && (
                        <p className="text-[10px] font-bold text-[#1d4ed8]">
                          ↑ Upgraded from {pr.upgradedFrom.planName} ({pr.upgradedFrom.requestNumber})
                        </p>
                      )}
                      {pr.upgradedTo && (
                        <p className="text-[10px] font-bold text-purple-700">
                          → Upgraded to {pr.upgradedTo.planName} ({pr.upgradedTo.requestNumber})
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {/* Bank Accounts */}
            {detail.bankAccounts?.length > 0 && (
              <Section icon={Building2} title="Bank Account Details">
                {detail.bankAccounts.map((acc, i) => {
                  const fullAccountNo = acc.account_number || acc.account_number_masked
                  const bankStatus = detail.kyc?.verification_status === 'verified'
                    ? 'verified'
                    : (acc.verification_status || 'unverified')
                  return (
                    <div key={acc.id} className={i > 0 ? 'pt-3 border-t border-[#f1f5f9]' : ''}>
                      <Row label="Account Holder" value={acc.account_holder_name} />
                      <Row label="Bank Name"      value={acc.bank_name} />
                      <Row
                        label="Account Number"
                        value={<span className="font-mono font-bold text-[#0f172a]">{fullAccountNo}</span>}
                      />
                      <Row
                        label="IFSC Code"
                        value={<span className="font-mono font-bold text-[#059669]">{acc.ifsc_code}</span>}
                      />
                      <Row
                        label="Status"
                        value={
                          <span className={`capitalize font-bold ${bankStatus === 'verified' ? 'text-[#059669]' : bankStatus === 'rejected' ? 'text-red-600' : 'text-[#b45309]'}`}>
                            {bankStatus}
                          </span>
                        }
                      />
                    </div>
                  )
                })}
              </Section>
            )}

            {/* Admin Assign / Change Employee Section */}
            {isAdmin && (
              detail.referred_by_client_id ? (
                <div className="rounded-2xl p-4 bg-amber-50/70 border border-amber-200 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#92400e] flex items-center gap-1.5">
                      <UserCheck className="h-4 w-4 text-[#b45309]" />
                      <span>Assigned: Admin</span>
                    </p>
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-white text-[#b45309] border border-amber-300">
                      Referral Client
                    </span>
                  </div>
                  <p className="text-xs text-[#78350f]">
                    This client registered via a referral link
                    {detail.referredBy?.fullName ? (
                      <> (Referred by <strong>{detail.referredBy.fullName}</strong>)</>
                    ) : null}
                    {' '}and remains assigned to Admin (cannot be assigned to an employee).
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl p-4 bg-[#f8fafc] border border-[#e2e8f0] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#0f172a] flex items-center gap-1.5">
                    <UserCheck className="h-4 w-4 text-[#059669]" />
                    <span>Assign / Change Employee</span>
                  </p>
                  {detail.originatingEmployee ? (
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200">
                      Assigned
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-[#b45309] border border-amber-200">
                      Not Assigned
                    </span>
                  )}
                </div>

                {detail.originatingEmployee ? (
                  <div className="p-2.5 rounded-xl bg-white border border-emerald-200 text-xs flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-bold uppercase text-[#64748b]">Currently Assigned To</p>
                      <p className="font-extrabold text-[#0f172a]">
                        {detail.originatingEmployee.user
                          ? `${detail.originatingEmployee.user.first_name} ${detail.originatingEmployee.user.last_name}`
                          : 'Employee'}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[#059669] bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                      {detail.originatingEmployee.employee_code}
                    </span>
                  </div>
                ) : (
                  <p className="text-xs text-[#64748b]">No employee is assigned to this client yet. Select an employee below to assign.</p>
                )}

                <div className="flex flex-col sm:flex-row gap-2">
                  <select
                    value={assignEmpId}
                    onChange={e => setAssignEmpId(e.target.value)}
                    className="w-full sm:flex-1 min-w-0 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-white border border-[#cbd5e1] text-[#0f172a] focus:outline-none focus:border-[#059669]"
                  >
                    <option value="">— Unassigned —</option>
                    {employees.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        {emp.employeeCode} — {emp.fullName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={assignToEmployee}
                    disabled={assigning}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-xs font-bold transition-all bg-[#2563eb] hover:bg-[#1d4ed8] text-white disabled:opacity-50 cursor-pointer shadow-xs shrink-0"
                  >
                    {assigning
                      ? 'Saving…'
                      : (detail.originatingEmployee ? 'Change Employee' : 'Assign Employee')}
                  </button>
                </div>

                {assignMsg && (
                  <p className="text-[11px] font-bold text-[#059669] flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{assignMsg}</span>
                  </p>
                )}
              </div>
              )
            )}

            {/* KYC decision panel */}
            {(detail.kyc?.verification_status === 'submitted' || detail.kyc?.verification_status === 'in_review') && (
              <div className="rounded-2xl p-4 sm:p-5 bg-white border border-[#e2e8f0] shadow-sm space-y-3.5">
                <p className="text-xs font-bold uppercase tracking-wider text-[#0f172a]">Apply KYC Decision</p>
                <div>
                  <label className="block text-xs font-semibold text-[#475569] mb-1.5">Rejection reason (required if rejecting):</label>
                  <textarea value={kycNote} onChange={e => setKycNote(e.target.value)}
                    rows={2} placeholder="Explain reason for rejecting documents…"
                    className="w-full rounded-xl px-3.5 py-2.5 text-xs border border-[#cbd5e1] focus:outline-none focus:border-[#059669]" />
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <button onClick={() => updateKyc('verified')} disabled={updating}
                    className="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all bg-[#2563eb] hover:bg-[#1d4ed8] text-white disabled:opacity-50 cursor-pointer">
                    ✓ Verify KYC
                  </button>
                  <button onClick={() => updateKyc('in_review')} disabled={updating}
                    className="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 disabled:opacity-50 cursor-pointer">
                    ⟳ Mark In-Review
                  </button>
                  <button onClick={() => updateKyc('rejected')} disabled={updating}
                    className="flex-1 py-2.5 rounded-xl text-xs font-bold transition-all bg-red-50 text-red-600 border border-red-200 hover:bg-red-100 disabled:opacity-50 cursor-pointer">
                    ✗ Reject
                  </button>
                </div>
              </div>
            )}

          </div>
        ) : (
          <p className="p-6 text-sm text-[#64748b]">Could not load client details.</p>
        )}
      </div>
    </div>
  )
}

function Section({ icon: Icon, title, children }) {
  return (
    <div className="rounded-2xl overflow-hidden bg-white border border-[#e2e8f0]">
      <div className="flex items-center gap-2 px-5 py-3 bg-[#f8fafc] border-b border-[#e2e8f0]">
        <Icon className="h-4 w-4 text-[#059669]" />
        <p className="text-xs font-bold uppercase tracking-wider text-[#0f172a]">{title}</p>
      </div>
      <div className="p-5 space-y-2.5">{children}</div>
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-3 text-xs">
      <span className="text-[#64748b] font-semibold">{label}</span>
      <span className="text-right text-[#0f172a] font-medium">{value || '—'}</span>
    </div>
  )
}

/* ── Actions Dropdown (Fixed overlay so overflow-x-auto never clips) ──── */
function ClientActionsDropdown({ client, isAdmin, onViewProfile, onSendEmail }) {
  const [open, setOpen] = useState(false)
  const [coords, setCoords] = useState({ top: 0, right: 0, openUp: false })
  const btnRef = useRef(null)
  const menuRef = useRef(null)

  const toggle = (e) => {
    e.stopPropagation()
    if (!open && btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect()
      const spaceBelow = window.innerHeight - rect.bottom
      const openUp = spaceBelow < 120
      setCoords({
        top: openUp ? rect.top - 6 : rect.bottom + 6,
        right: Math.max(8, window.innerWidth - rect.right),
        openUp,
      })
    }
    setOpen(v => !v)
  }

  useEffect(() => {
    if (!open) return
    const close = (e) => {
      if (btnRef.current?.contains(e.target) || menuRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const closeOnScroll = () => setOpen(false)
    document.addEventListener('mousedown', close)
    window.addEventListener('scroll', closeOnScroll, true)
    window.addEventListener('resize', closeOnScroll)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('scroll', closeOnScroll, true)
      window.removeEventListener('resize', closeOnScroll)
    }
  }, [open])

  return (
    <div className="inline-block text-left" onClick={e => e.stopPropagation()}>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#f8fafc] text-[#0b1e3f] border border-[#cbd5e1] hover:bg-blue-50 hover:border-blue-300 hover:text-[#1d4ed8] transition-all cursor-pointer"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <MoreVertical className="h-3.5 w-3.5 md:hidden" />
        <span>Actions</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          ref={menuRef}
          style={{
            position: 'fixed',
            top: coords.top,
            right: coords.right,
            transform: coords.openUp ? 'translateY(-100%)' : 'none',
            zIndex: 60,
          }}
          className="w-44 rounded-xl bg-white border border-[#e2e8f0] shadow-xl py-1.5 text-left"
          role="menu"
        >
          <button
            type="button"
            onClick={() => { setOpen(false); onViewProfile(client) }}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#059669] hover:bg-emerald-50 transition-colors cursor-pointer"
            role="menuitem"
          >
            <Eye className="h-3.5 w-3.5 shrink-0" />
            <span>View Profile</span>
          </button>
          {isAdmin && !client.welcomeEmailSent && (
            <button
              type="button"
              onClick={() => { setOpen(false); onSendEmail(client) }}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-xs font-bold text-[#1d4ed8] hover:bg-blue-50 transition-colors cursor-pointer border-t border-[#f1f5f9]"
              role="menuitem"
            >
              <Mail className="h-3.5 w-3.5 shrink-0" />
              <span>Send Email</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}

/* ── Main Page ─────────────────────────────────────────────────────────── */
export default function ClientsPage() {
  const { token, user } = useTrading()
  const [clients,    setClients]    = useState([])
  const [loading,    setLoading]    = useState(true)
  const [search,     setSearch]     = useState('')
  const [filter,     setFilter]     = useState('all')
  const [page,       setPage]       = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [selected,   setSelected]   = useState(null)
  const [emailModalClient, setEmailModalClient] = useState(null)
  const [senderEmail, setSenderEmail] = useState('info@javitritrading.com')

  const fetchClients = async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({ page, pageSize: 20 })
      if (filter !== 'all') params.set('status', filter)
      const res = await api.admin.clients.list(token, params.toString())
      setClients(res.data.clients || [])
      setTotalPages(res.data.pagination.pages || 1)
      if (res.data?.senderEmail) setSenderEmail(res.data.senderEmail)
    } catch { /* handled */ }
    finally { setLoading(false) }
  }

  useEffect(() => { fetchClients() }, [page, filter])
  useEffect(() => {
    const id = setInterval(fetchClients, 30000)
    return () => clearInterval(id)
  }, [page, filter])

  const isAdmin = ['admin', 'super_admin'].includes(user?.role)

  const getClientStatusRank = (c) => {
    if (['rejected', 'inactive'].includes(c.status) || c.kycStatus === 'rejected') return 2
    if (['pending_kyc', 'kyc_submitted'].includes(c.status) || ['not_started', 'submitted', 'in_review'].includes(c.kycStatus)) return 0
    return 1
  }

  const filtered = clients
    .filter(c =>
      !search ||
      c.fullName?.toLowerCase().includes(search.toLowerCase()) ||
      c.email?.toLowerCase().includes(search.toLowerCase()) ||
      c.registrationId?.toLowerCase().includes(search.toLowerCase()) ||
      c.referredByName?.toLowerCase().includes(search.toLowerCase()) ||
      c.referredByRegistrationId?.toLowerCase().includes(search.toLowerCase()) ||
      c.mobile?.includes(search)
    )
    .sort((a, b) => getClientStatusRank(a) - getClientStatusRank(b))

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div>
          <h1 className="text-lg sm:text-2xl font-extrabold text-[#0f172a] tracking-tight">Client Accounts</h1>
          <p className="text-xs sm:text-sm text-[#64748b] font-medium mt-1">
            Browse all registered investors — review identity docs, KYC &amp; send credentials
          </p>
        </div>
        <Button variant="secondary" size="md" onClick={fetchClients} className="w-full sm:w-auto justify-center">
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-[#e2e8f0] shadow-xs">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#94a3b8]" />
          <input value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search by client name, email, reg. ID, mobile…"
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs sm:text-sm text-[#0f172a] placeholder:text-[#94a3b8] focus:outline-none focus:border-[#059669]" />
        </div>
        <select value={filter} onChange={e => { setFilter(e.target.value); setPage(1) }}
          className="px-4 py-2.5 bg-white border border-[#cbd5e1] rounded-xl text-xs sm:text-sm font-semibold text-[#334155] focus:outline-none focus:border-[#059669] cursor-pointer">
          <option value="all">All Account Statuses</option>
          <option value="pending_kyc">Pending KYC</option>
          <option value="kyc_submitted">KYC Submitted</option>
          <option value="active">Active Accounts</option>
          <option value="rejected">Rejected Accounts</option>
        </select>
      </div>

      {/* Table / Mobile Cards Container */}
      <div className="bg-white border border-[#e2e8f0] rounded-2xl shadow-xs overflow-hidden">
        {/* Mobile Card View */}
        <div className="md:hidden divide-y divide-[#f1f5f9]">
          {loading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="p-4 space-y-2.5 animate-pulse">
                <div className="h-4 w-40 bg-[#f1f5f9] rounded" />
                <div className="h-3 w-56 bg-[#f1f5f9] rounded" />
                <div className="h-8 bg-[#f1f5f9] rounded" />
              </div>
            ))
          ) : filtered.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-[#64748b]">
              No clients matching search filter
            </div>
          ) : filtered.map(c => (
            <div
              key={c.id}
              onClick={() => setSelected(c)}
              className="p-4 space-y-3 hover:bg-[#f8fafc] transition-colors cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-extrabold text-sm text-[#0f172a] truncate">{c.fullName}</p>
                  <p className="text-[11px] font-mono font-bold text-[#059669]">{c.registrationId}</p>
                  <p className="text-xs text-[#64748b] truncate mt-0.5">{c.email}</p>
                  <p className="text-xs text-[#64748b]">{c.mobile}</p>
                  {c.referredByName && (
                    <p className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-[#92400e]">
                      <Gift className="h-3 w-3 shrink-0 text-[#b45309]" />
                      <span className="truncate">Refer by: {c.referredByName}</span>
                    </p>
                  )}
                </div>
                <ClientActionsDropdown
                  client={c}
                  isAdmin={isAdmin}
                  onViewProfile={() => setSelected(c)}
                  onSendEmail={() => setEmailModalClient(c)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] text-xs">
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#64748b]">Wallet / Earned</p>
                  <p className="font-extrabold text-[#0b1e3f]">{fmtINR(c.walletBalancePaise)}</p>
                  <p className="text-[10px] text-[#1d4ed8] font-semibold">Earned: {fmtINR(c.totalEarningPaise)}</p>
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase text-[#64748b]">Manager</p>
                  {c.employeeCode ? (
                    <>
                      <p className="font-mono font-bold text-[#059669] truncate">{c.employeeCode}</p>
                      <p className="text-[10px] text-[#64748b] truncate">{c.employeeName}</p>
                    </>
                  ) : c.isReferredClient || c.referredByName ? (
                    <>
                      <p className="font-bold text-[#b45309] truncate">Admin</p>
                      {c.referredByName && (
                        <p className="text-[10px] text-[#64748b] truncate">Refer by: {c.referredByName}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-[#94a3b8]">—</p>
                  )}
                </div>
              </div>
              <div className="text-xs">
                <p className="font-bold uppercase text-slate-500">Active plans</p>
                <p className="font-semibold text-slate-800">{c.activePlanNames?.join(', ') || 'No active plan'}</p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge color={KYC_COLOR[c.kycStatus] || 'gray'}>
                    KYC: {c.kycStatus?.replace(/_/g, ' ') || 'not started'}
                  </Badge>
                  <Badge color={CLIENT_COLOR[c.status] || 'gray'}>
                    {c.status?.replace(/_/g, ' ')}
                  </Badge>
                </div>
                <span className="text-[11px] text-[#64748b]">
                  {fmtDateTime(c.createdAt)}
                </span>
              </div>
              {isAdmin && c.portalPassword && (
                <div className="pt-1 border-t border-[#f1f5f9]" onClick={e => e.stopPropagation()}>
                  <PasswordCell email={c.loginEmail || c.email} password={c.portalPassword} />
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Desktop Table View */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#f8fafc] text-[#475569] font-bold uppercase tracking-wider border-b border-[#e2e8f0]">
              <tr>
                <th className="py-3.5 px-6">Client / Investor</th>
                <th className="py-3.5 px-6">Active Plans</th>
                <th className="py-3.5 px-6">Reg. ID</th>
                <th className="py-3.5 px-6">Wallet &amp; Earning</th>
                {isAdmin && <th className="py-3.5 px-6">Login Password</th>}
                <th className="py-3.5 px-6">Account Manager</th>
                <th className="py-3.5 px-6">KYC Status</th>
                <th className="py-3.5 px-6">Account Status</th>
                <th className="py-3.5 px-6">Registration Date</th>
                <th className="py-3.5 px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f1f5f9]">
              {loading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: isAdmin ? 9 : 8 }).map((_, j) => (
                  <td key={j} className="py-4 px-6">
                        <div className="h-4 bg-[#f1f5f9] rounded animate-pulse" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 10 : 9} className="py-12 text-center text-sm text-[#64748b]">
                    No clients matching search filter
                  </td>
                </tr>
              ) : filtered.map(c => (
                <tr key={c.id} className="hover:bg-[#f8fafc] transition-colors cursor-pointer"
                  onClick={() => setSelected(c)}>
                  <td className="py-4 px-6">
                    <p className="font-bold text-[#0f172a] text-sm">{c.fullName}</p>
                    <p className="text-[11px] text-[#64748b]">{c.email}</p>
                    <p className="text-[11px] text-[#64748b]">{c.mobile}</p>
                    {c.referredByName && (
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[10px] font-bold text-[#92400e]">
                        <Gift className="h-3 w-3 shrink-0 text-[#b45309]" />
                        <span>Refer by: {c.referredByName}</span>
                      </span>
                    )}
                  </td>
                  <td className="py-4 px-6 font-semibold text-slate-800">{c.activePlanNames?.join(', ') || 'No active plan'}</td>
                  <td className="py-4 px-6 font-mono font-bold text-[#059669] text-xs">{c.registrationId}</td>
                  <td className="py-4 px-6">
                    <p className="font-extrabold text-[#0b1e3f] text-xs">{fmtINR(c.walletBalancePaise)}</p>
                    <p className="text-[10px] text-[#1d4ed8] font-semibold">
                      Earned: {fmtINR(c.totalEarningPaise)}
                    </p>
                    {Number(c.reservedWalletPaise || 0) > 0 && (
                      <p className="text-[10px] text-[#b45309] font-semibold">
                        Avail: {fmtINR(c.availableWalletPaise)}
                      </p>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="py-4 px-6">
                      <PasswordCell email={c.loginEmail || c.email} password={c.portalPassword} />
                    </td>
                  )}
                  <td className="py-4 px-6">
                    {c.employeeCode ? (
                      <div>
                        <p className="font-mono text-xs font-bold text-[#059669]">{c.employeeCode}</p>
                        <p className="text-[11px] text-[#64748b]">{c.employeeName}</p>
                      </div>
                    ) : c.isReferredClient || c.referredByName ? (
                      <div>
                        <p className="text-xs font-bold text-[#b45309]">Referal Client</p>
                        {c.referredByName && (
                          <p className="text-[11px] text-[#64748b]">Refer by: {c.referredByName}</p>
                        )}
                      </div>
                    ) : (
                      <span className="text-[#94a3b8]">—</span>
                    )}
                  </td>
                  <td className="py-4 px-6">
                    <Badge color={KYC_COLOR[c.kycStatus] || 'gray'}>
                      {c.kycStatus?.replace(/_/g, ' ') || 'not started'}
                    </Badge>
                    {(c.panNumber || c.panMasked) && (
                      <p className="text-[11px] font-mono text-[#64748b] mt-0.5">{c.panNumber || c.panMasked}</p>
                    )}
                  </td>
                  <td className="py-4 px-6">
                    <Badge color={CLIENT_COLOR[c.status] || 'gray'}>{c.status?.replace(/_/g, ' ')}</Badge>
                  </td>
                  <td className="py-4 px-6 text-[#64748b] whitespace-nowrap">
                    {fmtDateTime(c.createdAt)}
                  </td>
                  <td className="py-4 px-6 text-right">
                    <ClientActionsDropdown
                      client={c}
                      isAdmin={isAdmin}
                      onViewProfile={() => setSelected(c)}
                      onSendEmail={() => setEmailModalClient(c)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between px-6 py-4 border-t border-[#e2e8f0] bg-[#f8fafc]">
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

      {selected && (
        <ClientDrawer
          client={selected}
          token={token}
          userRole={user?.role}
          onClose={() => setSelected(null)}
          onKycUpdate={fetchClients}
          onOpenSendEmail={(c) => setEmailModalClient(c)}
        />
      )}

      {emailModalClient && (
        <SendWelcomeEmailModal
          client={emailModalClient}
          token={token}
          senderEmail={senderEmail}
          onClose={() => setEmailModalClient(null)}
          onSent={() => {
            fetchClients()
            if (selected) {
              setSelected(prev => prev ? { ...prev, welcomeEmailSent: true } : null)
            }
          }}
        />
      )}
    </div>
  )
}

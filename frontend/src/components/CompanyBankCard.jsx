import React, { useState } from 'react'
import { Landmark, Copy, Check, MessageCircle, Info } from 'lucide-react'

export const COMPANY_BANK_DETAILS = {
  accountHolder: 'JAVITRI TRADING SERVICE PRIVATE LIMITED',
  accountNumber: '50200119474362',
  ifsc: 'HDFC0004484',
  branch: 'KHAGA',
  accountType: 'Current Account',
  whatsappDisplay: '+91 9022487800',
  whatsappDigits: '919022487800',
}

function CopyPill({ value, label }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = () => {
    navigator.clipboard?.writeText(String(value)).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    }).catch(() => {})
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={`Copy ${label}`}
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-white border border-[#cbd5e1] text-[#1d4ed8] hover:bg-blue-50 transition-colors cursor-pointer shrink-0"
    >
      {copied ? <><Check className="h-3 w-3 text-emerald-600" /> Copied</> : <><Copy className="h-3 w-3" /> Copy</>}
    </button>
  )
}

/**
 * Displays official company bank details, WhatsApp screenshot instruction note,
 * and quick WhatsApp share link for payment confirmation.
 */
export default function CompanyBankCard({ amountLabel = '', planName = '', clientName = '' }) {
  const waText = [
    'Hello Javitri Trading Team,',
    clientName ? `Name: ${clientName}` : null,
    planName ? `Plan: ${planName}` : null,
    amountLabel ? `Amount: ${amountLabel}` : null,
    'Please find my payment screenshot attached for verification.',
  ].filter(Boolean).join('\n')

  const waHref = `https://wa.me/${COMPANY_BANK_DETAILS.whatsappDigits}?text=${encodeURIComponent(waText)}`

  return (
    <div className="rounded-2xl border-2 border-[#bfdbfe] bg-gradient-to-br from-[#eff6ff]/80 via-white to-amber-50/40 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#dbeafe]">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-[#0b1e3f] text-white flex items-center justify-center shrink-0">
            <Landmark className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-black text-[#0b1e3f] uppercase tracking-wide">Company Bank Payment Details</p>
            <p className="text-[10px] font-semibold text-[#64748b]">NEFT / IMPS / RTGS / UPI Bank Transfer</p>
          </div>
        </div>
        {amountLabel && (
          <span className="px-2.5 py-1 rounded-lg bg-[#0b1e3f] text-white text-xs font-black shrink-0">
            Pay: {amountLabel}
          </span>
        )}
      </div>

      <div className="bg-white rounded-xl border border-[#e2e8f0] divide-y divide-[#f1f5f9] text-xs">
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#64748b] font-semibold shrink-0">Account Holder</span>
          <span className="font-extrabold text-[#0b1e3f] text-right">{COMPANY_BANK_DETAILS.accountHolder}</span>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#64748b] font-semibold shrink-0">Account Number</span>
          <div className="flex items-center gap-2">
            <span className="font-mono font-black text-[#0b1e3f]">{COMPANY_BANK_DETAILS.accountNumber}</span>
            <CopyPill value={COMPANY_BANK_DETAILS.accountNumber} label="Account Number" />
          </div>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#64748b] font-semibold shrink-0">IFSC Code</span>
          <div className="flex items-center gap-2">
            <span className="font-mono font-black text-[#1d4ed8]">{COMPANY_BANK_DETAILS.ifsc}</span>
            <CopyPill value={COMPANY_BANK_DETAILS.ifsc} label="IFSC Code" />
          </div>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#64748b] font-semibold shrink-0">Branch</span>
          <span className="font-bold text-[#0b1e3f]">{COMPANY_BANK_DETAILS.branch}</span>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[#64748b] font-semibold shrink-0">Account Type</span>
          <span className="font-bold text-[#059669]">{COMPANY_BANK_DETAILS.accountType}</span>
        </div>
      </div>

      {/* Mandatory English Note */}
      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2 text-xs text-[#78350f]">
        <div className="flex items-start gap-2 leading-relaxed">
          <Info className="h-4 w-4 text-[#b45309] shrink-0 mt-0.5" />
          <p>
            <strong>Note:</strong> Please make the payment to the above company bank account and share your payment screenshot on WhatsApp at{' '}
            <strong className="font-mono text-[#0b1e3f]">{COMPANY_BANK_DETAILS.whatsappDisplay}</strong> or with your assigned employee. Enter your <strong>Transaction / UTR ID</strong> below so your payment reference is saved.
          </p>
        </div>
        <a
          href={waHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16a34a] hover:bg-[#15803d] !text-white text-[11px] font-bold transition-colors"
        >
          <MessageCircle className="h-3.5 w-3.5 !text-white" />
          <span className="!text-white">Share Screenshot on WhatsApp ({COMPANY_BANK_DETAILS.whatsappDisplay})</span>
        </a>
      </div>
    </div>
  )
}

import React, { useState } from 'react'
import { Landmark, Copy, Check, MessageCircle, Info, QrCode, Download, ZoomIn, X } from 'lucide-react'

export const COMPANY_BANK_DETAILS = {
  accountHolder: 'JAVITRI TRADING SERVICE PRIVATE LIMITED',
  accountNumber: '50200119474362',
  ifsc: 'HDFC0004484',
  branch: 'KHAGA',
  accountType: 'Current Account',
  whatsappDisplay: '+91 9022487800',
  whatsappDigits: '919022487800',
  qrImageUrl: '/company-qr.jpg',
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
 * Displays official company bank details + PhonePe/UPI QR code payment options,
 * WhatsApp screenshot instruction note, and quick WhatsApp share link.
 */
export default function CompanyBankCard({ amountLabel = '', planName = '', clientName = '', gstBreakdown = null }) {
  const [qrZoomOpen, setQrZoomOpen] = useState(false)

  const waText = [
    'Hello Javitri Trading Team,',
    clientName ? `Name: ${clientName}` : null,
    planName ? `Plan: ${planName}` : null,
    gstBreakdown ? `Plan Amount: ${gstBreakdown.baseFormatted}` : null,
    gstBreakdown?.isGstApplicable ? `GST (${gstBreakdown.gstRatePercent}%): ${gstBreakdown.gstFormatted}` : null,
    gstBreakdown
      ? `Total Payable${gstBreakdown.isGstApplicable ? ` (Incl. ${gstBreakdown.gstRatePercent}% GST)` : ''}: ${gstBreakdown.totalPayableFormatted}`
      : (amountLabel ? `Amount: ${amountLabel}` : null),
    'Please find my payment screenshot attached for verification.',
  ].filter(Boolean).join('\n')

  const waHref = `https://wa.me/${COMPANY_BANK_DETAILS.whatsappDigits}?text=${encodeURIComponent(waText)}`

  return (
    <div className="rounded-2xl border-2 border-[#bfdbfe] bg-gradient-to-br from-[#eff6ff]/80 via-white to-amber-50/40 p-3.5 sm:p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#dbeafe]">
        <div className="flex items-center gap-2 min-w-0">
          <div className="h-8 w-8 rounded-xl bg-[#0b1e3f] text-white flex items-center justify-center shrink-0">
            <Landmark className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-[#0b1e3f] uppercase tracking-wide">Company Payment Options</p>
            <p className="text-[10px] font-semibold text-[#64748b]">Pay via Bank Transfer or Scan UPI QR Code</p>
          </div>
        </div>
        {amountLabel && (
          <span className="px-2.5 py-1 rounded-lg bg-[#0b1e3f] text-white text-xs font-black shrink-0">
            Pay: {amountLabel}
          </span>
        )}
      </div>

      {gstBreakdown && (
        <div className="rounded-xl bg-amber-50/90 border border-amber-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <span className="text-[#475569] font-semibold">
            Plan: <strong className="text-[#0b1e3f]">{gstBreakdown.baseFormatted}</strong>
          </span>
          <span className="text-[#92400e] font-bold">
            {gstBreakdown.isGstApplicable
              ? `+ ${gstBreakdown.gstRatePercent}% GST: `
              : (gstBreakdown.gstEnabled && gstBreakdown.gstEffectiveDateLabel
                  ? `GST ₹0 (from ${gstBreakdown.gstEffectiveDateLabel}): `
                  : 'GST (0%): ')}
            <strong className="text-[#b45309]">{gstBreakdown.gstFormatted}</strong>
          </span>
          <span className="text-[#0b1e3f] font-extrabold">
            Total Payable: <strong className="text-[#059669]">{gstBreakdown.totalPayableFormatted}</strong>
          </span>
        </div>
      )}

      {/* Both Payment Options: Bank Transfer & Company QR Code */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-stretch">
        {/* Option 1: Bank Account Details */}
        <div className="md:col-span-7 bg-white rounded-xl border border-[#e2e8f0] flex flex-col overflow-hidden">
          <div className="px-3 py-2 bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#0b1e3f] uppercase tracking-wide">
              <Landmark className="h-3.5 w-3.5 text-[#1d4ed8]" />
              Option 1: Bank Transfer
            </span>
            <span className="text-[10px] font-semibold text-[#64748b]">NEFT / IMPS / RTGS</span>
          </div>
          <div className="divide-y divide-[#f1f5f9] text-xs flex-1">
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[#64748b] font-semibold shrink-0">Account Holder</span>
              <span className="font-extrabold text-[#0b1e3f] text-right">{COMPANY_BANK_DETAILS.accountHolder}</span>
            </div>
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[#64748b] font-semibold shrink-0">Account Number</span>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <span className="font-mono font-black text-[#0b1e3f]">{COMPANY_BANK_DETAILS.accountNumber}</span>
                <CopyPill value={COMPANY_BANK_DETAILS.accountNumber} label="Account Number" />
              </div>
            </div>
            <div className="px-3 py-2 flex items-center justify-between gap-2">
              <span className="text-[#64748b] font-semibold shrink-0">IFSC Code</span>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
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
        </div>

        {/* Option 2: Company PhonePe / UPI QR Code */}
        <div className="md:col-span-5 bg-white rounded-xl border border-[#e2e8f0] flex flex-col overflow-hidden">
          <div className="px-3 py-2 bg-[#f8fafc] border-b border-[#e2e8f0] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-[#0b1e3f] uppercase tracking-wide">
              <QrCode className="h-3.5 w-3.5 text-[#7c3aed]" />
              Option 2: Scan &amp; Pay QR
            </span>
            <span className="text-[10px] font-bold text-[#6d28d9]">UPI / PhonePe</span>
          </div>
          <div className="p-3 flex-1 flex flex-col items-center justify-center text-center gap-2">
            <button
              type="button"
              onClick={() => setQrZoomOpen(true)}
              className="group relative rounded-xl border border-[#e2e8f0] bg-white p-1.5 shadow-2xs hover:border-[#7c3aed] transition-colors cursor-pointer"
              title="Click to enlarge QR code"
            >
              <img
                src={COMPANY_BANK_DETAILS.qrImageUrl}
                alt="Javitri Trading Service Private Limited PhonePe QR Code"
                className="w-36 sm:w-40 h-auto max-h-52 object-contain rounded-lg mx-auto"
              />
              <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#6d28d9]">
                <ZoomIn className="h-3 w-3" /> Tap to Enlarge
              </span>
            </button>
            <a
              href={COMPANY_BANK_DETAILS.qrImageUrl}
              download="Javitri-Trading-PhonePe-QR.jpg"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#f8fafc] hover:bg-purple-50 border border-[#cbd5e1] text-[10px] font-bold text-[#0b1e3f] transition-colors"
            >
              <Download className="h-3 w-3 text-[#7c3aed]" /> Download QR
            </a>
          </div>
        </div>
      </div>

      {/* Mandatory English Note */}
      <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 space-y-2 text-xs text-[#78350f]">
        <div className="flex items-start gap-2 leading-relaxed">
          <Info className="h-4 w-4 text-[#b45309] shrink-0 mt-0.5" />
          <p>
            <strong>Note:</strong> Please make the payment using either the company bank account or PhonePe QR code above and share your payment screenshot on WhatsApp at{' '}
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

      {/* Enlarged QR Modal */}
      {qrZoomOpen && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setQrZoomOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-[#e2e8f0] max-w-sm w-full p-4 space-y-3 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#f1f5f9]">
              <p className="text-xs font-black text-[#0b1e3f] uppercase tracking-wide">
                Scan &amp; Pay — Company QR
              </p>
              <button
                type="button"
                onClick={() => setQrZoomOpen(false)}
                className="p-1 rounded-lg text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={COMPANY_BANK_DETAILS.qrImageUrl}
              alt="Javitri Trading Service Private Limited PhonePe QR Code"
              className="w-full max-h-[65vh] object-contain rounded-xl border border-[#e2e8f0]"
            />
            {amountLabel && (
              <div className="text-center space-y-0.5">
                <p className="text-xs font-extrabold text-[#0b1e3f]">
                  Payable Amount: <span className="text-[#059669]">{amountLabel}</span>
                </p>
                {gstBreakdown && gstBreakdown.isGstApplicable && (
                  <p className="text-[11px] text-[#64748b] font-semibold">
                    ({gstBreakdown.baseFormatted} + {gstBreakdown.gstRatePercent}% GST {gstBreakdown.gstFormatted})
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <a
                href={COMPANY_BANK_DETAILS.qrImageUrl}
                download="Javitri-Trading-PhonePe-QR.jpg"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0b1e3f] !text-white text-xs font-bold"
              >
                <Download className="h-3.5 w-3.5 !text-white" /> Download QR
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

import React, { useEffect, useState } from 'react'
import { CalendarClock, X } from 'lucide-react'

const NOTICE_COPY = {
  en: {
    tabLabel: 'English',
    eyebrow: 'Important Operational Schedule',
    heading: '3 Months Tenure · Saturday & Sunday Off · Market Holidays Closed',
    badge: 'Mon – Fri Operational',
    body: (
      <p>
        Every active plan has a <strong>3-month duration</strong>. <strong>Saturday &amp; Sunday are off</strong>, and on{' '}
        <strong>market holidays or days when the market is closed</strong>, no return/payout amount is credited. On all remaining active market days during the 3-month tenure, payouts are processed as per plan terms.
      </p>
    ),
    closeBtn: 'Understood & Close',
  },
  hi: {
    tabLabel: 'हिंदी',
    eyebrow: 'महत्वपूर्ण सूचना',
    heading: '3 महीने की अवधि · शनिवार एवं रविवार अवकाश · मार्केट हॉलिडे बंद',
    badge: 'सोमवार – शुक्रवार कार्यदिवस',
    body: (
      <p>
        प्रत्येक सक्रिय प्लान की अवधि <strong>3 महीने (3 Months)</strong> की रहेगी। <strong>शनिवार और रविवार अवकाश (Off)</strong> रहेगा, तथा{' '}
        <strong>छुट्टी (Holiday) व बाज़ार बंद होने पर</strong> आपको उस दिन कोई राशि/रिटर्न नहीं मिलेगा। बाकी सभी कार्यदिवसों पर 3 महीने तक नियमानुसार राशि मिलती रहेगी।
      </p>
    ),
    closeBtn: 'समझ गया · बंद करें',
  },
}

/**
 * Operational schedule notice popup shown when opening the public website.
 * Defaults to the English tab and closes via cross button, backdrop click, or Escape key.
 */
export default function ScheduleNoticeModal({ isOpen, onClose }) {
  const [activeTab, setActiveTab] = useState('en')

  useEffect(() => {
    if (!isOpen) return
    setActiveTab('en')
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const copy = NOTICE_COPY[activeTab] || NOTICE_COPY.en

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-notice-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-xl rounded-3xl border-2 border-[#d4af37]/70 bg-gradient-to-br from-[#fffdf5] via-white to-[#f8fafc] p-5 sm:p-7 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top royal gold accent */}
        <div className="absolute top-0 left-0 right-0 h-1.5 royal-gold-line" />

        {/* Cross Close Button */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Close notice popup"
          className="absolute top-4 right-4 h-8 w-8 rounded-full flex items-center justify-center text-[#64748b] hover:text-[#0b1e3f] hover:bg-[#f1f5f9] transition-colors cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Language Tabs (Default: English) */}
        <div className="inline-flex items-center rounded-xl bg-white border border-[#e2e8f0] p-1 shadow-2xs mb-4">
          {['en', 'hi'].map((tabKey) => (
            <button
              key={tabKey}
              type="button"
              onClick={() => setActiveTab(tabKey)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                activeTab === tabKey
                  ? 'bg-gradient-to-r from-[#b45309] to-[#d4af37] !text-white shadow-xs'
                  : 'text-[#475569] hover:text-[#0b1e3f]'
              }`}
            >
              {NOTICE_COPY[tabKey].tabLabel}
            </button>
          ))}
        </div>

        {/* Notice Header */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2.5 pr-6">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#0b1e3f] border border-[#d4af37] flex items-center justify-center shrink-0 mt-0.5">
                <CalendarClock className="h-5 w-5 text-[#f3d476]" />
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-[#b45309]">
                  {copy.eyebrow}
                </p>
                <h2
                  id="schedule-notice-modal-title"
                  className="text-sm sm:text-base font-black text-[#0b1e3f] mt-0.5 leading-snug"
                >
                  {copy.heading}
                </h2>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-[11px] font-black bg-[#0b1e3f] text-[#f3d476] border border-[#d4af37]/50 shrink-0">
              {copy.badge}
            </span>
          </div>

          {/* Notice Body */}
          <div className="rounded-2xl bg-white border border-[#e2e8f0] p-4 text-xs sm:text-sm text-[#334155] leading-relaxed">
            {copy.body}
          </div>
        </div>

        {/* Footer Action */}
        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2.5 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#1d4ed8] to-[#2563eb] hover:from-[#1e40af] hover:to-[#1d4ed8] !text-white shadow-sm transition-all cursor-pointer"
          >
            <span className="!text-white">{copy.closeBtn}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

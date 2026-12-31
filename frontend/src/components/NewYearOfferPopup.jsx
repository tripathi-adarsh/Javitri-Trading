import React, { useState, useEffect, useRef } from 'react'
import { X, Sparkles, Gift, Clock, Copy, Check, ArrowRight } from 'lucide-react'

/* Countdown helpers */
function getTimeLeft(endDate) {
  const diff = new Date(endDate) - new Date()
  if (diff <= 0) return null
  const totalSec = Math.floor(diff / 1000)
  const hours    = Math.floor(totalSec / 3600)
  const mins     = Math.floor((totalSec % 3600) / 60)
  const secs     = totalSec % 60
  return { hours, mins, secs }
}

function pad(n) { return String(n).padStart(2, '0') }

export default function NewYearOfferPopup({ offer, onClose, onRegisterClick }) {
  const [copied, setCopied]     = useState(false)
  const [timeLeft, setTimeLeft] = useState(() => getTimeLeft(offer.endsAt))
  const [visible, setVisible]   = useState(false)
  const timerRef = useRef(null)

  /* Fade-in on mount */
  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 60)
    return () => clearTimeout(t)
  }, [])

  /* Live countdown */
  useEffect(() => {
    timerRef.current = setInterval(() => {
      const tl = getTimeLeft(offer.endsAt)
      setTimeLeft(tl)
      if (!tl) { clearInterval(timerRef.current); onClose() }
    }, 1000)
    return () => clearInterval(timerRef.current)
  }, [offer.endsAt, onClose])

  const handleCopy = () => {
    if (!offer.offerCode) return
    navigator.clipboard?.writeText(offer.offerCode).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  const handleClose = () => {
    setVisible(false)
    setTimeout(onClose, 300)
  }

  /* Decorative particles */
  const particles = [
    { width: 10, height: 10, background: '#fbbf24', top: '8%',  left: '12%',  animationDelay: '0s',   animationDuration: '1.4s' },
    { width: 8,  height: 8,  background: '#f43f5e', top: '15%', left: '78%',  animationDelay: '0.3s', animationDuration: '1.2s' },
    { width: 12, height: 12, background: '#34d399', top: '72%', left: '8%',   animationDelay: '0.6s', animationDuration: '1.6s' },
    { width: 7,  height: 7,  background: '#818cf8', top: '80%', left: '88%',  animationDelay: '0.9s', animationDuration: '1.1s' },
    { width: 9,  height: 9,  background: '#fb923c', top: '40%', left: '5%',   animationDelay: '0.2s', animationDuration: '1.3s' },
    { width: 11, height: 11, background: '#38bdf8', top: '55%', left: '92%',  animationDelay: '0.7s', animationDuration: '1.5s' },
  ]

  const color = offer.themeColor || '#1d4ed8'

  return (
    <div
      className={`fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm transition-opacity duration-300 ${visible ? 'opacity-100' : 'opacity-0'}`}
      onClick={handleClose}
    >
      <div
        className={`relative w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden transition-all duration-300 ${visible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'}`}
        onClick={e => e.stopPropagation()}
      >
        {/* Particles */}
        {particles.map((p, i) => (
          <span key={i} className="absolute rounded-full animate-ping opacity-70" style={p} />
        ))}

        {/* Gradient Header */}
        <div className="relative px-6 pt-6 pb-10 text-center overflow-hidden"
          style={{ background: `linear-gradient(135deg, #0b1e3f 0%, ${color} 60%, #0b1e3f 100%)` }}>
          {/* Stars */}
          <div className="absolute inset-0 opacity-20 pointer-events-none select-none" aria-hidden>
            {['✦','✧','✦','✧','✦','✧','✦','✧'].map((s, i) => (
              <span key={i} className="absolute text-white text-xs"
                style={{ top: `${10 + (i * 9) % 70}%`, left: `${5 + (i * 13) % 90}%` }}>
                {s}
              </span>
            ))}
          </div>

          {/* Close */}
          <button
            type="button"
            onClick={handleClose}
            className="absolute top-3 right-3 h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 hover:text-white transition-colors z-10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Badge */}
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 text-[#0b1e3f] text-[11px] font-black uppercase tracking-widest shadow-md mb-3">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            {offer.title}
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
          </div>

          {/* Headline */}
          <h2 className="text-4xl font-black text-white leading-tight mb-1">
            {offer.emoji} {offer.discountText}
          </h2>
          <p className="text-sm font-bold text-amber-300 mb-0.5">{offer.subtitle}</p>
          <p className="text-xs text-white/70 font-medium">Javitri Trading Service Pvt. Ltd.</p>
          <div className="flex justify-center gap-2 mt-3 text-xl" aria-hidden>🎇 🎆 🥂 🎆 🎇</div>
        </div>

        {/* Wave */}
        <div className="relative -mt-5 z-10">
          <svg viewBox="0 0 400 24" className="w-full" fill="white" xmlns="http://www.w3.org/2000/svg">
            <path d="M0,0 C100,24 300,24 400,0 L400,24 L0,24 Z" />
          </svg>
        </div>

        {/* Body */}
        <div className="px-6 pb-6 -mt-2 space-y-4">
          {/* Duration */}
          <div className="flex items-center gap-2.5 p-3.5 rounded-2xl bg-blue-50 border border-blue-200">
            <Clock className="h-5 w-5 text-[#1d4ed8] shrink-0" />
            <div>
              <p className="text-[11px] font-black uppercase tracking-wide text-[#1d4ed8]">Offer Duration</p>
              <p className="text-xs font-bold text-[#0b1e3f]">
                {new Date(offer.startsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })} IST
                {' — '}
                {new Date(offer.endsAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: true })} IST
              </p>
            </div>
          </div>

          {/* Countdown */}
          {timeLeft && (
            <div className="text-center">
              <p className="text-[11px] font-black uppercase tracking-widest text-[#64748b] mb-2">Offer Ends In</p>
              <div className="flex items-center justify-center gap-2">
                {[{ value: timeLeft.hours, label: 'HRS' }, { value: timeLeft.mins, label: 'MIN' }, { value: timeLeft.secs, label: 'SEC' }].map(({ value, label }, i) => (
                  <React.Fragment key={label}>
                    {i > 0 && <span className="text-2xl font-black text-[#0b1e3f] -mt-3">:</span>}
                    <div className="flex flex-col items-center">
                      <div className="w-16 h-14 rounded-2xl flex items-center justify-center shadow-md"
                        style={{ background: `linear-gradient(to bottom, ${color}, ${color}cc)` }}>
                        <span className="text-2xl font-black text-white font-mono">{pad(value)}</span>
                      </div>
                      <span className="text-[9px] font-black text-[#64748b] mt-1 tracking-widest">{label}</span>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {/* Offer Code */}
          {offer.offerCode && (
            <div className="flex items-center gap-2 p-3 rounded-2xl bg-amber-50 border border-amber-300">
              <Gift className="h-5 w-5 text-[#b45309] shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-black uppercase tracking-wide text-[#b45309]">Offer Code</p>
                <p className="text-sm font-black text-[#0b1e3f] font-mono">{offer.offerCode}</p>
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="h-8 w-8 rounded-xl bg-amber-100 hover:bg-amber-200 flex items-center justify-center text-[#b45309] cursor-pointer"
                title="Copy code"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              </button>
            </div>
          )}

          {/* Note */}
          {offer.note && (
            <p className="text-[11px] text-[#64748b] text-center font-medium leading-relaxed">{offer.note}</p>
          )}

          {/* CTAs */}
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => { handleClose(); if (onRegisterClick) onRegisterClick() }}
              className="flex items-center justify-center gap-1.5 py-3 rounded-2xl font-black text-sm text-white shadow-md hover:-translate-y-0.5 transition-all cursor-pointer"
              style={{ background: `linear-gradient(90deg, #b45309, ${color})` }}
            >
              <span>Register Now</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="flex items-center justify-center py-3 rounded-2xl font-bold text-sm bg-white border-2 border-[#cbd5e1] text-[#475569] hover:border-[#0b1e3f] hover:text-[#0b1e3f] transition-all cursor-pointer"
            >
              Maybe Later
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

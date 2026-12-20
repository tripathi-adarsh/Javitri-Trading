import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronDown, CalendarClock, HelpCircle,
  MessageSquare, PhoneCall, ArrowRight, Globe2, AlertTriangle, CheckCircle2
} from 'lucide-react'
import { api } from '../utils/api.js'
import { useLang } from '../context/LanguageContext.jsx'

const FALLBACK_FAQS = [
  {
    id: 'faq-1',
    questionEn: 'Will the plan amount be returned after 3 months?',
    questionHi: 'क्या प्लान का अमाउंट 3 महीने बाद वापस मिलेगा?',
    answerEn: 'No. After purchasing a plan, the base plan amount is not returned separately after 3 months. Instead, you receive the daily payout amount in your wallet for 3 months on all days the stock market remains open (Monday to Friday, excluding market holidays).',
    answerHi: 'नहीं, प्लान लेने के बाद मूल राशि 3 महीने बाद अलग से वापस नहीं मिलती है। आपको 3 महीने तक (जिस-जिस दिन मार्केट खुला रहेगा — सोमवार से शुक्रवार, छुट्टियों को छोड़कर) आपके वॉलेट में रोज़ाना तय दैनिक पेआउट राशि मिलती रहेगी।',
    needsConfirmation: false,
  },
  {
    id: 'faq-2',
    questionEn: 'What is the guarantee on returns and company authenticity?',
    questionHi: 'रिटर्न की गारंटी क्या है और कंपनी कितनी विश्वसनीय है?',
    answerEn: 'Yes, JAVITRI TRADING SERVICE PRIVATE LIMITED is a government-registered corporate company (CIN: U66190GJ2026PTC183862, GSTIN: 09AAHCJ6166E1ZD, Startup India: DIPP291171). You can verify our company registration details directly on official government portals (MCA / GST).',
    answerHi: 'हाँ, JAVITRI TRADING SERVICE PRIVATE LIMITED एक सरकारी पंजीकृत कंपनी है (CIN: U66190GJ2026PTC183862, GSTIN: 09AAHCJ6166E1ZD, Startup India: DIPP291171)। आप कंपनी का रजिस्ट्रेशन विवरण आधिकारिक सरकारी पोर्टल (MCA / GST) पर चेक कर सकते हैं।',
    needsConfirmation: false,
  },
  {
    id: 'faq-3',
    questionEn: 'What is the daily payout request and payment timing?',
    questionHi: 'डेली पेआउट (Daily Payout) रिक्वेस्ट और पेमेंट मिलने का समय क्या है?',
    answerEn: 'Daily credits post to your wallet at 9:00 AM IST on active market days. You can submit a withdrawal request for your wallet amount from 9:00 AM to 6:00 PM IST, and as per your submitted request, the payment is credited to your verified bank account on the same day before 7:00 PM IST.',
    answerHi: 'सक्रिय मार्केट दिनों में सुबह 9:00 बजे (IST) आपके वॉलेट में राशि क्रेडिट होती है। आप अपने वॉलेट की राशि को सुबह 9:00 बजे से शाम 6:00 बजे तक रिक्वेस्ट कर सकते हैं, और आपकी रिक्वेस्ट के अनुसार पेमेंट उसी दिन शाम 7:00 बजे से पहले-पहले आपके बैंक खाते में मिल जाएगा।',
    needsConfirmation: false,
  },
  {
    id: 'faq-4',
    questionEn: 'How much benefit will I get from a plan?',
    questionHi: 'मुझे प्लान लेने से कितना फायदा मिलेगा?',
    answerEn: 'Your daily payout benefit depends directly on the plan you purchase. You can clearly check the plan price, daily payout figure, and complete details for every plan in the Plans section of our website.',
    answerHi: 'आप जो प्लान खरीदेंगे, उसी के हिसाब से आपको दैनिक पेआउट मिलेगा। हर प्लान की कीमत और दैनिक राशि आप वेबसाइट के "Plans" सेक्शन में साफ-साफ देख सकते हैं।',
    needsConfirmation: false,
  },
  {
    id: 'faq-5',
    questionEn: 'Can I upgrade my plan a few days after buying Plan 1?',
    questionHi: 'क्या मैं प्लान 1 खरीदने के कुछ दिन बाद अपना प्लान अपग्रेड (Upgrade) कर सकता हूँ?',
    answerEn: 'Yes, absolutely! You can upgrade your active plan to any higher plan at any time by paying only the difference amount. Once the upgrade is verified, you will start receiving the daily payout amount according to your upgraded plan.',
    answerHi: 'बिलकुल, आप कभी भी अपना सक्रिय प्लान उच्च प्लान में अपग्रेड कर सकते हैं (केवल अंतर राशि का भुगतान करके)। जब आपका प्लान अपग्रेड हो जाएगा, तो आपको अपग्रेडेड प्लान के अनुसार दैनिक राशि मिलने लगेगी।',
    needsConfirmation: false,
  },
  {
    id: 'faq-6',
    questionEn: 'After upgrading a plan, will the 3-month duration restart from the upgrade date?',
    questionHi: 'प्लान अपग्रेड करने के बाद क्या अपग्रेड वाली तारीख से फिर से 3 महीने तक पैसा मिलेगा?',
    answerEn: 'No. The 3-month duration does not restart from the upgrade date. The 3-month tenure is counted continuously from the original start date of your running plan.',
    answerHi: 'नहीं, अपग्रेड की तारीख से नया 3 महीने का समय शुरू नहीं होता है। आपका जो प्लान पहले से चल रहा है, उसी शुरुआती तारीख से पूरे 3 महीने गिने जाएंगे।',
    needsConfirmation: false,
  },
  {
    id: 'faq-7',
    questionEn: 'Where should I ask if I have any question or query?',
    questionHi: 'अगर कोई सवाल या समस्या (Query) हो, तो कहाँ संपर्क करें?',
    answerEn: 'You can visit the Contact Us page directly on our website and send us your question or query. Our team will contact and assist you within 24 hours.',
    answerHi: 'आप सीधे वेबसाइट पर जाकर "Contact Us" पेज पर अपना सवाल या क्वेरी हमें भेज सकते हैं। हमारी टीम आपसे 24 घंटे के अंदर संपर्क कर लेगी।',
    needsConfirmation: false,
  },
  {
    id: 'faq-8',
    questionEn: 'Will I receive daily payouts on Saturday, Sunday, or Market Holidays?',
    questionHi: 'क्या शनिवार, रविवार या मार्केट छुट्टी (Holiday) वाले दिन भी पैसा मिलेगा?',
    answerEn: 'No. Saturday and Sunday are weekly market offs, and on any exchange/public holiday or market closure day, no daily payout is credited. On all remaining open market days within your 3-month tenure, payouts continue normally—and an advance notice appears in your Client Profile 1 day before and on the closed day.',
    answerHi: 'नहीं। शनिवार और रविवार को मार्केट बंद (Off) रहता है, तथा किसी भी मार्केट हॉलिडे या बाज़ार बंद होने वाले दिन आपको राशि नहीं मिलेगी। बाकी खुले बाज़ार दिनों में 3 महीने तक राशि मिलती रहेगी—और छुट्टी/शनि-रवि से 1 दिन पहले व उसी दिन आपके प्रोफाइल में सूचना भी दिखेगी।',
    needsConfirmation: false,
  },
  {
    id: 'faq-9',
    questionEn: 'How is plan payment processed, and when do daily wallet credits start?',
    questionHi: 'प्लान का पेमेंट कैसे होता है और वॉलेट में पैसा आना कब शुरू होता है?',
    answerEn: 'You can pay via the official Company Bank Account (NEFT/IMPS/RTGS) or the Company PhonePe UPI QR code shown in the Plan Registration form, and enter your Transaction / UTR ID. Once both your KYC verification and plan payment are approved, daily 9:00 AM IST wallet credits begin from the next operational market day.',
    answerHi: 'प्लान फॉर्म में दिए गए कंपनी के आधिकारिक बैंक अकाउंट या PhonePe QR कोड पर पेमेंट करके अपना Transaction / UTR ID सबमिट करें। जब आपकी KYC वेरिफिकेशन और प्लान पेमेंट दोनों कन्फर्म हो जाते हैं, तब अगले कार्यदिवस से सुबह 9:00 बजे वॉलेट में क्रेडिट शुरू हो जाता है।',
    needsConfirmation: false,
  },
  {
    id: 'faq-10',
    questionEn: 'Can I cancel my plan or request early withdrawal before 3 months?',
    questionHi: 'क्या 3 महीने से पहले प्लान कैंसिल या समय-पूर्व निकासी (Early Withdrawal) कर सकते हैं?',
    answerEn: 'Any request for plan cancellation or early settlement before completing the 3-month cycle must be submitted in writing through our official Contact / Admin channel. Applicable deductions, notice periods, and final settlement calculations depend on your signed written agreement—please confirm exact terms with our Compliance Desk before submitting.',
    answerHi: '3 महीने पूरे होने से पहले प्लान कैंसिल या समय-पूर्व निकासी के लिए आपको आधिकारिक माध्यम से लिखित अनुरोध (Written Request) देना होता है। इस पर लागू शर्तें और कटौती आपके हस्ताक्षरित अनुबंध के अनुसार तय होती हैं—अनुरोध करने से पहले एडमिन/सपोर्ट टीम से शर्तों की पुष्टि जरूर कर लें।',
    needsConfirmation: true,
  },
]

const WHATSAPP_URL = 'https://wa.me/919022487800'

export default function FaqSection({ id = 'faq', compactHeader = false }) {
  const { lang } = useLang()
  const [faqs, setFaqs] = useState(FALLBACK_FAQS)
  const [viewLang, setViewLang] = useState(lang === 'hi' ? 'hi' : 'en')
  const [openId, setOpenId] = useState(FALLBACK_FAQS[0]?.id || null)

  useEffect(() => {
    setViewLang(lang === 'hi' ? 'hi' : 'en')
  }, [lang])

  useEffect(() => {
    let mounted = true
    api.public.faqs()
      .then(res => {
        const list = res?.data?.faqs
        if (mounted && Array.isArray(list) && list.length > 0) {
          setFaqs(list)
          setOpenId(prev => (list.some(item => item.id === prev) ? prev : list[0].id))
        }
      })
      .catch(() => {})
    return () => { mounted = false }
  }, [])

  // SEO JSON-LD structured data for Google Rich Results
  const jsonLd = useMemo(() => ({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map(item => ({
      '@type': 'Question',
      name: viewLang === 'hi' ? item.questionHi : item.questionEn,
      acceptedAnswer: {
        '@type': 'Answer',
        text: viewLang === 'hi' ? item.answerHi : item.answerEn,
      },
    })),
  }), [faqs, viewLang])

  const isHi = viewLang === 'hi'

  return (
    <section
      id={id}
      aria-labelledby="faq-section-heading"
      className="py-14 sm:py-20 bg-white border-t border-b border-[#e2e8f0] relative overflow-hidden"
    >
      {/* Subtle Regal Imperial Gold top accent line */}
      <div
        className="absolute top-0 left-0 right-0 h-[3px]"
        style={{ background: 'linear-gradient(90deg, #0b1e3f 0%, #d4af37 50%, #0b1e3f 100%)' }}
      />

      {/* SEO FAQPage Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7 sm:space-y-9">
        {/* Section Heading + Hindi / English Toggle */}
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-gradient-to-r from-[#0b1e3f] via-[#132c57] to-[#0b1e3f] border border-[#d4af37]/60 shadow-xs">
              <HelpCircle className="h-3.5 w-3.5 text-[#f3d476]" />
              <span className="text-[11px] font-black uppercase tracking-[0.16em] text-[#f3d476]">
                {isHi ? 'क्लाइंट सहायता केंद्र' : 'Client Knowledge Desk'}
              </span>
            </div>

            <h2
              id="faq-section-heading"
              className={`${compactHeader ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'} font-black text-[#0b1e3f] tracking-tight`}
            >
              {isHi ? 'अक्सर पूछे जाने वाले प्रश्न' : 'Frequently Asked Questions'}
            </h2>
            <p className="text-xs sm:text-sm text-[#475569] leading-relaxed">
              {isHi ? (
                <>
                  <strong className="text-[#0b1e3f]">JAVITRI TRADING SERVICE PRIVATE LIMITED</strong> के प्लान, समय सारणी, अपग्रेड, पेआउट और नियमों से जुड़े प्रमुख प्रश्नों के स्पष्ट उत्तर।
                </>
              ) : (
                <>
                  Clear answers to the most common client questions about plans, payouts, upgrades, and schedule at{' '}
                  <strong className="text-[#0b1e3f]">JAVITRI TRADING SERVICE PRIVATE LIMITED</strong>.
                </>
              )}
            </p>
          </div>

          {/* Language Toggle: English | हिन्दी */}
          <div className="inline-flex items-center gap-1 bg-[#f8fafc] p-1.5 rounded-xl border border-[#cbd5e1] self-start md:self-auto shrink-0 shadow-2xs">
            <Globe2 className="h-4 w-4 text-[#b45309] ml-1.5 mr-1 shrink-0" />
            {[
              { key: 'en', label: 'English' },
              { key: 'hi', label: 'हिन्दी' },
            ].map(opt => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setViewLang(opt.key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  viewLang === opt.key
                    ? 'bg-gradient-to-r from-[#b45309] to-[#d4af37] !text-white shadow-xs'
                    : 'text-[#475569] hover:text-[#0b1e3f]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* IMPORTANT OPERATIONAL SCHEDULE NOTICE (Adapts to selected English / Hindi language) */}
        <div className="rounded-3xl border-2 border-[#d4af37]/60 bg-gradient-to-br from-[#fffdf5] via-white to-[#f8fafc] p-5 sm:p-6 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-[#0b1e3f] border border-[#d4af37] flex items-center justify-center shrink-0">
                <CalendarClock className="h-5 w-5 text-[#f3d476]" />
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-[#b45309]">
                  {isHi ? 'महत्वपूर्ण सूचना' : 'Important Operational Schedule'}
                </p>
                <h3 className="text-sm sm:text-base font-black text-[#0b1e3f]">
                  {isHi
                    ? '3 महीने की अवधि · शनिवार एवं रविवार अवकाश · मार्केट हॉलिडे बंद'
                    : '3 Months Tenure · Saturday & Sunday Off · Market Holidays Closed'}
                </h3>
              </div>
            </div>
            <span className="px-3 py-1 rounded-full text-[11px] font-black bg-[#0b1e3f] text-[#f3d476] border border-[#d4af37]/50">
              {isHi ? 'सोमवार – शुक्रवार कार्यदिवस' : 'Mon – Fri Operational'}
            </span>
          </div>

          <div className="rounded-2xl bg-white border border-[#e2e8f0] p-3.5 sm:p-4 text-xs sm:text-sm text-[#334155] leading-relaxed">
            {isHi ? (
              <p>
                प्रत्येक सक्रिय प्लान की अवधि <strong>3 महीने (3 Months)</strong> की रहेगी। <strong>शनिवार और रविवार अवकाश (Off)</strong> रहेगा, तथा <strong>छुट्टी (Holiday) व बाज़ार बंद होने पर</strong> आपको उस दिन कोई राशि/रिटर्न नहीं मिलेगा। बाकी सभी कार्यदिवसों पर 3 महीने तक नियमानुसार राशि मिलती रहेगी।
              </p>
            ) : (
              <p>
                Every active plan has a <strong>3-month duration</strong>. <strong>Saturday &amp; Sunday are off</strong>, and on <strong>market holidays or days when the market is closed</strong>, no return/payout amount is credited. On all remaining active market days during the 3-month tenure, payouts are processed as per plan terms.
              </p>
            )}
          </div>
        </div>

        {/* Clean Accordion List (No Category Tabs) */}
        <div className="space-y-3" role="list">
          {faqs.map((item, idx) => {
            const isOpen = openId === item.id
            const panelId = `faq-panel-${item.id}`
            const btnId = `faq-btn-${item.id}`
            const questionText = isHi ? item.questionHi : item.questionEn
            const answerText = isHi ? item.answerHi : item.answerEn
            return (
              <div
                key={item.id}
                role="listitem"
                className={`rounded-2xl border transition-all duration-300 bg-white overflow-hidden ${
                  isOpen
                    ? 'border-[#d4af37] shadow-md ring-1 ring-[#d4af37]/30'
                    : 'border-[#e2e8f0] hover:border-[#cbd5e1] shadow-2xs'
                }`}
              >
                <button
                  id={btnId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-3 text-left hover:bg-[#f8fafc]/80 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 sm:gap-4 min-w-0 flex-1">
                    <span className={`h-7 w-7 rounded-lg text-xs font-black flex items-center justify-center shrink-0 transition-colors ${
                      isOpen
                        ? 'bg-[#0b1e3f] text-[#f3d476] border border-[#d4af37]'
                        : 'bg-[#f8fafc] text-[#0b1e3f] border border-[#e2e8f0]'
                    }`}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>

                    <p className="text-sm sm:text-base font-extrabold text-[#0b1e3f] leading-snug">
                      {questionText}
                    </p>
                  </div>

                  <span className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 transition-all duration-300 ${
                    isOpen ? 'bg-[#0b1e3f] text-[#f3d476] rotate-180' : 'bg-[#f8fafc] text-[#64748b]'
                  }`}>
                    <ChevronDown className="h-4 w-4" />
                  </span>
                </button>

                {/* Smooth Accordion Expand / Collapse */}
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={btnId}
                  className={`grid transition-all duration-300 ease-in-out ${
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="px-4 sm:px-6 pb-5 pt-3 border-t border-[#f1f5f9] bg-gradient-to-b from-[#f8fafc]/60 to-white space-y-3 sm:pl-17">
                      <p className="text-xs sm:text-sm text-[#334155] leading-relaxed">
                        {answerText}
                      </p>

                      {item.needsConfirmation && (
                        <div className="rounded-xl bg-blue-50/70 border border-blue-200 px-3 py-2 flex items-start gap-2 text-[11px] text-[#1e3a8a]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#1d4ed8]" />
                          <p>
                            {isHi
                              ? 'पुष्टि सूचना: समय-पूर्व निकासी या कैंसिलेशन से जुड़ी शर्तें आपके लिखित समझौते के अनुसार तय होती हैं—आवेदन से पहले एडमिन टीम से पुष्टि अवश्य करें।'
                              : 'Confirmation Note: Early withdrawal or cancellation deductions depend on your signed written agreement—please confirm exact terms with our team prior to submitting.'}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Bottom "Still Have Questions?" CTA Card */}
        <div className="rounded-3xl bg-gradient-to-br from-[#0b1e3f] via-[#0f2744] to-[#0a192f] border-2 border-[#d4af37]/70 p-6 sm:p-10 text-center text-white shadow-xl relative overflow-hidden">
          <div
            className="absolute top-0 left-0 right-0 h-1"
            style={{ background: 'linear-gradient(90deg, #b45309 0%, #f3d476 50%, #b45309 100%)' }}
          />
          <div className="max-w-2xl mx-auto space-y-4">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-[#d4af37]/50 text-[11px] font-black uppercase tracking-wider text-[#f3d476]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              {isHi ? 'सोमवार–शुक्रवार · सुबह 9:00 – शाम 6:00 (IST)' : 'Mon–Fri · 09:00 AM – 06:00 PM IST'}
            </span>
            <h3 className="text-2xl sm:text-3xl font-black !text-white tracking-tight">
              {isHi ? 'अभी भी कोई सवाल है?' : 'Still Have Questions?'}
            </h3>
            <p className="text-xs sm:text-sm !text-slate-200 leading-relaxed">
              {isHi
                ? 'यदि आपका कोई प्रश्न या क्वेरी है, तो सीधे Contact Us पेज पर जाकर हमें संदेश भेजें—हमारी टीम आपसे 24 घंटे के अंदर संपर्क कर लेगी।'
                : 'Have a question or query about plans, payouts, or upgrades? Send us a message on the Contact Us page and our team will contact you within 24 hours.'}
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <Link
                to="/contact"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl font-black text-sm bg-gradient-to-r from-[#b45309] via-[#d4af37] to-[#b45309] !text-[#0b1e3f] hover:brightness-105 shadow-lg transition-all"
              >
                <PhoneCall className="h-4 w-4" />
                <span>{isHi ? 'Contact Us (संपर्क करें)' : 'Contact Us'}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href={WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl font-bold text-sm bg-white/10 hover:bg-white/20 border border-white/25 !text-white transition-all"
              >
                <MessageSquare className="h-4 w-4 text-[#f3d476]" />
                <span>{isHi ? 'WhatsApp सहायता' : 'WhatsApp Support'}</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

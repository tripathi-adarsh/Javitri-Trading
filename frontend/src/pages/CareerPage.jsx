import React, { useEffect, useState } from 'react'
import {
  Briefcase, Download, Send, CheckCircle2, AlertCircle, Upload,
  Clock, GraduationCap, Award, TrendingUp, Calendar, Building2, User, FileText
} from 'lucide-react'
import { api } from '../utils/api.js'

const DEFAULT_INCENTIVE_SLABS = [
  { id: 's1', title: '1 Lakh – 5 Lakh',   minAmountInr: 100000,  maxAmountInr: 500000,  ratePercent: 2 },
  { id: 's2', title: '5 Lakh – 10 Lakh',  minAmountInr: 500001,  maxAmountInr: 1000000, ratePercent: 5 },
  { id: 's3', title: '10 Lakh – 25 Lakh', minAmountInr: 1000001, maxAmountInr: 2500000, ratePercent: 8 },
  { id: 's4', title: '25 Lakh – 50 Lakh', minAmountInr: 2500001, maxAmountInr: 5000000, ratePercent: 10 },
]

const DESIGNATIONS = [
  'Sales Executive / Business Development Executive',
  'Admin & Account Executive',
  'Sales Manager',
  'Team Leader',
  'Customer Support Executive',
  'Telecaller / Relationship Executive',
  'Other',
]

const EMPTY_FORM = {
  salutation: 'Mr.',
  fullName: '',
  mobile: '',
  email: '',
  designation: 'Sales Executive / Business Development Executive',
  department: 'Sales & Business Development',
  qualification: '12th Pass',
  experience: 'Fresher',
  address: '',
  city: '',
  state: 'Uttar Pradesh',
  postalCode: '',
  coverNote: '',
}

export default function CareerPage() {
  const [form, setForm] = useState(EMPTY_FORM)
  const [resume, setResume] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [submitted, setSubmitted] = useState(null)
  const [slabs, setSlabs] = useState(DEFAULT_INCENTIVE_SLABS)

  useEffect(() => {
    api.public.incentiveSlabs()
      .then(res => {
        if (Array.isArray(res?.data?.slabs) && res.data.slabs.length > 0) {
          setSlabs(res.data.slabs)
        }
      })
      .catch(() => {})
  }, [])

  const setField = (key, val) => {
    setForm(prev => {
      const next = { ...prev, [key]: val }
      if (key === 'designation') {
        next.department = /admin|account/i.test(val)
          ? 'Administration & Accounts Division'
          : (/support/i.test(val) ? 'Client Support & Operations' : 'Sales & Business Development')
      }
      return next
    })
    setError('')
  }

  const handleDownloadJD = () => {
    const url = api.public.careers.jobDescriptionUrl()
    const a = document.createElement('a')
    a.href = url
    a.download = 'Javitri-Job-Description-Sales-Executive.pdf'
    document.body.appendChild(a)
    a.click()
    a.remove()
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (form.fullName.trim().length < 2) {
      setError('Please enter your full name.')
      return
    }
    const digits = form.mobile.replace(/\D+/g, '').slice(-10)
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError('Please enter a valid 10-digit Indian mobile number.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Please enter a valid email address.')
      return
    }

    setSubmitting(true)
    try {
      const fd = new FormData()
      Object.entries({ ...form, mobile: digits }).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          fd.append(k, String(v).trim())
        }
      })
      if (resume) fd.append('resume', resume)

      const res = await api.public.careers.apply(fd)
      setSubmitted(res.data || { applicationNumber: 'Submitted' })
      setForm(EMPTY_FORM)
      setResume(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } catch (err) {
      setError(err?.message || 'Unable to submit application. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="bg-white overflow-x-hidden py-8 sm:py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-8 sm:space-y-10">

        {/* Clean White Header (No Colored Background) */}
        <section className="text-center space-y-3 sm:space-y-4 pb-6 sm:pb-8 border-b border-[#e2e8f0]">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider text-[#b45309] border border-[#fde68a] bg-white">
            <Briefcase className="h-3.5 w-3.5" /> Careers · Javitri Trading Service Pvt. Ltd.
          </span>
          <h1 className="text-2xl sm:text-4xl font-black text-[#0b1e3f] tracking-tight leading-tight">
            Join Our Growing Team
          </h1>
          <p className="text-xs sm:text-base text-[#475569] max-w-2xl mx-auto leading-relaxed">
            Build your career in financial services with fixed monthly salary and special achievement rewards.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={handleDownloadJD}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-xs sm:text-sm font-bold bg-white hover:bg-[#f8fafc] text-[#0b1e3f] border-2 border-[#0b1e3f] transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4 shrink-0" />
              <span>Download Job Description (PDF)</span>
            </button>
            <a
              href="#career-apply-form"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-xs sm:text-sm font-bold bg-[#0b1e3f] hover:bg-[#1d4ed8] !text-white transition-colors"
            >
              <span>Apply Now ↓</span>
            </a>
          </div>
        </section>

        {/* Confirmation Banner */}
        {submitted && (
          <div className="rounded-2xl border-2 border-[#059669] bg-white p-5 sm:p-6 text-center space-y-3">
            <div className="h-12 w-12 rounded-full border-2 border-[#059669] text-[#059669] flex items-center justify-center mx-auto">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="text-lg sm:text-xl font-black text-[#0b1e3f]">Application Submitted Successfully!</h2>
            <p className="text-xs sm:text-sm text-[#475569] max-w-lg mx-auto">
              Thank you for applying. Your application is now pending HR review and a notification has been sent to <strong>hr@javitritrading.com</strong>.
            </p>
            <div className="inline-flex flex-wrap items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#cbd5e1] text-xs font-bold text-[#334155]">
              <span>Application Ref:</span>
              <span className="font-mono font-black text-[#0b1e3f]">{submitted.applicationNumber}</span>
            </div>
            <div>
              <button
                type="button"
                onClick={() => setSubmitted(null)}
                className="text-xs font-bold text-[#1d4ed8] hover:underline cursor-pointer"
              >
                Submit Another Application
              </button>
            </div>
          </div>
        )}

        {/* Current Opening Card (Clean White) */}
        <section className="rounded-2xl border border-[#e2e8f0] bg-white overflow-hidden">
          <div className="px-4 py-4 sm:px-6 sm:py-5 border-b border-[#e2e8f0] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-widest text-[#059669]">
                Now Hiring · Full-Time
              </span>
              <h2 className="text-base sm:text-xl font-black text-[#0b1e3f] mt-0.5 leading-snug">
                Sales Executive / Business Development Executive
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDownloadJD}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-white hover:bg-[#f8fafc] text-[#0b1e3f] border border-[#cbd5e1] cursor-pointer shrink-0"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span>Download JD (5 Pages PDF)</span>
            </button>
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
                <GraduationCap className="h-4 w-4 text-[#1d4ed8] mb-1.5" />
                <p className="text-[#64748b] font-semibold">Qualification</p>
                <p className="font-bold text-[#0b1e3f] mt-0.5">12th Pass (Fresher / Exp)</p>
              </div>
              <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
                <Clock className="h-4 w-4 text-[#1d4ed8] mb-1.5" />
                <p className="text-[#64748b] font-semibold">Working Hours</p>
                <p className="font-bold text-[#0b1e3f] mt-0.5">9:30 AM – 6:30 PM</p>
              </div>
              <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
                <Calendar className="h-4 w-4 text-[#1d4ed8] mb-1.5" />
                <p className="text-[#64748b] font-semibold">Weekly Off</p>
                <p className="font-bold text-[#0b1e3f] mt-0.5">Sunday</p>
              </div>
              <div className="rounded-xl border border-[#e2e8f0] bg-white p-3.5">
                <TrendingUp className="h-4 w-4 text-[#059669] mb-1.5" />
                <p className="text-[#64748b] font-semibold">Monthly Target</p>
                <p className="font-bold text-[#0b1e3f] mt-0.5">Min. ₹1,00,000</p>
              </div>
            </div>

            <div className="rounded-xl border border-[#e2e8f0] bg-white p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 pb-2 border-b border-[#f1f5f9]">
                <p className="text-xs font-black uppercase tracking-wider text-[#b45309] flex items-center gap-1.5">
                  <Award className="h-4 w-4 shrink-0" /> Monthly Target Incentive Slabs
                </p>
                <span className="text-[11px] font-semibold text-[#64748b]">
                  Calculated every month on verified business
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
                {slabs.map(slab => (
                  <div key={slab.id} className="rounded-xl border border-[#fde68a] bg-amber-50/40 p-3 flex flex-col justify-between">
                    <div>
                      <p className="text-[11px] font-semibold text-[#64748b]">Monthly Target</p>
                      <p className="font-bold text-[#0b1e3f] mt-0.5">{slab.title}</p>
                      <p className="text-[11px] text-[#475569] mt-0.5">
                        ₹{Number(slab.minAmountInr || 0).toLocaleString('en-IN')} – {slab.maxAmountInr ? `₹${Number(slab.maxAmountInr).toLocaleString('en-IN')}` : 'Above'}
                      </p>
                    </div>
                    <p className="text-base font-black text-[#059669] mt-2">
                      {slab.ratePercent}% Incentive
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Employee Application Form (Clean White, Fully Mobile Responsive) */}
        <form
          id="career-apply-form"
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-8 space-y-6"
        >
          <div className="border-b border-[#e2e8f0] pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[#0b1e3f]">Employee Application Form</h2>
              <p className="text-xs sm:text-sm text-[#64748b] mt-0.5">
                Submit your details below. Our HR team will review your profile and share your Offer Letter &amp; ID Card.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-3 py-1.5 rounded-full border border-[#cbd5e1] text-[#334155] self-start shrink-0">
              <Building2 className="h-3.5 w-3.5 text-[#1d4ed8] shrink-0" /> hr@javitritrading.com
            </span>
          </div>

          {error && (
            <div className="rounded-xl border border-red-300 bg-white p-3.5 text-xs font-semibold text-red-700 flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Section 1: Personal & Position */}
          <div className="space-y-3.5">
            <h3 className="text-xs font-black uppercase tracking-wider text-[#0b1e3f] flex items-center gap-1.5">
              <User className="h-4 w-4 text-[#1d4ed8] shrink-0" /> Personal &amp; Position Details
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Title</label>
                <select
                  value={form.salutation}
                  onChange={e => setField('salutation', e.target.value)}
                  className="w-full rounded-xl px-3 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white font-semibold text-[#0f172a]"
                >
                  <option value="Mr.">Mr.</option>
                  <option value="Ms.">Ms.</option>
                  <option value="Mrs.">Mrs.</option>
                </select>
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Full Name *</label>
                <input
                  required
                  value={form.fullName}
                  onChange={e => setField('fullName', e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Mobile Number *</label>
                <input
                  required
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={form.mobile}
                  onChange={e => setField('mobile', e.target.value.replace(/\D+/g, '').slice(0, 10))}
                  placeholder="10-digit mobile number"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Email Address *</label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={e => setField('email', e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Position Applying For *</label>
                <select
                  value={form.designation}
                  onChange={e => setField('designation', e.target.value)}
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white font-semibold text-[#0f172a]"
                >
                  {DESIGNATIONS.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Highest Qualification</label>
                <input
                  value={form.qualification}
                  onChange={e => setField('qualification', e.target.value)}
                  placeholder="e.g. 12th Pass / Graduate"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Experience</label>
                <input
                  value={form.experience}
                  onChange={e => setField('experience', e.target.value)}
                  placeholder="e.g. Fresher / 2 Years in Sales"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-12">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">Full Address</label>
                <input
                  value={form.address}
                  onChange={e => setField('address', e.target.value)}
                  placeholder="House / Street / Locality"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">City</label>
                <input
                  value={form.city}
                  onChange={e => setField('city', e.target.value)}
                  placeholder="Fatehpur"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">State</label>
                <input
                  value={form.state}
                  onChange={e => setField('state', e.target.value)}
                  placeholder="Uttar Pradesh"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-bold text-[#475569] mb-1">PIN Code</label>
                <input
                  inputMode="numeric"
                  maxLength={6}
                  value={form.postalCode}
                  onChange={e => setField('postalCode', e.target.value.replace(/\D+/g, '').slice(0, 6))}
                  placeholder="212656"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Optional Documents */}
          <div className="space-y-3.5 pt-5 border-t border-[#e2e8f0]">
            <h3 className="text-xs font-black uppercase tracking-wider text-[#0b1e3f] flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-[#1d4ed8] shrink-0" /> Documents Upload (Optional)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <label className="flex items-center gap-3 p-3.5 rounded-xl border-2 border-dashed border-[#cbd5e1] hover:border-[#059669] bg-white cursor-pointer min-w-0">
                <Upload className="h-5 w-5 text-[#059669] shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-[#0b1e3f] truncate">
                    {resume ? resume.name : 'Resume / CV (PDF/Image)'}
                  </p>
                  <p className="text-[11px] text-[#64748b]">PDF, JPG, PNG · Max 5 MB</p>
                </div>
                <input
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={e => setResume(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[#475569] mb-1">Additional Note (Optional)</label>
            <textarea
              rows={3}
              value={form.coverNote}
              onChange={e => setField('coverNote', e.target.value)}
              placeholder="Tell us briefly about yourself or preferred joining date…"
              className="w-full rounded-xl px-3.5 py-2.5 text-sm sm:text-xs border border-[#cbd5e1] bg-white text-[#0f172a]"
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={handleDownloadJD}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-bold bg-white hover:bg-[#f8fafc] border border-[#cbd5e1] text-[#0b1e3f] cursor-pointer"
            >
              <Download className="h-4 w-4 shrink-0" /> Download Job Description (PDF)
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl text-sm font-bold bg-[#0b1e3f] hover:bg-[#1d4ed8] !text-white cursor-pointer disabled:opacity-50"
            >
              <Send className="h-4 w-4 shrink-0" />
              <span>{submitting ? 'Submitting…' : 'Submit Application'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

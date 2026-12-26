import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../../utils/api.js'

const offerFields = [
  ['offerName','Offer name'], ['offerDesignation','Designation'], ['department','Department'],
  ['joiningDate','Joining date','date'], ['salary','Monthly salary','number'],
  ['offerReference','Offer reference'], ['offerValidTill','Offer valid till','date'],
  ['workArrangement','Work arrangement'], ['workingSchedule','Working schedule'],
  ['weeklyOff','Weekly off'], ['probationPeriod','Probation period'], ['noticePeriod','Notice period'],
  ['offerIntroduction','Offer letter introduction','long'], ['offerMessage','Email text','long'],
  ['responsibilities','Responsibilities (up to 4 lines)','long'], ['offerTerms','HR terms (up to 3 lines)','long'],
  ['idName','ID card name'], ['idDesignation','ID card designation'], ['idCode','Employee ID'], ['idMobile','ID card mobile'],
]
const visitingFields = [
  ['visitingName','Card name'], ['visitingDesignation','Designation'], ['visitingMessage','Email text','long'],
]

function defaultEmailText(name, kind) {
  const attachment = kind === 'visiting'
    ? 'Your Visiting Card is attached.'
    : 'Please find your Offer Letter and Employee ID Card attached.'
  return [
    'Dear ' + (name || 'Employee') + ',', '', attachment, '',
    'Best Regards,', 'Javitri Trading Service Pvt Ltd',
    '📞 +91 90224 87800', '✉️ info@javitritrading.com', '🌐 www.javitritrading.com',
  ].join('\n')
}

function updateLegacyEmailDefaults(fields, sent, name) {
  const next = { ...fields }
  for (const [key, kind, sentence] of [
    ['offerMessage', 'offer', 'Please find your Offer Letter and Employee ID Card attached.'],
    ['visitingMessage', 'visiting', 'Your Visiting Card is attached.'],
  ]) {
    const parts = String(next[key] || '').trim().split('\n\n')
    if (!sent?.[kind] && parts.length === 3 && parts[0].startsWith('Dear ') &&
        parts[1] === sentence && parts[2] === 'HR Department') {
      next[key] = defaultEmailText(name, kind)
    }
  }
  return next
}

export default function EmployeeDocumentActions({ source, employee, token, onRefresh, onEdit, onDelete, onToggle }) {
  const [kind, setKind] = useState('')
  const [tab, setTab] = useState('offer')
  const [fields, setFields] = useState(null)
  const [sent, setSent] = useState(employee.documentSent || {})
  const [email, setEmail] = useState('')
  const [url, setUrl] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [menu, setMenu] = useState(null)
  const triggerRef = useRef(null)
  const menuRef = useRef(null)
  useEffect(() => {
    if (!menu) return
    const outside = e => {
      if (!triggerRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setMenu(null)
    }
    const close = () => setMenu(null)
    const key = e => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu])
  function toggleMenu() {
    if (menu) return setMenu(null)
    const rect = triggerRef.current.getBoundingClientRect()
    setMenu({ right: Math.max(8, window.innerWidth - rect.right),
      top: rect.bottom + 230 > window.innerHeight ? Math.max(8, rect.top - 230) : rect.bottom + 5 })
  }
  function choose(action) {
    setMenu(null)
    action?.()
  }

  async function open(type) {
    setError(''); setNotice(''); setFields(null); setUrl('')
    setKind(type); setTab(type)
    setBusy(true)
    try {
      const res = await api.admin.careers.documentInfo(source, employee.id, token)
      setFields(updateLegacyEmailDefaults(res.data.fields, res.data.sent, employee.fullName))
      setSent(res.data.sent); setEmail(res.data.email || '')
    } catch (err) {
      setError(/route not found/i.test(err.message || '')
        ? 'Document API is unavailable. Restart the updated backend and check its database connection.'
        : err.message || 'Could not load documents.')
    }
    finally { setBusy(false) }
  }
  useEffect(() => {
    if (!kind || !fields) return
    let cancelled = false, objectUrl
    setUrl('')
    const timer = setTimeout(async () => {
      try {
        const blob = await api.admin.careers.documentPreview(source, employee.id, tab, fields, token)
        if (cancelled) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      } catch (err) {
        if (!cancelled) setError(err.message || 'Preview failed.')
      }
    }, 400)
    return () => { cancelled = true; clearTimeout(timer); if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [kind, tab, fields, source, employee.id, token])

  async function submit(send) {
    if (kind === 'offer' && ((fields.responsibilities || '').split('\n').filter(Boolean).length > 4 || (fields.offerTerms || '').split('\n').filter(Boolean).length > 3)) {
      setError('Use up to 4 responsibility lines and 3 HR terms lines.')
      return
    }
    setBusy(true); setError(''); setNotice('')
    try {
      const res = send
        ? await api.admin.careers.sendDocuments(source, employee.id, kind, fields, token)
        : await api.admin.careers.saveDocuments(source, employee.id, fields, token)
      setFields(res.data.fields); setSent(res.data.sent)
      setNotice(send ? 'Email sent successfully.' : 'Draft saved.')
      if (send) await onRefresh?.()
    } catch (err) { setError(err.message || 'Action failed.') }
    finally { setBusy(false) }
  }
  const btn = 'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 disabled:opacity-50'
  const readOnly = Boolean(sent[kind])
  return <>
    <button ref={triggerRef} type="button" className={btn} aria-haspopup="menu" aria-expanded={Boolean(menu)} onClick={toggleMenu}>Actions ▾</button>
    {menu && createPortal(<div ref={menuRef} role="menu" className="fixed z-[85] w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-xl" style={menu}>
      {[
        ['Edit', onEdit], ['Delete', onDelete],
        [sent.offer ? 'View Offer & ID' : 'Send Offer Letter', () => open('offer')],
        [sent.visiting ? 'View Visiting Card' : 'Send VC', () => open('visiting')],
        ...(onToggle ? [[employee.status === 'active' || employee.isActive ? 'Deactivate' : 'Activate', onToggle]] : []),
      ].filter(([,action]) => action).map(([label, action]) =>
        <button key={label} role="menuitem" type="button" onClick={() => choose(action)}
          className={'block w-full px-4 py-2 text-left text-xs font-bold hover:bg-slate-100 ' + (label === 'Delete' ? 'text-red-700' : 'text-slate-800')}>{label}</button>
      )}
    </div>, document.body)}
    {kind && <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-3">
      <div className="flex max-h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <header className="flex items-center justify-between border-b p-4">
          <div><h2 className="font-bold">{kind === 'offer' ? 'Offer Letter & ID Card' : 'Visiting Card'}</h2><p className="text-xs text-slate-500">{email}</p></div>
          <button type="button" className={btn} onClick={() => { setKind(''); setFields(null) }}>Close</button>
        </header>
        {fields ? <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-[340px_1fr]">
          <div className="space-y-3 border-r p-4">
            {(kind === 'offer' ? offerFields : visitingFields).map(([key,label,type]) => <label key={key} className="block text-xs font-bold text-slate-700">
              {label}
              {type === 'long'
                ? <textarea value={fields[key] || ''} readOnly={readOnly} maxLength={key === 'offerIntroduction' ? 600 : ['responsibilities','offerTerms'].includes(key) ? 900 : 4000} rows={5} onChange={e => setFields({ ...fields, [key]:e.target.value })} className="mt-1 w-full rounded-lg border p-2 font-normal" />
                : <input type={type || 'text'} value={fields[key] || ''} readOnly={readOnly} onChange={e => setFields({ ...fields, [key]:e.target.value })} className="mt-1 w-full rounded-lg border p-2 font-normal" />}
              {['offerMessage','visitingMessage'].includes(key) && !readOnly &&
                <button type="button" className="mt-1 block text-blue-700 underline"
                  onClick={() => setFields({ ...fields, [key]: defaultEmailText(employee.fullName, key === 'visitingMessage' ? 'visiting' : 'offer') })}>Use new default email text</button>}
            </label>)}
          </div>
          <div className="flex min-h-[420px] flex-col gap-2 bg-slate-100 p-4">
            <div className="flex gap-2">
              {(kind === 'offer' ? [['offer','Offer Letter'],['id','ID Card']] : [['visiting','Visiting Card']]).map(([key,label]) =>
                <button key={key} type="button" className={btn + (tab === key ? ' bg-blue-100' : '')} onClick={() => setTab(key)}>{label} PDF</button>)}
            </div>
            {url ? <div className="flex min-h-[400px] flex-1 flex-col items-center justify-center gap-4 rounded-xl border border-slate-200 bg-white p-6 text-center">
              <p className="text-lg font-bold text-slate-800">{tab === 'offer' ? 'Offer Letter' : tab === 'id' ? 'ID Card' : 'Visiting Card'} PDF</p>
              <p className="max-w-sm text-sm text-slate-600">Open the generated PDF in a new tab to preview the current changes.</p>
              <div className="flex flex-wrap justify-center gap-3">
                <a href={url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white">Open PDF Preview</a>
                <a href={url} download={tab + '.pdf'} className={btn}>Download PDF</a>
              </div>
            </div> : <p className="text-sm">{error ? 'Preview unavailable.' : 'Loading preview...'}</p>}
          </div>
        </div> : <p className="p-5">{busy ? 'Loading...' : 'Document unavailable.'}</p>}
        <footer className="flex flex-wrap items-center gap-3 border-t p-4">
          {error && <span className="text-xs text-red-700">{error}</span>}
          {notice && <span className="text-xs text-emerald-700">{notice}</span>}
          {!readOnly && fields && <>
            <button disabled={busy} type="button" className={btn} onClick={() => submit(false)}>Save draft</button>
            <button disabled={busy} type="button" className="rounded-lg bg-blue-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50" onClick={() => submit(true)}>Send email</button>
          </>}
          {readOnly && <span className="text-xs font-bold text-emerald-700">Sent · View only</span>}
        </footer>
      </div>
    </div>}
  </>
}

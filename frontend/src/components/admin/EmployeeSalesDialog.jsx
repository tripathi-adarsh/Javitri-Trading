import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { api } from '../../utils/api.js'

export default function EmployeeSalesDialog({ selection, token, onClose }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState(selection.tab)
  useEffect(() => {
    let current = true
    if (!selection.staffId) return
    api.admin.employees.get(selection.staffId, token)
      .then(res => { if (current) setData(res.data?.employee) })
      .catch(err => { if (current) setError(err.message || 'Could not load details') })
    return () => { current = false }
  }, [selection.staffId, token])
  useEffect(() => {
    const close = e => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])
  const items = tab === 'clients' ? data?.clients : data?.soldPlans
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Employee sales details" onClick={e => e.stopPropagation()}
        className="w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between gap-3">
          <div><h2 className="font-extrabold text-slate-900">{selection.name}</h2>
            <p className="text-xs text-slate-500">Employee sales details</p></div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 text-slate-600"><X className="h-5 w-5" /></button>
        </div>
        <div className="my-4 flex gap-2">
          {[['clients', 'Clients'], ['sold', 'Sold Count']].map(([key, label]) =>
            <button type="button" key={key} onClick={() => setTab(key)}
              className={'rounded-lg px-3 py-2 text-xs font-bold ' + (tab === key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700')}>{label}</button>)}
        </div>
        {!selection.staffId ? <p className="text-sm text-slate-500">No linked employee record.</p>
          : error ? <p className="text-sm text-red-700">{error}</p>
          : !data ? <p className="text-sm text-slate-500">Loading details...</p>
          : !items?.length ? <p className="text-sm text-slate-500">{tab === 'clients' ? 'No clients registered.' : 'No sold plans yet.'}</p>
          : <div className="space-y-2">{items.map(item =>
            <div key={item.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-bold text-slate-900">{item.clientName || item.fullName}</p>
              <p className="text-xs text-slate-500">{item.registrationId}</p>
              {tab === 'sold' && <><p className="mt-1 font-semibold text-blue-700">{item.planName}</p>
                <p className="text-xs text-slate-600">{item.requestNumber} · ₹{(Number(item.amountSoldPaise || 0) / 100).toLocaleString('en-IN')}</p>
                {item.soldAt && <p className="text-xs text-slate-500">{new Date(item.soldAt).toLocaleDateString('en-IN')}</p>}</>}
              {tab === 'clients' && <p className="text-xs text-slate-600">{item.status}</p>}
            </div>)}</div>}
      </div>
    </div>
  )
}

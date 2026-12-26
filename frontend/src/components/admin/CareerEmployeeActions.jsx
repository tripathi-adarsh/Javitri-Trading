import { useState } from 'react'
import { api } from '../../utils/api.js'
import EmployeeDocumentActions from './EmployeeDocumentActions.jsx'

export default function CareerEmployeeActions({ employee: e, token, onRefresh, onDelete }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({})
  const [photo, setPhoto] = useState(null)
  async function run(action) {
    setBusy(true); setError('')
    try { await action(); setEditing(false); await onRefresh() }
    catch (err) { setError(err.message || 'Action failed') }
    finally { setBusy(false) }
  }
  return <div className="space-y-2">
    <EmployeeDocumentActions source="career" employee={e} token={token} onRefresh={onRefresh}
      onEdit={() => { setPhoto(null); setForm({ fullName:e.fullName, email:e.email, mobile:e.mobile, designation:e.designation, department:e.department, joiningDate:e.joiningDate || '', monthlySalaryINR:e.monthlySalaryINR || '', offerValidTill:e.offerValidTill || '' }); setEditing(true) }}
      onDelete={() => onDelete(e)}
      onToggle={() => run(() => api.admin.careers.update(e.id, { status:e.status === 'active' ? 'inactive' : 'active' }, token))} />
    {error && <p className="text-xs text-red-700">{error}</p>}
    {editing && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4">
      <form className="bg-white rounded-xl p-5 w-full max-w-md space-y-3 max-h-[90vh] overflow-y-auto" onSubmit={ev => {
        ev.preventDefault()
        const body = photo ? new FormData() : form
        if (photo) {
          Object.entries(form).forEach(([k,v]) => body.append(k, v))
          body.append('photo', photo)
        }
        run(() => api.admin.careers.update(e.id, body, token))
      }}>
        <h3 className="font-bold">Edit employee</h3>
        {Object.keys(form).map(k => <label key={k} className="block text-xs font-bold">{k}<input required={['fullName','email','mobile','designation','department'].includes(k)} type={['joiningDate','offerValidTill'].includes(k) ? 'date' : k === 'monthlySalaryINR' ? 'number' : 'text'} value={form[k] || ''} onChange={ev => setForm({ ...form, [k]:ev.target.value })} className="block w-full border rounded p-2" /></label>)}
        <label className="block text-xs font-bold">Employee photo<input type="file" accept="image/*" onChange={ev => setPhoto(ev.target.files?.[0] || null)} className="block w-full p-2" /></label>
        {error && <p className="text-red-700">{error}</p>}
        <div className="flex gap-2"><button type="button" onClick={() => setEditing(false)}>Cancel</button><button disabled={busy} type="submit" className="font-bold">Save</button></div>
      </form>
    </div>}
  </div>
}

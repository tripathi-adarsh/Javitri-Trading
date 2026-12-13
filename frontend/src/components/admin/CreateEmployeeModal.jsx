import React, { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { X, AlertCircle, CheckCircle2, Copy } from 'lucide-react'
import Input from '../ui/Input.jsx'
import Button from '../ui/Button.jsx'
import { api } from '../../utils/api.js'

const schema = z.object({
  firstName:         z.string().min(2, 'Required').max(50),
  lastName:          z.string().min(2, 'Required').max(50),
  email:             z.string().email('Valid email required'),
  phone:             z.string().regex(/^[6-9]\d{9}$/, 'Valid 10-digit mobile required'),
  city:              z.string().min(2, 'City required').optional().or(z.literal('')),
  department:        z.string().max(100).optional().or(z.literal('')),
  designation:       z.string().max(100).optional().or(z.literal('')),
  joiningDate:       z.string().optional().or(z.literal('')),
  salaryINR:         z.string().optional().or(z.literal('')),
  aadhaarNumber:     z.string().regex(/^(\d{12})?$/, 'Aadhaar must be 12 digits').optional().or(z.literal('')),
  panNumber:         z.string().regex(/^([A-Z]{5}\d{4}[A-Z])?$/i, 'Invalid PAN format (e.g. ABCDE1234F)').optional().or(z.literal('')),
  bankAccountHolder: z.string().max(200).optional().or(z.literal('')),
  bankName:          z.string().max(150).optional().or(z.literal('')),
  bankAccountNumber: z.string().max(40).optional().or(z.literal('')),
  bankIfscCode:      z.string().max(20).optional().or(z.literal('')),
  address:           z.string().max(500).optional().or(z.literal('')),
})

export default function CreateEmployeeModal({ token, onClose, onCreated }) {
  const [created, setCreated] = useState(null)
  const [apiError, setApiError] = useState('')
  const [copied, setCopied] = useState(false)

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(schema),
    mode: 'onBlur',
  })

  const onSubmit = async (data) => {
    setApiError('')
    try {
      const payload = {
        ...data,
        salaryINR: data.salaryINR ? Number(data.salaryINR) : undefined,
        panNumber: data.panNumber ? data.panNumber.toUpperCase() : undefined,
        bankIfscCode: data.bankIfscCode ? data.bankIfscCode.toUpperCase() : undefined,
      }
      const res = await api.admin.employees.create(payload, token)
      setCreated(res.data)
    } catch (err) {
      setApiError(err.message || 'Failed to create employee')
    }
  }

  const copyPassword = () => {
    navigator.clipboard.writeText(created.temporaryPassword)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={!created ? onClose : undefined} />
      <div className="relative z-10 w-full max-w-xl rounded-2xl shadow-2xl bg-white border border-[#e2e8f0] max-h-[92vh] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-[#e2e8f0] shrink-0">
          <h2 className="text-base font-bold text-[#0b1e3f]">
            {created ? 'Employee Created' : 'New Employee Profile'}
          </h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0b1e3f] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto">
          {created ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-xl p-4 bg-emerald-50 border border-emerald-200">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-[#059669]" />
                <div>
                  <p className="text-sm font-semibold text-[#0b1e3f]">Employee created successfully</p>
                  <p className="text-xs text-[#64748b]">
                    Code: <span className="font-mono font-bold text-[#1d4ed8]">{created.employee?.employeeCode}</span>
                  </p>
                  {created.linkedExistingClient && (
                    <p className="text-[11px] font-semibold text-[#059669] mt-1">
                      Linked to existing client account (same email &amp; mobile work for both Employee &amp; Client portals).
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl p-4 bg-amber-50 border border-amber-200">
                <p className="text-xs font-semibold mb-2 text-[#b45309]">⚠ Temporary Password — Share Securely</p>
                <p className="text-xs mb-3 text-[#64748b]">
                  This password is shown only once. Share it with the employee through a secure channel.
                  They should change it on first login.
                </p>
                <div className="flex items-center gap-2 rounded-lg px-3 py-2 bg-white border border-[#e2e8f0]">
                  <code className="flex-1 text-sm font-mono text-[#0b1e3f]">{created.temporaryPassword}</code>
                  <button type="button" onClick={copyPassword} className="text-[#64748b] hover:text-[#0b1e3f] cursor-pointer">
                    {copied ? <CheckCircle2 className="h-4 w-4 text-[#059669]" /> : <Copy className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button size="md" className="w-full" onClick={onCreated}>Done</Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label="First Name" name="firstName" placeholder="Rahul" required register={register} error={errors.firstName?.message} />
                <Input label="Last Name"  name="lastName"  placeholder="Sharma" required register={register} error={errors.lastName?.message} />
                <Input label="Email" name="email" type="email" placeholder="rahul@javitritrading.in" required register={register} error={errors.email?.message} />
                <Input label="Mobile" name="phone" type="tel" placeholder="9876543210" required register={register} error={errors.phone?.message} />
                <Input label="City" name="city" placeholder="Fatehpur" register={register} error={errors.city?.message} />
                <Input label="Department" name="department" placeholder="Operations / Sales" register={register} error={errors.department?.message} />
                <Input label="Designation" name="designation" placeholder="Relationship Manager" register={register} error={errors.designation?.message} />
                <Input label="Monthly Salary (₹)" name="salaryINR" type="number" placeholder="25000" register={register} error={errors.salaryINR?.message} />
                <Input label="Joining Date" name="joiningDate" type="date" register={register} error={errors.joiningDate?.message} />
                <Input label="Address" name="address" placeholder="Full residential address" register={register} error={errors.address?.message} />
              </div>

              <div className="pt-2 border-t border-[#f1f5f9]">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#0b1e3f] mb-2.5">KYC Details (Aadhaar &amp; PAN)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input label="Aadhaar Number (12 digits)" name="aadhaarNumber" placeholder="123456789012" register={register} error={errors.aadhaarNumber?.message} />
                  <Input label="PAN Number" name="panNumber" placeholder="ABCDE1234F" register={register} error={errors.panNumber?.message} />
                </div>
              </div>

              <div className="pt-2 border-t border-[#f1f5f9]">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#0b1e3f] mb-2.5">Salary Bank Details</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input label="Account Holder Name" name="bankAccountHolder" placeholder="Rahul Sharma" register={register} error={errors.bankAccountHolder?.message} />
                  <Input label="Bank Name" name="bankName" placeholder="HDFC Bank" register={register} error={errors.bankName?.message} />
                  <Input label="Account Number" name="bankAccountNumber" placeholder="50100012345678" register={register} error={errors.bankAccountNumber?.message} />
                  <Input label="IFSC Code" name="bankIfscCode" placeholder="HDFC0004484" register={register} error={errors.bankIfscCode?.message} />
                </div>
              </div>

              {apiError && (
                <div className="flex gap-2 bg-red-50 border border-red-200 rounded-xl p-3">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
                  <p className="text-xs text-red-700 font-semibold">{apiError}</p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <Button type="button" variant="secondary" size="md" onClick={onClose} className="w-full sm:flex-1">Cancel</Button>
                <Button type="submit" size="md" loading={isSubmitting} className="w-full sm:flex-1">Create Employee</Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}

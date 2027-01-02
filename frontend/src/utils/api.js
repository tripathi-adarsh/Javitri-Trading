/**
 * Centralized API client for Javitri Trading Service backend.
 * All amounts come from the server — frontend never dictates prices.
 */

const BASE = import.meta.env.VITE_API_URL || '/api/v1'

async function request(path, options = {}) {
  let res
  try {
    const { headers: customHeaders, body, ...restOptions } = options
    res = await fetch(`${BASE}${path}`, {
      credentials: 'include',
      cache: 'no-store',
      ...restOptions,
      headers: { 'Content-Type': 'application/json', ...customHeaders },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch (networkErr) {
    // Server unreachable / CORS / network error
    throw { status: 0, message: 'Cannot reach server. Please check your connection or try again.' }
  }

  // Try to parse JSON — some responses (204, errors from proxies) may be empty
  let data = {}
  const contentType = res.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try { data = await res.json() } catch { data = {} }
  } else if (res.status !== 204) {
    // Non-JSON body — read as text for debugging but don't crash
    const text = await res.text().catch(() => '')
    if (!res.ok) {
      throw { status: res.status, message: `Server error ${res.status}${text ? ': ' + text.slice(0, 120) : ''}` }
    }
    return {}
  }

  if (!res.ok) throw { status: res.status, ...(data || {}) }
  return data
}

function authHeader(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function documentPreview(source, id, kind, fields, token) {
  const res = await fetch(`${BASE}/careers/employee-documents/${source}/${id}/preview/${kind}`, {
    method: 'POST', credentials: 'include', cache: 'no-store',
    headers: { 'Content-Type': 'application/json', ...authHeader(token) },
    body: JSON.stringify({ fields }),
  })
  if (!res.ok) {
    const data = await res.json().catch(() => ({}))
    throw new Error(data.message || 'Could not preview document.')
  }
  return res.blob()
}

// ── Auth ──────────────────────────────────────────────────────────────────────
export const api = {
  auth: {
    login:          (body)        => request('/auth/login',           { method: 'POST', body }),
    logout:         (token)       => request('/auth/logout',          { method: 'POST', headers: authHeader(token) }),
    me:             (token)       => request('/auth/me',              { headers: authHeader(token) }),
    refresh:        ()            => request('/auth/refresh',         { method: 'POST' }),
    changePassword: (body, token) => request('/auth/change-password', { method: 'POST', body, headers: authHeader(token) }),
  },

  // ── Public routes ─────────────────────────────────────────────────────────
  public: {
    // Check if client already exists by mobile or email
    checkClient: (body) => request('/clients/check', { method: 'POST', body }),
    // Register a new client
    registerClient: (body)  => request('/clients', { method: 'POST', body }),
    // Upload KYC documents for a client (called after registration, no auth needed)
    uploadKycDocs: (clientId, formData) => {
      if (!clientId) {
        return Promise.reject({ message: 'clientId is missing — cannot upload documents' })
      }
      return fetch(`${BASE}/clients/${clientId}/kyc-documents`, {
        method: 'POST',
        body: formData,
        // NO Content-Type header — browser sets multipart/form-data boundary automatically
        // NO credentials — this is a public route, no auth cookie needed
      }).then(async res => {
        const contentType = res.headers.get('content-type') || ''
        const data = contentType.includes('application/json')
          ? await res.json().catch(() => ({}))
          : {}
        if (!res.ok) throw { status: res.status, message: data.message || `Upload failed (${res.status})`, ...data }
        return data
      })
    },
    // Get current legal document
    legal:          (type)  => request(`/legal/${type}`),
    // Get active plans
    plans:          ()      => request('/plans'),
    planBySlug:     (slug)  => request(`/plans/${slug}`),
    gstSettings:    ()      => request('/plans/gst-settings'),
    // Validate optional referral code
    validateReferralCode: (code) => request(`/referrals/validate?code=${encodeURIComponent(code)}`),
    // Bilingual FAQs (public)
    faqs:                 ()     => request('/faqs'),
    // Active offer (popup / banner)
    activeOffer:          ()     => request('/offers/active'),
    // Public Incentive Slabs (Career page)
    incentiveSlabs:       ()     => request('/incentives/public-slabs'),
    // Public Career / Job Description
    careers: {
      jobDescriptionUrl: () => `${BASE}/careers/job-description-pdf`,
      apply: (formData) => fetch(`${BASE}/careers/apply`, {
        method: 'POST',
        body: formData,
      }).then(async res => {
        const contentType = res.headers.get('content-type') || ''
        const data = contentType.includes('application/json') ? await res.json().catch(() => ({})) : {}
        if (!res.ok) throw { status: res.status, message: data.message || `Submission failed (${res.status})`, ...data }
        return data
      }),
    },
  },

  // ── Legacy plan/order/payment routes (public client flow) ─────────────────
  plans: {
    list:      () => request('/plans'),
    getBySlug: (slug) => request(`/plans/${slug}`),
  },
  legal: {
    get: (type) => request(`/legal/${type}`),
  },
  orders: {
    preview:  (body, token) => request('/orders/preview', { method: 'POST', body, headers: authHeader(token) }),
    create:   (body, token) => request('/orders',         { method: 'POST', body, headers: authHeader(token) }),
    myOrders: (token)       => request('/orders',         { headers: authHeader(token) }),
  },
  payments: {
    verify: (body, token) => request('/payments/verify',      { method: 'POST', body, headers: authHeader(token) }),
    status: (orderId, token) => request(`/payments/status/${orderId}`, { headers: authHeader(token) }),
  },

  // ── Admin routes ──────────────────────────────────────────────────────────
  admin: {
    dashboard: {
      summary: token => request('/dashboard/summary', { headers: authHeader(token) }),
      clients: (token, params) => request('/dashboard/clients?' + new URLSearchParams(params), { headers: authHeader(token) }),
      pdf: async token => {
        const response = await fetch(`${BASE}/dashboard/report/pdf`, {
          credentials: 'include', headers: authHeader(token),
        })
        if (!response.ok) throw new Error('Could not download report')
        return response.blob()
      },
    },
    stats: (token) => request('/payment-reviews/stats', { headers: authHeader(token) }),

    employees: {
      myPortal:   (token) => request('/employees/me/portal', { headers: authHeader(token) }),
      remove: (id, token) => request(`/employees/${id}`, { method: 'DELETE', headers: authHeader(token) }),
      list:       (token, qs = '') => request(`/employees?${qs}`,         { headers: authHeader(token) }),
      get:        (id, token)      => request(`/employees/${id}`,         { headers: authHeader(token) }),
      create:     (body, token)    => request('/employees',               { method: 'POST', body, headers: authHeader(token) }),
      update:     (id, body, token)=> request(`/employees/${id}`,         { method: 'PATCH', body, headers: authHeader(token) }),
      setStatus:  (id, isActive, token) => request(`/employees/${id}/status`, { method: 'PATCH', body: { isActive }, headers: authHeader(token) }),
    },

    clients: {
      options:       (token)          => request('/clients/options',              { headers: authHeader(token) }),
      list:          (token, qs = '') => request(`/clients?${qs}`,             { headers: authHeader(token) }),
      get:           (id, token)      => request(`/clients/${id}`,             { headers: authHeader(token) }),
      updateKyc:     (id, body, token)=> request(`/clients/${id}/kyc-status`,     { method: 'PATCH', body, headers: authHeader(token) }),
      assign:        (id, body, token)=> request(`/clients/${id}/assign`,         { method: 'PATCH', body, headers: authHeader(token) }),
      resetPassword: (id, body, token)=> request(`/clients/${id}/reset-password`, { method: 'PATCH', body, headers: authHeader(token) }),
      sendWelcomeEmail: (id, body, token) => request(`/clients/${id}/send-welcome-email`, { method: 'POST', body, headers: authHeader(token) }),
      uploadDocuments: (id, formData, token) => {
        // FormData — do NOT set Content-Type (browser sets multipart boundary)
        return fetch(`${BASE}/clients/${id}/kyc-documents`, {
          method: 'POST',
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        }).then(async res => {
          const data = await res.json().catch(() => ({}))
          if (!res.ok) throw { status: res.status, ...(data || {}) }
          return data
        })
      },
      // Returns a URL to view an image (goes through authenticated API route)
      documentUrl: (id, docType, token) =>
        `${BASE}/clients/${id}/kyc-documents/${docType}?token=${encodeURIComponent(token || '')}`,
    },

    plans: {
      listAll:           (token)            => request('/plans/admin',        { headers: authHeader(token) }),
      update:            (id, body, token)  => request(`/plans/${id}`,        { method: 'PUT', body, headers: authHeader(token) }),
      getGstSettings:    (token)            => request('/plans/gst-settings', { headers: authHeader(token) }),
      updateGstSettings: (body, token)      => request('/plans/gst-settings', { method: 'PUT', body, headers: authHeader(token) }),
    },

    orders: {
      list: (token, qs = '')      => request(`/orders/admin?${qs}`,       { headers: authHeader(token) }),
    },

    paymentReviews: {
      list:   (token, qs = '')    => request(`/payment-reviews?${qs}`,             { headers: authHeader(token) }),
      get:    (id, token)         => request(`/payment-reviews/${id}`,             { headers: authHeader(token) }),
      decide: (id, body, token)   => request(`/payment-reviews/${id}/decision`,    { method: 'POST', body, headers: authHeader(token) }),
      stats:  (token)             => request('/payment-reviews/stats',             { headers: authHeader(token) }),
    },

    auditLogs: {
      list: (token, qs = '')      => request(`/audit-logs?${qs}`,         { headers: authHeader(token) }),
    },

    planRequests: {
      create:       (body)              => request('/plan-requests', { method: 'POST', body }),
      list:         (token, qs = '')    => request(`/plan-requests?${qs}`, { headers: authHeader(token) }),
      get:          (id, token)         => request(`/plan-requests/${id}`,  { headers: authHeader(token) }),
      markPayment:  (id, body, token)   => request(`/plan-requests/${id}/payment`, { method: 'PATCH', body, headers: authHeader(token) }),
      upgrade:      (id, body, token)   => request(`/plan-requests/${id}/upgrade`, { method: 'POST', body, headers: authHeader(token) }),
      assign:       (id, body, token)   => request(`/plan-requests/${id}/assign`,  { method: 'PATCH', body, headers: authHeader(token) }),
      addPayout:    (id, body, token)   => request(`/plan-requests/${id}/daily-payouts`, { method: 'POST', body, headers: authHeader(token) }),
      getPayouts:   (id, token)         => request(`/plan-requests/${id}/daily-payouts`, { headers: authHeader(token) }),
      payoutReport: (token, qs = '')    => request(`/plan-requests/reports/payouts?${qs}`, { headers: authHeader(token) }),
      payoutReportPdfUrl: (token, qs = '') =>
        `${BASE}/plan-requests/reports/payouts/pdf?${qs ? `${qs}&` : ''}token=${encodeURIComponent(token || '')}`,
      monthlyReport: (token, qs = '') => request(`/plan-requests/reports/monthly?${qs}`, { headers: authHeader(token) }),
      monthlyReportPdfUrl: (token, qs = '') =>
        `${BASE}/plan-requests/reports/monthly/pdf?${qs ? `${qs}&` : ''}token=${encodeURIComponent(token || '')}`,
    },

    legal: {
      list:    (token)             => request('/legal',              { headers: authHeader(token) }),
      create:  (body, token)       => request('/legal',              { method: 'POST', body, headers: authHeader(token) }),
      publish: (id, token)         => request(`/legal/${id}/publish`,{ method: 'PATCH', headers: authHeader(token) }),
    },

    contact: {
      list:   (token, qs = '')     => request(`/contact?${qs}`,      { headers: authHeader(token) }),
      get:    (id, token)          => request(`/contact/${id}`,       { headers: authHeader(token) }),
      update: (id, body, token)    => request(`/contact/${id}`,       { method: 'PATCH', body, headers: authHeader(token) }),
      delete: (id, token)          => request(`/contact/${id}`,       { method: 'DELETE', headers: authHeader(token) }),
      stats:  (token)              => request('/contact/stats',       { headers: authHeader(token) }),
    },

    paymentRequests: {
      list:         (token, qs = '')    => request(`/payment-requests?${qs}`,            { headers: authHeader(token) }),
      updateStatus: (id, body, token)   => request(`/payment-requests/${id}/status`,     { method: 'PATCH', body, headers: authHeader(token) }),
    },

    invoices: {
      sources:     (token)             => request('/invoices/sources',                   { headers: authHeader(token) }),
      list:        (token, qs = '')    => request(`/invoices?${qs}`,                     { headers: authHeader(token) }),
      create:      (body, token)       => request('/invoices',                           { method: 'POST', body, headers: authHeader(token) }),
      sendEmail:   (id, body, token)   => request(`/invoices/${id}/send-email`,          { method: 'POST', body, headers: authHeader(token) }),
      remove:      (id, token)         => request(`/invoices/${id}`,                     { method: 'DELETE', headers: authHeader(token) }),
      pdfUrl:      (id, token)         => `${BASE}/invoices/${id}/pdf?token=${encodeURIComponent(token || '')}`,
    },

    referrals: {
      getSettings:    (token)       => request('/referrals/settings', { headers: authHeader(token) }),
      updateSettings: (body, token) => request('/referrals/settings', { method: 'PUT', body, headers: authHeader(token) }),
      list:           (token)       => request('/referrals',          { headers: authHeader(token) }),
      creditManualBonus: (planRequestId, body, token) => request(`/referrals/plan-requests/${planRequestId}/credit`, { method: 'POST', body, headers: authHeader(token) }),
    },

    faqs: {
      listAll:       (token)           => request('/faqs/admin',          { headers: authHeader(token) }),
      resetDefaults: (token)           => request('/faqs/reset-defaults', { method: 'POST', headers: authHeader(token) }),
      create:        (body, token)     => request('/faqs',                { method: 'POST', body, headers: authHeader(token) }),
      update:        (id, body, token) => request(`/faqs/${id}`,          { method: 'PUT', body, headers: authHeader(token) }),
      remove:        (id, token)       => request(`/faqs/${id}`,          { method: 'DELETE', headers: authHeader(token) }),
    },

    offers: {
      list:   (token)           => request('/offers',       { headers: authHeader(token) }),
      create: (body, token)     => request('/offers',       { method: 'POST', body, headers: authHeader(token) }),
      update: (id, body, token) => request(`/offers/${id}`, { method: 'PUT', body, headers: authHeader(token) }),
      remove: (id, token)       => request(`/offers/${id}`, { method: 'DELETE', headers: authHeader(token) }),
    },

    marketHolidays: {
      create: (body, token)     => request('/market/holidays',       { method: 'POST', body, headers: authHeader(token) }),
      update: (id, body, token) => request(`/market/holidays/${id}`, { method: 'PUT', body, headers: authHeader(token) }),
      remove: (id, token)       => request(`/market/holidays/${id}`, { method: 'DELETE', headers: authHeader(token) }),
    },

    incentives: {
      report:         (token, month = '') => request(`/incentives/report${month ? `?month=${encodeURIComponent(month)}` : ''}`, { headers: authHeader(token) }),
      listSlabs:      (token)             => request('/incentives/slabs', { headers: authHeader(token) }),
      createSlab:     (body, token)       => request('/incentives/slabs', { method: 'POST', body, headers: authHeader(token) }),
      updateSlab:     (id, body, token)   => request(`/incentives/slabs/${id}`, { method: 'PUT', body, headers: authHeader(token) }),
      deleteSlab:     (id, token)         => request(`/incentives/slabs/${id}`, { method: 'DELETE', headers: authHeader(token) }),
      assignEmployee: (employeeId, slabIds, token) => request(`/incentives/employees/${employeeId}/slabs`, { method: 'PUT', body: { slabIds }, headers: authHeader(token) }),
      updatePayout:   (body, token)       => request('/incentives/payouts', { method: 'PUT', body, headers: authHeader(token) }),
      listRewards:    (token, month = '') => request(`/incentives/rewards${month ? `?month=${encodeURIComponent(month)}` : ''}`, { headers: authHeader(token) }),
      createReward:   (body, token)       => request('/incentives/rewards', { method: 'POST', body, headers: authHeader(token) }),
      updateReward:   (id, body, token)   => request(`/incentives/rewards/${id}`, { method: 'PUT', body, headers: authHeader(token) }),
      deleteReward:   (id, token)         => request(`/incentives/rewards/${id}`, { method: 'DELETE', headers: authHeader(token) }),
    },

    careers: {
      documentInfo: (source, id, token) => request(`/careers/employee-documents/${source}/${id}`, { headers: authHeader(token) }),
      saveDocuments: (source, id, fields, token) => request(`/careers/employee-documents/${source}/${id}`, { method: 'PUT', body: { fields }, headers: authHeader(token) }),
      sendDocuments: (source, id, kind, fields, token) => request(`/careers/employee-documents/${source}/${id}/send/${kind}`, { method: 'POST', body: { fields }, headers: authHeader(token) }),
      documentPreview,
      list: (token, qs = '') => request(`/careers?${qs}`, { headers: authHeader(token) }),
      update: (id, bodyOrFormData, token) => {
        if (bodyOrFormData instanceof FormData) {
          return fetch(`${BASE}/careers/${id}`, {
            method: 'PATCH',
            credentials: 'include',
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            body: bodyOrFormData,
          }).then(async res => {
            const data = await res.json().catch(() => ({}))
            if (!res.ok) throw { status: res.status, ...(data || {}) }
            return data
          })
        }
        return request(`/careers/${id}`, { method: 'PATCH', body: bodyOrFormData, headers: authHeader(token) })
      },
      remove: (id, token) => request(`/careers/${id}`, { method: 'DELETE', headers: authHeader(token) }),
      sendOfferEmail: (id, body, token) => request(`/careers/${id}/send-offer-email`, { method: 'POST', body, headers: authHeader(token) }),
      sendVisitingCardEmail: (id, body, token) => request(`/careers/${id}/send-visiting-card-email`, { method: 'POST', body, headers: authHeader(token) }),
      resumeUrl: (id, token) => `${BASE}/careers/${id}/resume?token=${encodeURIComponent(token || '')}`,
      offerLetterPdfUrl: (id, token) => `${BASE}/careers/${id}/offer-letter-pdf?token=${encodeURIComponent(token || '')}`,
      idCardPdfUrl: (id, token) => `${BASE}/careers/${id}/id-card-pdf?token=${encodeURIComponent(token || '')}`,
      visitingCardPdfUrl: (id, token) => `${BASE}/careers/${id}/visiting-card-pdf?token=${encodeURIComponent(token || '')}`,
    },
  },

  // ── Client portal routes (authenticated client) ───────────────────────────
  clientPortal: {
    profile:               (token)           => request('/payment-requests/my-profile',     { headers: authHeader(token) }),
    addPlan:               (body, token)     => request('/plan-requests/my',                { method: 'POST', body, headers: authHeader(token) }),
    createPaymentRequest:  (body, token)     => request('/payment-requests/my',             { method: 'POST', body, headers: authHeader(token) }),
    reportIssue:           (id, body, token) => request(`/payment-requests/my/${id}/issue`, { method: 'POST', body, headers: authHeader(token) }),
    upgradePlan:           (id, body, token) => request(`/plan-requests/my/${id}/upgrade`,     { method: 'POST', body, headers: authHeader(token) }),
    updatePlanTransaction: (id, body, token) => request(`/plan-requests/my/${id}/transaction`, { method: 'PATCH', body, headers: authHeader(token) }),
  },

  // ── Public plan request creation (no auth — called from public registration flow) ──
  planRequests: {
    create: (body) => request('/plan-requests', { method: 'POST', body }),
  },

  // ── Public contact form submission ────────────────────────────────────────
  contact: {
    submit: (body) => request('/contact', { method: 'POST', body }),
  },

  // ── Live NSE Market Indices & Holidays ────────────────────────────────────
  market: {
    indices:  () => request(`/market/indices?_=${Date.now()}`, { cache: 'no-store' }),
    holidays: (includeInactive = false) => request(`/market/holidays${includeInactive ? '?includeInactive=true' : ''}`),
  },
}

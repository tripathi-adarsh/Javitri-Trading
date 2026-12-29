'use strict'
const nodemailer = require('nodemailer')
const MailComposer = require('nodemailer/lib/mail-composer')
const { COMPANY, fmtRs, amountInWordsPaise } = require('./invoicePdf')
const { appendToSentFolder } = require('./imapSentSaver')

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function getEmailConfig() {
  const host = process.env.SMTP_HOST?.trim()
  const port = parseInt(process.env.SMTP_PORT || '465', 10)
  const secure = process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : port === 465
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASS
  const fromEmail = process.env.SMTP_FROM_EMAIL?.trim() || user || COMPANY.email
  const fromName = process.env.SMTP_FROM_NAME?.trim() || COMPANY.short

  return { host, port, secure, user, pass, fromEmail, fromName }
}

const HR_EMAIL = process.env.HR_EMAIL?.trim() || 'hr@javitritrading.com'

function getHrEmailConfig() {
  const base = getEmailConfig()
  const host = process.env.HR_SMTP_HOST?.trim() || base.host
  const port = parseInt(process.env.HR_SMTP_PORT || String(base.port || 465), 10)
  const secure = process.env.HR_SMTP_SECURE !== undefined
    ? process.env.HR_SMTP_SECURE === 'true'
    : (process.env.HR_SMTP_HOST ? port === 465 : base.secure)
  const user = process.env.HR_SMTP_USER?.trim() || base.user
  const pass = process.env.HR_SMTP_PASS !== undefined && process.env.HR_SMTP_PASS !== ''
    ? process.env.HR_SMTP_PASS
    : base.pass
  const fromEmail = process.env.HR_SMTP_FROM_EMAIL?.trim() || HR_EMAIL
  const fromName = process.env.HR_SMTP_FROM_NAME?.trim() || `${COMPANY.short} HR`

  return { host, port, secure, user, pass, fromEmail, fromName }
}

function getImapConfig(smtpCfgOverride = null) {
  const smtpCfg = smtpCfgOverride || getEmailConfig()
  const saveSentRaw = process.env.IMAP_SAVE_SENT?.trim().toLowerCase()
  const enabled = saveSentRaw === undefined
    ? true
    : !['false', '0', 'no', 'off'].includes(saveSentRaw)

  let host = process.env.IMAP_HOST?.trim()
  if (!host && smtpCfg.host && /^smtp\./i.test(smtpCfg.host)) {
    host = smtpCfg.host.replace(/^smtp\./i, 'imap.')
  }

  const port = parseInt(process.env.IMAP_PORT || '993', 10)
  const secure = process.env.IMAP_SECURE !== undefined
    ? process.env.IMAP_SECURE === 'true'
    : port === 993
  const user = smtpCfgOverride ? smtpCfg.user : (process.env.IMAP_USER?.trim() || smtpCfg.user)
  const pass = smtpCfgOverride
    ? smtpCfg.pass
    : (process.env.IMAP_PASS !== undefined && process.env.IMAP_PASS !== ''
      ? process.env.IMAP_PASS
      : smtpCfg.pass)
  const sentFolder = process.env.IMAP_SENT_FOLDER?.trim() || ''

  return { enabled, host, port, secure, user, pass, sentFolder }
}

function isEmailConfigured() {
  const cfg = getEmailConfig()
  return Boolean(cfg.host && cfg.user && cfg.pass)
}

function isImapConfigured() {
  const cfg = getImapConfig()
  return Boolean(cfg.enabled && cfg.host && cfg.user && cfg.pass)
}

function createTransporter(cfgOverride = null) {
  const cfg = cfgOverride || getEmailConfig()
  if (!cfg.host || !cfg.user || !cfg.pass) {
    const err = new Error(
      'Email service is not configured. Set SMTP_HOST, SMTP_PORT, SMTP_USER (info@javitritrading.com), and SMTP_PASS in your environment variables.'
    )
    err.statusCode = 503
    throw err
  }

  return nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  })
}

function buildRawEmailBuffer(mailOptions) {
  return new Promise((resolve, reject) => {
    const composer = new MailComposer(mailOptions)
    composer.compile().build((err, message) => {
      if (err) return reject(err)
      resolve(message)
    })
  })
}

async function saveCopyToSentFolder(mailOptions, smtpCfgOverride = null) {
  const imapCfg = getImapConfig(smtpCfgOverride)
  if (!imapCfg.enabled || !imapCfg.host || !imapCfg.user || !imapCfg.pass) {
    return { sentFolderSaved: false, sentFolder: null }
  }

  try {
    const rawBuffer = await buildRawEmailBuffer(mailOptions)
    if (!Buffer.isBuffer(rawBuffer) || rawBuffer.length === 0) {
      throw new Error('MailComposer produced an empty MIME buffer')
    }
    const { sentFolder } = await appendToSentFolder(rawBuffer, imapCfg)
    return { sentFolderSaved: true, sentFolder }
  } catch (err) {
    console.warn(`[emailService] Email delivered via SMTP, but failed to save copy to IMAP Sent folder: ${err.message}`)
    return {
      sentFolderSaved: false,
      sentFolder: null,
      sentFolderError: err.message,
    }
  }
}

async function sendAndArchiveEmail(mailOptions, cfg) {
  const transporter = createTransporter(cfg)
  const datedOptions = {
    ...mailOptions,
    date: mailOptions.date || new Date(),
  }
  const info = await transporter.sendMail(datedOptions)
  const sentMeta = await saveCopyToSentFolder({
    ...datedOptions,
    ...(info?.messageId ? { messageId: info.messageId } : {}),
  }, cfg)

  return {
    messageId: info?.messageId,
    from: cfg.fromEmail,
    to: datedOptions.to,
    ...sentMeta,
  }
}

async function sendInvoiceEmail({ to, invoice, pdfBuffer, filename }) {
  const cfg = getEmailConfig()

  const isGst = invoice.invoice_type === 'gst'
  const invoiceLabel = isGst ? 'Tax Invoice' : 'Payment Invoice'
  const fmtRupee = (paise) => fmtRs(paise).replace(/^Rs\.\s*/, '₹')
  const baseFormatted = fmtRupee(invoice.base_amount_paise)
  const cgstFormatted = fmtRupee(invoice.cgst_paise)
  const sgstFormatted = fmtRupee(invoice.sgst_paise)
  const igstFormatted = fmtRupee(invoice.igst_paise)
  const totalFormatted = fmtRupee(invoice.total_amount_paise)
  const wordsText = amountInWordsPaise(invoice.total_amount_paise)
  const dateFormatted = invoice.invoice_date
    ? new Date(`${invoice.invoice_date}T00:00:00`).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : '—'

  const subject = `${invoiceLabel} ${invoice.invoice_number} — ${COMPANY.short}`

  const gstLines = isGst
    ? (Number(invoice.igst_paise || 0) > 0
        ? [`Taxable Amount: ${baseFormatted}`, `IGST @ 18%: ${igstFormatted}`]
        : [`Taxable Amount: ${baseFormatted}`, `CGST @ 9%: ${cgstFormatted}`, `SGST @ 9%: ${sgstFormatted}`])
    : [`Subtotal: ${baseFormatted}`]

  const text = [
    `Dear ${invoice.client_name},`,
    '',
    `Greetings from ${COMPANY.name}.`,
    `Thank you for your investment with us. Please find attached your signed ${invoiceLabel} (${invoice.invoice_number}) as a PDF (${filename}).`,
    '',
    'INVOICE SUMMARY',
    `----------------------------------------`,
    `Invoice Number : ${invoice.invoice_number}`,
    `Invoice Date   : ${dateFormatted}`,
    `Client Name    : ${invoice.client_name}`,
    invoice.client_registration_id ? `Client ID      : ${invoice.client_registration_id}` : null,
    `Plan           : ${invoice.plan_name}`,
    invoice.plan_request_number ? `Plan Request   : ${invoice.plan_request_number}` : null,
    `Payment Mode   : ${invoice.payment_mode || 'Bank Transfer'}`,
    `Transaction/UTR: ${invoice.transaction_id || '—'}`,
    ...gstLines,
    `Grand Total    : ${totalFormatted}`,
    `In Words       : ${wordsText}`,
    '',
    'PLAN POLICY & TERMS HIGHLIGHTS',
    '1. Policy Validity: Valid strictly for 3 months from plan activation date.',
    '2. 15-Day Exit Policy: Early discontinuation is allowed only within 15 days of investment (paid payouts will be deducted and remaining balance refunded).',
    '3. Lock-In After 15 Days: No discontinuation after 15 days; plan runs for the complete 3-month tenure.',
    '4. Payout Schedule: Daily payouts are credited Monday to Friday only (Saturday & Sunday closed).',
    '5. Plan Completion / Upgrade: Daily payouts conclude after 3 months (the base plan amount paid is not returned separately after 3 months; your returns are the daily payouts received). You may opt to upgrade or renew into another plan.',
    '',
    `For any assistance, reply to ${COMPANY.email} or call ${COMPANY.phone}.`,
    '',
    'Warm Regards,',
    `${COMPANY.name}`,
    `${COMPANY.address}`,
    `${COMPANY.website} | CIN: ${COMPANY.cin} | GSTIN: ${COMPANY.gstin}`,
  ].filter(Boolean).join('\n')

  const gstHtmlRows = isGst
    ? (Number(invoice.igst_paise || 0) > 0
        ? `
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Taxable Amount</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(baseFormatted)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">IGST @ 18%</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(igstFormatted)}</td></tr>
        `
        : `
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Taxable Amount</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(baseFormatted)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">CGST @ 9%</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(cgstFormatted)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">SGST @ 9%</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(sgstFormatted)}</td></tr>
        `)
    : ''

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 620px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #ffffff;">
      <div style="padding: 24px;">
        <h2 style="margin: 0 0 4px; color: #0b1e3f; font-size: 17px;">${escHtml(COMPANY.name)}</h2>
        <p style="margin: 0 0 18px; color: #64748b; font-size: 12px;">${escHtml(invoiceLabel)} · ${escHtml(invoice.invoice_number)}</p>
        <p style="font-size: 14px; line-height: 1.6; margin: 0 0 10px;">Dear <strong>${escHtml(invoice.client_name)}</strong>,</p>
        <p style="font-size: 13px; color: #334155; line-height: 1.6; margin: 0 0 16px;">
          Thank you for your investment with <strong>${escHtml(COMPANY.short)}</strong>. Your signed ${escHtml(invoiceLabel.toLowerCase())} is attached to this email as a PDF file (<strong>${escHtml(filename)}</strong>).
        </p>

        <table style="width: 100%; border-collapse: collapse; margin: 0 0 16px; font-size: 13px; background: #f8fafc; border: 1px solid #cbd5e1;">
          <tr><td style="padding: 8px 12px; color: #64748b;">Invoice Number</td><td style="padding: 8px 12px; font-weight: 700; text-align: right;">${escHtml(invoice.invoice_number)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Invoice Date</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(dateFormatted)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Plan</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(invoice.plan_name)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Payment Mode / UTR</td><td style="padding: 8px 12px; font-weight: 700; text-align: right; border-top: 1px solid #e2e8f0;">${escHtml(invoice.payment_mode || 'Bank Transfer')}${invoice.transaction_id ? ` (${escHtml(invoice.transaction_id)})` : ''}</td></tr>
          ${gstHtmlRows}
          <tr style="background: #f1f5f9;"><td style="padding: 10px 12px; color: #0f172a; font-weight: 800; border-top: 1px solid #cbd5e1;">GRAND TOTAL</td><td style="padding: 10px 12px; font-weight: 900; font-size: 15px; color: #0f172a; text-align: right; border-top: 1px solid #cbd5e1;">${escHtml(totalFormatted)}</td></tr>
        </table>

        <div style="background: #f8fafc; border: 1px solid #cbd5e1; padding: 12px 14px; margin-bottom: 16px; font-size: 12px; color: #334155; line-height: 1.55;">
          <p style="margin: 0 0 6px; font-weight: 700; color: #0b1e3f; text-transform: uppercase; font-size: 11px;">Policy Terms Highlights</p>
          <p style="margin: 0 0 3px;">1. Policy valid for 3 months from plan activation date.</p>
          <p style="margin: 0 0 3px;">2. Early discontinuation allowed only within 15 days of investment (paid payouts deducted from principal refund).</p>
          <p style="margin: 0 0 3px;">3. No discontinuation after 15 days; full 3-month tenure applies.</p>
          <p style="margin: 0 0 3px;">4. Payouts credited Monday to Friday only (Saturday &amp; Sunday closed).</p>
          <p style="margin: 0;">5. Daily payouts conclude after 3 months (the base plan amount paid is not returned separately after 3 months; your returns are the daily payouts received). You may opt to upgrade or renew into another plan.</p>
        </div>

        <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin: 0;">
          For any queries, reply to <a href="mailto:${escHtml(COMPANY.email)}" style="color: #0b1e3f; font-weight: 700;">${escHtml(COMPANY.email)}</a> or call ${escHtml(COMPANY.phone)}.
        </p>
      </div>
      <div style="background: #f8fafc; padding: 12px 24px; font-size: 11px; color: #64748b; border-top: 1px solid #e2e8f0; text-align: center;">
        ${escHtml(COMPANY.short)} · ${escHtml(COMPANY.website)} · CIN: ${escHtml(COMPANY.cin)} · GSTIN: ${escHtml(COMPANY.gstin)}
      </div>
    </div>
  `

  return sendAndArchiveEmail({
    from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
    replyTo: COMPANY.email,
    to,
    subject,
    text,
    html,
    attachments: [
      {
        filename,
        content: pdfBuffer,
        contentType: 'application/pdf',
      },
    ],
  }, cfg)
}

function buildClientWelcomeEmailContent({
  clientName,
  paymentAmountINR,
  loginEmail,
  password,
  websiteUrl = 'https://www.javitritrading.com',
}) {
  const safeName = (clientName || 'Valued Client').trim()
  const numericAmount = Number(paymentAmountINR)
  const hasAmount = Number.isFinite(numericAmount) && numericAmount > 0
  const formattedAmount = hasAmount
    ? `₹${numericAmount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
    : null

  const approvalSentenceText = formattedAmount
    ? `We are pleased to inform you that your KYC verification has been successfully approved, and your payment of ${formattedAmount} has also been successfully received.`
    : `We are pleased to inform you that your KYC verification has been successfully approved, and your payment has also been successfully received.`

  const approvalSentenceHtml = formattedAmount
    ? `We are pleased to inform you that your <strong>KYC verification has been successfully approved</strong>, and your payment of <strong>${escHtml(formattedAmount)}</strong> has also been successfully received.`
    : `We are pleased to inform you that your <strong>KYC verification has been successfully approved</strong>, and your payment has also been successfully received.`

  const subject = `KYC Approved & Account Login Credentials — ${COMPANY.short}`
  const supportPhoneDisplay = '+91 90224 87800'

  const text = [
    `Dear ${safeName},`,
    '',
    `Greetings from ${COMPANY.short}!`,
    '',
    approvalSentenceText,
    '',
    'Your account has been processed successfully. Please find your website login credentials below:',
    '',
    'Your Login Details:',
    `Login Email: ${loginEmail}`,
    `Password: ${password}`,
    '',
    'How to Access Your Account & Request Daily Payouts:',
    `1. Visit our official website: ${websiteUrl}`,
    '2. Click on the Login button.',
    '3. Enter your registered email ID and password.',
    '4. Access your dashboard to view your account details.',
    '5. From your dashboard, you can submit a request for your available daily payout.',
    '',
    'Once your payout request is submitted, the payment will be processed and credited to your registered bank account within 24 hours, subject to verification and processing.',
    '',
    'We request you to keep your login credentials confidential and avoid sharing them with anyone.',
    '',
    `Thank you for choosing ${COMPANY.short} We truly appreciate your trust and confidence in our services.`,
    '',
    'For any assistance, please feel free to contact our support team.',
    '',
    'Warm Regards,',
    'Customer Support Team',
    COMPANY.name,
    `Website: ${COMPANY.website}`,
    `Email: ${COMPANY.email}`,
    `Contact: ${supportPhoneDisplay}`,
  ].join('\n')

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 620px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #ffffff;">
      <div style="background: #0b1e3f; padding: 18px 24px; color: #ffffff;">
        <h2 style="margin: 0; font-size: 17px; letter-spacing: 0.3px;">${escHtml(COMPANY.name)}</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #cbd5e1;">KYC Approval &amp; Portal Access Credentials</p>
      </div>
      <div style="padding: 24px; font-size: 13.5px; line-height: 1.65; color: #1e293b;">
        <p style="margin: 0 0 12px;">Dear <strong>${escHtml(safeName)}</strong>,</p>
        <p style="margin: 0 0 12px;">Greetings from <strong>${escHtml(COMPANY.short)}</strong>!</p>
        <p style="margin: 0 0 12px;">${approvalSentenceHtml}</p>
        <p style="margin: 0 0 16px;">Your account has been processed successfully. Please find your website login credentials below:</p>

        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 14px 16px; margin: 0 0 18px;">
          <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; text-transform: uppercase; color: #0b1e3f; letter-spacing: 0.4px;">Your Login Details</p>
          <p style="margin: 0 0 4px;"><strong>Login Email:</strong> <a href="mailto:${escHtml(loginEmail)}" style="color: #1d4ed8; font-weight: 700; text-decoration: none;">${escHtml(loginEmail)}</a></p>
          <p style="margin: 0;"><strong>Password:</strong> <code style="background: #e2e8f0; color: #0f172a; padding: 2px 8px; border-radius: 4px; font-weight: 700; font-size: 13px;">${escHtml(password)}</code></p>
        </div>

        <p style="margin: 0 0 8px; font-weight: 700; color: #0b1e3f;">How to Access Your Account &amp; Request Daily Payouts:</p>
        <ol style="margin: 0 0 16px; padding-left: 20px; color: #334155;">
          <li style="margin-bottom: 4px;">Visit our official website: <a href="${escHtml(websiteUrl)}" style="color: #1d4ed8; font-weight: 600;">${escHtml(websiteUrl)}</a></li>
          <li style="margin-bottom: 4px;">Click on the <strong>Admin</strong> button.</li>
          <li style="margin-bottom: 4px;">Enter your registered email ID and password.</li>
          <li style="margin-bottom: 4px;">Access your dashboard to view your account details.</li>
          <li>From your dashboard, you can submit a request for your available daily payout.</li>
        </ol>

        <p style="margin: 0 0 12px; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; padding: 10px 14px; border-radius: 6px; font-size: 13px;">
          Once your payout request is submitted, the payment will be processed and credited to your registered bank account within 24 hours, subject to verification and processing.
        </p>

        <p style="margin: 0 0 12px; font-weight: 600; color: #475569;">We request you to keep your login credentials confidential and avoid sharing them with anyone.</p>
        <p style="margin: 0 0 12px;">Thank you for choosing ${escHtml(COMPANY.short)} We truly appreciate your trust and confidence in our services.</p>
        <p style="margin: 0 0 18px;">For any assistance, please feel free to contact our support team.</p>

        <div style="border-top: 1px solid #e2e8f0; padding-top: 14px; font-size: 12.5px; color: #334155;">
          <p style="margin: 0 0 2px;">Warm Regards,</p>
          <p style="margin: 0 0 2px; font-weight: 700;">Customer Support Team</p>
          <p style="margin: 0 0 6px; font-weight: 800; color: #0b1e3f;">${escHtml(COMPANY.name)}</p>
          <p style="margin: 0; font-size: 12px; color: #475569;">
            Website: <a href="http://${escHtml(COMPANY.website)}/" style="color: #1d4ed8;">${escHtml(COMPANY.website)}</a><br/>
            Email: <a href="mailto:${escHtml(COMPANY.email)}" style="color: #1d4ed8;">${escHtml(COMPANY.email)}</a><br/>
            Contact: ${escHtml(supportPhoneDisplay)}
          </p>
        </div>
      </div>
    </div>
  `

  return { subject, text, html }
}

async function sendClientWelcomeEmail({
  to,
  clientName,
  paymentAmountINR,
  loginEmail,
  password,
  websiteUrl = 'https://www.javitritrading.com',
}) {
  const cfg = getEmailConfig()
  const { subject, text, html } = buildClientWelcomeEmailContent({
    clientName,
    paymentAmountINR,
    loginEmail,
    password,
    websiteUrl,
  })

  const mailOptions = {
    from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
    replyTo: COMPANY.email,
    to,
    subject,
    text,
    html,
  }

  return sendAndArchiveEmail(mailOptions, cfg)
}

async function sendCareerApplicationNotificationEmail(app, resumeBuffer, resumeOriginalName) {
  const cfg = getHrEmailConfig()
  const to = HR_EMAIL // Always notify hr@javitritrading.com
  const subject = `New Career Application: ${app.full_name} — ${app.designation} (${app.application_number})`

  const text = [
    `New Job Application Received on ${COMPANY.website}`,
    '--------------------------------------------------',
    `Application No : ${app.application_number}`,
    `Status         : ${String(app.status || 'pending').toUpperCase()}`,
    `Full Name      : ${app.full_name}`,
    `Designation    : ${app.designation}`,
    `Department     : ${app.department || '—'}`,
    `Mobile         : ${app.mobile}`,
    `Email          : ${app.email}`,
    `Qualification  : ${app.qualification || '—'}`,
    `Experience     : ${app.experience || '—'}`,
    `Location       : ${[app.address, app.city, app.state, app.postal_code].filter(Boolean).join(', ') || '—'}`,
    `Cover Note     : ${app.cover_note || '—'}`,
    resumeBuffer ? `Resume         : Attached (${resumeOriginalName || 'Resume'})` : `Resume         : Not provided`,
    '',
    'Please review and update details/status from Admin Panel -> Careers.',
  ].join('\n')

  const html = `
    <div style="font-family: Arial, Helvetica, sans-serif; color: #0f172a; max-width: 620px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #ffffff;">
      <div style="background: #0b1e3f; padding: 18px 24px; color: #ffffff;">
        <h2 style="margin: 0; font-size: 16px;">New Career Application Received</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #fde68a;">${escHtml(app.application_number)} · Status: Pending Review</p>
      </div>
      <div style="padding: 20px 24px; font-size: 13px; line-height: 1.55;">
        <table style="width: 100%; border-collapse: collapse; background: #f8fafc; border: 1px solid #e2e8f0; font-size: 12.5px;">
          <tr><td style="padding: 8px 12px; color: #64748b; width: 150px;">Applicant Name</td><td style="padding: 8px 12px; font-weight: 700;">${escHtml(app.full_name)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Designation</td><td style="padding: 8px 12px; font-weight: 700; border-top: 1px solid #e2e8f0;">${escHtml(app.designation)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Mobile</td><td style="padding: 8px 12px; border-top: 1px solid #e2e8f0;">${escHtml(app.mobile)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Email</td><td style="padding: 8px 12px; border-top: 1px solid #e2e8f0;">${escHtml(app.email)}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Qualification / Exp</td><td style="padding: 8px 12px; border-top: 1px solid #e2e8f0;">${escHtml(app.qualification || '—')} / ${escHtml(app.experience || '—')}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Location</td><td style="padding: 8px 12px; border-top: 1px solid #e2e8f0;">${escHtml([app.address, app.city, app.state, app.postal_code].filter(Boolean).join(', ') || '—')}</td></tr>
          <tr><td style="padding: 8px 12px; color: #64748b; border-top: 1px solid #e2e8f0;">Resume</td><td style="padding: 8px 12px; border-top: 1px solid #e2e8f0;">${resumeBuffer ? `<strong style="color:#059669;">Attached — ${escHtml(resumeOriginalName || 'Resume')}</strong>` : '<span style="color:#94a3b8;">Not provided</span>'}</td></tr>
        </table>
        ${app.cover_note ? `<p style="margin: 14px 0 0; font-size: 12.5px; color: #334155;"><strong>Applicant Note:</strong> ${escHtml(app.cover_note)}</p>` : ''}
        <p style="margin: 16px 0 0; font-size: 12px; color: #64748b;">
          Open Admin Panel → <strong>Careers / HR</strong> to review, update details, activate/deactivate, or send Offer Letter, ID Card &amp; Visiting Card.
        </p>
      </div>
    </div>
  `

  const mailOptions = {
    from: `"${cfg.fromName}" <${cfg.fromEmail}>`,
    replyTo: app.email || COMPANY.email,
    to,
    subject,
    text,
    html,
  }

  if (resumeBuffer) {
    const ext = (resumeOriginalName || '').split('.').pop().toLowerCase()
    const contentType = ext === 'pdf' ? 'application/pdf'
      : (ext === 'png' ? 'image/png' : 'image/jpeg')
    mailOptions.attachments = [{
      filename: resumeOriginalName || 'Resume.pdf',
      content: resumeBuffer,
      contentType,
    }]
  }

  return sendAndArchiveEmail(mailOptions, cfg)
}

async function sendCareerVisitingCardEmail({ to, app, visitingCardPdfBuffer, visitingCardFilename }) {
  return module.exports.sendCareerDocumentEmail({ to, app, label: 'Visiting Card', buffer: visitingCardPdfBuffer, filename: visitingCardFilename })
}

module.exports = {
  getEmailConfig,
  getHrEmailConfig,
  getImapConfig,
  isEmailConfigured,
  isImapConfigured,
  saveCopyToSentFolder,
  sendInvoiceEmail,
  buildClientWelcomeEmailContent,
  sendClientWelcomeEmail,
  sendCareerApplicationNotificationEmail,
  sendCareerVisitingCardEmail,
}

function careerDocumentMessage(name, kind) {
  const attachment = kind === 'visiting'
    ? 'Your Visiting Card is attached.'
    : 'Please find your Offer Letter and Employee ID Card attached.'
  return [
    'Dear ' + (name || 'Employee') + ',', '', attachment, '',
    'Best Regards,', 'Javitri Trading Service Pvt Ltd (HR Department)',
    '📞 +91 90224 87800', '✉️ hr@javitritrading.com',
    '🌐 www.javitritrading.com',
  ].join('\n')
}
module.exports.careerDocumentMessage = careerDocumentMessage

module.exports.sendCareerDocumentEmail = async ({ to, app, label, buffer, filename, message, attachments }) => {
  const cfg = getHrEmailConfig()
  const text = message || careerDocumentMessage(app.full_name, label === 'Visiting Card' ? 'visiting' : 'offer')
  const html = '<div style="font-family:Arial,sans-serif;line-height:1.6;white-space:pre-wrap">' +
    text.split('\n').map(line => {
      if (line === 'Javitri Trading Service Pvt Ltd' || line === 'Javitri Trading Service Pvt Ltd (HR Department)') return '<strong>' + escHtml(line) + '</strong>'
      if (line === '✉️ hr@javitritrading.com' || line === '✉️ info@javitritrading.com') return '✉️ <a href="mailto:hr@javitritrading.com">hr@javitritrading.com</a>'
      if (line === '🌐 www.javitritrading.com') return '🌐 <a href="http://www.javitritrading.com/">www.javitritrading.com</a>'
      return escHtml(line)
    }).join('<br>') + '</div>'
  return sendAndArchiveEmail({
    from: '"' + cfg.fromName + '" <' + cfg.fromEmail + '>',
    replyTo: cfg.fromEmail,
    to, subject: label + ' | ' + COMPANY.short,
    text,
    html,
    attachments: attachments || [{ filename, content: buffer, contentType: 'application/pdf' }],
  }, cfg)
}

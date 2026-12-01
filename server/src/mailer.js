// Email sending. The provider is chosen automatically from the settings in server/.env:
//   smtp   - your own mailbox (for example Gmail with an App Password): set SMTP_USER, SMTP_PASS (and MAIL_FROM)
//   resend - the Resend service: set RESEND_API_KEY and MAIL_FROM
//   log    - nothing is configured: nothing is sent, the message is printed to the server log and send()
//            reports accepted: false, so the app never pretends an email went out.
// "accepted" means the provider took the message for delivery; we cannot see whether it reached the inbox.
import nodemailer from 'nodemailer'

// Failure kinds, so the reminder service knows what to do:
//   temporary - network trouble, timeouts, 4xx replies, provider overloaded: worth trying again later
//   permanent - this address will never work (mailbox does not exist, rejected): never retried
//   config    - the sender settings are wrong (bad App Password): retrying cannot help until the owner fixes them
export function classifySmtpError(err) {
  const code = Number(err?.responseCode) || 0
  if (code === 535 || code === 534 || err?.code === 'EAUTH') return { kind: 'config', error: 'the mail server refused the username or App Password' }
  if (err?.code === 'EENVELOPE' || (code >= 500 && code < 600)) return { kind: 'permanent', error: `the mail server rejected this address or message (${code || err.code})` }
  return { kind: 'temporary', error: String(err?.message || 'network error').slice(0, 160) }
}

export function createMailer({ apiKey = '', from = '', smtp = null, transport = null, logger = console, fetchImpl = fetch } = {}) {
  if (smtp && smtp.user && smtp.pass) {
    const sender = from || `AttendEase <${smtp.user}>`
    const tx = transport || nodemailer.createTransport({
      host: smtp.host || 'smtp.gmail.com',
      port: Number(smtp.port) || 465,
      secure: smtp.secure ?? (Number(smtp.port) || 465) === 465, // 465 = implicit TLS; 587 = STARTTLS
      auth: { user: smtp.user, pass: smtp.pass },
      connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 20_000,
    })
    return {
      mode: 'smtp',
      from: sender,
      async send({ to, subject, text }) {
        try {
          const info = await tx.sendMail({ from: sender, to, subject, text })
          const rejected = info.rejected || []
          if (rejected.length) return { accepted: false, mode: 'smtp', kind: 'permanent', error: 'the mail server rejected the address' }
          return { accepted: true, mode: 'smtp' }
        } catch (err) {
          return { accepted: false, mode: 'smtp', ...classifySmtpError(err) }
        }
      },
      // Checks the login without sending anything. Never returns credentials.
      async verify() {
        try { await tx.verify(); return { ok: true } } catch (err) { return { ok: false, error: classifySmtpError(err).error } }
      },
    }
  }
  if (apiKey && from) {
    return {
      mode: 'resend',
      from,
      async send({ to, subject, text }) {
        try {
          const res = await fetchImpl('https://api.resend.com/emails', {
            method: 'POST',
            headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ from, to: [to], subject, text }),
          })
          if (res.ok) return { accepted: true, mode: 'resend' }
          const kind = res.status === 429 || res.status >= 500 ? 'temporary' : res.status === 401 || res.status === 403 ? 'config' : 'permanent'
          return { accepted: false, mode: 'resend', kind, error: `provider responded ${res.status}` }
        } catch (err) {
          return { accepted: false, mode: 'resend', kind: 'temporary', error: err.message }
        }
      },
      async verify() { return { ok: true, note: 'Resend settings cannot be checked without sending; use Send test email.' } },
    }
  }
  return {
    mode: 'log',
    async send({ to, subject, text }) {
      logger.log(`[mail not sent: no provider configured] to=${to} subject="${subject}"\n${text}\n`)
      return { accepted: false, mode: 'log', kind: 'config', error: 'no email provider configured' }
    },
    async verify() { return { ok: false, error: 'no email provider configured' } },
  }
}

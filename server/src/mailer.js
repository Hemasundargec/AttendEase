// Email sending. The provider is chosen automatically from the settings in server/.env:
//   smtp   - your own mailbox (for example Gmail with an App Password): set SMTP_USER, SMTP_PASS (and MAIL_FROM)
//   resend - the Resend service: set RESEND_API_KEY and MAIL_FROM
//   log    - nothing is configured: nothing is sent, the message is printed to the server log and send()
//            reports accepted: false, so the app never pretends an email went out.
// "accepted" means the provider took the message for delivery; we cannot see whether it reached the inbox.
import nodemailer from 'nodemailer'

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
          if (rejected.length) return { accepted: false, mode: 'smtp', error: 'the mail server rejected the address' }
          return { accepted: true, mode: 'smtp' }
        } catch (err) {
          return { accepted: false, mode: 'smtp', error: err.responseCode === 535 ? 'the mail server refused the username or App Password' : err.message }
        }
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
          return { accepted: false, mode: 'resend', error: `provider responded ${res.status}` }
        } catch (err) {
          return { accepted: false, mode: 'resend', error: err.message }
        }
      },
    }
  }
  return {
    mode: 'log',
    async send({ to, subject, text }) {
      logger.log(`[mail not sent: no provider configured] to=${to} subject="${subject}"\n${text}\n`)
      return { accepted: false, mode: 'log', error: 'no email provider configured' }
    },
  }
}

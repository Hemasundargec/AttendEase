import { useState } from 'react'
import { api } from '../../lib/api.js'
import { useAdminApi, State, Pager, Stat, qs, dmy } from './parts.jsx'

const STATUSES = [['', 'All'], ['sent', 'Sent'], ['failed', 'Failed'], ['retry', 'Retrying'], ['sending', 'Pending'], ['not_sent_no_provider', 'Not sent (not set up)'], ['skipped_complete', 'Skipped']]

export default function AdminEmails() {
  const [status, setStatus] = useState('')
  const [page, setPage] = useState(1)
  const s = useAdminApi(`/api/admin/emails?${qs({ status, page, limit: 20 })}`)
  const cfg = useAdminApi('/api/admin/email/config')
  const [to, setTo] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)
  const act = async (fn) => { setBusy(true); setMsg(null); const r = await fn(); setBusy(false); setMsg({ kind: r.ok ? 'ok' : 'err', text: r.data.message || (r.ok ? 'Done.' : 'Something went wrong.') }); s.reload() }
  const c = s.data?.counts || {}
  return (
    <div className="stack">
      <h1 className="admin-h1">Email and reminders</h1>
      <section className="card stack">
        <h2 className="admin-h2">Sender</h2>
        <p>{cfg.data ? (cfg.data.mode === 'log' ? 'No email provider is configured. Add SMTP_USER, SMTP_PASS and MAIL_FROM to server/.env and restart.' : <>Provider <strong>{cfg.data.mode}</strong>, sending as <strong>{cfg.data.from}</strong>. The password is never shown.</>) : 'Loading...'}</p>
        <p className="row">
          <button type="button" className="btn btn-quiet small-btn" disabled={busy} onClick={() => act(() => api('/api/admin/email/verify', { method: 'POST', body: {} }))}>Check SMTP login</button>
          <button type="button" className="btn btn-quiet small-btn" disabled={busy} onClick={() => act(() => api('/api/admin/email/retry-failed', { method: 'POST', body: {} }))}>Retry failed emails</button>
        </p>
        <form className="row" onSubmit={(e) => { e.preventDefault(); act(() => api('/api/admin/email/test', { method: 'POST', body: { to } })) }} noValidate>
          <div className="field"><label htmlFor="t-to">Send a test email to</label><input id="t-to" type="email" value={to} onChange={(e) => setTo(e.target.value)} maxLength={254} /></div>
          <button className="btn btn-primary" type="submit" disabled={busy}>Send test</button>
        </form>
        {msg && <p className={`status ${msg.kind === 'ok' ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
      </section>
      <div className="stat-grid"><Stat label="Sent" value={c.sent || 0} /><Stat label="Failed" value={c.failed || 0} tone={c.failed ? 'warn' : ''} /><Stat label="Retrying" value={c.retry || 0} /><Stat label="Pending" value={c.sending || 0} /></div>
      <div className="field" style={{ maxWidth: 260 }}><label htmlFor="e-status">Show</label><select id="e-status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1) }}>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      <State s={s} />
      {s.data && (s.data.rows.length === 0 ? <p className="card">No emails in this view yet.</p> : (
        <>
          <div className="table-wrap"><table className="plain">
            <thead><tr><th>Student</th><th>Date</th><th>Slot (IST)</th><th>Status</th><th>Tries</th><th>Last try</th><th>Next try</th><th>Reason</th></tr></thead>
            <tbody>{s.data.rows.map((r) => <tr key={`${r.student?.id}${r.date}${r.slot}`}><td>{r.student ? `${r.student.rollNumber} ${r.student.name}` : 'Deleted'}</td><td>{r.date}</td><td>{r.slot}</td><td>{r.status}</td><td>{r.attempts}</td><td>{dmy(r.lastAttemptAt)}</td><td>{r.nextAttemptAt ? dmy(r.nextAttemptAt) : '-'}</td><td>{r.detail || '-'}</td></tr>)}</tbody>
          </table></div>
          <Pager page={s.data.page} limit={s.data.limit} total={s.data.total} onPage={setPage} />
        </>
      ))}
    </div>
  )
}

import { useState } from 'react'
import { api } from '../../lib/api.js'
import { useAdminApi, Stat, State, Bars } from './parts.jsx'

export default function AdminOverview() {
  const s = useAdminApi('/api/admin/stats')
  const h = useAdminApi('/api/admin/config-health')
  const [msg, setMsg] = useState(null)
  const d = s.data
  const pause = async (paused) => {
    const r = await api('/api/admin/scheduler', { method: 'PUT', body: { paused } })
    setMsg(r.ok ? { kind: 'ok', text: paused ? 'Reminder sending is paused.' : 'Reminder sending is running.' } : { kind: 'err', text: r.data.message || 'Could not change it.' }); s.reload()
  }
  return (
    <div className="stack">
      <h1 className="admin-h1">Overview</h1>
      <State s={s} />
      {d && (
        <>
          <div className="stat-grid">
            <Stat label="Registered students" value={d.students.total} />
            <Stat label="Verified emails" value={d.students.verified} />
            <Stat label="Unverified" value={d.students.unverified} />
            <Stat label="Active accounts" value={d.students.active} />
            <Stat label="Disabled" value={d.students.disabled} hint={d.students.suspended ? `${d.students.suspended} suspended` : ''} />
            <Stat label="Pending verifications" value={d.students.pendingVerifications} />
            <Stat label="Subjects configured" value={d.totalSubjects} />
            <Stat label="Attendance records" value={d.totalAttendanceRecords} />
            <Stat label="Reminder emails sent" value={d.reminders.sent} />
            <Stat label="Failed reminders" value={d.reminders.failed} tone={d.reminders.failed ? 'warn' : ''} />
          </div>
          <div className="grid-2">
            <section className="card"><Bars title="Reminder emails" items={[{ label: 'Sent', value: d.reminders.sent }, { label: 'Failed', value: d.reminders.failed, tone: 'bad' }, { label: 'Retrying', value: d.reminders.retrying }, { label: 'Not sent (no email set up)', value: d.reminders.notSentNoProvider }, { label: 'Skipped (done)', value: d.reminders.skipped }]} /></section>
            <section className="card"><Bars title="Students by branch and semester" items={d.byBranchAndSemester.map((r) => ({ label: `${r.branch} sem ${r.semester}`, value: r.count }))} /></section>
          </div>
          <section className="card stack" aria-label="Email status">
            <h2 className="admin-h2">Email sending</h2>
            <p>Provider: <strong>{d.emailMode === 'log' ? 'not configured (nothing is sent)' : d.emailMode}</strong>. Reminders: <strong>{d.schedulerPaused ? 'paused' : 'running'}</strong>.</p>
            {msg && <p className={`status ${msg.kind === 'ok' ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
            <p className="row"><button type="button" className="btn btn-quiet small-btn" onClick={() => pause(!d.schedulerPaused)}>{d.schedulerPaused ? 'Resume reminders' : 'Pause reminders'}</button></p>
          </section>
          {h.data && (
            <section className="card" aria-label="Setup gaps">
              <h2 className="admin-h2">Setup gaps</h2>
              <p>{h.data.withoutSubjects} of {h.data.students} students have no subjects yet, and {h.data.withoutTimetable} have subjects but no timetable (they get reminders for every subject).</p>
            </section>
          )}
        </>
      )}
    </div>
  )
}

import { useEffect, useState } from 'react'
import { api } from '../../lib/api.js'
import ConfirmDialog from '../../components/ConfirmDialog.jsx'
import { useAdminApi, State, Pager, qs, dmy } from './parts.jsx'

const STATUS_LABEL = { active: 'Active', disabled: 'Disabled', suspended: 'Suspended' }

function Detail({ id, onBack, onChanged }) {
  const s = useAdminApi(`/api/admin/students/${id}`)
  const [ask, setAsk] = useState(null)
  const [msg, setMsg] = useState(null)
  const st = s.data?.student
  const change = async () => {
    const r = await api(`/api/admin/students/${id}/status`, { method: 'PATCH', body: { status: ask } })
    setAsk(null); setMsg(r.ok ? { kind: 'ok', text: `Account is now ${ask}.` } : { kind: 'err', text: r.data.message || 'Could not change the account.' }); s.reload(); onChanged()
  }
  return (
    <div className="stack">
      <p><button type="button" className="btn btn-quiet small-btn" onClick={onBack}>&larr; All students</button></p>
      <State s={s} />
      {st && (
        <>
          <section className="card stack">
            <h2 className="admin-h2">{st.name} <span className="muted">({st.rollNumber})</span></h2>
            <p className="small">{st.branch} &middot; {st.regulation} &middot; year {st.year}, semester {st.semester} &middot; registered {dmy(st.createdAt)}</p>
            <p>Account: <strong>{STATUS_LABEL[st.status]}</strong> &middot; Email: {st.email ? `${st.email} (${st.emailVerified ? 'verified' : 'not verified'})` : 'none'} &middot; Reminders: {st.remindersEnabled ? 'on' : 'off'}</p>
            {msg && <p className={`status ${msg.kind === 'ok' ? 'ok' : 'err'}`} role="status">{msg.text}</p>}
            <p className="row">
              {st.status !== 'active' && <button type="button" className="btn btn-primary small-btn" onClick={() => setAsk('active')}>Activate</button>}
              {st.status !== 'disabled' && <button type="button" className="btn btn-quiet small-btn" onClick={() => setAsk('disabled')}>Disable</button>}
              {st.status !== 'suspended' && <button type="button" className="btn btn-quiet small-btn" onClick={() => setAsk('suspended')}>Suspend</button>}
            </p>
          </section>
          <section className="card">
            <h3 className="admin-h2">Attendance: {s.data.overall.percentage === null ? 'no classes yet' : `${s.data.overall.percentage}% (${s.data.overall.attended}/${s.data.overall.conducted})`}</h3>
            {s.data.subjects.length === 0 ? <p>This student has no subjects.</p> : (
              <div className="table-wrap"><table className="plain"><thead><tr><th>Subject</th><th>Attended</th><th>Conducted</th><th>%</th></tr></thead>
                <tbody>{s.data.subjects.map((x) => <tr key={x.subjectId}><td>{x.name}</td><td>{x.attended}</td><td>{x.conducted}</td><td>{x.percentage === null ? '-' : x.percentage}</td></tr>)}</tbody></table></div>
            )}
          </section>
          <section className="card">
            <h3 className="admin-h2">Recent reminder activity</h3>
            {s.data.reminderActivity.length === 0 ? <p>No reminders yet.</p> : (
              <div className="table-wrap"><table className="plain"><thead><tr><th>Date</th><th>Slot</th><th>Status</th><th>Tries</th></tr></thead>
                <tbody>{s.data.reminderActivity.map((r) => <tr key={`${r.date}${r.slot}`}><td>{r.date}</td><td>{r.slot}</td><td>{r.status}</td><td>{r.attempts}</td></tr>)}</tbody></table></div>
            )}
          </section>
        </>
      )}
      <ConfirmDialog open={Boolean(ask)} title={`${ask === 'active' ? 'Activate' : ask === 'disabled' ? 'Disable' : 'Suspend'} this account?`} confirmLabel="Yes, continue" onConfirm={change} onCancel={() => setAsk(null)}>
        <p>{ask === 'active' ? 'The student will be able to log in again.' : 'The student is signed out immediately and cannot log in until you activate the account. Their data is kept.'}</p>
      </ConfirmDialog>
    </div>
  )
}

export default function AdminStudents() {
  const [f, setF] = useState({ q: '', branch: '', year: '', semester: '', status: '', verified: '' })
  const [applied, setApplied] = useState(f)
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState(null)
  const [branches, setBranches] = useState([])
  useEffect(() => { api('/api/meta/academic-options').then((r) => { if (r.ok) setBranches((r.data.branches || []).map((b) => b.id)) }) }, [])
  const s = useAdminApi(`/api/admin/students?${qs({ ...applied, page, limit: 20 })}`)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const submit = (e) => { e.preventDefault(); setApplied(f); setPage(1) }
  if (open) return <Detail id={open} onBack={() => setOpen(null)} onChanged={s.reload} />
  return (
    <div className="stack">
      <h1 className="admin-h1">Students</h1>
      <form className="card filters" onSubmit={submit} role="search">
        <div className="field"><label htmlFor="f-q">Search name, roll or email</label><input id="f-q" value={f.q} onChange={set('q')} maxLength={80} /></div>
        <div className="field"><label htmlFor="f-branch">Branch</label><select id="f-branch" value={f.branch} onChange={set('branch')}><option value="">All</option>{branches.map((b) => <option key={b}>{b}</option>)}</select></div>
        <div className="field"><label htmlFor="f-year">Year</label><select id="f-year" value={f.year} onChange={set('year')}><option value="">All</option>{[1, 2, 3, 4].map((y) => <option key={y}>{y}</option>)}</select></div>
        <div className="field"><label htmlFor="f-status">Account</label><select id="f-status" value={f.status} onChange={set('status')}><option value="">All</option><option value="active">Active</option><option value="disabled">Disabled</option><option value="suspended">Suspended</option></select></div>
        <div className="field"><label htmlFor="f-ver">Email</label><select id="f-ver" value={f.verified} onChange={set('verified')}><option value="">All</option><option value="true">Verified</option><option value="false">Not verified</option></select></div>
        <button className="btn btn-primary" type="submit">Apply</button>
      </form>
      <State s={s} />
      {s.data && (s.data.students.length === 0 ? <p className="card">No students match.</p> : (
        <>
          <div className="table-wrap"><table className="plain">
            <thead><tr><th>Roll</th><th>Name</th><th>Branch</th><th>Yr/Sem</th><th>Email</th><th>Account</th><th><span className="sr-only">Open</span></th></tr></thead>
            <tbody>{s.data.students.map((u) => (
              <tr key={u.id}><td>{u.rollNumber}</td><td>{u.name}</td><td>{u.branch}</td><td>{u.year}/{u.semester}</td><td>{u.emailVerified ? 'Verified' : u.email ? 'Unverified' : '-'}</td><td>{STATUS_LABEL[u.status]}</td>
                <td><button type="button" className="btn btn-quiet small-btn" onClick={() => setOpen(u.id)}>View</button></td></tr>
            ))}</tbody>
          </table></div>
          <Pager page={s.data.page} limit={s.data.limit} total={s.data.total} onPage={setPage} />
        </>
      ))}
    </div>
  )
}

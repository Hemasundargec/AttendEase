import { useState } from 'react'
import { useAdminApi, State, Pager, dmy } from './parts.jsx'

export default function AdminAudit() {
  const [page, setPage] = useState(1)
  const s = useAdminApi(`/api/admin/audit?page=${page}&limit=25`)
  return (
    <div className="stack">
      <h1 className="admin-h1">Activity log</h1>
      <p className="small muted">Every important administrator action is recorded here. Entries cannot be edited or deleted.</p>
      <State s={s} />
      {s.data && (s.data.rows.length === 0 ? <p className="card">Nothing recorded yet.</p> : (
        <>
          <div className="table-wrap"><table className="plain">
            <thead><tr><th>When (IST)</th><th>Administrator</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead>
            <tbody>{s.data.rows.map((r) => <tr key={r.id}><td>{dmy(r.at)}</td><td>{r.adminRoll}</td><td>{r.action}</td><td>{r.target || '-'}</td><td>{r.detail || '-'}</td></tr>)}</tbody>
          </table></div>
          <Pager page={s.data.page} limit={s.data.limit} total={s.data.total} onPage={setPage} />
        </>
      ))}
    </div>
  )
}

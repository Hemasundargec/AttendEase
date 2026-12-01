import { useState } from 'react'
import { useAdminApi, State, Pager, Stat, Bars, qs } from './parts.jsx'

const CATS = [['all', 'All students'], ['below', 'Below 75% (condonation or detention risk)'], ['condonation', 'Condonation range'], ['detention_risk', 'Detention risk'], ['near_risk', 'Close to detention risk']]
const LABEL = { safe: 'Safe', condonation: 'Condonation', detention_risk: 'Detention risk', no_data: 'No data' }

export default function AdminAttendance() {
  const [f, setF] = useState({ category: 'below', branch: '', year: '', semester: '', q: '' })
  const [applied, setApplied] = useState(f)
  const [page, setPage] = useState(1)
  const s = useAdminApi(`/api/admin/attendance/monitor?${qs({ ...applied, page, limit: 20 })}`)
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }))
  const d = s.data
  return (
    <div className="stack">
      <h1 className="admin-h1">Attendance monitoring</h1>
      <p className="small muted">Uses the same rules as the student pages: safe from {d?.thresholds.safePercent ?? 75}%, condonation from {d?.thresholds.condonationPercent ?? 65}%, below that is detention risk.</p>
      <form className="card filters" onSubmit={(e) => { e.preventDefault(); setApplied(f); setPage(1) }}>
        <div className="field"><label htmlFor="a-cat">Show</label><select id="a-cat" value={f.category} onChange={set('category')}>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div className="field"><label htmlFor="a-q">Search</label><input id="a-q" value={f.q} onChange={set('q')} maxLength={80} /></div>
        <div className="field"><label htmlFor="a-year">Year</label><select id="a-year" value={f.year} onChange={set('year')}><option value="">All</option>{[1, 2, 3, 4].map((y) => <option key={y}>{y}</option>)}</select></div>
        <div className="field"><label htmlFor="a-sem">Semester</label><select id="a-sem" value={f.semester} onChange={set('semester')}><option value="">All</option>{[1, 2, 3, 4, 5, 6, 7, 8].map((y) => <option key={y}>{y}</option>)}</select></div>
        <button className="btn btn-primary" type="submit">Apply</button>
        <a className="btn btn-quiet" href={`/api/admin/attendance/export.csv?${qs(applied)}`} download>Download CSV</a>
      </form>
      <State s={s} />
      {d && (
        <>
          <div className="stat-grid">
            <Stat label="Safe" value={d.counts.safe} /><Stat label="Condonation" value={d.counts.condonation} /><Stat label="Detention risk" value={d.counts.detention_risk} tone={d.counts.detention_risk ? 'warn' : ''} /><Stat label="No data yet" value={d.counts.no_data} />
          </div>
          <section className="card"><Bars title="Students in this view by status" items={[{ label: 'Safe', value: d.counts.safe }, { label: 'Condonation', value: d.counts.condonation }, { label: 'Detention risk', value: d.counts.detention_risk, tone: 'bad' }, { label: 'No data', value: d.counts.no_data }]} /></section>
          {d.capped && <p className="status err" role="note">Only the first 5000 students are included. Narrow the filters.</p>}
          {d.rows.length === 0 ? <p className="card">No students in this view.</p> : (
            <>
              <div className="table-wrap"><table className="plain">
                <thead><tr><th>Roll</th><th>Name</th><th>Branch</th><th>Yr/Sem</th><th>Attended</th><th>%</th><th>Status</th></tr></thead>
                <tbody>{d.rows.map((r) => <tr key={r.id}><td>{r.rollNumber}</td><td>{r.name}</td><td>{r.branch}</td><td>{r.year}/{r.semester}</td><td>{r.attended}/{r.conducted}</td><td>{r.percentage === null ? '-' : r.percentage}</td><td>{LABEL[r.status]}{r.nearRisk ? ' (close to risk)' : ''}</td></tr>)}</tbody>
              </table></div>
              <Pager page={d.page} limit={d.limit} total={d.total} onPage={setPage} />
            </>
          )}
        </>
      )}
    </div>
  )
}

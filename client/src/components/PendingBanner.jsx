import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'

const dmy = (ymd) => ymd.split('-').reverse().join('/')

// Shown whenever today's attendance is still missing. Hidden on Sundays, on days with no classes, and once today is complete.
export default function PendingBanner({ refreshKey = 0, onPick, link = false }) {
  const [t, setT] = useState(null)
  useEffect(() => {
    let off = false
    api('/api/student/attendance/today').then((r) => { if (!off) setT(r.ok ? r.data : null) })
    return () => { off = true }
  }, [refreshKey])
  if (!t || !t.pending) return null
  const names = (t.missing || []).map((m) => m.name)
  return (
    <section className="card pending-banner" role="alert" aria-label="Attendance still to mark" style={{ borderColor: 'var(--lavender)', borderWidth: 2 }}>
      <strong>Please mark your attendance for today, {t.weekday} {dmy(t.date)}.</strong>
      {names.length > 0 && <p className="small" style={{ margin: '6px 0 0' }}>Still missing: {names.join(', ')}.</p>}
      <p className="small muted" style={{ margin: '6px 0 0' }}>If there were no classes, tick nothing and use "Clear all", or enter 0 and 0, then save.</p>
      {link && <p style={{ margin: '8px 0 0' }}><Link to="/attendance/mark" className="btn btn-primary small-btn">Mark attendance now</Link></p>}
      {!link && onPick && <p style={{ margin: '8px 0 0' }}><button type="button" className="btn btn-primary small-btn" onClick={() => onPick(t.date)}>Go to today</button></p>}
    </section>
  )
}

import { useEffect, useState } from 'react'
import { api } from '../../lib/api.js'

export const dmy = (iso) => { if (!iso) return '-'; const d = new Date(iso); return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }

// Loads a JSON endpoint and reloads when the path changes. Errors and loading are always visible.
export function useAdminApi(path) {
  const [s, setS] = useState({ loading: true, error: '', data: null })
  const [n, setN] = useState(0)
  useEffect(() => {
    let off = false
    setS((x) => ({ ...x, loading: true, error: '' }))
    api(path).then((r) => { if (!off) setS(r.ok ? { loading: false, error: '', data: r.data } : { loading: false, error: r.data.message || 'Could not load this section.', data: null }) })
    return () => { off = true }
  }, [path, n])
  return { ...s, reload: () => setN((x) => x + 1) }
}

export const Stat = ({ label, value, hint, tone }) => (
  <div className={`stat-card${tone ? ` ${tone}` : ''}`}><div className="stat-value">{value ?? '-'}</div><div className="stat-label">{label}</div>{hint && <div className="small muted">{hint}</div>}</div>
)

export const State = ({ s }) => (s.loading && !s.data ? <p role="status">Loading...</p> : s.error ? <p className="status err" role="alert">{s.error}</p> : null)

// Horizontal bars drawn as plain HTML so they scale to any phone width. items: [{label, value, tone}]
export function Bars({ items, title }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <figure className="bars" aria-label={title}>
      <figcaption className="small muted">{title}</figcaption>
      {items.length === 0 && <p className="small">No data yet.</p>}
      {items.map((i) => (
        <div key={i.label} className="bar-row">
          <span className="bar-label">{i.label}</span>
          <span className="bar-track"><span className={`bar-fill ${i.tone || ''}`} style={{ width: `${(i.value / max) * 100}%` }} /></span>
          <span className="bar-num">{i.value}</span>
        </div>
      ))}
    </figure>
  )
}

export function Pager({ page, limit, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit))
  return (
    <div className="row pager" role="navigation" aria-label="Pagination">
      <button type="button" className="btn btn-quiet small-btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span className="small">Page {page} of {pages} &middot; {total} total</span>
      <button type="button" className="btn btn-quiet small-btn" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  )
}

export const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null)).toString()

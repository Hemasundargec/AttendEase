// Append-only record of important administrator actions. There is deliberately no update or delete method.
import { randomUUID } from 'node:crypto'
export function createMemoryAuditRepo() {
  const rows = new Map()
  return {
    kind: 'memory',
    _store: rows,
    async append({ adminId, adminRoll, action, target = '', detail = '' }) {
      const id = randomUUID(); rows.set(id, { id, adminId: String(adminId), adminRoll, action, target: String(target), detail: String(detail).slice(0, 300), at: new Date() }); return id
    },
    async page({ skip = 0, limit = 25, action } = {}) {
      const all = [...rows.values()].filter((r) => !action || r.action === action).sort((a, b) => b.at - a.at)
      return { total: all.length, rows: all.slice(skip, skip + limit).map((r) => ({ ...r })) }
    },
  }
}

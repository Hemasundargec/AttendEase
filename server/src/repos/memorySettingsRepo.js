// Platform switches an administrator can change at run time (for example, pausing the reminder scheduler).
export function createMemorySettingsRepo() {
  const rows = new Map()
  return { kind: 'memory', _store: rows, async get(key, fallback = null) { return rows.has(key) ? rows.get(key) : fallback }, async set(key, value) { rows.set(key, value) } }
}

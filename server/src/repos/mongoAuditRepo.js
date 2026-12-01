import mongoose from 'mongoose'
// Append-only: the repository exposes no update or delete.
const schema = new mongoose.Schema(
  { adminId: String, adminRoll: String, action: { type: String, index: true }, target: { type: String, default: '' }, detail: { type: String, default: '' } },
  { timestamps: { createdAt: 'at', updatedAt: false } },
)
const Audit = mongoose.models.AuditLog || mongoose.model('AuditLog', schema)
export function createMongoAuditRepo() {
  return {
    kind: 'mongodb',
    async init() { await Audit.init() },
    async append(row) { const d = await Audit.create({ ...row, adminId: String(row.adminId), detail: String(row.detail || '').slice(0, 300) }); return String(d._id) },
    async page({ skip = 0, limit = 25, action } = {}) {
      const q = action ? { action } : {}
      const [total, rows] = await Promise.all([Audit.countDocuments(q), Audit.find(q).sort({ at: -1 }).skip(skip).limit(limit).lean()])
      return { total, rows: rows.map((r) => ({ id: String(r._id), adminId: r.adminId, adminRoll: r.adminRoll, action: r.action, target: r.target, detail: r.detail, at: r.at })) }
    },
  }
}

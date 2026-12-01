import mongoose from 'mongoose'
const Setting = mongoose.models.Setting || mongoose.model('Setting', new mongoose.Schema({ key: { type: String, unique: true }, value: mongoose.Schema.Types.Mixed }, { timestamps: true }))
export function createMongoSettingsRepo() {
  return {
    kind: 'mongodb',
    async init() { await Setting.init() },
    async get(key, fallback = null) { const d = await Setting.findOne({ key }).lean(); return d ? d.value : fallback },
    async set(key, value) { await Setting.updateOne({ key }, { $set: { value } }, { upsert: true }) },
  }
}

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../src/app.js'
import { createMemoryUserRepo } from '../src/repos/memoryUserRepo.js'
import { createMemorySubjectRepo } from '../src/repos/memorySubjectRepo.js'
import { createMemoryAttendanceRepo } from '../src/repos/memoryAttendanceRepo.js'
import { createMemoryReminderLogRepo } from '../src/repos/memoryReminderLogRepo.js'
import { createMailer } from '../src/mailer.js'
import { dueSlot, indiaClock, needsReminder } from '../src/lib/reminders.js'
import { runReminderCheck, unsubscribeToken, readUnsubscribeToken } from '../src/reminderService.js'
import { hashPassword } from '../src/auth/password.js'

process.env.BCRYPT_COST = '4'

process.env.BCRYPT_COST = '4'
const SECRET = 'r'.repeat(40)
const at = (iso) => new Date(iso)
const FRI_5PM = at('2026-10-23T11:30:00Z')
const DATE = '2026-10-23'

async function world(mailerOverride) {
  const users = createMemoryUserRepo(), subjects = createMemorySubjectRepo(), attendance = createMemoryAttendanceRepo(), logs = createMemoryReminderLogRepo()
  const outbox = []
  const mailer = mailerOverride || { mode: 'resend', async send(m) { outbox.push(m); return { accepted: true, mode: 'resend' } } }
  const ma = await subjects.create({ college: 'SRGEC', regulation: 'R23', branch: 'CSE', year: 2, semester: 3, code: 'MA1', name: 'Maths' })
  const ph = await subjects.create({ college: 'SRGEC', regulation: 'R23', branch: 'CSE', year: 2, semester: 3, code: 'PH1', name: 'Physics' })
  const mk = (roll, over = {}) => users.create({ name: `Stu ${roll}`, rollNumber: roll, college: 'SRGEC', regulation: 'R23', branch: 'CSE', year: 2, semester: 3, role: 'student', passwordHash: 'x', email: `${roll.toLowerCase()}@example.com`, emailVerified: true, remindersEnabled: true, ...over })
  const run = (now, extra = {}) => runReminderCheck({ users, subjects, attendance, logs, mailer, jwtSecret: SECRET, now, ...extra })
  return { users, subjects, attendance, logs, outbox, mk, run, ma, ph }
}


const flaky = (results) => { const calls = []; return { calls, mailer: { mode: 'smtp', async send(m) { calls.push(m.to); return results[Math.min(calls.length - 1, results.length - 1)] } } } }
const TEMP = { accepted: false, mode: 'smtp', kind: 'temporary', error: 'connection timed out' }
const OK = { accepted: true, mode: 'smtp' }
const min = (n) => new Date(FRI_5PM.getTime() + n * 60_000)

test('temporary failure is retried with exponential backoff, then succeeds once', async () => {
  const f = flaky([TEMP, TEMP, OK]); const w = await world(f.mailer); await w.mk('S1')
  let r = await w.run(FRI_5PM); assert.equal(r.retrying, 1); assert.equal(r.sent, 0)
  assert.equal((await w.logs.list())[0].status, 'retry')
  r = await w.run(min(1)); assert.equal(r.retried, 0)                       // too early: wait 2 minutes
  r = await w.run(min(2)); assert.equal(r.retried, 1); assert.equal(r.retrying, 1) // second failure, next wait 4 minutes
  r = await w.run(min(5)); assert.equal(r.retried, 0)
  r = await w.run(min(6)); assert.equal(r.sent, 1)
  const [row] = await w.logs.list(); assert.equal(row.status, 'sent'); assert.equal(row.attempts, 3)
  r = await w.run(min(30)); assert.equal(f.calls.length, 3)                 // nothing more is ever sent
})

test('gives up after the maximum attempts and keeps the reason', async () => {
  const f = flaky([TEMP]); const w = await world(f.mailer); await w.mk('S1')
  for (const m of [0, 2, 6, 14, 30, 60]) await w.run(min(m))
  const [row] = await w.logs.list()
  assert.equal(f.calls.length, 4); assert.equal(row.status, 'failed'); assert.match(row.detail, /gave up after 4 tries/)
})

test('permanent errors are never retried; config errors are not retried automatically', async () => {
  const perm = flaky([{ accepted: false, mode: 'smtp', kind: 'permanent', error: 'mailbox does not exist' }]); const w = await world(perm.mailer); await w.mk('S1')
  await w.run(FRI_5PM); await w.run(min(10)); await w.run(min(20))
  assert.equal(perm.calls.length, 1); assert.equal((await w.logs.list())[0].retryable, false)
  assert.equal(await w.logs.requeueFailed(), 0)                              // admin retry skips permanent failures
  const cfg = flaky([{ accepted: false, mode: 'smtp', kind: 'config', error: 'bad App Password' }]); const w2 = await world(cfg.mailer); await w2.mk('S1')
  await w2.run(FRI_5PM); await w2.run(min(10))
  assert.equal(cfg.calls.length, 1); assert.equal(await w2.logs.requeueFailed(), 1)
})

test('a student who finishes before the retry is not emailed again', async () => {
  const f = flaky([TEMP, OK]); const w = await world(f.mailer); const u = await w.mk('S1')
  await w.run(FRI_5PM)
  await w.attendance.upsertMany(u.id, 3, DATE, [{ subjectId: w.ma.id, conducted: 0, attended: 0 }, { subjectId: w.ph.id, conducted: 0, attended: 0 }])
  const r = await w.run(min(3)); assert.equal(r.sent, 0); assert.equal(f.calls.length, 1)
  assert.equal((await w.logs.list())[0].status, 'skipped_complete')
})

test('a retry stops when reminders are switched off, and never crosses midnight', async () => {
  const f = flaky([TEMP, OK]); const w = await world(f.mailer); const u = await w.mk('S1')
  await w.run(FRI_5PM); await w.users.setRemindersEnabled(u.id, false)
  await w.run(min(3)); assert.equal(f.calls.length, 1)
  const g = flaky([TEMP, OK]); const w2 = await world(g.mailer); await w2.mk('S1')
  await w2.run(at('2026-10-23T16:30:00Z'))                                   // 10 PM try fails
  await w2.run(at('2026-10-24T05:00:00Z'))                                   // next morning
  assert.equal(g.calls.length, 1); assert.match((await w2.logs.list())[0].detail, /day ended|gave up/)
})

test('two servers racing for the same retry send it exactly once', async () => {
  const f = flaky([TEMP, OK]); const w = await world(f.mailer); await w.mk('S1')
  await w.run(FRI_5PM)
  const [a, b] = await Promise.all([w.run(min(3)), w.run(min(3))])
  assert.equal(a.sent + b.sent, 1); assert.equal(f.calls.length, 2)
})

test('restart safety: a row claimed before a crash is never sent again', async () => {
  const f = flaky([OK]); const w = await world(f.mailer); const u = await w.mk('S1')
  assert.equal(await w.logs.tryClaim(u.id, DATE, '17:00'), true)             // claimed, then the process "died"
  const r = await w.run(FRI_5PM); assert.equal(r.duplicates, 1); assert.equal(f.calls.length, 0)
})

test('no retries and no reminders on Sunday', async () => {
  const f = flaky([TEMP]); const w = await world(f.mailer); await w.mk('S1')
  const r = await w.run(at('2026-10-25T11:30:00Z')); assert.equal(f.calls.length, 0); assert.equal(r.slot, null)
})

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../src/app.js'
import { createMemoryUserRepo } from '../src/repos/memoryUserRepo.js'
import { createMemorySubjectRepo } from '../src/repos/memorySubjectRepo.js'
import { createMemoryAttendanceRepo } from '../src/repos/memoryAttendanceRepo.js'
import { createMemoryTodoRepo } from '../src/repos/memoryTodoRepo.js'
import { createMemoryTimetableRepo } from '../src/repos/memoryTimetableRepo.js'
import { createMemoryReminderLogRepo } from '../src/repos/memoryReminderLogRepo.js'
import { runReminderCheck } from '../src/reminderService.js'
import { dayStatus, isSundayDate, weekdayNumber } from '../src/lib/dayStatus.js'
import { createMailer } from '../src/mailer.js'
import nodemailer from 'nodemailer'

process.env.BCRYPT_COST = '4'
const at = (iso) => new Date(iso)
// India = UTC+5:30.  Mon 26 Oct 2026: 5 PM = 11:30Z, 8 PM = 14:30Z, 10 PM = 16:30Z.  Sun 25 Oct: same times, a Sunday.
const MON = '2026-10-26', SUN = '2026-10-25'
const MON_5 = at('2026-10-26T11:30:00Z'), MON_8 = at('2026-10-26T14:30:00Z'), MON_10 = at('2026-10-26T16:30:00Z'), SUN_5 = at('2026-10-25T11:30:00Z')

test('dayStatus: timetable decides what is due; no timetable means every subject; 0/0 counts as marked', () => {
  const subs = [{ id: 'm', name: 'Maths' }, { id: 'p', name: 'Physics' }, { id: 'c', name: 'Chem' }]
  const table = { 1: ['m', 'p', 'm'], 2: [], 3: ['c'], 4: [], 5: [], 6: [], 7: [] }
  let s = dayStatus({ subjects: subs, table, date: MON, entries: [] })
  assert.deepEqual([s.required, s.entered, s.complete, s.hasTimetable], [2, 0, false, true]) // Maths+Physics (Maths counted once), Chem not due
  s = dayStatus({ subjects: subs, table, date: MON, entries: [{ subjectId: 'm' }] }); assert.deepEqual([s.entered, s.missing.map((x) => x.name)], [1, ['Physics']])
  s = dayStatus({ subjects: subs, table, date: MON, entries: [{ subjectId: 'm' }, { subjectId: 'p' }] }); assert.equal(s.complete, true)
  s = dayStatus({ subjects: subs, table, date: '2026-10-27', entries: [] }); assert.deepEqual([s.required, s.complete], [0, true]) // Tuesday: no classes
  s = dayStatus({ subjects: subs, table: null, date: MON, entries: [] }); assert.deepEqual([s.hasTimetable, s.required], [false, 3])      // legacy: all subjects
  s = dayStatus({ subjects: subs, table: { 1: ['zzz'] }, date: MON, entries: [] }); assert.equal(s.hasTimetable, false)                       // stale ids ignored
  s = dayStatus({ subjects: [], table: null, date: MON, entries: [] }); assert.deepEqual([s.hasSubjects, s.complete], [false, true])
  assert.equal(isSundayDate(SUN), true); assert.equal(isSundayDate(MON), false); assert.equal(weekdayNumber(SUN), 7); assert.equal(weekdayNumber(MON), 1)
})

async function world() {
  const users = createMemoryUserRepo(), subjects = createMemorySubjectRepo(), attendance = createMemoryAttendanceRepo(), timetable = createMemoryTimetableRepo(), logs = createMemoryReminderLogRepo()
  const outbox = []
  const mailer = { mode: 'smtp', async send(m) { outbox.push(m); return { accepted: true, mode: 'smtp' } } }
  const u = await users.create({ name: 'Hema Sundar', rollNumber: 'R1', college: 'SRGEC', regulation: 'R23', branch: 'CSE', year: 2, semester: 3, role: 'student', passwordHash: 'x', email: 'hema@example.com', emailVerified: true, remindersEnabled: true })
  const base = { college: 'SRGEC', regulation: 'R23', branch: 'CSE', year: 2, semester: 3, ownerId: u.id }
  const ma = await subjects.create({ ...base, code: 'MA', name: 'Maths' }), ph = await subjects.create({ ...base, code: 'PH', name: 'Physics' }), ch = await subjects.create({ ...base, code: 'CH', name: 'Chem' })
  await timetable.set(u.id, 3, { 1: [ma.id, ph.id], 2: [], 3: [ch.id], 4: [], 5: [], 6: [], 7: [] })
  const run = (now) => runReminderCheck({ users, subjects, attendance, timetable, logs, mailer, jwtSecret: 'x'.repeat(40), siteUrl: 'https://attendease.example', now })
  return { u, ma, ph, ch, attendance, timetable, outbox, run }
}

test('5 PM -> 8 PM -> 10 PM: a reminder each time ONLY while today is still unmarked', async () => {
  const w = await world()
  assert.equal((await w.run(MON_5)).sent, 1)
  assert.equal((await w.run(MON_8)).sent, 1)       // still nothing -> second reminder
  assert.equal((await w.run(MON_10)).sent, 1)      // still nothing -> third reminder
  assert.equal(w.outbox.length, 3)
  assert.match(w.outbox[0].subject, /Monday 26\/10\/2026/); assert.match(w.outbox[0].text, /https:\/\/attendease\.example\/attendance\/mark/)

  const w2 = await world()                         // marks AFTER 5 PM, before 8 PM -> 8 PM and 10 PM stay quiet
  assert.equal((await w2.run(MON_5)).sent, 1)
  await w2.attendance.upsertMany(w2.u.id, 3, MON, [{ subjectId: w2.ma.id, conducted: 1, attended: 1 }, { subjectId: w2.ph.id, conducted: 1, attended: 0 }])
  assert.equal((await w2.run(MON_8)).sent, 0); assert.equal((await w2.run(MON_10)).sent, 0); assert.equal(w2.outbox.length, 1)

  const w3 = await world()                         // marks only one of two scheduled subjects -> still reminded, wording says so
  await w3.attendance.upsertMany(w3.u.id, 3, MON, [{ subjectId: w3.ma.id, conducted: 1, attended: 1 }])
  assert.equal((await w3.run(MON_5)).sent, 1); assert.match(w3.outbox[0].text, /entered 1 of 2/)
})

test('timetable-aware reminders: unscheduled subjects are not required; a day with no classes sends nothing; Sunday sends nothing', async () => {
  const w = await world()
  await w.attendance.upsertMany(w.u.id, 3, MON, [{ subjectId: w.ma.id, conducted: 0, attended: 0 }, { subjectId: w.ph.id, conducted: 0, attended: 0 }]) // Chem not scheduled Monday and never entered
  assert.equal((await w.run(MON_5)).sent, 0)       // complete even though Chemistry has no entry
  const tue = await world(); assert.equal((await tue.run(at('2026-10-27T11:30:00Z'))).sent, 0) // Tuesday: timetable empty
  const wed = await world(); assert.equal((await wed.run(at('2026-10-28T11:30:00Z'))).sent, 1) // Wednesday: Chemistry due
  const sun = await world(); const r = await sun.run(SUN_5); assert.equal(r.slot, null); assert.equal(sun.outbox.length, 0)
})

async function withServer(fn) {
  const users = createMemoryUserRepo()
  const app = createApp({ storage: { kind: 'memory' }, users, subjects: createMemorySubjectRepo(), attendance: createMemoryAttendanceRepo(), todos: createMemoryTodoRepo(), timetable: createMemoryTimetableRepo(), mailer: { mode: 'smtp', send: async () => ({ accepted: true }) }, now: () => nowRef.v, jwtSecret: 'x'.repeat(40), formSecret: 'f' })
  const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`
  const call = (path, { method = 'GET', body, cookie } = {}) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) })
  const reg = (roll) => call('/api/auth/register', { method: 'POST', body: { name: 'S ' + roll, rollNumber: roll, college: 'SRGEC', regulation: 'R23', branch: 'CSE', year: 2, semester: 3, password: 'Sunrise2026', confirmPassword: 'Sunrise2026' } }).then((r) => r.headers.getSetCookie().find((c) => c.startsWith('attendease_session=')).split(';')[0])
  try { await fn({ call, reg }) } finally { server.close() }
}
const nowRef = { v: at('2026-10-26T05:00:00Z') } // Monday 10:30 IST
const j = (r) => r.json()

test('"still to mark" notice: pending until today is marked; never pending on Sunday or on a no-class day', async () => {
  nowRef.v = at('2026-10-26T05:00:00Z')
  await withServer(async ({ call, reg }) => {
    assert.equal((await call('/api/student/attendance/today')).status, 401)
    const c = await reg('23A91A0801')
    let t = await j(await call('/api/student/attendance/today', { cookie: c }))
    assert.equal(t.hasSubjects, false); assert.equal(t.pending, false)             // nothing to mark yet (no subjects)
    const m = (await j(await call('/api/student/my-subjects', { method: 'POST', cookie: c, body: { name: 'Maths' } }))).subject
    const p = (await j(await call('/api/student/my-subjects', { method: 'POST', cookie: c, body: { name: 'Physics' } }))).subject
    t = await j(await call('/api/student/attendance/today', { cookie: c }))
    assert.deepEqual([t.pending, t.required, t.date, t.weekday], [true, 2, MON, 'Monday'])   // no timetable: all subjects due
    await call('/api/student/timetable', { method: 'PUT', cookie: c, body: { days: { 1: [m.id, p.id], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] } } })
    t = await j(await call('/api/student/attendance/today', { cookie: c })); assert.deepEqual([t.pending, t.required, t.missing.map((x) => x.name)], [true, 2, ['Maths', 'Physics']])
    await call(`/api/student/attendance/day/${MON}`, { method: 'PUT', cookie: c, body: { entries: [{ subjectId: m.id, conducted: 1, attended: 1 }] } })
    t = await j(await call('/api/student/attendance/today', { cookie: c })); assert.deepEqual([t.pending, t.entered, t.missing.map((x) => x.name)], [true, 1, ['Physics']])
    await call(`/api/student/attendance/day/${MON}`, { method: 'PUT', cookie: c, body: { entries: [{ subjectId: m.id, conducted: 1, attended: 1 }, { subjectId: p.id, conducted: 0, attended: 0 }] } })
    t = await j(await call('/api/student/attendance/today', { cookie: c })); assert.deepEqual([t.pending, t.complete], [false, true])
    nowRef.v = at('2026-10-27T05:00:00Z') // Tuesday: timetable empty
    t = await j(await call('/api/student/attendance/today', { cookie: c })); assert.deepEqual([t.pending, t.noClassesToday], [false, true])
    nowRef.v = at('2026-10-25T05:00:00Z') // Sunday
    t = await j(await call('/api/student/attendance/today', { cookie: c })); assert.deepEqual([t.pending, t.sunday, t.weekday], [false, true, 'Sunday'])
  })
  nowRef.v = at('2026-10-26T05:00:00Z')
})

test('Sunday: cannot be marked, is reported as a holiday, and cannot be put in the timetable', async () => {
  nowRef.v = at('2026-11-02T05:00:00Z') // Monday, so Sunday 25 Oct is in the past and editable otherwise
  await withServer(async ({ call, reg }) => {
    const c = await reg('23A91A0802')
    const m = (await j(await call('/api/student/my-subjects', { method: 'POST', cookie: c, body: { name: 'Maths' } }))).subject
    const put = await call(`/api/student/attendance/day/${SUN}`, { method: 'PUT', cookie: c, body: { entries: [{ subjectId: m.id, conducted: 1, attended: 1 }] } })
    assert.equal(put.status, 400); assert.match((await j(put)).message, /Sunday is a holiday/)
    const day = await j(await call(`/api/student/attendance/day/${SUN}`, { cookie: c })); assert.deepEqual([day.holiday, day.editable], [true, false])
    const tt = await call('/api/student/timetable', { method: 'PUT', cookie: c, body: { days: { 7: [m.id] } } })
    assert.equal(tt.status, 400); assert.match((await j(tt)).message, /Sunday is a holiday/)
    assert.equal((await call('/api/student/timetable', { method: 'PUT', cookie: c, body: { days: { 1: [m.id], 7: [] } } })).status, 200)
    assert.equal((await call('/api/student/attendance/day/2026-10-24', { method: 'PUT', cookie: c, body: { entries: [{ subjectId: m.id, conducted: 1, attended: 1 }] } })).status, 200) // a normal Saturday still works
  })
  nowRef.v = at('2026-10-26T05:00:00Z')
})

test('mailer: SMTP with your own mailbox sends, reports refusal and rejection honestly; no settings = log mode', async () => {
  const sent = []
  const tx = nodemailer.createTransport({ jsonTransport: true })
  const mailer = createMailer({ smtp: { user: 'owner@gmail.com', pass: 'app-password' }, transport: { sendMail: async (m) => { sent.push(m); return tx.sendMail(m) } } })
  assert.equal(mailer.mode, 'smtp'); assert.equal(mailer.from, 'AttendEase <owner@gmail.com>')
  assert.deepEqual(await mailer.send({ to: 'a@b.com', subject: 'S', text: 'T' }), { accepted: true, mode: 'smtp' })
  assert.deepEqual([sent[0].from, sent[0].to, sent[0].subject], ['AttendEase <owner@gmail.com>', 'a@b.com', 'S'])
  assert.equal(createMailer({ smtp: { user: 'o@gmail.com', pass: 'x' }, from: 'Custom <c@d.com>', transport: { sendMail: async () => ({ rejected: [] }) } }).from, 'Custom <c@d.com>')
  const refused = createMailer({ smtp: { user: 'o@gmail.com', pass: 'bad' }, transport: { sendMail: async () => { throw Object.assign(new Error('Invalid login'), { responseCode: 535 }) } } })
  const r1 = await refused.send({ to: 'a@b.com', subject: 'S', text: 'T' }); assert.equal(r1.accepted, false); assert.match(r1.error, /App Password/)
  const rejecting = createMailer({ smtp: { user: 'o@gmail.com', pass: 'x' }, transport: { sendMail: async () => ({ rejected: ['a@b.com'] }) } })
  assert.equal((await rejecting.send({ to: 'a@b.com', subject: 'S', text: 'T' })).accepted, false)
  assert.equal(createMailer({ smtp: { user: 'o@gmail.com' } }).mode, 'log')           // user without password is not enough
  assert.equal(createMailer({}).mode, 'log')
  assert.equal(createMailer({ apiKey: 'k', from: 'a@b.com' }).mode, 'resend')           // still supported
  assert.equal(createMailer({ smtp: { user: 'o@gmail.com', pass: 'x' }, apiKey: 'k', from: 'a@b.com' }).mode, 'smtp') // SMTP wins when both are set
})

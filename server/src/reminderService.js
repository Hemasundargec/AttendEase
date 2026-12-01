import jwt from 'jsonwebtoken'
import { dueSlot, indiaClock, needsReminder, buildReminder } from './lib/reminders.js'
import { reminderConfig, retryConfig } from './config/reminders.js'
import { dayStatus } from './lib/dayStatus.js'

export const unsubscribeToken = (secret, userId) => jwt.sign({ sub: userId, purpose: 'unsubscribe' }, secret, { algorithm: 'HS256', expiresIn: '180d' })
export function readUnsubscribeToken(secret, token) {
  try { const p = jwt.verify(token, secret, { algorithms: ['HS256'] }); return p.purpose === 'unsubscribe' ? p.sub : null } catch { return null }
}

// One pass. Safe to call every minute: it does nothing unless a slot is due, and it can never send the same
// student the same slot twice. Returns counts so tests and logs can see exactly what happened.
const backoffMs = (attempt, retry) => retry.baseDelayMinutes * 60_000 * 2 ** (attempt - 1)
const clean = (url) => url.replace(/\/$/, '')

// Sends one message and records the outcome. attempt = how many tries this row has used including this one.
async function deliver({ user, date, slot, st, decision, attempt, logs, mailer, jwtSecret, siteUrl, retry, now, result }) {
  const link = siteUrl ? `${clean(siteUrl)}/api/reminders/unsubscribe?token=${encodeURIComponent(unsubscribeToken(jwtSecret, user.id))}` : ''
  const message = buildReminder({ name: user.name, state: decision.reason, entered: st.entered, subjectCount: st.required, slot, unsubscribeUrl: link, date, openUrl: siteUrl ? `${clean(siteUrl)}/attendance/mark` : '' })
  const sent = await mailer.send({ to: user.email, ...message })
  if (sent.accepted) { result.sent += 1; await logs.setResult(user.id, date, slot, 'sent', '', { attempts: attempt }); return }
  if (sent.mode === 'log') { result.notDelivered += 1; await logs.setResult(user.id, date, slot, 'not_sent_no_provider', '', { attempts: attempt }); return }
  if (sent.kind === 'temporary' && attempt < retry.maxAttempts) {
    result.retrying += 1
    await logs.setResult(user.id, date, slot, 'retry', sent.error, { attempts: attempt, nextAttemptAt: new Date(now.getTime() + backoffMs(attempt, retry)) })
    return
  }
  result.failed += 1
  await logs.setResult(user.id, date, slot, 'failed', sent.kind === 'temporary' ? `gave up after ${attempt} tries: ${sent.error}` : sent.error, { attempts: attempt, retryable: sent.kind !== 'permanent' })
}

export async function runReminderCheck({ users, subjects, attendance, timetable = null, logs, mailer, jwtSecret, siteUrl = '', now = new Date(), config = reminderConfig, retry = retryConfig }) {
  const slot = dueSlot(now, config)
  const result = { slot, considered: 0, sent: 0, failed: 0, retrying: 0, retried: 0, notDelivered: 0, skippedComplete: 0, skippedOther: 0, duplicates: 0 }

  // Retries of earlier failures come first. They run even outside a slot window (a retry is due a few minutes after
  // the original try) but never on Sundays, and a student who has finished in the meantime is not emailed.
  const today = indiaClock(now)
  if (!config.skipWeekdays.includes(today.weekday) && logs.claimDueRetries) {
    for (const row of await logs.claimDueRetries(now)) {
      const user = await users.findById(row.userId)
      if (row.date !== today.date) { await logs.setResult(row.userId, row.date, row.slot, 'failed', 'gave up: the day ended', { attempts: row.attempts }); continue }
      if (!user || !user.remindersEnabled || !user.emailVerified || !user.email) { await logs.setResult(row.userId, row.date, row.slot, 'skipped_complete', 'student turned reminders off or has no verified email', { attempts: row.attempts }); continue }
      const list = await subjects.forStudent(user)
      const st = dayStatus({ subjects: list, table: timetable ? await timetable.get(user.id, user.semester) : null, date: row.date, entries: await attendance.forDate(user.id, user.semester, row.date) })
      const decision = needsReminder({ subjectCount: st.required, enteredCount: st.entered })
      if (!decision.remind) { await logs.setResult(row.userId, row.date, row.slot, 'skipped_complete', 'student finished before the retry', { attempts: row.attempts }); continue }
      result.retried += 1
      await deliver({ user, date: row.date, slot: row.slot, st, decision, attempt: row.attempts, logs, mailer, jwtSecret, siteUrl, retry, now, result })
    }
  }

  if (!slot) return result
  const { date } = today

  for (const user of await users.listReminderRecipients()) {
    result.considered += 1
    const list = await subjects.forStudent(user)
    const entries = await attendance.forDate(user.id, user.semester, date)
    const table = timetable ? await timetable.get(user.id, user.semester) : null
    const st = dayStatus({ subjects: list, table, date, entries })
    const entered = st.entered
    const decision = needsReminder({ subjectCount: st.required, enteredCount: st.entered })
    if (!decision.remind) { if (decision.reason === 'complete') result.skippedComplete += 1; else result.skippedOther += 1; continue }

    if (!(await logs.tryClaim(user.id, date, slot))) { result.duplicates += 1; continue } // already handled
    await deliver({ user, date, slot, st, decision, attempt: 1, logs, mailer, jwtSecret, siteUrl, retry, now, result })
  }
  return result
}

// Checks every minute. unref() so it never keeps the process alive on its own.
export function startReminderScheduler(deps, { intervalMs = 60_000, logger = console } = {}) {
  let running = false
  const tick = async () => {
    if (running) return
    running = true
    try {
      if (deps.settings && (await deps.settings.get('remindersPaused', false))) return // an administrator paused sending
      const r = await runReminderCheck({ ...deps, now: new Date() })
      if (r.sent || r.failed || r.notDelivered || r.retrying) logger.log(`reminders ${r.slot || 'retry'}: sent=${r.sent} retrying=${r.retrying} failed=${r.failed} not_sent_no_provider=${r.notDelivered}`)
    } catch (err) { logger.error('reminder check failed:', err.message) } finally { running = false }
  }
  const timer = setInterval(tick, intervalMs)
  timer.unref?.()
  return { stop: () => clearInterval(timer), tick }
}

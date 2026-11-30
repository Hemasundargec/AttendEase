// One definition of "has this student finished marking a given day?", used by the reminder emails, the
// "still to mark" notice in the app and the Mark page, so they can never disagree.
//
//  * Student has a timetable  -> only the subjects scheduled on that weekday must be marked. A weekday with
//                                 no periods means no classes, so nothing is due.
//  * No timetable at all      -> every one of their subjects must be marked (the original behaviour).
//  * A day counts as marked once each required subject has a saved entry (0 conducted / 0 attended counts).
export const isSundayDate = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() === 0
export const weekdayNumber = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7 // Monday = 1 ... Sunday = 7

export function dayStatus({ subjects, table, date, entries }) {
  const known = new Set(subjects.map((s) => s.id))
  const hasTimetable = Boolean(table) && [1, 2, 3, 4, 5, 6].some((d) => (table[String(d)] || []).some((id) => known.has(id)))
  const scheduled = [...new Set(((table && table[String(weekdayNumber(date))]) || []).filter((id) => known.has(id)))]
  const requiredIds = hasTimetable ? scheduled : subjects.map((s) => s.id)
  const done = new Set(entries.map((e) => e.subjectId))
  const missingIds = requiredIds.filter((id) => !done.has(id))
  const byId = new Map(subjects.map((s) => [s.id, s]))
  return {
    hasSubjects: subjects.length > 0,
    hasTimetable,
    required: requiredIds.length,
    entered: requiredIds.length - missingIds.length,
    missing: missingIds.map((id) => ({ id, name: byId.get(id).name })),
    complete: missingIds.length === 0,
  }
}

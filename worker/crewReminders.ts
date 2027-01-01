import {
  CrewReminder,
  crewReminderAlert,
  reminderDue,
} from '../shared/crewReminders'
import { RaceState } from '../shared/track'
import type { Env } from './api'
import { ALERT_DELAY_MINUTES } from './alerts'
import { Skip, alertCrew } from './crewAlerts'

/**
 * Queues the race reminders due now (PLAN item 19; user, 2026-12-31): to
 * each volunteer on the race's crew, on the phone their reminders go to
 * (their own topic), once. 10 am three days before; 5 pm the evening
 * before, asking only who hasn't answered. Each run of the window looks
 * again, so a volunteer who joins or turns reminders on later that day is
 * reminded too. A query a run in the windows, and one more for each
 * reminder with a race that's on.
 */
export async function queueCrewReminders(env: Env, at: Date): Promise<void> {
  const due = Object.values(CrewReminder).flatMap((kind) => {
    const date = reminderDue(kind, at)
    return date === null ? [] : [{ kind, date }]
  })
  if (due.length === 0) return
  const { results: races } = await env.DB.prepare(
    `SELECT race_date, practice_start FROM race
     WHERE state = ? AND race_date IN (${due.map(() => '?').join(', ')})`,
  )
    .bind(RaceState.ON, ...due.map(({ date }) => date))
    .all<{ race_date: string; practice_start: string }>()
  const startOf = new Map(races.map((r) => [r.race_date, r.practice_start]))
  // One just put on waits as long as an undo of it may take (user,
  // 2027-01-01): staff may have put them on by mistake. Not in a window's
  // last minutes, or they'd miss the reminder.
  const delay = ALERT_DELAY_MINUTES * 60_000
  const settled = new Date(at.getTime() - delay)
  const later = new Date(at.getTime() + delay)
  const statements = due.flatMap(({ kind, date }) => {
    const practiceStart = startOf.get(date)
    if (practiceStart === undefined) return []
    return [
      alertCrew(env, date, crewReminderAlert(kind, { date, practiceStart }), {
        kind,
        sendAfter: at,
        unanswered: kind === CrewReminder.EVENING,
        skip: Skip.ANY,
        since: reminderDue(kind, later) === date ? settled : undefined,
      }),
    ]
  })
  if (statements.length > 0) await env.DB.batch(statements)
}

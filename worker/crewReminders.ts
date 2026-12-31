import { VOLUNTEER_TOPIC } from '../shared/crew'
import {
  CrewReminder,
  crewReminderAlert,
  reminderDue,
} from '../shared/crewReminders'
import { RaceState } from '../shared/track'
import type { Env } from './api'
import { VolunteerState } from './crew'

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
  const statements = due.flatMap(({ kind, date }) => {
    const practiceStart = startOf.get(date)
    if (practiceStart === undefined) return []
    const alert = crewReminderAlert(kind, { date, practiceStart })
    // One alert per volunteer: its tag is theirs, so sending one never
    // marks another's done (runAlerts retires older alerts by tag).
    return [
      env.DB.prepare(
        `INSERT INTO push_alert (tag, topic, was, message, send_after)
         SELECT ?1 || c.volunteer_id, ?2 || c.volunteer_id, '', ?3, ?4
         FROM crew c JOIN volunteer v ON v.id = c.volunteer_id AND v.state != ?5
         WHERE c.race_date = ?6
           ${kind === CrewReminder.EVENING ? 'AND c.answer IS NULL' : ''}
           AND EXISTS (SELECT 1 FROM push_topic t
             WHERE t.topic = ?2 || c.volunteer_id)
           AND NOT EXISTS (SELECT 1 FROM push_alert a
             WHERE a.tag = ?1 || c.volunteer_id)`,
      ).bind(
        `crew-${kind}-${date}-`,
        VOLUNTEER_TOPIC,
        JSON.stringify(alert),
        at.toISOString(),
        VolunteerState.DENIED,
        date,
      ),
    ]
  })
  if (statements.length > 0) await env.DB.batch(statements)
}

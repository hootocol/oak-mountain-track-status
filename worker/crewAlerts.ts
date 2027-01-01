import { AlertTag, type Alert } from '../shared/alerts'
import { VOLUNTEER_TOPIC } from '../shared/crew'
import type { CrewReminder } from '../shared/crewReminders'
import type { Env } from './api'
import { UNSENT } from './alerts'
import { VolunteerState } from './crew'

/** Which volunteers `alertCrew` leaves out: those it would tell again. */
export const Skip = {
  /** Already sent it or queued it (the reminders, looked for each run). */
  ANY: 'any',
  /** With it still waiting to go (a change, which updates those). */
  WAITING: 'waiting',
} as const
export type Skip = (typeof Skip)[keyof typeof Skip]

/** What a crew alert is for: a reminder, or a change to the race. */
export const CHANGE_KIND = 'change'
/** A volunteer put on the crew, or taken off it, by staff: theirs alone. */
export const PLACED_KIND = 'placed'
export type CrewAlertKind =
  CrewReminder | typeof CHANGE_KIND | typeof PLACED_KIND

/**
 * A crew alert's own tag for one volunteer: the race's crew tag, what it's
 * for (a reminder's kind, or a change), and their number, so sending one
 * never marks another volunteer's done (runAlerts retires older alerts by
 * tag). Without a number, what every volunteer's starts with.
 */
export const crewAlertTag = (
  raceDate: string,
  kind: CrewAlertKind,
  volunteerId: number | '' = '',
) => `${AlertTag.crew(raceDate)}-${kind}-${volunteerId}`

/**
 * Queues `alert` for each volunteer on the crew of the race on `raceDate`
 * whose reminders are on, on the phone they go to (their own topic); a
 * denied volunteer is never crew. `unanswered` keeps it to those who
 * haven't answered "Still coming?"; `skip` leaves out those with it
 * already (Skip). One statement, for a batch.
 */
export function alertCrew(
  env: Env,
  raceDate: string,
  alert: Alert,
  {
    kind,
    sendAfter,
    was = '',
    unanswered = false,
    skip,
  }: {
    kind: CrewAlertKind
    sendAfter: Date
    was?: string
    unanswered?: boolean
    skip?: Skip
  },
): D1PreparedStatement {
  // Theirs: unqualified columns in it are push_alert's.
  const theirs = {
    [Skip.ANY]: 'tag = ?1 || c.volunteer_id',
    [Skip.WAITING]: `tag = ?1 || c.volunteer_id AND ${UNSENT}`,
  }
  return env.DB.prepare(
    `INSERT INTO push_alert (tag, topic, was, message, send_after)
     SELECT ?1 || c.volunteer_id, ?2 || c.volunteer_id, ?3, ?4, ?5
     FROM crew c JOIN volunteer v ON v.id = c.volunteer_id AND v.state != ?6
     WHERE c.race_date = ?7 ${unanswered ? 'AND c.answer IS NULL' : ''}
       AND EXISTS (SELECT 1 FROM push_topic t
         WHERE t.topic = ?2 || c.volunteer_id)
       ${skip ? `AND NOT EXISTS (SELECT 1 FROM push_alert WHERE ${theirs[skip]})` : ''}`,
  ).bind(
    crewAlertTag(raceDate, kind),
    VOLUNTEER_TOPIC,
    was,
    JSON.stringify(alert),
    sendAfter.toISOString(),
    VolunteerState.DENIED,
    raceDate,
  )
}

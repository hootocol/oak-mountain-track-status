import { dropOutAlert } from '../shared/adminAlerts'
import { AlertTag, leadTopic } from '../shared/alerts'
import { DROP_OUT_DAYS } from '../shared/crew'
import { CrewAnswer } from '../shared/crewReminders'
import { RaceState } from '../shared/track'
import { addDays, trackDate } from '../shared/trackTime'
import { adminMessage, alertStatements } from './alerts'
import type { Env } from './api'
import { VolunteerState } from './crew'
import { canLead, operatorsOf } from './raceLeads'

/** Whether a volunteer is coming to a race, as text, for the alert's undo. */
const ComingSaid = { COMING: 'coming', OUT: 'out' } as const

/** A race on in the last week before it, with a lead, as `dropOuts` sees it. */
export interface NearRace {
  date: string
  /** The volunteer signed up for it. */
  onCrew: boolean
  /** Signed up, and hasn't said they can't make it. */
  coming: boolean
}

/**
 * Someone dropping out of a race in its last week tells its race lead
 * (user, 2026-12-31), on the lead's own topic, after the wait an undo
 * needs: coming again in time sends nothing. Read before the change:
 * `comingAfter` says whether the volunteer is coming to each such race
 * once it's made. A volunteer already not coming isn't news again, nor
 * is a race whose lead can't lead races any more: it has none.
 *
 * A phone two staff share keeps the drop-outs the first turned on when the
 * second turns alerts off (the bell changes only the kinds it offers whoever
 * is signed in); staff may see volunteers' names, and taking the first off
 * People or changing their email still stops them.
 */
export async function dropOuts(
  env: Env,
  request: Request,
  volunteerId: number,
  now: Date,
  comingAfter: (race: NearRace) => boolean,
): Promise<D1PreparedStatement[]> {
  const today = trackDate(now)
  const counted = `answer IS NOT '${CrewAnswer.NO}'`
  const { results } = await env.DB.prepare(
    `SELECT r.race_date, l.person_id,
       c.volunteer_id IS NOT NULL AS on_crew,
       c.volunteer_id IS NOT NULL AND c.${counted} AS coming,
       (SELECT COUNT(*) FROM crew k
          JOIN volunteer w ON w.id = k.volunteer_id AND w.state != ?1
        WHERE k.race_date = r.race_date AND k.${counted}) AS crew,
       (SELECT first_name || ' ' || last_name FROM volunteer WHERE id = ?2)
         AS name
     FROM race r JOIN race_lead l ON l.race_date = r.race_date
     JOIN person p ON p.id = l.person_id AND ${canLead('?6')}
     LEFT JOIN crew c ON c.race_date = r.race_date AND c.volunteer_id = ?2
     WHERE r.state = ?3 AND r.race_date BETWEEN ?4 AND ?5`,
  )
    .bind(
      VolunteerState.DENIED,
      volunteerId,
      RaceState.ON,
      today,
      addDays(today, DROP_OUT_DAYS),
      operatorsOf(env, request),
    )
    .all<{
      race_date: string
      person_id: number
      on_crew: number
      coming: number
      crew: number
      name: string
    }>()
  return results.flatMap((race) => {
    const coming = race.coming === 1
    const comesAfter = comingAfter({
      date: race.race_date,
      onCrew: race.on_crew === 1,
      coming,
    })
    const tag = AlertTag.dropOut(race.race_date, volunteerId)
    const said = (yes: boolean) => (yes ? ComingSaid.COMING : ComingSaid.OUT)
    const left = race.crew - (coming ? 1 : 0)
    return alertStatements(
      env,
      {
        topic: leadTopic(race.person_id),
        tag,
        was: said(coming),
        is: said(comesAfter),
        alert: adminMessage(tag, dropOutAlert(race.name, race.race_date, left)),
      },
      now,
      // Coming isn't news: it only undoes a drop-out still waiting.
      { onlyWaiting: comesAfter },
    )
  })
}

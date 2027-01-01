import { adminRoute } from '../shared/apiPaths'
import {
  CREWS_PATH,
  CrewJobProblem,
  crewLevel,
  isJob,
  volunteerTopic,
  type CrewMember,
  type Crews,
  type Job,
  type LeadCrew,
} from '../shared/crew'
import { crewPlacedAlert } from '../shared/crewAlerts'
import { CrewAnswer, isAnswerDue } from '../shared/crewReminders'
import { Method } from '../shared/http'
import { raceName } from '../shared/races'
import { RaceState } from '../shared/track'
import { trackDate } from '../shared/trackTime'
import type { Env } from './api'
import type { Staff } from './auth'
import { HAS_REMINDERS, VolunteerState } from './crew'
import { alertStatements } from './alerts'
import { PLACED_KIND, crewAlertTag, dropCrewAlerts } from './crewAlerts'
import { staffName } from './people'
import { canLead, operatorsOf } from './raceLeads'
import { Problem, allow, body, reply } from './routes/http'

/**
 * Every race's crew for staff (PLAN item 19): full names, numbers, likes
 * and jobs. Race leads see and fill every race, as admins and the operator
 * do (user, 2026-12-31: "Race leads should see all races"; "See, call and
 * give jobs"; PLAN D59). A denied volunteer isn't crew, and a race that
 * isn't on has none.
 */

const CREWS_ROUTE = adminRoute(CREWS_PATH)
const JOB_ROUTE = new RegExp(`^${CREWS_ROUTE}/(\\d{4}-\\d{2}-\\d{2})/(\\d+)$`)

/** Whether this admin address is the crews': a race lead reaches it. */
export const isCrewsRoute = (route: string) =>
  route === CREWS_ROUTE || JOB_ROUTE.test(route)

/** The crews' answers, or null for any other admin route. */
export async function crewsAdmin(
  request: Request,
  env: Env,
  staff: Staff,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (!isCrewsRoute(route)) return null
  const today = trackDate(now)
  const job = JOB_ROUTE.exec(route)
  if (job === null) {
    allow(request, Method.GET)
  } else if (request.method !== Method.POST) {
    allow(request, Method.PUT, Method.DELETE)
    const [, date, id] = job
    await placeOnCrew(
      env,
      staff,
      now,
      date,
      Number(id),
      request.method === Method.PUT,
    )
  } else {
    const [, date, id] = job
    const sent = (await body(request)).job
    if (sent !== null && !isJob(sent)) {
      throw new Problem(400, CrewJobProblem.NO_JOB)
    }
    const on = await env.DB.prepare(
      `SELECT 1 FROM crew c
       JOIN race r ON r.race_date = c.race_date AND r.state = ?3
       JOIN volunteer v ON v.id = c.volunteer_id AND v.state != ?4
       WHERE c.race_date = ?1 AND c.volunteer_id = ?2 AND c.race_date >= ?5`,
    )
      .bind(date, Number(id), RaceState.ON, VolunteerState.DENIED, today)
      .first()
    if (on === null) throw new Problem(404, CrewJobProblem.NO_CREW)
    await env.DB.prepare(
      'UPDATE crew SET job = ? WHERE race_date = ? AND volunteer_id = ?',
    )
      .bind(sent, date, Number(id))
      .run()
  }
  return reply(await crews(env, request, staff, now))
}

/** Whether a volunteer is on a crew, as text, for the alert's undo. */
const OnCrew = { ON: 'on', OFF: 'off' } as const

/**
 * Puts a volunteer on the crew of the race on `date` (`on`), one that's on
 * from today, or takes them off it, and tells them (user, 2027-01-01:
 * "Alert their phone"), after the wait an undo needs: put back as they were
 * in time, they're told nothing. Race leads may, on any race, as admins
 * (user, 2027-01-01: "make changes to volunteers on all races"). They then
 * get its reminders and "Still coming?", as a volunteer who picked it does.
 */
async function placeOnCrew(
  env: Env,
  staff: Staff,
  now: Date,
  date: string,
  volunteerId: number,
  on: boolean,
) {
  const today = trackDate(now)
  let changed: boolean
  if (on) {
    const { meta } = await env.DB.prepare(
      `INSERT INTO crew (race_date, volunteer_id, created_at)
       SELECT r.race_date, v.id, ?5 FROM race r
       JOIN volunteer v ON v.id = ?2 AND v.state != ?4
       WHERE r.race_date = ?1 AND r.state = ?3 AND r.race_date >= ?6
       ON CONFLICT DO NOTHING`,
    )
      .bind(
        date,
        volunteerId,
        RaceState.ON,
        VolunteerState.DENIED,
        now.toISOString(),
        today,
      )
      .run()
    changed = meta.changes > 0
    if (!changed) {
      const already = await env.DB.prepare(
        `SELECT 1 FROM crew c JOIN race r ON r.race_date = c.race_date
         JOIN volunteer v ON v.id = c.volunteer_id AND v.state != ?3
         WHERE c.race_date = ?1 AND c.volunteer_id = ?2 AND r.state = ?4
           AND c.race_date >= ?5`,
      )
        .bind(date, volunteerId, VolunteerState.DENIED, RaceState.ON, today)
        .first()
      if (already === null) throw new Problem(404, CrewJobProblem.NO_RACE)
    }
  } else {
    const { meta } = await env.DB.prepare(
      'DELETE FROM crew WHERE race_date = ? AND volunteer_id = ? AND race_date >= ?',
    )
      .bind(date, volunteerId, today)
      .run()
    changed = meta.changes > 0
    if (!changed) throw new Problem(404, CrewJobProblem.NO_CREW)
  }
  if (!changed) return
  const [was, is] = on ? [OnCrew.OFF, OnCrew.ON] : [OnCrew.ON, OnCrew.OFF]
  const alerts = alertStatements(
    env,
    {
      topic: volunteerTopic(volunteerId),
      tag: crewAlertTag(date, PLACED_KIND, volunteerId),
      was,
      is,
      alert: crewPlacedAlert(date, await staffName(env, staff.email), on),
    },
    now,
  )
  const statements = [
    // Off the crew, its reminders waiting for them are moot.
    ...(on ? [] : [dropCrewAlerts(env, [date], volunteerId)]),
    ...alerts,
  ]
  // D1 refuses a batch with nothing in it, as when alerts aren't set up.
  if (statements.length > 0) await env.DB.batch(statements)
}

async function crews(
  env: Env,
  request: Request,
  staff: Staff,
  now: Date,
): Promise<Crews> {
  const today = trackDate(now)
  const email = staff.email.toLowerCase()
  const params = [operatorsOf(env, request), today, RaceState.ON]
  const [races, crew] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT r.race_date, r.name, r.makeup_for, r.practice_start,
         p.name AS lead, p.email AS lead_email
       FROM race r
       LEFT JOIN race_lead l ON l.race_date = r.race_date
       LEFT JOIN person p ON p.id = l.person_id AND ${canLead('?1')}
       WHERE r.race_date >= ?2 AND r.state = ?3
       ORDER BY r.race_date`,
    ).bind(...params),
    env.DB.prepare(
      `SELECT c.race_date, c.job, c.answer, v.id, v.first_name, v.last_name,
         v.phone, v.likes, v.state, ${HAS_REMINDERS} AS reminders
       FROM crew c JOIN volunteer v ON v.id = c.volunteer_id
       JOIN race r ON r.race_date = c.race_date
       WHERE c.race_date >= ?2 AND r.state = ?3 AND v.state != ?4
       ORDER BY c.race_date, c.created_at, v.id`,
    ).bind(...params, VolunteerState.DENIED),
  ])
  const byRace = new Map<string, CrewMember[]>()
  for (const row of crew.results) {
    const date = row.race_date as string
    const members = byRace.get(date) ?? []
    members.push({
      id: row.id as number,
      firstName: row.first_name as string,
      lastName: row.last_name as string,
      phone: row.phone as string,
      likes: JSON.parse(row.likes as string) as Job[],
      job: (row.job as Job | null) ?? null,
      isNew: row.state === VolunteerState.NEW,
      reminders: row.reminders === 1,
      answer: (row.answer as CrewAnswer | null) ?? null,
    })
    byRace.set(date, members)
  }
  return {
    races: races.results.map((row): LeadCrew => {
      const date = row.race_date as string
      const members = byRace.get(date) ?? []
      return {
        date,
        name: raceName({
          name: (row.name as string | null) ?? null,
          makeupFor: (row.makeup_for as string | null) ?? null,
        }),
        registration: row.practice_start as string,
        lead: (row.lead as string | null) ?? null,
        yours: row.lead_email === email,
        asked: isAnswerDue(date, now),
        crew: members,
        // One who can't make it leaves their job open (user, 2026-12-31).
        ...crewLevel(
          members
            .filter((member) => member.answer !== CrewAnswer.NO)
            .map((member) => member.job),
        ),
      }
    }),
  }
}

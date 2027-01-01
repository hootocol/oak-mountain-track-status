import { adminRoute } from '../shared/apiPaths'
import {
  CREWS_PATH,
  CrewJobProblem,
  crewLevel,
  isJob,
  type CrewMember,
  type Crews,
  type Job,
  type LeadCrew,
} from '../shared/crew'
import { CrewAnswer, isAnswerDue } from '../shared/crewReminders'
import { Method } from '../shared/http'
import { raceName } from '../shared/races'
import { RaceState } from '../shared/track'
import { trackDate } from '../shared/trackTime'
import type { Env } from './api'
import type { Staff } from './auth'
import { HAS_REMINDERS, VolunteerState } from './crew'
import { canLead, operatorsOf } from './raceLeads'
import { Problem, allow, body, reply } from './routes/http'

/**
 * Every race's crew for staff (PLAN item 19): full names, numbers, likes
 * and jobs. Race leads see and fill every race, as admins and the operator
 * do (user, 2027-01-01: "Race leads should see all races"; "See, call and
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
  } else {
    allow(request, Method.POST)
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

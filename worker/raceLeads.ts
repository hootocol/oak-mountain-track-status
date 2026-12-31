import { adminRoute } from '../shared/apiPaths'
import {
  RACE_LEADS_PATH,
  RaceLeadProblem,
  type LeadChoice,
  type LeadRace,
  type RaceLeads,
} from '../shared/crew'
import { Method } from '../shared/http'
import { StaffRole } from '../shared/people'
import { RaceState } from '../shared/track'
import { trackDate } from '../shared/trackTime'
import type { Env } from './api'
import { admins, isLocal, type Staff } from './auth'
import { Problem, allow, body, reply } from './routes/http'

/**
 * Race leads for every race (PLAN item 19): anyone who signs in to the
 * admin sets the lead of any race on from today, even one that has a lead,
 * and the one taken off isn't told (user, 2026-12-30). One lead a race.
 */

const LEADS_ROUTE = adminRoute(RACE_LEADS_PATH)
const LEAD_ROUTE = new RegExp(`^${LEADS_ROUTE}/(\\d{4}-\\d{2}-\\d{2})$`)

/** Whether this admin address is the race leads': a race lead reaches it. */
export const isRaceLeadsRoute = (route: string) =>
  route === LEADS_ROUTE || LEAD_ROUTE.test(route)

/**
 * SQL for whether person `p` can lead a race: race leads and admins on the
 * People list, and the operator once they've a name; not a name kept for an
 * old operator. `operators` is the bound parameter holding `operatorsOf`.
 * A race whose lead can't lead races any more shows as having none.
 */
export const canLead = (operators: string) =>
  `(p.role IN ('${StaffRole.LEAD}', '${StaffRole.ADMIN}')
    OR (p.role IS NULL AND p.email IN (SELECT value FROM json_each(${operators}))))`

/**
 * The operator's emails, as JSON for `canLead`: ADMIN_EMAILS, and on a
 * localhost dev server the email it signs in as (as `signedIn` does), so a
 * DEV_ADMIN_EMAIL set by mistake never counts on the live site.
 */
export function operatorsOf(env: Env, request: Request): string {
  const operators = admins(env)
  if (env.DEV_ADMIN_EMAIL && isLocal(request)) {
    operators.add(env.DEV_ADMIN_EMAIL.toLowerCase())
  }
  return JSON.stringify([...operators])
}

const CAN_LEAD = canLead('?1')

/** The race leads' answers, or null for any other admin route. */
export async function raceLeadsAdmin(
  request: Request,
  env: Env,
  staff: Staff,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (!isRaceLeadsRoute(route)) return null
  const owners = operatorsOf(env, request)
  const today = trackDate(now)
  const date = LEAD_ROUTE.exec(route)?.[1]
  if (date === undefined) {
    allow(request, Method.GET)
  } else {
    allow(request, Method.POST)
    const { leadId } = await body(request)
    const [race, lead] = await env.DB.batch([
      env.DB.prepare(
        'SELECT 1 FROM race WHERE race_date = ? AND state = ? AND race_date >= ?',
      ).bind(date, RaceState.ON, today),
      env.DB.prepare(
        `SELECT 1 FROM person p WHERE p.id = ?2 AND ${CAN_LEAD}`,
      ).bind(owners, Number.isInteger(leadId) ? leadId : null),
    ])
    if (race.results.length === 0) {
      throw new Problem(404, RaceLeadProblem.NO_RACE)
    }
    if (leadId === null) {
      await env.DB.prepare('DELETE FROM race_lead WHERE race_date = ?')
        .bind(date)
        .run()
    } else {
      if (lead.results.length === 0) {
        throw new Problem(400, RaceLeadProblem.NO_LEAD)
      }
      await env.DB.prepare(
        `INSERT INTO race_lead (race_date, person_id, set_at) VALUES (?, ?, ?)
         ON CONFLICT (race_date) DO UPDATE SET
           person_id = excluded.person_id, set_at = excluded.set_at`,
      )
        .bind(date, leadId, now.toISOString())
        .run()
    }
  }
  return reply(await raceLeads(env, staff, today, owners))
}

async function raceLeads(
  env: Env,
  staff: Staff,
  today: string,
  owners: string,
): Promise<RaceLeads> {
  const [leads, races] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT p.id, p.name, p.email FROM person p WHERE ${CAN_LEAD}
       ORDER BY p.name COLLATE NOCASE, p.id`,
    ).bind(owners),
    env.DB.prepare(
      `SELECT r.race_date, r.name, p.id AS person_id FROM race r
       LEFT JOIN race_lead l ON l.race_date = r.race_date
       LEFT JOIN person p ON p.id = l.person_id AND ${CAN_LEAD}
       WHERE r.race_date >= ?2 AND r.state = ?3
       ORDER BY r.race_date`,
    ).bind(owners, today, RaceState.ON),
  ])
  const email = staff.email.toLowerCase()
  return {
    you:
      (leads.results.find((row) => row.email === email)?.id as
        number | undefined) ?? null,
    leads: leads.results.map((row): LeadChoice => ({
      id: row.id as number,
      name: row.name as string,
    })),
    races: races.results.map((row): LeadRace => ({
      date: row.race_date as string,
      name: (row.name as string | null) ?? null,
      leadId: (row.person_id as number | null) ?? null,
    })),
  }
}

import { noLeadAlert } from '../shared/adminAlerts'
import { AdminAlertTopic, AlertTag } from '../shared/alerts'
import { adminRoute } from '../shared/apiPaths'
import {
  NO_LEAD_ALERT,
  RACE_LEADS_PATH,
  RaceLeadProblem,
  type LeadChoice,
  type LeadRace,
  type RaceLeads,
} from '../shared/crew'
import { Method } from '../shared/http'
import { StaffRole } from '../shared/people'
import { RaceState } from '../shared/track'
import { daysBetween, trackDate, windowDue } from '../shared/trackTime'
import { UNSENT, adminMessage, alertStatements, siteKey } from './alerts'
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
 * DEV_ADMIN_EMAIL set by mistake never counts on the live site. With no
 * `request`, as for a scheduled job, ADMIN_EMAILS alone.
 */
export function operatorsOf(env: Env, request?: Request): string {
  const operators = admins(env)
  if (request && env.DEV_ADMIN_EMAIL && isLocal(request)) {
    operators.add(env.DEV_ADMIN_EMAIL.toLowerCase())
  }
  return JSON.stringify([...operators])
}

const CAN_LEAD = canLead('?1')

/** Whether a race has a lead, as text, for the no-lead alert's undo. */
const LeadSaid = { LED: 'led', NONE: 'none' } as const

/** SQL for whether the race on `date` has a lead who can still lead races. */
const hasLead = (date: string) =>
  `EXISTS (SELECT 1 FROM race_lead l JOIN person p ON p.id = l.person_id
     WHERE l.race_date = ${date} AND ${CAN_LEAD})`

/** The alert about the race on `date`, `daysOff` days away, having no lead. */
const noLeadMessage = (date: string, daysOff: number) =>
  adminMessage(AlertTag.noLead(date), noLeadAlert(date, daysOff))

/**
 * A race this close losing its lead tells admins at once (user,
 * 2026-12-31), after the wait an undo needs. Given a lead, there's nothing
 * to say, and a no-lead alert still waiting doesn't go. Whether it `had` a
 * lead, and whether it `has` one now.
 */
function leadChange(
  env: Env,
  date: string,
  { had, has }: { had: boolean; has: boolean },
  now: Date,
): D1PreparedStatement[] {
  const tag = AlertTag.noLead(date)
  if (has) {
    return [
      env.DB.prepare(`DELETE FROM push_alert WHERE tag = ? AND ${UNSENT}`).bind(
        tag,
      ),
    ]
  }
  const daysOff = daysBetween(trackDate(now), date)
  if (!had || daysOff > NO_LEAD_ALERT.daysBefore) return []
  return alertStatements(
    env,
    {
      topic: AdminAlertTopic.NO_LEAD,
      tag,
      was: LeadSaid.LED,
      is: LeadSaid.NONE,
      alert: noLeadMessage(date, daysOff),
    },
    now,
  )
}

/**
 * Taking someone off People takes them off the races they lead: those in
 * the next 4 days tell admins at once, as a lead set to none does.
 */
export async function leadsLost(
  env: Env,
  personId: number,
  now: Date,
): Promise<D1PreparedStatement[]> {
  // Those further off are left to leadChange, which knows how near is near.
  const { results } = await env.DB.prepare(
    `SELECT r.race_date FROM race_lead l JOIN race r ON r.race_date = l.race_date
     WHERE l.person_id = ? AND r.state = ? AND r.race_date >= ?`,
  )
    .bind(personId, RaceState.ON, trackDate(now))
    .all<{ race_date: string }>()
  return results.flatMap(({ race_date }) =>
    leadChange(env, race_date, { had: true, has: false }, now),
  )
}

/**
 * At 10 am 4 days before a race on with no lead, admins hear it, once
 * (NO_LEAD_ALERT; user, 2026-12-31). One query a run in the window.
 */
export async function queueNoLeadAlert(env: Env, at: Date): Promise<void> {
  const date = windowDue(NO_LEAD_ALERT, at)
  if (date === null || siteKey(env) === null) return
  await env.DB.prepare(
    `INSERT INTO push_alert (tag, topic, was, message, send_after)
     SELECT ?2, ?3, '', ?4, ?5 FROM race
     WHERE race_date = ?6 AND state = ?7 AND NOT ${hasLead('?6')}
       AND NOT EXISTS (SELECT 1 FROM push_alert WHERE tag = ?2)`,
  )
    .bind(
      operatorsOf(env),
      AlertTag.noLead(date),
      AdminAlertTopic.NO_LEAD,
      JSON.stringify(noLeadMessage(date, NO_LEAD_ALERT.daysBefore)),
      at.toISOString(),
      date,
      RaceState.ON,
    )
    .run()
}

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
    const [race, lead] = await env.DB.batch<{ led: number }>([
      env.DB.prepare(
        `SELECT ${hasLead('?2')} AS led FROM race
         WHERE race_date = ?2 AND state = ?3 AND race_date >= ?4`,
      ).bind(owners, date, RaceState.ON, today),
      env.DB.prepare(
        `SELECT 1 FROM person p WHERE p.id = ?2 AND ${CAN_LEAD}`,
      ).bind(owners, Number.isInteger(leadId) ? leadId : null),
    ])
    const [had] = race.results
    if (had === undefined) {
      throw new Problem(404, RaceLeadProblem.NO_RACE)
    }
    if (leadId !== null && lead.results.length === 0) {
      throw new Problem(400, RaceLeadProblem.NO_LEAD)
    }
    const statements = [
      leadId === null
        ? env.DB.prepare('DELETE FROM race_lead WHERE race_date = ?').bind(date)
        : env.DB.prepare(
            `INSERT INTO race_lead (race_date, person_id, set_at) VALUES (?, ?, ?)
             ON CONFLICT (race_date) DO UPDATE SET
               person_id = excluded.person_id, set_at = excluded.set_at`,
          ).bind(date, leadId, now.toISOString()),
    ]
    statements.push(
      ...leadChange(
        env,
        date,
        { had: had.led === 1, has: leadId !== null },
        now,
      ),
    )
    await env.DB.batch(statements)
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

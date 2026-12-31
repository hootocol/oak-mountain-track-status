import { adminRoute } from '../shared/apiPaths'
import { Method } from '../shared/http'
import {
  MY_NAME_PATH,
  PEOPLE_PATH,
  PeopleProblem,
  StaffRole,
  canManagePeople,
  readName,
  readPerson,
  type ListChanger,
  type Person,
  type PersonRole,
} from '../shared/people'
import { RaceState } from '../shared/track'
import { trackDate } from '../shared/trackTime'
import { leadsLost } from './raceLeads'
import { dropAdminAlerts } from './trackDays'
import type { Env } from './api'
import { admins, type LookUpPerson, type Staff } from './auth'
import { Problem, allow, body, reply } from './routes/http'

/**
 * The People list (PLAN item 20): who signs in to the admin besides the
 * operators (everyone on ADMIN_EMAILS), as an admin or a race lead. Only
 * an operator changes it, and a change counts on the person's next
 * request, whatever Cloudflare's sign-in rule still says.
 */

const PEOPLE_ROUTE = adminRoute(PEOPLE_PATH)
const MY_NAME_ROUTE = adminRoute(MY_NAME_PATH)
const PERSON_ROUTE = new RegExp(`^${PEOPLE_ROUTE}/(\\d+)$`)

/** A person's role, by their lower-case email, for signing in: none for the operator's name. */
export const personRole =
  (env: Env): LookUpPerson =>
  async (email) =>
    (
      await env.DB.prepare('SELECT role FROM person WHERE email = ?')
        .bind(email)
        .first<{ role: PersonRole }>()
    )?.role ?? null

/** The name volunteers see for someone signed in, if they have one. */
export async function staffName(
  env: Env,
  email: string,
): Promise<string | null> {
  return (
    (
      await env.DB.prepare('SELECT name FROM person WHERE email = ?')
        .bind(email.toLowerCase())
        .first<{ name: string }>()
    )?.name ?? null
  )
}

/** The People list's answers, or null for any other admin route. */
export async function peopleAdmin(
  request: Request,
  env: Env,
  staff: Staff,
  now: Date,
  route: string,
): Promise<Response | null> {
  const id = PERSON_ROUTE.exec(route)?.[1]
  if (route !== PEOPLE_ROUTE && route !== MY_NAME_ROUTE && id === undefined) {
    return null
  }
  if (!canManagePeople(staff.role)) {
    throw new Problem(403, PeopleProblem.OWNER_ONLY)
  }
  const owners = admins(env)
  if (route === MY_NAME_ROUTE) {
    allow(request, Method.POST)
    const name = readName((await body(request)).name)
    if (name === null) throw new Problem(400, PeopleProblem.NAME)
    await env.DB.prepare(
      `INSERT INTO person (email, name, role, created_at) VALUES (?, ?, NULL, ?)
       ON CONFLICT (email) DO UPDATE SET name = excluded.name`,
    )
      .bind(staff.email.toLowerCase(), name, now.toISOString())
      .run()
  } else if (id === undefined) {
    allow(request, Method.GET, Method.POST)
    if (request.method === Method.POST) {
      const person = await sent(env, request, staff, owners)
      await refuseTaken(env, person.email)
      // A name kept for an old operator is theirs to take over. Admin
      // alerts left on a phone from that email's past go: they're its
      // role's to turn on again.
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO person (email, name, role, created_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (email) DO UPDATE SET name = excluded.name,
             role = excluded.role WHERE person.role IS NULL`,
        ).bind(person.email, person.name, person.role, now.toISOString()),
        ...dropAdminAlerts(env, person.email),
      ])
    }
  } else {
    allow(request, Method.POST, Method.DELETE)
    const was = await env.DB.prepare(
      'SELECT email, role FROM person WHERE id = ?',
    )
      .bind(Number(id))
      .first<{ email: string; role: PersonRole | null }>()
    // The operator's own row holds only their name: it's not on the list.
    if (!was || was.role === null || owners.has(was.email)) {
      throw new Problem(404, PeopleProblem.NO_PERSON)
    }
    if (request.method === Method.DELETE) {
      await env.DB.batch([
        ...(await leadsLost(env, Number(id), now)),
        ...dropAdminAlerts(env, was.email, { andLeadOf: Number(id) }),
        env.DB.prepare('DELETE FROM person WHERE id = ?').bind(Number(id)),
      ])
    } else {
      const person = await sent(env, request, staff, owners)
      if (person.email !== was.email) {
        await refuseTaken(env, person.email, { evenANameOnly: true })
      }
      // Admin alerts are an admin's, on the phone of the email they used:
      // they stop in the same step as the change. Their races' drop-outs
      // are anyone's who leads, so stop only with a new email.
      const newEmail = person.email !== was.email
      const drop = person.role !== StaffRole.ADMIN || newEmail
      await env.DB.batch([
        env.DB.prepare(
          'UPDATE person SET name = ?, email = ?, role = ? WHERE id = ?',
        ).bind(person.name, person.email, person.role, Number(id)),
        ...(drop
          ? dropAdminAlerts(env, was.email, {
              andLeadOf: newEmail ? Number(id) : undefined,
            })
          : []),
        // And what a new email turned on in its past, as adding it does.
        ...(newEmail ? dropAdminAlerts(env, person.email) : []),
      ])
    }
  }
  return reply(await peopleList(env, staff, now, owners))
}

/**
 * Turns away an email someone on the list already has, or, `evenANameOnly`,
 * any kept at all: an old operator's name is taken over only by adding them.
 */
async function refuseTaken(
  env: Env,
  email: string,
  { evenANameOnly = false } = {},
) {
  const taken = await env.DB.prepare(
    `SELECT 1 FROM person WHERE email = ?${evenANameOnly ? '' : ' AND role IS NOT NULL'}`,
  )
    .bind(email)
    .first()
  if (taken) throw new Problem(409, PeopleProblem.TAKEN)
}

/**
 * A person sent to add or change, turned away when it can't be one: an
 * email on ADMIN_EMAILS is always an admin already, yours or another's.
 */
async function sent(
  env: Env,
  request: Request,
  staff: Staff,
  owners: Set<string>,
) {
  const read = readPerson(await body(request))
  if ('problem' in read) throw new Problem(400, read.problem)
  const { email } = read.person
  if (owners.has(email)) {
    throw new Problem(
      400,
      email === staff.email.toLowerCase()
        ? PeopleProblem.OWNER
        : PeopleProblem.canAlready((await staffName(env, email)) ?? email),
    )
  }
  return read.person
}

/**
 * You; the others who can change the list (on ADMIN_EMAILS too), by name
 * or email; then everyone on the list by name.
 */
async function peopleList(
  env: Env,
  staff: Staff,
  now: Date,
  owners: Set<string>,
): Promise<{
  you: { email: string; name: string | null }
  others: ListChanger[]
  people: Person[]
}> {
  const you = staff.email.toLowerCase()
  const otherEmails = [...owners].filter((email) => email !== you)
  const named = new Map(
    otherEmails.length === 0
      ? []
      : (
          await env.DB.prepare(
            `SELECT email, name FROM person WHERE email IN (${otherEmails.map(() => '?').join(', ')})`,
          )
            .bind(...otherEmails)
            .all<{ email: string; name: string }>()
        ).results.map((row) => [row.email, row.name]),
  )
  const others = otherEmails
    .map((email) => ({ email, name: named.get(email) ?? null }))
    .sort((a, b) =>
      (a.name ?? a.email).localeCompare(b.name ?? b.email, 'en', {
        sensitivity: 'base',
      }),
    )
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.name, p.email, p.role,
       (SELECT COUNT(*) FROM race_lead l
        JOIN race r ON r.race_date = l.race_date AND r.state = '${RaceState.ON}'
        WHERE l.person_id = p.id AND l.race_date >= ?) AS races
     FROM person p WHERE p.role IS NOT NULL
     ORDER BY p.name COLLATE NOCASE, p.id`,
  )
    .bind(trackDate(now))
    .all<Person>()
  return {
    you: { email: staff.email, name: await staffName(env, staff.email) },
    others,
    people: results.filter((p) => !owners.has(p.email)),
  }
}

import {
  ALERT_TOPICS,
  AlertTag,
  AlertTopic,
  PushPath,
  PushProblem,
  practiceAlert,
  practiceTakenBackAlert,
  pushAddress,
  raceChangeAlert,
  subscriptionProblem,
  trackAlert,
} from '../shared/alerts'
import { CALENDAR_PATH, raceCalendar } from '../shared/calendarFeed'
import { closureLog } from '../shared/closures'
import { practiceTimesProblem } from '../shared/practice'
import {
  postponedToProblem,
  raceDetailsProblem,
  raceTimesProblem,
} from '../shared/races'
import type { Clinic, Practice, Race, StatusChange } from '../shared/track'
import {
  RaceState,
  TrackStatus,
  isRaceState,
  isTrackStatus,
} from '../shared/track'
import { addDays, isTrackDate, trackDate } from '../shared/trackTime'
import {
  VISIT_PATH,
  isBot,
  type VisitCount,
  type VisitCounts,
} from '../shared/visits'
import { alertStatements, siteKey } from './alerts'
import { adminEmail, type AuthEnv, type KeysFor } from './auth'
import { isBrowserKey, publicKeyOf } from './webPush'

export interface Env extends AuthEnv {
  DB: D1Database
  /** The site's key for alerts (VAPID), a JWK, set as a secret (D28). */
  VAPID_KEY?: string
}

export interface Deps {
  now?: () => Date
  keysFor?: KeysFor
}

export const ApiProblem = {
  SIGN_IN: 'Sign in to the admin page first.',
  ORIGIN: 'Changes can only come from this site.',
  JSON: 'Send the change as JSON.',
  STATUS: `The status has to be one of: ${Object.values(TrackStatus).join(', ')}.`,
  DATES: 'Pick at least one date for the races.',
  PAST: 'Races can only go on today or later.',
  NO_RACE: 'There is no race on that date.',
  RACE_STATE: `A race has to be one of: ${Object.values(RaceState).join(', ')}.`,
  TAKEN: 'There is already a race on that date.',
  PRACTICE: 'Say whether practice is on.',
  NOT_FOUND: 'Nothing here.',
  METHOD: 'That method is not allowed here.',
} as const

/** One race's calendar file: `/calendar/2026-12-19.ics`. */
const RACE_CALENDAR = /^\/calendar\/(\d{4}-\d{2}-\d{2})\.ics$/

/** Past races stay on subscribers' calendars for this long. */
const CALENDAR_DAYS_BACK = 365

/** At most this many races in one go: a year of Saturdays, with room over. */
const MAX_DATES = 60

class Problem extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

// No browser keeps an answer: the status must be the latest every time.
const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

export async function handle(
  request: Request,
  env: Env,
  { now = () => new Date(), keysFor }: Deps = {},
): Promise<Response> {
  try {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/admin/api/')) {
      const email = await adminEmail(request, env, keysFor)
      if (email === null) throw new Problem(403, ApiProblem.SIGN_IN)
      return await admin(request, env, email, now(), pathname.slice(10))
    }
    const raceFile = RACE_CALENDAR.exec(pathname)
    if (pathname === CALENDAR_PATH || raceFile) {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        throw new Problem(405, ApiProblem.METHOD)
      }
      return await calendar(request, env, now(), raceFile?.[1] ?? null)
    }
    if (Object.values(PushPath).includes(pathname as PushPath)) {
      return await pushRoute(request, env, pathname as PushPath, now())
    }
    if (pathname === VISIT_PATH) {
      if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
      guardOrigin(request)
      await countVisit(request, env, trackDate(now()))
      return new Response(null, { status: 204 })
    }
    if (request.method !== 'GET') {
      if (pathname === '/api/track' || pathname === '/api/closures') {
        throw new Problem(405, ApiProblem.METHOD)
      }
      throw new Problem(404, ApiProblem.NOT_FOUND)
    }
    if (pathname === '/api/track') return reply(await track(env, now()))
    if (pathname === '/api/closures') {
      return reply({ closures: closureLog(await changes(env)) })
    }
    throw new Problem(404, ApiProblem.NOT_FOUND)
  } catch (error) {
    if (error instanceof Problem)
      return reply({ error: error.message }, error.status)
    throw error
  }
}

async function admin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
): Promise<Response> {
  if (request.method !== 'GET') guardChange(request)
  const raceRoute = /^\/races\/([^/]+)$/.exec(route)
  const stateRoute = /^\/races\/([^/]+)\/state$/.exec(route)

  if (route === '/me') {
    if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
    return reply({ email })
  }
  if (route === '/visits') {
    if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
    return reply(await visitCounts(env, trackDate(now)))
  }
  if (route === '/status') {
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const { status } = await body(request)
    if (!isTrackStatus(status)) throw new Problem(400, ApiProblem.STATUS)
    const changedAt = now.toISOString()
    const was = await env.DB.prepare(
      'SELECT status FROM status_change ORDER BY id DESC LIMIT 1',
    ).first<{ status: TrackStatus }>()
    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO status_change (status, changed_at, changed_by) VALUES (?, ?, ?)',
      ).bind(status, changedAt, email),
      ...(await alertStatements(
        env,
        {
          topic: AlertTopic.TRACK,
          tag: AlertTag.track(),
          was: was?.status ?? '',
          is: status,
          alert: trackAlert(status),
        },
        now,
      )),
    ])
    return reply({ status, changedAt })
  }
  if (route === '/practice' && request.method === 'DELETE') {
    // Take back today's announcement, as if nothing was said.
    const today = trackDate(now)
    await env.DB.batch([
      env.DB.prepare('DELETE FROM practice WHERE practice_date = ?').bind(
        today,
      ),
      ...(await alertStatements(
        env,
        {
          topic: AlertTopic.PRACTICE,
          tag: AlertTag.practice(today),
          // One still waiting is dropped; one that went is taken back.
          was: (await alertWent(env, AlertTag.practice(today)))
            ? await practiceSaid(env, today)
            : '',
          is: '',
          alert: practiceTakenBackAlert(today),
        },
        now,
      )),
    ])
    return reply({ practice: null })
  }
  if (route === '/practice') {
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const { isOn, start, end } = await body(request)
    if (typeof isOn !== 'boolean') throw new Problem(400, ApiProblem.PRACTICE)
    const problem = practiceTimesProblem(start, end)
    if (problem) throw new Problem(400, problem)
    const practice: Practice = {
      date: trackDate(now),
      start: start as string,
      end: end as string,
      isOn,
    }
    const said = await practiceSaid(env, practice.date)
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO practice VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (practice_date) DO UPDATE SET
         practice_start = excluded.practice_start,
         practice_end = excluded.practice_end,
         is_on = excluded.is_on,
         announced_at = excluded.announced_at,
         announced_by = excluded.announced_by`,
      ).bind(
        practice.date,
        practice.start,
        practice.end,
        isOn ? 1 : 0,
        now.toISOString(),
        email,
      ),
      ...(await alertStatements(
        env,
        {
          topic: AlertTopic.PRACTICE,
          tag: AlertTag.practice(practice.date),
          was: said,
          is: practiceState(practice),
          alert: practiceAlert(practice),
        },
        now,
      )),
    ])
    return reply({ practice })
  }
  if (route === '/races') {
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const { dates, practiceStart, practiceEnd, clinic, name, fee } =
      await body(request)
    if (
      !Array.isArray(dates) ||
      dates.length === 0 ||
      dates.length > MAX_DATES ||
      !dates.every(isTrackDate)
    ) {
      throw new Problem(400, ApiProblem.DATES)
    }
    const today = trackDate(now)
    if (dates.some((date) => date < today))
      throw new Problem(400, ApiProblem.PAST)
    const problem =
      raceTimesProblem(practiceStart, practiceEnd, clinic) ??
      raceDetailsProblem(name, fee)
    if (problem) throw new Problem(400, problem)
    // Missing means none: saving a race sets all of it.
    const raceName = typeof name === 'string' ? name.trim() : null
    const raceFee = typeof fee === 'number' ? fee : null
    const { start = null, end = null } = (clinic ?? {}) as Partial<Clinic>
    const upsert = env.DB.prepare(
      `INSERT INTO race (race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (race_date) DO UPDATE SET
         practice_start = excluded.practice_start,
         practice_end = excluded.practice_end,
         clinic_start = excluded.clinic_start,
         clinic_end = excluded.clinic_end,
         name = excluded.name,
         fee = excluded.fee`,
    )
    await env.DB.batch(
      dates.map((date) =>
        upsert.bind(
          date,
          practiceStart,
          practiceEnd,
          start,
          end,
          raceName,
          raceFee,
        ),
      ),
    )
    return reply({ races: await races(env, today) })
  }
  if (stateRoute) {
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const { state, postponedTo } = await body(request)
    if (!isRaceState(state)) throw new Problem(400, ApiProblem.RACE_STATE)
    const race = await raceOn(env, stateRoute[1])
    if (!race) throw new Problem(404, ApiProblem.NO_RACE)
    await setRaceState(env, race, state, postponedTo ?? null, now)
    return reply({ races: await races(env, trackDate(now)) })
  }
  if (raceRoute) {
    if (request.method !== 'DELETE') throw new Problem(405, ApiProblem.METHOD)
    const result = await env.DB.prepare('DELETE FROM race WHERE race_date = ?')
      .bind(raceRoute[1])
      .run()
    if (result.meta.changes === 0) throw new Problem(404, ApiProblem.NO_RACE)
    return reply({ races: await races(env, trackDate(now)) })
  }
  throw new Problem(404, ApiProblem.NOT_FOUND)
}

/**
 * Puts a race on, postponed or cancelled (D27). Postponing it to a date moves
 * it there: a make-up race with the same details goes on the new date, linked
 * back by `makeup_for`. The make-up, and any make-up of it, goes away when the
 * race moves elsewhere or isn't postponed any more; a race that only happens
 * to be on that date never does.
 */
async function setRaceState(
  env: Env,
  race: Race,
  state: RaceState,
  postponedTo: unknown,
  at: Date,
) {
  const today = trackDate(at)
  const moveTo = state === RaceState.POSTPONED ? postponedTo : null
  if (moveTo !== null) {
    const problem = postponedToProblem(race.date, moveTo, today)
    if (problem) throw new Problem(400, problem)
  }
  const makeup = await env.DB.prepare(
    'SELECT race_date FROM race WHERE makeup_for = ?',
  )
    .bind(race.date)
    .first<{ race_date: string }>()
  const keepMakeup = makeup !== null && makeup.race_date === moveTo
  const addMakeup = typeof moveTo === 'string' && !keepMakeup
  if (addMakeup && (await raceOn(env, moveTo))) {
    throw new Problem(409, ApiProblem.TAKEN)
  }
  const statements = []
  if (makeup && !keepMakeup) {
    statements.push(
      env.DB.prepare(
        `DELETE FROM race WHERE race_date IN (
           WITH RECURSIVE chain (day) AS (
             SELECT ? UNION SELECT race_date FROM race JOIN chain ON makeup_for = day
           )
           SELECT day FROM chain
         )`,
      ).bind(makeup.race_date),
    )
  }
  statements.push(
    env.DB.prepare(
      'UPDATE race SET state = ?, postponed_to = ? WHERE race_date = ?',
    ).bind(state, moveTo, race.date),
  )
  const now = { ...race, state, postponedTo: moveTo as string | null }
  statements.push(
    ...(await alertStatements(
      env,
      {
        topic: AlertTopic.RACES,
        tag: AlertTag.race(race.date),
        was: raceSaid(race),
        is: raceSaid(now),
        alert: raceChangeAlert(now),
      },
      at,
    )),
  )
  if (addMakeup) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO race (race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee, makeup_for)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        moveTo,
        race.practiceStart,
        race.practiceEnd,
        race.clinic?.start ?? null,
        race.clinic?.end ?? null,
        race.name,
        race.fee,
        race.date,
      ),
    )
  }
  await env.DB.batch(statements)
}

/** Whether a race is on, postponed (and to when) or cancelled, as text. */
const raceSaid = (race: Race) => `${race.state} ${race.postponedTo ?? ''}`

/** What practice announcement a day has, as text: empty when there's none. */
const practiceState = (practice: Practice) =>
  practice.isOn ? `on ${practice.start}-${practice.end}` : 'off'

/** Whether an alert about `tag` has gone to anyone. */
async function alertWent(env: Env, tag: string): Promise<boolean> {
  const went = await env.DB.prepare(
    'SELECT 1 AS went FROM push_alert WHERE tag = ? AND sent_to IS NOT NULL LIMIT 1',
  )
    .bind(tag)
    .first()
  return went !== null
}

async function practiceSaid(env: Env, date: string): Promise<string> {
  const row = await env.DB.prepare(
    `SELECT practice_date, practice_start, practice_end, is_on FROM practice
     WHERE practice_date = ?`,
  )
    .bind(date)
    .first<{ practice_start: string; practice_end: string; is_on: number }>()
  return row
    ? practiceState({
        date,
        start: row.practice_start,
        end: row.practice_end,
        isOn: row.is_on === 1,
      })
    : ''
}

/**
 * Subscribing to alerts (D28). Only the browser holding a subscription knows
 * its address, so only it can change or read its topics; no topics stops it.
 */
async function pushRoute(
  request: Request,
  env: Env,
  path: PushPath,
  now: Date,
): Promise<Response> {
  if (path === PushPath.KEY) {
    if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
    const key = siteKey(env)
    if (key === null) throw new Problem(503, PushProblem.NOT_SET_UP)
    return reply({ key: publicKeyOf(key) })
  }
  if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
  guardChange(request)
  const input = await body(request)
  const endpoint = pushAddress(
    typeof input.endpoint === 'string' ? input.endpoint : '',
  )
  if (path === PushPath.SUBSCRIPTION) {
    const problem = subscriptionProblem(input)
    if (problem) throw new Problem(400, problem)
    const { keys, topics } = input as {
      keys: { p256dh: string; auth: string }
      topics: AlertTopic[]
    }
    if (!(await isBrowserKey(keys.p256dh))) {
      throw new Problem(400, PushProblem.SUBSCRIPTION)
    }
    await env.DB.batch(
      topics.length === 0
        ? [
            env.DB.prepare(
              'DELETE FROM push_subscription WHERE endpoint = ?',
            ).bind(endpoint),
          ]
        : [
            env.DB.prepare(
              `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT (endpoint) DO UPDATE SET
                 p256dh = excluded.p256dh, auth = excluded.auth`,
            ).bind(endpoint, keys.p256dh, keys.auth, now.toISOString()),
            env.DB.prepare('DELETE FROM push_topic WHERE endpoint = ?').bind(
              endpoint,
            ),
            ...topics.map((topic) =>
              env.DB.prepare(
                'INSERT INTO push_topic (topic, endpoint) VALUES (?, ?)',
              ).bind(topic, endpoint),
            ),
          ],
    )
  }
  return reply({ topics: await topicsOf(env, endpoint) })
}

/** A subscription's topics, in the order riders see them. */
async function topicsOf(env: Env, endpoint: string): Promise<AlertTopic[]> {
  const { results } = await env.DB.prepare(
    'SELECT topic FROM push_topic WHERE endpoint = ?',
  )
    .bind(endpoint)
    .all<{ topic: AlertTopic }>()
  const chosen = new Set(results.map((r) => r.topic))
  return ALERT_TOPICS.map((t) => t.topic).filter((t) => chosen.has(t))
}

/**
 * Changes come only as JSON and, from a browser, only from this site, so
 * another site can't send them while the operator is signed in.
 */
function guardChange(request: Request) {
  guardOrigin(request)
  if (request.method === 'DELETE') return
  const type = request.headers.get('Content-Type') ?? ''
  if (!type.startsWith('application/json'))
    throw new Problem(415, ApiProblem.JSON)
}

function guardOrigin(request: Request) {
  const origin = request.headers.get('Origin')
  if (origin !== null && origin !== new URL(request.url).origin) {
    throw new Problem(403, ApiProblem.ORIGIN)
  }
}

/**
 * One page load (D26). The visitor is a one-way code from their address,
 * browser and today's random key; neither the address nor the browser is
 * stored. An earlier day's key is deleted by the first visit of a later day.
 */
async function countVisit(request: Request, env: Env, today: string) {
  const agent = request.headers.get('User-Agent') ?? ''
  if (isBot(agent)) return
  // One batch, so a visit can't read a key another visit is replacing.
  const [, , keys] = await env.DB.batch<{ salt: string }>([
    env.DB.prepare('DELETE FROM visit_salt WHERE visit_date <> ?').bind(today),
    env.DB.prepare(
      'INSERT INTO visit_salt (visit_date, salt) VALUES (?, ?) ON CONFLICT DO NOTHING',
    ).bind(today, crypto.randomUUID()),
    env.DB.prepare('SELECT salt FROM visit_salt WHERE visit_date = ?').bind(
      today,
    ),
  ])
  const salt = keys.results[0]?.salt
  if (salt === undefined) throw new Error("Today's visit key wasn't saved.")
  const address = request.headers.get('CF-Connecting-IP') ?? ''
  const visitor = await oneWayCode(`${salt}|${address}|${agent}`)
  await env.DB.prepare(
    `INSERT INTO visitor_day (visit_date, visitor, visits) VALUES (?, ?, 1)
     ON CONFLICT (visit_date, visitor) DO UPDATE SET visits = visits + 1`,
  )
    .bind(today, visitor)
    .run()
}

async function oneWayCode(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  )
  return [...new Uint8Array(digest).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function visitCounts(env: Env, today: string): Promise<VisitCounts> {
  const since = (days: number) =>
    env.DB.prepare(
      `SELECT COALESCE(SUM(visits), 0) AS visits, COUNT(*) AS visitors
       FROM visitor_day WHERE visit_date BETWEEN ? AND ?`,
    )
      .bind(addDays(today, -(days - 1)), today)
      .first<VisitCount>()
  const [day, week, month, alerts] = await Promise.all([
    since(1),
    since(7),
    since(30),
    env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscription').first<{
      n: number
    }>(),
  ])
  const count = (row: VisitCount | null): VisitCount => ({
    visits: row?.visits ?? 0,
    visitors: row?.visitors ?? 0,
  })
  return {
    today: count(day),
    week: count(week),
    month: count(month),
    alerts: alerts?.n ?? 0,
  }
}

async function body(request: Request): Promise<Record<string, unknown>> {
  try {
    const value: unknown = await request.json()
    if (typeof value === 'object' && value !== null) {
      return value as Record<string, unknown>
    }
  } catch {
    // Falls through to the problem below.
  }
  throw new Problem(400, ApiProblem.JSON)
}

const track = (env: Env, now: Date) => readTrack(env, trackDate(now))

/** The status, races from `today` on, and today's practice. */
export async function readTrack(env: Env, today: string) {
  const [latest, practice] = await Promise.all([
    env.DB.prepare(
      'SELECT status, changed_at FROM status_change ORDER BY id DESC LIMIT 1',
    ).first<{ status: TrackStatus; changed_at: string }>(),
    env.DB.prepare(
      `SELECT practice_date, practice_start, practice_end, is_on FROM practice
       WHERE practice_date = ?`,
    )
      .bind(today)
      .first<{
        practice_date: string
        practice_start: string
        practice_end: string
        is_on: number
      }>(),
  ])
  return {
    status: latest
      ? { status: latest.status, changedAt: latest.changed_at }
      : null,
    races: await races(env, today),
    practice: practice
      ? {
          date: practice.practice_date,
          start: practice.practice_start,
          end: practice.practice_end,
          isOn: practice.is_on === 1,
        }
      : null,
  }
}

/** Every race from a year back, or one race (D21). */
async function calendar(
  request: Request,
  env: Env,
  now: Date,
  date: string | null,
): Promise<Response> {
  const site = new URL(request.url).origin
  const headers: Record<string, string> = {
    'Content-Type': 'text/calendar; charset=utf-8',
    'Cache-Control': 'public, max-age=300',
  }
  if (date === null) {
    const from = addDays(trackDate(now), -CALENDAR_DAYS_BACK)
    return new Response(raceCalendar(await races(env, from), site, now), {
      headers,
    })
  }
  const race = await raceOn(env, date)
  if (!race) throw new Problem(404, ApiProblem.NO_RACE)
  headers['Content-Disposition'] =
    `attachment; filename="oak-mountain-bmx-race-${date}.ics"`
  return new Response(raceCalendar([race], site, now), { headers })
}

const RACE_COLUMNS =
  'race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee, state, postponed_to'

interface RaceRow {
  race_date: string
  practice_start: string
  practice_end: string
  clinic_start: string | null
  clinic_end: string | null
  name: string | null
  fee: number | null
  state: RaceState
  postponed_to: string | null
}

function toRace(r: RaceRow): Race {
  return {
    date: r.race_date,
    practiceStart: r.practice_start,
    practiceEnd: r.practice_end,
    clinic:
      r.clinic_start !== null && r.clinic_end !== null
        ? { start: r.clinic_start, end: r.clinic_end }
        : null,
    name: r.name,
    fee: r.fee,
    state: r.state,
    postponedTo: r.postponed_to,
  }
}

async function raceOn(env: Env, date: string): Promise<Race | null> {
  const row = await env.DB.prepare(
    `SELECT ${RACE_COLUMNS} FROM race WHERE race_date = ?`,
  )
    .bind(date)
    .first<RaceRow>()
  return row && toRace(row)
}

async function races(env: Env, from: string): Promise<Race[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${RACE_COLUMNS} FROM race WHERE race_date >= ? ORDER BY race_date`,
  )
    .bind(from)
    .all<RaceRow>()
  return results.map(toRace)
}

async function changes(env: Env): Promise<StatusChange[]> {
  // All of them: a few hundred a year at most.
  const { results } = await env.DB.prepare(
    'SELECT status, changed_at FROM status_change ORDER BY id',
  ).all<{ status: TrackStatus; changed_at: string }>()
  return results.map((r) => ({ status: r.status, changedAt: r.changed_at }))
}

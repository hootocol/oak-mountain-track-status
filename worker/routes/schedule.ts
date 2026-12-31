import {
  AlertTag,
  AlertTopic,
  practiceAlert,
  practiceTakenBackAlert,
  raceChangeAlert,
} from '../../shared/alerts'
import { AdminPath, adminRoute } from '../../shared/apiPaths'
import { ICS, raceCalendar } from '../../shared/calendarFeed'
import { crewChangeAlert, makeupOffAlert } from '../../shared/crewAlerts'
import { ContentType, Header, Method } from '../../shared/http'
import { practiceTimesProblem } from '../../shared/practice'
import {
  RacePoints,
  isRacePoints,
  postponedToProblem,
  raceDetailsProblem,
  raceTimesProblem,
} from '../../shared/races'
import {
  RaceState,
  isRaceState,
  type Clinic,
  type Practice,
  type Race,
} from '../../shared/track'
import { addDays, isTrackDate, trackDate } from '../../shared/trackTime'
import { alertStatements } from '../alerts'
import { latestStatus } from '../trackDays'
import type { Env } from '../api'
import { ApiProblem, Problem, allow, body, reply } from './http'

/** Past races stay on subscribers' calendars for this long. */
const CALENDAR_DAYS_BACK = 365

/** Calendars may be kept a few minutes: races don't change by the second. */
const CALENDAR_CACHE = 'public, max-age=300'

/** At most this many races in one go: a year of Saturdays, with room over. */
const MAX_DATES = 60

const PRACTICE_ROUTE = adminRoute(AdminPath.PRACTICE)
const RACES_ROUTE = adminRoute(AdminPath.RACES)
const TO_MAKE_UP_ROUTE = adminRoute(AdminPath.TO_MAKE_UP)
/** One race, and one race's state. */
const RACE_ROUTE = new RegExp(`^${RACES_ROUTE}/([^/]+)$`)
const RACE_STATE_ROUTE = new RegExp(`^${RACES_ROUTE}/([^/]+)/state$`)

const RACE_COLUMNS =
  'race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee, points, state, postponed_to, makeup_for'

interface RaceRow {
  race_date: string
  practice_start: string
  practice_end: string
  clinic_start: string | null
  clinic_end: string | null
  name: string | null
  fee: number | null
  points: RacePoints
  state: RaceState
  postponed_to: string | null
  makeup_for: string | null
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
    points: r.points,
    state: r.state,
    postponedTo: r.postponed_to,
    makeupFor: r.makeup_for,
  }
}

export async function raceOn(env: Env, date: string): Promise<Race | null> {
  const row = await env.DB.prepare(
    `SELECT ${RACE_COLUMNS} FROM race WHERE race_date = ?`,
  )
    .bind(date)
    .first<RaceRow>()
  return row && toRace(row)
}

/** Every race from `from` on, soonest first. */
export async function races(env: Env, from: string): Promise<Race[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${RACE_COLUMNS} FROM race WHERE race_date >= ? ORDER BY race_date`,
  )
    .bind(from)
    .all<RaceRow>()
  return results.map(toRace)
}

/**
 * Postponed races not made up yet, however long ago (user, 2026-12-15):
 * no new date, or a makeup still ahead. Cancelled races can't be made up.
 */
async function racesToMakeUp(env: Env, today: string): Promise<Race[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${RACE_COLUMNS} FROM race
     WHERE state = ? AND (postponed_to IS NULL OR postponed_to >= ?)
     ORDER BY race_date`,
  )
    .bind(RaceState.POSTPONED, today)
    .all<RaceRow>()
  return results.map(toRace)
}

/** A day's practice announcement, or null when nothing was said. */
export async function practiceOn(
  env: Env,
  date: string,
): Promise<Practice | null> {
  const row = await env.DB.prepare(
    `SELECT practice_date, practice_start, practice_end, is_on FROM practice
     WHERE practice_date = ?`,
  )
    .bind(date)
    .first<{
      practice_date: string
      practice_start: string
      practice_end: string
      is_on: number
    }>()
  return row
    ? {
        date: row.practice_date,
        start: row.practice_start,
        end: row.practice_end,
        isOn: row.is_on === 1,
      }
    : null
}

/** Every race from a year back, or one race (D21). */
export async function calendar(
  request: Request,
  env: Env,
  now: Date,
  date: string | null,
): Promise<Response> {
  allow(request, Method.GET, Method.HEAD)
  const site = new URL(request.url).origin
  const headers: Record<string, string> = {
    [Header.CONTENT_TYPE]: ContentType.CALENDAR,
    [Header.CACHE_CONTROL]: CALENDAR_CACHE,
  }
  if (date === null) {
    const from = addDays(trackDate(now), -CALENDAR_DAYS_BACK)
    return new Response(raceCalendar(await races(env, from), site, now), {
      headers,
    })
  }
  const race = await raceOn(env, date)
  if (!race) throw new Problem(404, ApiProblem.NO_RACE)
  headers[Header.CONTENT_DISPOSITION] =
    `attachment; filename="oak-mountain-bmx-race-${date}${ICS}"`
  return new Response(raceCalendar([race], site, now), { headers })
}

/** The admin's practice and races, or null for any other route. */
export async function scheduleAdmin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (route === PRACTICE_ROUTE) {
    if (request.method === Method.DELETE)
      return await takeBackPractice(env, now)
    allow(request, Method.POST)
    return await announcePractice(request, env, email, now)
  }
  if (route === TO_MAKE_UP_ROUTE) {
    allow(request, Method.GET)
    return reply({ races: await racesToMakeUp(env, trackDate(now)) })
  }
  if (route === RACES_ROUTE) {
    allow(request, Method.POST)
    return await saveRaces(request, env, now)
  }
  const stateRoute = RACE_STATE_ROUTE.exec(route)
  if (stateRoute) {
    allow(request, Method.POST)
    const { state, postponedTo, makeup } = await body(request)
    if (!isRaceState(state)) throw new Problem(400, ApiProblem.RACE_STATE)
    const race = await raceOn(env, stateRoute[1])
    if (!race) throw new Problem(404, ApiProblem.NO_RACE)
    // The makeup's own details, set in its sheet (user, 2026-12-15); without
    // them (an older page), it takes the race's.
    const details =
      state === RaceState.POSTPONED && makeup !== undefined && makeup !== null
        ? raceDetailsOf(makeup as Record<string, unknown>)
        : null
    await setRaceState(env, race, state, postponedTo ?? null, details, now)
    return reply({ races: await races(env, trackDate(now)) })
  }
  const raceRoute = RACE_ROUTE.exec(route)
  if (raceRoute) {
    allow(request, Method.DELETE)
    const result = await env.DB.prepare('DELETE FROM race WHERE race_date = ?')
      .bind(raceRoute[1])
      .run()
    if (result.meta.changes === 0) throw new Problem(404, ApiProblem.NO_RACE)
    return reply({ races: await races(env, trackDate(now)) })
  }
  return null
}

/** Takes back today's announcement, as if nothing was said. */
async function takeBackPractice(env: Env, now: Date): Promise<Response> {
  const today = trackDate(now)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM practice WHERE practice_date = ?').bind(today),
    ...alertStatements(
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
    ),
  ])
  return reply({ practice: null })
}

/** Today's practice, on or off, and its times. */
async function announcePractice(
  request: Request,
  env: Env,
  email: string,
  now: Date,
): Promise<Response> {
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
  const [said, status] = await Promise.all([
    practiceSaid(env, practice.date),
    latestStatus(env),
  ])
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
    ...alertStatements(
      env,
      {
        topic: AlertTopic.PRACTICE,
        tag: AlertTag.practice(practice.date),
        was: said,
        is: practiceState(practice),
        alert: practiceAlert(practice, status),
      },
      now,
    ),
  ])
  return reply({ practice })
}

/** A race's details as stored, checked: as sent to save a race or a makeup. */
interface RaceDetails {
  practiceStart: string
  practiceEnd: string
  clinicStart: string | null
  clinicEnd: string | null
  name: string | null
  fee: number | null
  /** Null: missing, from a page before points; what's set stays. */
  points: number | null
}

/** A race's details from what was sent, or the reason they can't be saved. */
function raceDetailsOf(sent: Record<string, unknown>): RaceDetails {
  const { practiceStart, practiceEnd, clinic, name, fee, points } = sent
  const problem =
    raceTimesProblem(practiceStart, practiceEnd, clinic) ??
    raceDetailsProblem(name, fee, points)
  if (problem) throw new Problem(400, problem)
  const { start = null, end = null } = (clinic ?? {}) as Partial<Clinic>
  return {
    practiceStart: practiceStart as string,
    practiceEnd: practiceEnd as string,
    clinicStart: start,
    clinicEnd: end,
    // Missing means none: saving a race sets all of it.
    name: typeof name === 'string' ? name.trim() : null,
    fee: typeof fee === 'number' ? fee : null,
    points: isRacePoints(points) ? points : null,
  }
}

/** Puts races on dates, each with all of its details. */
async function saveRaces(
  request: Request,
  env: Env,
  now: Date,
): Promise<Response> {
  const sent = await body(request)
  const { dates } = sent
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
  const details = raceDetailsOf(sent)
  const upsert = env.DB.prepare(
    `INSERT INTO race (race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee, points)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, COALESCE(?8, ${RacePoints.SINGLE}))
     ON CONFLICT (race_date) DO UPDATE SET
       practice_start = excluded.practice_start,
       practice_end = excluded.practice_end,
       clinic_start = excluded.clinic_start,
       clinic_end = excluded.clinic_end,
       name = excluded.name,
       fee = excluded.fee,
       points = COALESCE(?8, race.points)`,
  )
  await env.DB.batch(
    dates.map((date) =>
      upsert.bind(
        date,
        details.practiceStart,
        details.practiceEnd,
        details.clinicStart,
        details.clinicEnd,
        details.name,
        details.fee,
        details.points,
      ),
    ),
  )
  return reply({ races: await races(env, today) })
}

/**
 * Puts a race on, postponed or cancelled (D27). Postponing it to a date moves
 * it there: a makeup race goes on the new date, linked back by `makeup_for`,
 * with the details sent for it, or the race's own; details sent for a makeup
 * already there change it. All in one batch, so it's all or nothing. The makeup, and any makeup of it, goes away when the
 * race moves elsewhere or isn't postponed any more; a race that only happens
 * to be on that date never does.
 */
async function setRaceState(
  env: Env,
  race: Race,
  state: RaceState,
  postponedTo: unknown,
  details: RaceDetails | null,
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
    // The makeup, and any makeup of it; each one's crew is told first, as
    // their sign-ups go with it.
    const { results: dropped } = await env.DB.prepare(
      `WITH RECURSIVE chain (day) AS (
         SELECT ? UNION SELECT race_date FROM race JOIN chain ON makeup_for = day
       )
       SELECT day FROM chain`,
    )
      .bind(makeup.race_date)
      .all<{ day: string }>()
    for (const { day } of dropped) {
      statements.push(
        ...alertStatements(
          env,
          {
            crewOf: day,
            was: MakeupSaid.KEPT,
            is: MakeupSaid.DROPPED,
            alert: makeupOffAlert(day),
          },
          at,
        ),
      )
    }
    statements.push(
      env.DB.prepare(
        'DELETE FROM race WHERE race_date IN (SELECT value FROM json_each(?))',
      ).bind(JSON.stringify(dropped.map(({ day }) => day))),
    )
  }
  statements.push(
    env.DB.prepare(
      'UPDATE race SET state = ?, postponed_to = ? WHERE race_date = ?',
    ).bind(state, moveTo, race.date),
  )
  // A race postponed or cancelled keeps its crew, and its makeup starts
  // with no one: they may not be free on the new day (user, 2026-12-30:
  // "The crew just shouldn't populate on the new race"). Put back on, the
  // crew is back; worker/crew.ts counts only races that are on.
  // Riders hear of it, and so does its crew (user, 2026-12-31), each
  // after the same wait: undone in time, nobody is told.
  const now = { ...race, state, postponedTo: moveTo as string | null }
  const change = { was: raceSaid(race), is: raceSaid(now) }
  statements.push(
    ...alertStatements(
      env,
      {
        ...change,
        topic: AlertTopic.RACES,
        tag: AlertTag.race(race.date),
        alert: raceChangeAlert(now),
      },
      at,
    ),
    ...alertStatements(
      env,
      { ...change, crewOf: race.date, alert: crewChangeAlert(now) },
      at,
    ),
  )
  if (addMakeup) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO race (race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee, points, makeup_for)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        moveTo,
        details?.practiceStart ?? race.practiceStart,
        details?.practiceEnd ?? race.practiceEnd,
        details ? details.clinicStart : (race.clinic?.start ?? null),
        details ? details.clinicEnd : (race.clinic?.end ?? null),
        details ? details.name : race.name,
        details ? details.fee : race.fee,
        details?.points ?? race.points,
        race.date,
      ),
    )
  }
  if (keepMakeup && details) {
    statements.push(
      env.DB.prepare(
        `UPDATE race SET practice_start = ?, practice_end = ?, clinic_start = ?,
           clinic_end = ?, name = ?, fee = ?, points = COALESCE(?, points)
         WHERE race_date = ?`,
      ).bind(
        details.practiceStart,
        details.practiceEnd,
        details.clinicStart,
        details.clinicEnd,
        details.name,
        details.fee,
        details.points,
        moveTo,
      ),
    )
  }
  await env.DB.batch(statements)
}

/** Whether a makeup is still there, as text, for its crew's alert. */
const MakeupSaid = { KEPT: 'kept', DROPPED: 'dropped' } as const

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
  const practice = await practiceOn(env, date)
  return practice ? practiceState(practice) : ''
}

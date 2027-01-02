import { adminRoute } from '../shared/apiPaths'
import {
  CREW_PATH,
  CrewProblem,
  MANY_RACES,
  MAX_NEW_A_DAY,
  MAX_NEW_FROM_ONE_PLACE,
  MY_ANSWER_PATH,
  MY_CREW_PATH,
  MY_REMINDERS_PATH,
  NEW_VOLUNTEERS_PATH,
  VOLUNTEER_LIST_PATH,
  Review,
  VOLUNTEERS_PATH,
  VOLUNTEER_COOKIE,
  VOLUNTEER_COOKIE_DAYS,
  VOLUNTEER_HEADER,
  VOLUNTEER_TOPIC,
  SignedUpIn,
  VolunteerWarning,
  crewLevel,
  isVolunteerToken,
  readDetails,
  readSignUp,
  SignUpProblem,
  signedUpInOf,
  staffName,
  volunteerTopic,
  type CrewRace,
  type Job,
  type ListedVolunteer,
  type NewVolunteer,
  type StaffVolunteer,
  type MySignUp,
} from '../shared/crew'
import { CrewAnswer, isAsking, isCrewAnswer } from '../shared/crewReminders'
import { Header, Method } from '../shared/http'
import { raceName } from '../shared/races'
import { RaceState } from '../shared/track'
import { isTrackDate, trackDate } from '../shared/trackTime'
import type { Env } from './api'
import { isLocal } from './auth'
import { PushProblem, pushAddress, subscriptionProblem } from '../shared/alerts'
import { canLead, operatorsOf } from './raceLeads'
import { dropOuts } from './dropOuts'
import { PLACED_KIND, dropCrewAlerts } from './crewAlerts'
import { setTopics } from './trackDays'
import { isBrowserKey } from './webPush'
import { milesFromTrack } from './zipPoints'
import type { HomeTrack } from '../shared/homeTrack'
import { todaysKey } from './routes/visits'
import {
  Problem,
  allow,
  body,
  guardChange,
  hexDigest,
  reply,
} from './routes/http'

/**
 * Volunteers (PLAN item 19). Anyone signs up from their phone and counts at
 * once; staff approve or deny new volunteers after the fact (user,
 * 2026-12-30). A phone is known by a secret its browser keeps; only the
 * secret's hash is kept here. Only staff see a volunteer's name and
 * number; anyone sees how much help each race has (PLAN D58).
 */

/** Asks Cloudflare's bot check whether a sign-up came from a person. */
export type HumanCheck = (
  token: string,
  secret: string,
  ip: string | null,
) => Promise<boolean>

const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify'
const CHECK_TIMEOUT_MS = 5000
/** Cloudflare's longest token. */
const MAX_CHECK = 2048
const DAY_MS = 24 * 60 * 60 * 1000
/** Bytes kept of a connection's code: enough that two never match by chance. */
const PLACE_BYTES = 16

/** Cloudflare's Turnstile: any failure to answer counts as no. */
export const turnstile: HumanCheck = async (token, secret, ip) => {
  const form = new FormData()
  form.append('secret', secret)
  form.append('response', token)
  if (ip !== null) form.append('remoteip', ip)
  try {
    const response = await fetch(SITEVERIFY, {
      method: Method.POST,
      body: form,
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    })
    if (!response.ok) return false
    const { success } = (await response.json()) as { success?: unknown }
    return success === true
  } catch {
    return false
  }
}

export const VolunteerState = {
  NEW: 'new',
  APPROVED: 'approved',
  DENIED: 'denied',
} as const

/** Every race from today on that's on, with its crew and lead. */
async function season(
  env: Env,
  request: Request,
  today: string,
): Promise<CrewRace[]> {
  const [races, crew] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT r.race_date, r.name, r.makeup_for, r.practice_start, p.name AS lead
       FROM race r
       LEFT JOIN race_lead l ON l.race_date = r.race_date
       LEFT JOIN person p ON p.id = l.person_id AND ${canLead('?3')}
       WHERE r.race_date >= ?1 AND r.state = ?2
       ORDER BY r.race_date`,
    ).bind(today, RaceState.ON, operatorsOf(env, request)),
    env.DB.prepare(
      `SELECT c.race_date, c.job
       FROM crew c JOIN volunteer v ON v.id = c.volunteer_id
       WHERE c.race_date >= ? AND v.state != ?
         AND c.answer IS NOT ?
       ORDER BY c.race_date, c.created_at, v.id`,
    ).bind(today, VolunteerState.DENIED, CrewAnswer.NO),
  ])
  const jobsByRace = new Map<string, (Job | null)[]>()
  for (const row of crew.results) {
    const date = row.race_date as string
    const jobs = jobsByRace.get(date) ?? []
    jobs.push((row.job as Job | null) ?? null)
    jobsByRace.set(date, jobs)
  }
  return races.results.map((row) => {
    const date = row.race_date as string
    return {
      date,
      name: raceName({
        name: (row.name as string | null) ?? null,
        makeupFor: (row.makeup_for as string | null) ?? null,
      }),
      registration: row.practice_start as string,
      lead: (row.lead as string | null) ?? null,
      ...crewLevel(jobsByRace.get(date) ?? []),
    }
  })
}

/**
 * SQL for the JSON list of volunteer `v`'s races from `today` (a bound
 * parameter, e.g. `'?2'`), only those on the schedule: a postponed or
 * cancelled race keeps its crew but isn't one they're helping at. With
 * `coming`, not the ones they said they can't make either.
 */
const racesOnFor = (today: string, coming = false) =>
  `(SELECT json_group_array(race_date) FROM (
     SELECT c.race_date FROM crew c
     JOIN race r ON r.race_date = c.race_date AND r.state = '${RaceState.ON}'
     WHERE c.volunteer_id = v.id AND c.race_date >= ${today}
     ${coming ? `AND c.answer IS NOT '${CrewAnswer.NO}'` : ''}
     ORDER BY c.race_date))`

/** SQL for whether volunteer `v` gets reminders, on any phone. */
export const HAS_REMINDERS = `EXISTS (SELECT 1 FROM push_topic
  WHERE topic = '${VOLUNTEER_TOPIC}' || v.id)`

/**
 * What a phone signed up with, its races from today on, and whether it
 * gets reminders; null if it hasn't signed up.
 */
async function mine(
  env: Env,
  tokenHash: string,
  today: string,
): Promise<{
  signUp: MySignUp
  reminders: boolean
  answers: Record<string, CrewAnswer>
} | null> {
  const row = await env.DB.prepare(
    `SELECT v.first_name, v.last_name, v.phone, v.email, v.likes,
       v.home_track, v.zip, ${racesOnFor('?2')} AS races, ${HAS_REMINDERS} AS reminders,
       (SELECT json_group_object(c.race_date, c.answer) FROM crew c
         JOIN race r ON r.race_date = c.race_date AND r.state = '${RaceState.ON}'
         WHERE c.volunteer_id = v.id AND c.race_date >= ?2
           AND c.answer IS NOT NULL) AS answers
     FROM volunteer v WHERE v.token_hash = ?1 AND v.state != ?3`,
  )
    .bind(tokenHash, today, VolunteerState.DENIED)
    .first<Record<string, unknown>>()
  if (row === null) return null
  return {
    signUp: {
      firstName: row.first_name as string,
      lastName: row.last_name as string,
      phone: row.phone as string,
      email: (row.email as string | null) ?? null,
      likes: JSON.parse(row.likes as string) as Job[],
      races: JSON.parse(row.races as string) as string[],
      homeTrack: (row.home_track as HomeTrack | null) ?? null,
      zip: (row.zip as string | null) ?? null,
    },
    reminders: row.reminders === 1,
    answers: JSON.parse(row.answers as string) as Record<string, CrewAnswer>,
  }
}

/**
 * A condition each statement also needs, in SQL numbered from ?2, with its
 * values: so a batch checks it as it runs, not before.
 */
interface Guard {
  sql: string
  binds: unknown[]
}
const NO_GUARD: Guard = { sql: '1', binds: [] }

/**
 * Stops a volunteer's reminders on every phone, and forgets a phone left
 * with no alerts; its rider alerts stay.
 */
function dropReminders(
  env: Env,
  volunteerId: number,
  guard: Guard = NO_GUARD,
): D1PreparedStatement[] {
  const topic = volunteerTopic(volunteerId)
  return [
    env.DB.prepare(
      `DELETE FROM push_subscription
       WHERE endpoint IN (SELECT endpoint FROM push_topic WHERE topic = ?1)
       AND NOT EXISTS (SELECT 1 FROM push_topic t
         WHERE t.endpoint = push_subscription.endpoint AND t.topic != ?1)
       AND ${guard.sql}`,
    ).bind(topic, ...guard.binds),
    env.DB.prepare(
      `DELETE FROM push_topic WHERE topic = ?1 AND ${guard.sql}`,
    ).bind(topic, ...guard.binds),
  ]
}

/**
 * Takes a volunteer off the list for good, races and reminders and all: the
 * next to sign up may be given their number, and an alert already sent to
 * it would stop theirs.
 */
function removeVolunteer(
  env: Env,
  volunteerId: number,
  guard: Guard = NO_GUARD,
): D1PreparedStatement[] {
  return [
    ...dropReminders(env, volunteerId, guard),
    env.DB.prepare(
      `DELETE FROM push_alert WHERE topic = ?1 AND ${guard.sql}`,
    ).bind(volunteerTopic(volunteerId), ...guard.binds),
    // Their crew goes with them (ON DELETE CASCADE). Last, as the guard
    // may read their row.
    env.DB.prepare(`DELETE FROM volunteer WHERE id = ?1 AND ${guard.sql}`).bind(
      volunteerId,
      ...guard.binds,
    ),
  ]
}

/**
 * SQL for whether sign-up `o` is one that approving `v`, new and made in
 * the app, takes over (user, 2027-01-01): the same number, not denied, not
 * made in the app too. One from before this was recorded counts, as the
 * plan then had iPhones sign up in the app or in Safari alike.
 */
const takenOverBy = (
  v: string,
  o: string,
) => `${v}.state = '${VolunteerState.NEW}'
  AND ${v}.signed_up_in = '${SignedUpIn.APP}'
  AND ${o}.phone = ${v}.phone AND ${o}.id != ${v}.id
  AND ${o}.state != '${VolunteerState.DENIED}'
  AND ${o}.signed_up_in IS NOT '${SignedUpIn.APP}'`

/** That volunteer `id` is still not denied, checked as each statement runs. */
const notDenied = (id: number): Guard => ({
  sql: `EXISTS (SELECT 1 FROM volunteer WHERE id = ?2 AND state != ?3)`,
  binds: [id, VolunteerState.DENIED],
})

/**
 * That approving `app` still takes over `other`, checked by each statement of
 * the move as it runs: another staff member may have denied `app`, or
 * approved it only, since this approval looked.
 */
const stillTakesOver = (app: number, other: number): Guard => ({
  sql: `EXISTS (SELECT 1 FROM volunteer v JOIN volunteer o
    ON ${takenOverBy('v', 'o')} WHERE v.id = ?2 AND o.id = ?3)`,
  binds: [app, other],
})

/** The phone's secret, hashed, or null when it sent none. */
async function tokenOf(request: Request): Promise<string | null> {
  const token = request.headers.get(VOLUNTEER_HEADER)
  return isVolunteerToken(token) ? await hexDigest(token) : null
}

const COOKIE_ATTRIBUTES = '; Path=/; Secure; SameSite=Lax'
const hasCookie = (request: Request) =>
  (request.headers.get(Header.COOKIE) ?? '')
    .split(';')
    .some((part) => part.trim().startsWith(`${VOLUNTEER_COOKIE}=`))

/**
 * The secret kept in the site's cookie while the phone is on the list, set
 * afresh on each visit so it lasts; taken away once it isn't, when the
 * phone still has it. Set by the site, it isn't cut short as a cookie the
 * page writes is, and the page reads it, so it isn't HttpOnly: it holds no
 * more than the page's own storage does.
 */
function volunteerCookie(request: Request, onList: boolean): string | null {
  const token = request.headers.get(VOLUNTEER_HEADER)
  if (onList && isVolunteerToken(token)) {
    const maxAge = VOLUNTEER_COOKIE_DAYS * 24 * 60 * 60
    return `${VOLUNTEER_COOKIE}=${token}; Max-Age=${maxAge}${COOKIE_ATTRIBUTES}`
  }
  return hasCookie(request)
    ? `${VOLUNTEER_COOKIE}=; Max-Age=0${COOKIE_ATTRIBUTES}`
    : null
}

async function crewReply(
  env: Env,
  request: Request,
  today: string,
  tokenHash: string | null,
) {
  const own = tokenHash === null ? null : await mine(env, tokenHash, today)
  const response = reply({
    // Only when the server can check it (with the secret set): wrangler.jsonc's
    // key reaches localhost too, where the box can't load.
    check: env.TURNSTILE_SECRET ? (env.TURNSTILE_SITE_KEY ?? null) : null,
    races: await season(env, request, today),
    mine: own?.signUp ?? null,
    reminders: own?.reminders ?? false,
    answers: own?.answers ?? {},
  })
  const cookie = volunteerCookie(request, own !== null)
  if (cookie !== null) response.headers.set(Header.SET_COOKIE, cookie)
  return response
}

/** The public volunteer routes, or null for another address. */
export async function crewRoute(
  request: Request,
  env: Env,
  pathname: string,
  now: Date,
  humanCheck: HumanCheck,
): Promise<Response | null> {
  const today = trackDate(now)
  if (pathname === CREW_PATH) {
    allow(request, Method.GET)
    return await crewReply(env, request, today, await tokenOf(request))
  }
  if (
    pathname !== MY_CREW_PATH &&
    pathname !== MY_REMINDERS_PATH &&
    pathname !== MY_ANSWER_PATH
  )
    return null
  allow(request, Method.POST, Method.DELETE)
  guardChange(request)
  const tokenHash = await tokenOf(request)
  if (tokenHash === null) throw new Problem(400, CrewProblem.NO_PHONE)
  const signedUp = () =>
    env.DB.prepare(
      'SELECT id FROM volunteer WHERE token_hash = ? AND state != ?',
    )
      .bind(tokenHash, VolunteerState.DENIED)
      .first<{ id: number }>()
  if (pathname === MY_ANSWER_PATH) {
    allow(request, Method.POST)
    const sent = await body(request)
    if (!isCrewAnswer(sent.answer))
      throw new Problem(400, CrewProblem.NO_ANSWER)
    // From the first reminder (user, 2026-12-31), not months ahead: a
    // volunteer who can't make a race that far off unticks it.
    const date = isTrackDate(sent.date) ? sent.date : ''
    if (date >= today && !isAsking(date, now)) {
      throw new Problem(400, CrewProblem.NOT_ASKED_YET)
    }
    const volunteer = await signedUp()
    if (volunteer === null) throw new Problem(404, CrewProblem.NOT_ON_CREW)
    const dropping = await dropOuts(env, request, volunteer.id, now, (race) =>
      race.date === date ? sent.answer === CrewAnswer.YES : race.coming,
    )
    // Their own race, still on, until race day ends (user, 2026-12-31).
    const { meta } = await env.DB.prepare(
      `UPDATE crew SET answer = ?1
       WHERE race_date = ?2 AND race_date >= ?3
         AND race_date IN (SELECT race_date FROM race WHERE state = ?4)
         AND volunteer_id = (SELECT id FROM volunteer
           WHERE token_hash = ?5 AND state != ?6)`,
    )
      .bind(
        sent.answer,
        date,
        today,
        RaceState.ON,
        tokenHash,
        VolunteerState.DENIED,
      )
      .run()
    if (meta.changes === 0) throw new Problem(404, CrewProblem.NOT_ON_CREW)
    if (dropping.length > 0) await env.DB.batch(dropping)
    return await crewReply(env, request, today, tokenHash)
  }
  if (pathname === MY_REMINDERS_PATH) {
    allow(request, Method.POST)
    const sent = await body(request)
    const on = sent.on === true
    if (on) {
      // A subscription as the rider alerts take one, with no rider topics.
      const problem = subscriptionProblem({ ...sent, topics: [] })
      if (problem) throw new Problem(400, problem)
      const { keys } = sent as { keys: { p256dh: string; auth: string } }
      if (!(await isBrowserKey(keys.p256dh))) {
        throw new Problem(400, PushProblem.SUBSCRIPTION)
      }
    }
    const volunteer = await signedUp()
    if (volunteer === null) throw new Problem(404, CrewProblem.SIGN_UP_FIRST)
    // A volunteer is one phone: their reminders go wherever its alerts
    // go now, never to an address it had before, and off is off
    // everywhere, with no subscription needed (a blocked browser too).
    const drop = dropReminders(env, volunteer.id)
    if (on) {
      const topic = volunteerTopic(volunteer.id)
      const { keys } = sent as { keys: { p256dh: string; auth: string } }
      drop.push(
        ...setTopics(
          env,
          now,
          pushAddress(sent.endpoint as string),
          keys,
          [topic],
          [topic],
        ),
      )
    }
    await env.DB.batch(drop)
    return await crewReply(env, request, today, tokenHash)
  }
  if (request.method === Method.DELETE) {
    // Off the list for good, races, reminders and all; a denied record
    // stays, so the phone and number still can't sign up.
    const volunteer = await signedUp()
    if (volunteer !== null) {
      await env.DB.batch([
        ...(await dropOuts(env, request, volunteer.id, now, () => false)),
        ...removeVolunteer(env, volunteer.id),
      ])
    }
    return await crewReply(env, request, today, tokenHash)
  }
  const sent = await body(request)
  const read = readSignUp(sent)
  if ('problem' in read) throw new Problem(400, read.problem)
  const { signUp } = read
  const was = await env.DB.prepare(
    'SELECT id, phone, state FROM volunteer WHERE token_hash = ?',
  )
    .bind(tokenHash)
    .first<{ id: number; phone: string; state: string }>()
  if (was?.state === VolunteerState.DENIED) {
    throw new Problem(403, CrewProblem.CLOSED)
  }
  if (was === null || was.phone !== signUp.phone) {
    // A denied number stays closed, unless someone approved holds it: then
    // the denied one was their duplicate, and this is likely them again on
    // a new phone, back on the list for staff and flagged.
    const denied = await env.DB.prepare(
      `SELECT 1 FROM volunteer WHERE phone = ?1 AND state = ?2
         AND NOT EXISTS (
           SELECT 1 FROM volunteer WHERE phone = ?1 AND state = ?3)`,
    )
      .bind(signUp.phone, VolunteerState.DENIED, VolunteerState.APPROVED)
      .first()
    if (denied !== null) throw new Problem(403, CrewProblem.CLOSED)
  }
  // Asked of everyone new (user, 2027-01-02); one on the list already keeps
  // what's saved when a page sends none.
  if (was === null && signUp.homeTrack === null) {
    throw new Problem(400, SignUpProblem.HOME_TRACK)
  }
  if (was === null && signUp.zip === null) {
    throw new Problem(400, SignUpProblem.ZIP)
  }
  const cameFrom =
    was === null ? await letIn(request, env, sent.check, now, humanCheck) : null
  const at = now.toISOString()
  const races = JSON.stringify(signUp.races)
  // What the page changed: all of it, from one that didn't say what it had,
  // or for someone not on the list any more (a sign-up anew takes every race).
  const had = was === null ? undefined : signUp.had
  const unchanged = (date: string) =>
    had !== undefined && had.includes(date) === signUp.races.includes(date)
  const hadJson = had === undefined ? null : JSON.stringify(had)
  // The races they're on now, for the alerts still waiting about them.
  const onNow =
    was === null
      ? []
      : (
          await env.DB.prepare(
            `SELECT c.race_date FROM crew c
             JOIN race r ON r.race_date = c.race_date AND r.state = ?3
             WHERE c.volunteer_id = ?1 AND c.race_date >= ?2`,
          )
            .bind(was.id, today, RaceState.ON)
            .all<{ race_date: string }>()
        ).results.map((row) => row.race_date)
  const leaving = onNow.filter(
    (date) => !signUp.races.includes(date) && !unchanged(date),
  )
  // Every race the page changed, whether or not staff already had.
  const changed = [
    ...new Set([...onNow, ...signUp.races, ...(had ?? [])]),
  ].filter((date) => !unchanged(date))
  const volunteerId = 'SELECT id FROM volunteer WHERE token_hash = ?1'
  // A race picked keeps its answer; one picked anew they're coming to.
  const dropping =
    was === null
      ? []
      : await dropOuts(env, request, was.id, now, (race) =>
          unchanged(race.date)
            ? race.coming
            : signUp.races.includes(race.date)
              ? !race.onCrew || race.coming
              : false,
        )
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO volunteer (token_hash, first_name, last_name, phone, show_name, likes, created_at, came_from, email, signed_up_in, home_track, zip)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (token_hash) DO UPDATE SET
         -- A new name or number is a new volunteer to staff: approving
         -- someone once doesn't let them become anyone else.
         state = CASE
           WHEN volunteer.first_name IS NOT excluded.first_name
             OR volunteer.last_name IS NOT excluded.last_name
             OR volunteer.phone IS NOT excluded.phone
           THEN '${VolunteerState.NEW}' ELSE volunteer.state END,
         first_name = excluded.first_name,
         last_name = excluded.last_name,
         phone = excluded.phone,
         likes = excluded.likes,
         email = excluded.email,
         home_track = COALESCE(excluded.home_track, volunteer.home_track),
         zip = COALESCE(excluded.zip, volunteer.zip)`,
    ).bind(
      tokenHash,
      signUp.firstName,
      signUp.lastName,
      signUp.phone,
      // show_name is no longer asked or read (PLAN D58): a new sign-up is
      // stored as not agreeing to be shown, and an existing row keeps its
      // old answer. The column stays, as migrations only add.
      0,
      JSON.stringify(signUp.likes),
      at,
      cameFrom,
      signUp.email,
      // Where it's made, for a new sign-up only: saving again later, from
      // anywhere, leaves it as first recorded.
      signedUpInOf(sent.inApp),
      signUp.homeTrack,
      signUp.zip,
    ),
    // Races on from today not picked come off, of those the page had when
    // it says. Past races, and races off the schedule (postponed or
    // cancelled, keeping their crew), stay.
    env.DB.prepare(
      `DELETE FROM crew WHERE volunteer_id = (${volunteerId})
       AND race_date >= ?2 AND race_date NOT IN (SELECT value FROM json_each(?3))
       AND race_date IN (SELECT race_date FROM race WHERE state = ?4)
       AND (?5 IS NULL OR race_date IN (SELECT value FROM json_each(?5)))`,
    ).bind(tokenHash, today, races, RaceState.ON, hadJson),
    // Only races still on, from today on, and new to the page when it says;
    // those already picked keep their job.
    env.DB.prepare(
      `INSERT INTO crew (race_date, volunteer_id, created_at)
       SELECT race_date, (${volunteerId}), ?4 FROM race
       WHERE state = ?5 AND race_date >= ?2
         AND race_date IN (SELECT value FROM json_each(?3))
         AND (?6 IS NULL OR race_date NOT IN (SELECT value FROM json_each(?6)))
       ON CONFLICT DO NOTHING`,
    ).bind(tokenHash, today, races, at, RaceState.ON, hadJson),
    // Off those crews, their reminders waiting are moot; and what staff
    // last did to a race they've now changed themselves isn't news.
    ...(was === null
      ? []
      : [
          dropCrewAlerts(env, leaving, was.id),
          dropCrewAlerts(env, changed, was.id, [PLACED_KIND]),
        ]),
    ...dropping,
  ])
  return await crewReply(env, request, today, tokenHash)
}

/**
 * Lets a new volunteer in, or says why not: the day's caps, for the whole
 * site and for one internet connection, then Cloudflare's bot check.
 * Without the check set up, only the site on this computer takes new
 * volunteers. Gives the code for where they signed up from.
 */
async function letIn(
  request: Request,
  env: Env,
  check: unknown,
  now: Date,
  humanCheck: HumanCheck,
): Promise<string> {
  const ip = request.headers.get(Header.CONNECTING_IP)
  const key = await todaysKey(env, trackDate(now))
  const cameFrom = await hexDigest(`${key}|crew|${ip ?? ''}`, PLACE_BYTES)
  const [all, here] = await env.DB.batch<{ n: number }>([
    env.DB.prepare(
      'SELECT COUNT(*) AS n FROM volunteer WHERE created_at > ?',
    ).bind(new Date(now.getTime() - DAY_MS).toISOString()),
    // The day's key makes a new code each day: only today's match.
    env.DB.prepare(
      'SELECT COUNT(*) AS n FROM volunteer WHERE came_from = ?',
    ).bind(cameFrom),
  ])
  if ((all.results[0]?.n ?? 0) >= MAX_NEW_A_DAY) {
    throw new Problem(429, CrewProblem.BUSY)
  }
  if ((here.results[0]?.n ?? 0) >= MAX_NEW_FROM_ONE_PLACE) {
    throw new Problem(429, CrewProblem.BUSY_HERE)
  }
  const secret = env.TURNSTILE_SECRET
  if (!secret) {
    if (isLocal(request)) return cameFrom
    throw new Problem(503, CrewProblem.NOT_SET_UP)
  }
  const human =
    typeof check === 'string' &&
    check !== '' &&
    check.length <= MAX_CHECK &&
    (await humanCheck(check, secret, ip))
  if (!human) throw new Problem(403, CrewProblem.NOT_HUMAN)
  return cameFrom
}

const NEW_ROUTE = adminRoute(NEW_VOLUNTEERS_PATH)
const LIST_ROUTE = adminRoute(VOLUNTEER_LIST_PATH)
const REVIEW_ROUTE = new RegExp(
  `^${adminRoute(VOLUNTEERS_PATH)}/(\\d+)/(${Review.APPROVE}|${Review.DENY})$`,
)
const ONE_ROUTE = new RegExp(`^${adminRoute(VOLUNTEERS_PATH)}/(\\d+)$`)

/**
 * Whether a race lead may reach this admin address: they approve too, and
 * see the whole list to fill their races (user, 2026-12-31).
 */
export const isVolunteerAdmin = (route: string) =>
  route === NEW_ROUTE ||
  route === LIST_ROUTE ||
  REVIEW_ROUTE.test(route) ||
  ONE_ROUTE.test(route)

/** SQL for what staff see of volunteer `v`, with races from `?1`. */
const staffColumns = (coming = false) => `v.id, v.first_name, v.last_name,
  v.phone, v.created_at, v.signed_up_in, v.home_track, v.zip,
  ${racesOnFor('?1', coming)} AS races`

/** What staff see of a volunteer, from a row of staffColumns. */
const staffVolunteer = (row: Record<string, unknown>): StaffVolunteer => ({
  id: row.id as number,
  name: staffName(row.first_name as string, row.last_name as string),
  phone: row.phone as string,
  signedUp: row.created_at as string,
  signedUpIn: (row.signed_up_in as SignedUpIn | null) ?? null,
  races: JSON.parse(row.races as string) as string[],
  homeTrack: (row.home_track as HomeTrack | null) ?? null,
  zip: (row.zip as string | null) ?? null,
  miles: row.zip === null ? null : milesFromTrack(row.zip as string),
})

/** New volunteers, oldest first, with what staff should look at. */
async function newVolunteers(env: Env, today: string): Promise<NewVolunteer[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${staffColumns()},
       EXISTS (SELECT 1 FROM volunteer o WHERE o.phone = v.phone AND o.id != v.id) AS same_phone,
       (SELECT json_group_array(json_array(o.id, o.first_name, o.last_name))
        FROM volunteer o WHERE ${takenOverBy('v', 'o')}) AS takes_over,
       EXISTS (SELECT 1 FROM volunteer a WHERE ${takenOverBy('a', 'v')}) AS in_app_too,
       EXISTS (SELECT 1 FROM volunteer o WHERE o.came_from = v.came_from AND o.id != v.id) AS same_place
     FROM volunteer v WHERE v.state = ?2
     ORDER BY v.created_at, v.id`,
  )
    .bind(today, VolunteerState.NEW)
    .all<Record<string, unknown>>()
  return results.map((row) => {
    const volunteer = staffVolunteer(row)
    const takesOver = (
      JSON.parse(row.takes_over as string) as [number, string, string][]
    ).map(([id, first, last]) => ({ id, name: staffName(first, last) }))
    const warnings: VolunteerWarning[] = []
    if (takesOver.length > 0) warnings.push(VolunteerWarning.TAKES_OVER)
    else if (row.in_app_too === 1) warnings.push(VolunteerWarning.IN_APP_TOO)
    else if (row.same_phone === 1) warnings.push(VolunteerWarning.SAME_PHONE)
    if (row.same_place === 1) warnings.push(VolunteerWarning.SAME_PLACE)
    if (volunteer.races.length > MANY_RACES) {
      warnings.push(VolunteerWarning.MANY_RACES)
    }
    return { ...volunteer, warnings, takesOver }
  })
}

/**
 * Everyone on the volunteer list but the denied, by name, with the races
 * they're coming to: one they can't make leaves them needing a race.
 */
async function volunteerList(
  env: Env,
  today: string,
): Promise<ListedVolunteer[]> {
  const { results } = await env.DB.prepare(
    `SELECT ${staffColumns(true)}, v.email, v.likes, v.state,
       (SELECT COUNT(*) FROM crew c
         JOIN race r ON r.race_date = c.race_date AND r.state = ?3
         WHERE c.volunteer_id = v.id AND c.race_date < ?1
           AND c.answer IS NOT ?4) AS helped
     FROM volunteer v WHERE v.state != ?2
     ORDER BY v.first_name COLLATE NOCASE, v.last_name COLLATE NOCASE, v.id`,
  )
    .bind(today, VolunteerState.DENIED, RaceState.ON, CrewAnswer.NO)
    .all<Record<string, unknown>>()
  return results.map((row) => ({
    ...staffVolunteer(row),
    firstName: row.first_name as string,
    lastName: row.last_name as string,
    email: (row.email as string | null) ?? null,
    likes: JSON.parse(row.likes as string) as Job[],
    isNew: row.state === VolunteerState.NEW,
    helped: row.helped as number,
  }))
}

/**
 * Staff's volunteer routes: the new ones, and approving or denying one.
 * Denying takes them off every race and keeps the record, so neither the
 * phone nor its number signs up again.
 */
export async function volunteersAdmin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
): Promise<Response | null> {
  const today = trackDate(now)
  if (route === NEW_ROUTE) {
    allow(request, Method.GET)
    return reply({ volunteers: await newVolunteers(env, today) })
  }
  if (route === LIST_ROUTE) {
    allow(request, Method.GET)
    return reply({ volunteers: await volunteerList(env, today) })
  }
  const one = ONE_ROUTE.exec(route)
  if (one) {
    // Race leads as admins (user, 2027-01-01: "manage all volunteers"). A
    // denied one stays as it is, so its phone and number stay closed.
    allow(request, Method.POST, Method.DELETE)
    const id = Number(one[1])
    const onList = await env.DB.prepare(
      'SELECT 1 FROM volunteer WHERE id = ? AND state != ?',
    )
      .bind(id, VolunteerState.DENIED)
      .first()
    if (onList === null) throw new Problem(404, CrewProblem.NO_VOLUNTEER)
    if (request.method === Method.DELETE) {
      // Off the list as when they leave it themselves: they may sign up
      // again. Each step checks they're still not denied, as another staff
      // member may deny them after this looked.
      const done = await env.DB.batch(removeVolunteer(env, id, notDenied(id)))
      // Denied since it looked: left as it is, and not said to be gone.
      if (done.at(-1)?.meta.changes === 0) {
        throw new Problem(404, CrewProblem.NO_VOLUNTEER)
      }
    } else {
      const read = readDetails(await body(request))
      if ('problem' in read) throw new Problem(400, read.problem)
      const { firstName, lastName, phone, email, likes } = read.details
      // Staff's word, so an approved volunteer stays approved.
      await env.DB.prepare(
        `UPDATE volunteer SET first_name = ?, last_name = ?, phone = ?,
           email = ?, likes = ? WHERE id = ? AND state != ?`,
      )
        .bind(
          firstName,
          lastName,
          phone,
          email,
          JSON.stringify(likes),
          id,
          VolunteerState.DENIED,
        )
        .run()
    }
    return reply({ volunteers: await volunteerList(env, today) })
  }
  const review = REVIEW_ROUTE.exec(route)
  if (!review) return null
  allow(request, Method.POST)
  const id = Number(review[1])
  const known = await env.DB.prepare('SELECT 1 FROM volunteer WHERE id = ?')
    .bind(id)
    .first()
  if (known === null) throw new Problem(404, CrewProblem.NO_VOLUNTEER)
  const at = now.toISOString()
  if (review[2] === Review.APPROVE) {
    // "Approve and move" on a sign-up made in the app takes over the ones
    // staff were shown with the same number, made elsewhere: their races
    // are merged into this one's, none lost (user, 2027-01-01), and they go
    // ("Yes, on approval"). A race only they had comes with its job and
    // answer; on a race both have, this one's job and answer come first.
    // Their Yes comes too where this one hasn't answered, but not their No:
    // picking a race again is their newer word ("Coming").
    // "Approve only" sends none and keeps both, for two people sharing a
    // number (user, 2027-01-01: "Add 'Approve only'").
    const sent = (await body(request)).takeOver
    const shown = new Set(
      Array.isArray(sent) ? sent.filter(Number.isInteger) : [],
    )
    const { results: qualifying } = await env.DB.prepare(
      `SELECT o.id, o.first_name, o.last_name FROM volunteer v
       JOIN volunteer o ON ${takenOverBy('v', 'o')} WHERE v.id = ?`,
    )
      .bind(id)
      .all<{ id: number; first_name: string; last_name: string }>()
    const others = qualifying.filter((other) => shown.has(other.id))
    // One batch, all or nothing: a move that fails leaves this one new, to
    // be approved again. Each step of a move checks it still applies, and
    // the approval comes last, so the check sees this one still new.
    const moves = others.map((other) => {
      const guard = stillTakesOver(id, other.id)
      return [
        env.DB.prepare(
          `INSERT INTO crew (race_date, volunteer_id, job, answer, created_at)
             SELECT race_date, ?2, job, answer, created_at FROM crew
             WHERE volunteer_id = ?1 AND ${guard.sql}
             ON CONFLICT (race_date, volunteer_id) DO UPDATE SET
               job = COALESCE(crew.job, excluded.job),
               answer = COALESCE(
                 crew.answer, NULLIF(excluded.answer, '${CrewAnswer.NO}')
               )`,
        ).bind(other.id, ...guard.binds),
        // Their home track and zip too, as a pair, where this one has none
        // (it signed up before they were asked).
        env.DB.prepare(
          `UPDATE volunteer SET
             home_track = COALESCE(home_track,
               (SELECT home_track FROM volunteer WHERE id = ?1)),
             zip = CASE WHEN home_track IS NULL
               THEN (SELECT zip FROM volunteer WHERE id = ?1) ELSE zip END
           WHERE id = ?2 AND ${guard.sql}`,
        ).bind(other.id, ...guard.binds),
        ...removeVolunteer(env, other.id, guard),
      ]
    })
    const results = await env.DB.batch([
      ...moves.flat(),
      env.DB.prepare(
        `UPDATE volunteer SET state = ?, reviewed_at = ?, reviewed_by = ?
         WHERE id = ? AND state = ?`,
      ).bind(VolunteerState.APPROVED, at, email, id, VolunteerState.NEW),
    ])
    // Said of those this batch took over: each move's last step, deleting
    // the other, did something.
    let step = 0
    const moved = others.filter((_, i) => {
      step += moves[i].length
      return (results[step - 1]?.meta.changes ?? 0) > 0
    })
    return reply({
      volunteers: await newVolunteers(env, today),
      moved: moved.map((other) => staffName(other.first_name, other.last_name)),
    })
  } else {
    await env.DB.batch([
      ...dropReminders(env, id),
      env.DB.prepare('DELETE FROM crew WHERE volunteer_id = ?').bind(id),
      env.DB.prepare(
        // The name and number stay to keep them out; the email, the jobs
        // liked, the home track and zip keep nobody out, so they go.
        `UPDATE volunteer SET state = ?, reviewed_at = ?, reviewed_by = ?,
           email = NULL, likes = '[]', home_track = NULL, zip = NULL
         WHERE id = ?`,
      ).bind(VolunteerState.DENIED, at, email, id),
    ])
  }
  return reply({ volunteers: await newVolunteers(env, today) })
}

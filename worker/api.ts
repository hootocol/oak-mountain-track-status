import { RAIN_MEMORY_PATH } from '../shared/rainMemory'
import {
  FILE_NAME_HEADER,
  MEDIA_PATH,
  MediaProblem,
  descriptionProblem,
  uploadProblem,
} from '../shared/media'
import {
  addMedia,
  describeMedia,
  fileNameOf,
  mediaFile,
  mediaLibrary,
  removeMedia,
} from './media'
import { readMemory } from './rainMemory'
import { OUTLOOK_DAYS, OutlookPath } from '../shared/outlook'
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
import {
  ASK_PATH,
  AskProblem,
  HEAR_PATH,
  HearProblem,
  MAX_HEAR,
  MAX_HISTORY,
  MAX_SPEAK,
  SPEAK_PATH,
  SpeakProblem,
  type Turn,
  VOICE_PATH,
  type VoiceStatus,
  questionProblem,
  trackFacts,
} from '../shared/ask'
import { CALENDAR_PATH, raceCalendar } from '../shared/calendarFeed'
import { WeatherProblem } from '../shared/weatherCheck'
import { closureLog, type Closure } from '../shared/closures'
import { practiceTimesProblem } from '../shared/practice'
import {
  postponedToProblem,
  RacePoints,
  isRacePoints,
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
import { readWeather, weatherUrl, type Weather } from '../shared/weather'
import { alertStatements, siteKey } from './alerts'
import { claudeAsker, claudeClient, type Asker } from './ask'
import { aiHearer, type Hearer } from './hear'
import {
  aiSpeaker,
  isAllowanceUsedUp,
  type AiRunner,
  type Speaker,
} from './speak'
import { QUESTIONS_PATH } from '../shared/questionLog'
import {
  FEEDBACK_ADMIN_PATH,
  FEEDBACK_LIMITS,
  FEEDBACK_PATH,
  FeedbackProblem,
  feedbackProblem,
  type FeedbackKind,
} from '../shared/feedback'
import { adminEmail, type AuthEnv, type KeysFor } from './auth'
import { readPlanned, setPlanned } from './outlook'
import { keepQuestion, questionLog } from './questions'
import { feedbackLog, keepFeedback } from './feedback'
import { readAccuracy } from './accuracy'
import { otherRaces } from './usaBmx'
import { ACCURACY_PATH } from '../shared/forecastAccuracy'
import {
  adminAlerts,
  answerWeather,
  forgetIfUnused,
  weatherCard,
} from './trackDays'
import { isBrowserKey, publicKeyOf } from './webPush'

export interface Env extends AuthEnv {
  DB: D1Database
  /** The site's key for alerts (VAPID), a JWK, set as a secret (D28). */
  VAPID_KEY?: string
  /** For rider questions (D31), set as a secret; questions are off without it. */
  ANTHROPIC_API_KEY?: string
  /** Cloudflare's Workers AI, for Moto's voice (D31). */
  AI?: AiRunner
  /** The photo library's files (D39), in R2; it's off until R2 is. */
  MEDIA?: R2Bucket
}

export interface Deps {
  now?: () => Date
  keysFor?: KeysFor
  /** Answers rider questions; Claude, when the key is set. */
  ask?: Asker
  /** The weather at the track; Open-Meteo's, by default. */
  weather?: () => Promise<Weather | null>
  /** Reads answers aloud; Moto's voice on Workers AI, when it's bound. */
  speak?: Speaker
  /** Turns what a rider said into text; Whisper on Workers AI, when it's bound. */
  hear?: Hearer
}

/** Questions a day (D31), each visitor's and the whole site's, to keep the bill small. */
export const ASK_LIMITS = { visitor: 20, site: 300 } as const

/** Answers read aloud a day (D31): about a cent each past Cloudflare's free allowance. */
export const SPEAK_LIMITS = { visitor: 20, site: 150 } as const

/** Something with a daily limit, counted in its own table. */
interface DailyUse {
  table: string
  date: string
  count: string
  limits: { visitor: number; site: number }
  visitorLimit: string
  siteLimit: string
}

const QUESTIONS: DailyUse = {
  table: 'ask_count',
  date: 'ask_date',
  count: 'asks',
  limits: ASK_LIMITS,
  visitorLimit: AskProblem.VISITOR_LIMIT,
  siteLimit: AskProblem.SITE_LIMIT,
}

const FEEDBACKS: DailyUse = {
  table: 'feedback_count',
  date: 'feedback_date',
  count: 'sends',
  limits: FEEDBACK_LIMITS,
  visitorLimit: FeedbackProblem.VISITOR_LIMIT,
  siteLimit: FeedbackProblem.SITE_LIMIT,
}

/** Times a rider talks to Moto a day (D31); a fraction of a cent each. */
export const HEAR_LIMITS = { visitor: 40, site: 400 } as const

const HEARS: DailyUse = {
  table: 'hear_count',
  date: 'hear_date',
  count: 'hears',
  limits: HEAR_LIMITS,
  visitorLimit: HearProblem.LIMIT,
  siteLimit: HearProblem.LIMIT,
}

const READS: DailyUse = {
  table: 'read_count',
  date: 'read_date',
  count: 'reads',
  limits: SPEAK_LIMITS,
  visitorLimit: SpeakProblem.LIMIT,
  siteLimit: SpeakProblem.LIMIT,
}

/** Questions can be about races this far back, such as "when was the last race?". */
const ASK_DAYS_BACK = 365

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
  TOO_BIG: 'That is too much to send at once.',
} as const

/** The most any request body may be, but a recording's (D31). */
const MAX_BODY = 64 * 1024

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
  {
    now = () => new Date(),
    keysFor,
    ask,
    weather = () => forecast(env, now()),
    speak,
    hear,
  }: Deps = {},
): Promise<Response> {
  try {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/admin/api/')) {
      const email = await adminEmail(request, env, keysFor)
      if (email === null) throw new Problem(403, ApiProblem.SIGN_IN)
      return await admin(
        request,
        env,
        email,
        now(),
        pathname.slice(10),
        weather,
      )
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
    const askerOf = () =>
      ask ??
      (env.ANTHROPIC_API_KEY
        ? claudeAsker(claudeClient(env.ANTHROPIC_API_KEY))
        : null)
    const hearerOf = () => hear ?? (env.AI ? aiHearer(env.AI) : null)
    const speakerOf = () => speak ?? (env.AI ? aiSpeaker(env.AI) : null)
    if (pathname === VOICE_PATH) {
      if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
      return reply(
        await voiceStatus(request, env, now(), {
          ask: askerOf() !== null,
          hear: hearerOf() !== null,
          speak: speakerOf() !== null,
        }),
      )
    }
    if (pathname === ASK_PATH) {
      if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
      guardChange(request)
      const asker = askerOf()
      if (asker === null) throw new Problem(503, AskProblem.OFF)
      return reply({
        answer: await answer(request, env, now(), asker, weather),
      })
    }
    if (pathname === FEEDBACK_PATH) {
      if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
      guardChange(request)
      const { message, kind, page } = await body(request)
      const problem = feedbackProblem(message, kind)
      if (problem) throw new Problem(400, problem)
      const at = now()
      await countUse(FEEDBACKS, request, env, trackDate(at))
      await keepFeedback(
        env,
        at,
        String(message),
        (kind ?? null) as FeedbackKind | null,
        page,
      )
      return reply({ sent: true })
    }
    if (pathname === HEAR_PATH) {
      if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
      guardChange(request)
      const hearer = hearerOf()
      if (hearer === null) throw new Problem(503, HearProblem.OFF)
      return reply({ text: await listenTo(request, env, now(), hearer) })
    }
    if (pathname === SPEAK_PATH) {
      if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
      guardChange(request)
      const speaker = speakerOf()
      if (speaker === null) throw new Problem(503, SpeakProblem.OFF)
      return await readAloud(request, env, now(), speaker)
    }
    if (pathname === VISIT_PATH) {
      if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
      guardOrigin(request)
      await countVisit(request, env, trackDate(now()))
      return new Response(null, { status: 204 })
    }
    if (pathname === RAIN_MEMORY_PATH) {
      if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
      return reply({ memory: await readMemory(env, now()) })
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

/** The questions' admin route, under /admin/api. */
const QUESTIONS_ROUTE = QUESTIONS_PATH.slice('/admin/api'.length)
/** Feedback's admin route, under /admin/api (user, 2026-12-13). */
const FEEDBACK_ROUTE = FEEDBACK_ADMIN_PATH.slice('/admin/api'.length)
/** Forecast accuracy's admin route, under /admin/api (D36). */
const ACCURACY_ROUTE = ACCURACY_PATH.slice('/admin/api'.length)
/** The 7-day forecast's admin route, under /admin/api. */
const OUTLOOK_ROUTE = OutlookPath.ADMIN.slice('/admin/api'.length)
/** The photo library's admin route, under /admin/api (D39). */
const MEDIA_ROUTE = MEDIA_PATH.slice('/admin/api'.length)
/** One file in the library, and the file itself. */
const MEDIA_ITEM_ROUTE = new RegExp(`^${MEDIA_ROUTE}/([0-9]+)$`)
const MEDIA_FILE_ROUTE = new RegExp(`^${MEDIA_ROUTE}/([0-9]+)/file$`)

async function admin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
  weather: () => Promise<Weather | null>,
): Promise<Response> {
  // A file added to the library comes as itself, not as JSON.
  const isUpload = route === MEDIA_ROUTE && request.method === 'POST'
  if (request.method !== 'GET') {
    if (isUpload) guardOrigin(request)
    else guardChange(request)
  }
  if (route === MEDIA_ROUTE || route.startsWith(`${MEDIA_ROUTE}/`)) {
    return await mediaRoute(request, env, email, now, route)
  }
  if (route === '/weather') {
    if (request.method === 'GET')
      return reply(await weatherCard(env, now, weather))
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const answer = await answerWeather(env, now, await body(request))
    if (answer === null) throw new Problem(400, WeatherProblem.ANSWER)
    return reply({ answer })
  }
  if (route === '/alerts') {
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const state = await adminAlerts(env, now, await body(request))
    if (state === null) throw new Problem(400, PushProblem.SUBSCRIPTION)
    return reply(state)
  }
  const raceRoute = /^\/races\/([^/]+)$/.exec(route)
  const stateRoute = /^\/races\/([^/]+)\/state$/.exec(route)

  if (route === ACCURACY_ROUTE) {
    if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
    return reply({ days: await readAccuracy(env, trackDate(now)) })
  }
  if (route === OUTLOOK_ROUTE) {
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const problem = await setPlanned(
      env,
      trackDate(now),
      email,
      now,
      await body(request),
    )
    if (problem) throw new Problem(400, problem)
    return reply({
      planned: await readPlanned(env, addDays(trackDate(now), 1)),
    })
  }
  if (route === FEEDBACK_ROUTE) {
    if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
    return reply(await feedbackLog(env, now))
  }
  if (route === QUESTIONS_ROUTE) {
    if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
    return reply(await questionLog(env, now))
  }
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
    const { dates, practiceStart, practiceEnd, clinic, name, fee, points } =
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
      raceDetailsProblem(name, fee, points)
    if (problem) throw new Problem(400, problem)
    // Missing means none: saving a race sets all of it.
    const raceName = typeof name === 'string' ? name.trim() : null
    const raceFee = typeof fee === 'number' ? fee : null
    // Missing (a page from before points) keeps what's set; a new race
    // is single, like a local race.
    const racePoints = isRacePoints(points) ? points : null
    const { start = null, end = null } = (clinic ?? {}) as Partial<Clinic>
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
          practiceStart,
          practiceEnd,
          start,
          end,
          raceName,
          raceFee,
          racePoints,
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
        `INSERT INTO race (race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee, points, makeup_for)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(
        moveTo,
        race.practiceStart,
        race.practiceEnd,
        race.clinic?.start ?? null,
        race.clinic?.end ?? null,
        race.name,
        race.fee,
        race.points,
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
    // Only riders' topics: an admin's alerts on the same phone stay (D32).
    const riderTopics = env.DB.prepare(
      `DELETE FROM push_topic WHERE endpoint = ? AND topic IN (${RIDER_TOPICS.map(() => '?').join(', ')})`,
    ).bind(endpoint, ...RIDER_TOPICS)
    await env.DB.batch(
      topics.length === 0
        ? [riderTopics, forgetIfUnused(env, endpoint)]
        : [
            env.DB.prepare(
              `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT (endpoint) DO UPDATE SET
                 p256dh = excluded.p256dh, auth = excluded.auth`,
            ).bind(endpoint, keys.p256dh, keys.auth, now.toISOString()),
            riderTopics,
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

const RIDER_TOPICS = ALERT_TOPICS.map((t) => t.topic)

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

/** The photo library (D39): list, add, describe, show and delete. */
async function mediaRoute(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
): Promise<Response> {
  const bucket = env.MEDIA
  if (!bucket) throw new Problem(503, MediaProblem.OFF)
  if (route === MEDIA_ROUTE) {
    if (request.method === 'GET') return reply(await mediaLibrary(env))
    if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
    const contentType = request.headers.get('Content-Type') ?? ''
    const bytes = Number(request.headers.get('Content-Length') ?? 0)
    const problem = uploadProblem(contentType, bytes)
    if (problem === MediaProblem.TYPE) throw new Problem(415, problem)
    if (problem === MediaProblem.EMPTY || !request.body) {
      throw new Problem(400, MediaProblem.EMPTY)
    }
    if (problem) throw new Problem(413, problem)
    const item = await addMedia(env, bucket, {
      now,
      email,
      contentType,
      bytes,
      body: request.body,
      fileName: fileNameOf(request.headers.get(FILE_NAME_HEADER)),
    })
    if (item === MediaProblem.FULL) throw new Problem(413, item)
    return reply({ item })
  }
  const file = MEDIA_FILE_ROUTE.exec(route)
  if (file) {
    if (request.method !== 'GET') throw new Problem(405, ApiProblem.METHOD)
    const response = await mediaFile(env, bucket, Number(file[1]), request)
    if (response === null) throw new Problem(404, MediaProblem.NOT_FOUND)
    return response
  }
  const one = MEDIA_ITEM_ROUTE.exec(route)
  if (!one) throw new Problem(404, ApiProblem.NOT_FOUND)
  const id = Number(one[1])
  if (request.method === 'DELETE') {
    if (!(await removeMedia(env, bucket, id))) {
      throw new Problem(404, MediaProblem.NOT_FOUND)
    }
    return reply({ removed: id })
  }
  if (request.method !== 'POST') throw new Problem(405, ApiProblem.METHOD)
  const { description } = await body(request)
  const problem = descriptionProblem(description)
  if (problem) throw new Problem(400, problem)
  const item = await describeMedia(env, id, String(description))
  if (item === null) throw new Problem(404, MediaProblem.NOT_FOUND)
  return reply({ item })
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
  if (isBot(request.headers.get('User-Agent') ?? '')) return
  const visitor = await visitorOf(request, env, today)
  await env.DB.prepare(
    `INSERT INTO visitor_day (visit_date, visitor, visits) VALUES (?, ?, 1)
     ON CONFLICT (visit_date, visitor) DO UPDATE SET visits = visits + 1`,
  )
    .bind(today, visitor)
    .run()
}

/** Today's one-way code for a visitor (D26). */
async function visitorOf(
  request: Request,
  env: Env,
  today: string,
): Promise<string> {
  const agent = request.headers.get('User-Agent') ?? ''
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
  return oneWayCode(`${salt}|${address}|${agent}`)
}

/**
 * A rider's question (D31), answered from what the site knows right now, the
 * operator's guide and the USA BMX rulebook.
 */
async function answer(
  request: Request,
  env: Env,
  now: Date,
  ask: Asker,
  weather: () => Promise<Weather | null>,
): Promise<string> {
  const { question, history } = await body(request)
  const problem = questionProblem(question)
  if (problem) throw new Problem(400, problem)
  const today = trackDate(now)
  const turns = await conversation(env, today, history)
  await countUse(QUESTIONS, request, env, today)
  const [
    track,
    raceList,
    statusChanges,
    forecastNow,
    rulebook,
    planned,
    others,
  ] = await Promise.all([
    readTrack(env, today),
    races(env, addDays(today, -ASK_DAYS_BACK)),
    changes(env),
    weather(),
    rulebookText(env),
    readPlanned(env, today, OUTLOOK_DAYS + 1),
    // Without them, Moto still answers the rest.
    otherRaces(env, today).catch((error: unknown) => {
      console.error(
        "Other tracks' races weren't read:",
        (error as Error).message,
      )
      return null
    }),
  ])
  const facts = trackFacts({
    now,
    status: track.status,
    races: raceList,
    practice: track.practice,
    closures: recentClosures(closureLog(statusChanges), now),
    weather: forecastNow,
    planned,
    otherRaces: others,
  })
  const asked = String(question).trim()
  let reply: string
  try {
    reply = await ask({ facts, question: asked, rulebook, history: turns })
  } catch (error) {
    // The reason only: the question stays out of the logs.
    console.error(
      'No answer to a question:',
      error instanceof Error ? error.message : error,
    )
    await keepQuestion(env, now, asked, null).catch(notKept)
    throw new Problem(502, AskProblem.FAILED)
  }
  await rememberAnswer(env, today, reply)
  // For the admin page; a rider's answer doesn't wait on it working.
  await keepQuestion(env, now, asked, reply).catch(notKept)
  return reply
}

/**
 * The conversation a question brings with it (D31): the last few turns, each
 * answer one Moto gave, so nobody can put words in Moto's mouth.
 */
async function conversation(
  env: Env,
  today: string,
  history: unknown,
): Promise<Turn[]> {
  if (history === undefined) return []
  const wrong = () => new Problem(400, AskProblem.HISTORY)
  if (!Array.isArray(history) || history.length > MAX_HISTORY) throw wrong()
  const turns = history.map((turn: unknown) => {
    const { question, answer } = (turn ?? {}) as Record<string, unknown>
    if (questionProblem(question) || typeof answer !== 'string') throw wrong()
    return { question: String(question).trim(), answer: answer.trim() }
  })
  const known = await Promise.all(
    turns.map((turn) => isMotosAnswer(env, today, turn.answer)),
  )
  if (!known.every(Boolean)) throw wrong()
  return turns
}

/**
 * What a rider said, as text (D31). The recording is only passed on to be
 * turned into text, never stored or logged, as a child's voice must not be.
 */
async function listenTo(
  request: Request,
  env: Env,
  now: Date,
  hear: Hearer,
): Promise<string> {
  const { audio } = await body(request, MAX_HEAR + 1024)
  // "UklGR" is how a WAV file's "RIFF" starts, in base64.
  if (
    typeof audio !== 'string' ||
    !audio.startsWith('UklGR') ||
    audio.length > MAX_HEAR
  ) {
    throw new Problem(400, HearProblem.AUDIO)
  }
  await countUse(HEARS, request, env, trackDate(now))
  let text: string
  try {
    text = await hear(audio)
  } catch (error) {
    // The reason only: what was said stays out of the logs.
    console.error(
      "Couldn't hear a rider:",
      error instanceof Error ? error.message : error,
    )
    if (isAllowanceUsedUp(error)) await noteUsedUp(env, now)
    throw new Problem(502, HearProblem.FAILED)
  }
  if (text === '') throw new Problem(422, HearProblem.NOTHING)
  return text
}

/** A one-way code for an answer, so it can be known again without keeping it. */
async function answerHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text.trim()),
  )
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/** Keeping a question for the admin page failed: the reason only, never the question. */
const notKept = (error: unknown) =>
  console.error(
    "A question couldn't be kept:",
    error instanceof Error ? error.message : error,
  )

/** Notes an answer as Moto's, for reading aloud today and tomorrow. */
async function rememberAnswer(env: Env, today: string, text: string) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM answer_given WHERE answer_date < ?').bind(
      addDays(today, -1),
    ),
    env.DB.prepare(
      'INSERT OR IGNORE INTO answer_given (answer_date, hash) VALUES (?, ?)',
    ).bind(today, await answerHash(text)),
  ])
}

/** Whether Moto gave this answer today or yesterday (past midnight, still on screen). */
async function isMotosAnswer(env: Env, today: string, text: string) {
  const found = await env.DB.prepare(
    'SELECT 1 AS found FROM answer_given WHERE answer_date >= ? AND hash = ?',
  )
    .bind(addDays(today, -1), await answerHash(text))
    .first()
  return found !== null
}

/**
 * Counts a question or a read against today's limits, or turns it away. The
 * check and the count are one statement, so ones sent all at once can't each
 * slip in under the limit. Only ones let through count, so one visitor going
 * past their limit doesn't use up everyone else's.
 */
async function countUse(
  use: DailyUse,
  request: Request,
  env: Env,
  today: string,
) {
  const { table, date, count, limits } = use
  const visitor = await visitorOf(request, env, today)
  const [, counted] = await env.DB.batch<{ n: number }>([
    env.DB.prepare(`DELETE FROM ${table} WHERE ${date} <> ?`).bind(today),
    env.DB.prepare(
      `INSERT INTO ${table} (${date}, visitor, ${count})
       SELECT ?1, ?2, 1
       WHERE ${roomLeft(use)}
       ON CONFLICT (${date}, visitor) DO UPDATE SET ${count} = ${count} + 1
       RETURNING ${count} AS n`,
    ).bind(today, visitor, limits.site, limits.visitor),
  ])
  if (counted.results.length > 0) return
  const mine = await env.DB.prepare(
    `SELECT ${count} AS n FROM ${table} WHERE ${date} = ? AND visitor = ?`,
  )
    .bind(today, visitor)
    .first<{ n: number }>()
  throw new Problem(
    429,
    (mine?.n ?? 0) >= limits.visitor ? use.visitorLimit : use.siteLimit,
  )
}

/** An answer read aloud in Moto's voice (D31): MP3, as it's made. */
async function readAloud(
  request: Request,
  env: Env,
  now: Date,
  speak: Speaker,
): Promise<Response> {
  const { text } = await body(request)
  const words = typeof text === 'string' ? text.trim() : ''
  if (words === '' || words.length > MAX_SPEAK) {
    throw new Problem(400, SpeakProblem.TEXT)
  }
  const today = trackDate(now)
  if (!(await isMotosAnswer(env, today, words))) {
    throw new Problem(403, SpeakProblem.UNKNOWN)
  }
  // Counted before the voice is made, so a read that fails still counts.
  await countUse(READS, request, env, today)
  try {
    return new Response(await speak(words), {
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    // The reason only: the answer stays out of the logs.
    console.error(
      "Couldn't read an answer aloud:",
      error instanceof Error ? error.message : error,
    )
    if (isAllowanceUsedUp(error)) await noteUsedUp(env, now)
    throw new Problem(502, SpeakProblem.FAILED)
  }
}

/** The day by UTC, which is when Workers AI's free allowance starts again. */
const utcDate = (now: Date) => now.toISOString().slice(0, 10)

/**
 * Notes that Workers AI turned the site away for today's allowance (D31). A
 * failure here is only logged: the rider still hears why nothing came back.
 */
async function noteUsedUp(env: Env, now: Date) {
  const day = utcDate(now)
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM ai_used_up WHERE used_date <> ?').bind(day),
      env.DB.prepare(
        'INSERT OR IGNORE INTO ai_used_up (used_date) VALUES (?)',
      ).bind(day),
    ])
  } catch (error) {
    console.error(
      "Couldn't note the AI allowance used up:",
      error instanceof Error ? error.message : error,
    )
  }
}

/**
 * Whether asking out loud and Talk to Moto can work for this visitor right
 * now (D31), so the page offers only what works: what's switched on, today's
 * limits not reached, and Workers AI not out of today's allowance.
 */
async function voiceStatus(
  request: Request,
  env: Env,
  now: Date,
  on: { ask: boolean; hear: boolean; speak: boolean },
): Promise<VoiceStatus> {
  const off = { hear: false, talk: false }
  if (!on.ask || !on.hear) return off
  const usedUp = await env.DB.prepare(
    'SELECT 1 AS found FROM ai_used_up WHERE used_date = ?',
  )
    .bind(utcDate(now))
    .first()
  if (usedUp !== null) return off
  const today = trackDate(now)
  const visitor = await visitorOf(request, env, today)
  const [asks, hears, reads] = await Promise.all(
    [QUESTIONS, HEARS, READS].map((use) => hasRoom(use, env, today, visitor)),
  )
  const hear = asks && hears
  return { hear, talk: hear && on.speak && reads }
}

/** Whether today's limits leave room for one more, for this visitor. */
async function hasRoom(
  use: DailyUse,
  env: Env,
  today: string,
  visitor: string,
): Promise<boolean> {
  const room = await env.DB.prepare(`SELECT ${roomLeft(use)} AS room`)
    .bind(today, visitor, use.limits.site, use.limits.visitor)
    .first<{ room: number }>()
  return room?.room === 1
}

/**
 * Whether today's limits leave room for one more (SQL), the one rule both
 * counting and asking use: ?1 today, ?2 the visitor, ?3 and ?4 the site's and
 * a visitor's limits.
 */
const roomLeft = ({ table, date, count }: DailyUse) =>
  `((SELECT COALESCE(SUM(${count}), 0) FROM ${table} WHERE ${date} = ?1) < ?3
     AND COALESCE(
       (SELECT ${count} FROM ${table} WHERE ${date} = ?1 AND visitor = ?2), 0
     ) < ?4)`

/**
 * The closures that ended in the last ASK_DAYS_BACK days, newest first, and always the
 * latest: enough for "when was it last closed?" without a list that grows
 * every year.
 */
function recentClosures(closures: Closure[], now: Date): Closure[] {
  const since = new Date(
    now.getTime() - ASK_DAYS_BACK * 24 * 60 * 60 * 1000,
  ).toISOString()
  return closures.filter(
    (closure, i) => i === 0 || closure.to === null || closure.to >= since,
  )
}

/** The newest edition of the USA BMX rulebook, or null when none is loaded. */
async function rulebookText(env: Env): Promise<string | null> {
  const { results } = await env.DB.prepare(
    `SELECT body FROM rulebook_part
     WHERE edition = (SELECT MAX(edition) FROM rulebook_part) ORDER BY part`,
  ).all<{ body: string }>()
  return results.length ? results.map((r) => r.body).join('') : null
}

/** Past this, a question goes without the weather rather than wait. */
const WEATHER_TIMEOUT_MS = 3000

/**
 * Open-Meteo's reply for the track (D7), or null when it can't be read,
 * logging why (user, 2026-12-13: the admin sometimes had none), for
 * `npx wrangler tail`.
 */
export async function weatherReply(): Promise<unknown> {
  try {
    const response = await fetch(weatherUrl(), {
      signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS),
    })
    if (response.ok) return await response.json()
    console.warn(`Weather not read: Open-Meteo replied ${response.status}`)
  } catch (error) {
    console.warn(
      `Weather not read: ${error instanceof Error ? error.name : 'unknown'}`,
    )
  }
  return null
}

/**
 * The weather at the track, its rain and chance of rain raised to what
 * recent forecast runs saw (user, 2026-12-13); null when Open-Meteo can't be
 * read. Without what's remembered, the forecast alone.
 */
export async function forecast(
  env: Env,
  now: Date = new Date(),
): Promise<Weather | null> {
  const [reply, memory] = await Promise.all([
    weatherReply(),
    readMemory(env, now).catch((error: unknown) => {
      console.error(
        "Remembered forecasts weren't read:",
        (error as Error).message,
      )
      return null
    }),
  ])
  return reply === null ? null : readWeather(reply, memory)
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

/** The JSON sent, turned away unread when it's bigger than any real one. */
async function body(
  request: Request,
  limit = MAX_BODY,
): Promise<Record<string, unknown>> {
  if (Number(request.headers.get('Content-Length') ?? 0) > limit) {
    throw new Problem(413, ApiProblem.TOO_BIG)
  }
  const text = await request.text()
  if (text.length > limit) throw new Problem(413, ApiProblem.TOO_BIG)
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null) {
      return value as Record<string, unknown>
    }
  } catch {
    // Falls through to the problem below.
  }
  throw new Problem(400, ApiProblem.JSON)
}

const track = (env: Env, now: Date) => readTrack(env, trackDate(now))

/**
 * The status, races from `today` on, today's practice, and the days of the
 * 7-day track forecast the operator set (D35), so they refresh with it.
 */
export async function readTrack(env: Env, today: string) {
  const [latest, practice, planned] = await Promise.all([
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
    readPlanned(env, addDays(today, 1)),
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
    planned,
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
  'race_date, practice_start, practice_end, clinic_start, clinic_end, name, fee, points, state, postponed_to'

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

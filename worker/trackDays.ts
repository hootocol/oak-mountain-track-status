import {
  ADMIN_ALERT_TOPICS,
  AdminAlertTopic,
  subscriptionProblem,
  pushAddress,
} from '../shared/alerts'
import { OutlookKind, outlookDays } from '../shared/outlook'
import { OpenChance, openChances, type DayChance } from '../shared/trackDrying'
import {
  WeatherAnswer,
  WeatherQuestion,
  type WeatherCard,
} from '../shared/weatherCheck'
import { TrackStatus } from '../shared/track'
import { addDays, trackDate, trackTimeOfDay } from '../shared/trackTime'
import type { Weather } from '../shared/weather'
import type { Env } from './api'
import { adminAlert } from './alerts'
import { isBrowserKey } from './webPush'

/**
 * The daily weather check (D32): each morning, yesterday's rain and today's
 * estimate go in the log (`track_day`), and the admins are alerted when the
 * estimate and the track's status disagree; at noon, a heads-up when
 * tomorrow looks wet. Run by the every-minute job; each check runs once a day.
 */
export const MORNING_CHECK = '06:00'
/** A morning check run late (the weather wouldn't come) logs, but alerts no one. */
export const MORNING_ALERT_UNTIL = '12:00'
/** The look at tomorrow: at noon, with time to act on it (user, 2026-12-13). */
export const AHEAD_CHECK = '12:00'
/** One run later than this (the weather wouldn't come) alerts no one. */
export const AHEAD_ALERT_UNTIL = '20:00'

type GetWeather = () => Promise<Weather | null>

/** Whether to ask, from today's estimate and the track's status. */
export function questionFor(
  chance: OpenChance | undefined,
  status: TrackStatus | null,
): WeatherQuestion | null {
  if (chance === OpenChance.LIKELY_CLOSED && status !== TrackStatus.CLOSED_WET)
    return WeatherQuestion.CLOSE
  if (chance === OpenChance.LIKELY_OPEN && status === TrackStatus.CLOSED_WET)
    return WeatherQuestion.REOPEN
  return null
}

const ANSWERS = new Set<string>(Object.values(WeatherAnswer))

const ALERT_TITLE: Record<WeatherQuestion, string> = {
  close: 'The track may be wet today',
  reopen: 'The track may be dry today',
}
const ALERT_ASK: Record<WeatherQuestion, string> = {
  close: "It isn't marked closed for wet. Close it?",
  reopen: "It's marked closed for wet. Reopen it?",
}

/** The track's status as last set; null before any. */
export async function latestStatus(env: Env): Promise<TrackStatus | null> {
  const row = await env.DB.prepare(
    'SELECT status FROM status_change ORDER BY id DESC LIMIT 1',
  ).first<{ status: TrackStatus }>()
  return row?.status ?? null
}

/** The every-minute job's part: the morning check and the look at tomorrow, when due. */
export async function runTrackDays(
  env: Env,
  {
    now = () => new Date(),
    weather,
  }: { now?: () => Date; weather: GetWeather },
): Promise<void> {
  const at = now()
  const today = trackDate(at)
  const clock = trackTimeOfDay(at)
  if (clock < MORNING_CHECK) return
  const done = await env.DB.prepare(
    'SELECT morning_at, ahead_at FROM track_day WHERE day_date = ?',
  )
    .bind(today)
    .first<{ morning_at: string | null; ahead_at: string | null }>()
  const morningDue = !done?.morning_at
  const aheadDue = clock >= AHEAD_CHECK && !done?.ahead_at
  if (!morningDue && !aheadDue) return
  // Not had: tried again next minute.
  const forecast = await weather()
  if (forecast === null) return
  const chances = openChances(forecast.rainDays, today)
  const todays = chances.find((c) => c.date === today)
  const tomorrows = chances.find((c) => c.date === addDays(today, 1))
  const statements: D1PreparedStatement[] = []

  if (morningDue) {
    const past = forecast.rainDays.filter((d) => d.date < today)
    const yesterday = past.at(-1)
    if (yesterday) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO track_day
             (day_date, rain_in, night_rain_in, high_f, sun_hours, wind_mph)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT (day_date) DO UPDATE SET rain_in = excluded.rain_in,
             night_rain_in = excluded.night_rain_in, high_f = excluded.high_f,
             sun_hours = excluded.sun_hours, wind_mph = excluded.wind_mph`,
        ).bind(
          yesterday.date,
          yesterday.rain,
          yesterday.nightRain,
          yesterday.high,
          yesterday.sunHours,
          yesterday.windMph,
        ),
      )
    }
    // The week's days already kept get the latest sunshine and wind, so days
    // kept before they were read (user, 2026-12-14) have them too; a day not
    // kept isn't started here.
    for (const before of past.slice(0, -1))
      statements.push(
        env.DB.prepare(
          `UPDATE track_day SET sun_hours = COALESCE(?, sun_hours),
             wind_mph = COALESCE(?, wind_mph)
           WHERE day_date = ?`,
        ).bind(before.sunHours, before.windMph, before.date),
      )
    statements.push(
      env.DB.prepare(
        `INSERT INTO track_day (day_date, chance, why, morning_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (day_date) DO UPDATE SET chance = excluded.chance,
           why = excluded.why, morning_at = excluded.morning_at`,
      ).bind(
        today,
        todays?.chance ?? null,
        todays?.why ?? null,
        at.toISOString(),
      ),
    )
    const question = questionFor(todays?.chance, await latestStatus(env))
    if (question && todays && clock < MORNING_ALERT_UNTIL) {
      statements.push(
        ...adminAlert(
          env,
          at,
          AdminAlertTopic.WEATHER,
          `admin-weather-${today}`,
          ALERT_TITLE[question],
          `${todays.why} ${ALERT_ASK[question]}`,
        ),
      )
    }
  }

  if (aheadDue) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO track_day (day_date, ahead_at) VALUES (?, ?)
         ON CONFLICT (day_date) DO UPDATE SET ahead_at = excluded.ahead_at`,
      ).bind(today, at.toISOString()),
      // What riders see for tomorrow, to check later (D36): the operator's
      // forecast if set, else the weather's.
      env.DB.prepare(
        `INSERT INTO track_day (day_date, ahead_forecast)
         VALUES (?1, COALESCE(
           (SELECT forecast FROM track_forecast WHERE forecast_date = ?1), ?2))
         ON CONFLICT (day_date) DO UPDATE
           SET ahead_forecast = excluded.ahead_forecast`,
      ).bind(addDays(today, 1), weatherKind(chances, addDays(today, 1))),
    )
    if (
      tomorrows?.chance === OpenChance.LIKELY_CLOSED &&
      clock < AHEAD_ALERT_UNTIL
    ) {
      statements.push(
        ...adminAlert(
          env,
          at,
          AdminAlertTopic.WEATHER,
          `admin-weather-${tomorrows.date}-ahead`,
          'Tomorrow may be wet',
          tomorrows.why,
        ),
      )
    }
  }
  await env.DB.batch(statements)
}

/** The weather's forecast for `date` as riders see it, or null with none. */
function weatherKind(chances: readonly DayChance[], date: string) {
  const [day] = outlookDays(addDays(date, -1), chances, [])
  return day.kind === OutlookKind.UNKNOWN ? null : day.kind
}

/** The admin page's weather card: the chances, and what to ask. */
export async function weatherCard(
  env: Env,
  now: Date,
  weather: GetWeather,
): Promise<WeatherCard> {
  const today = trackDate(now)
  const [forecast, status, row] = await Promise.all([
    weather(),
    latestStatus(env),
    env.DB.prepare('SELECT answer FROM track_day WHERE day_date = ?')
      .bind(today)
      .first<{ answer: WeatherAnswer | null }>(),
  ])
  const chances = forecast ? openChances(forecast.rainDays, today) : []
  const answer = row?.answer ?? null
  const todays = chances.find((c) => c.date === today)
  return {
    chances,
    rainDays: (forecast?.rainDays ?? []).filter((day) => day.date >= today),
    question: answer ? null : questionFor(todays?.chance, status),
    answer,
  }
}

/** Keeps the operator's answer to today's question. */
export async function answerWeather(
  env: Env,
  now: Date,
  input: Record<string, unknown>,
): Promise<WeatherAnswer | null> {
  const { answer } = input
  if (typeof answer !== 'string' || !ANSWERS.has(answer)) return null
  await env.DB.prepare(
    `INSERT INTO track_day (day_date, answer) VALUES (?, ?)
     ON CONFLICT (day_date) DO UPDATE SET answer = excluded.answer`,
  )
    .bind(trackDate(now), answer)
    .run()
  return answer as WeatherAnswer
}

/** The admin's kinds, in the bell's order. */
const ADMIN_TOPICS = ADMIN_ALERT_TOPICS.map((t) => t.topic)

/**
 * The kinds of admin alerts `topics` asks for, in the bell's order, or null
 * if it asks for anything else. Pages from before the bell (user,
 * 2026-12-15) send `on` instead: true is every kind, false none.
 */
function adminTopicsAsked(
  input: Record<string, unknown>,
): AdminAlertTopic[] | null | undefined {
  const { topics, on } = input
  if (topics === undefined) {
    if (on === true) return ADMIN_TOPICS
    if (on === false) return []
    return undefined
  }
  if (
    !Array.isArray(topics) ||
    !topics.every((t) => (ADMIN_TOPICS as readonly unknown[]).includes(t))
  )
    return null
  return ADMIN_TOPICS.filter((t) => topics.includes(t))
}

/**
 * Admin alerts for this phone (D32): `topics` sets which kinds it gets (none
 * turns them off); left out, just says. Rider topics on the same phone are
 * left alone. Gives back null for a subscription that isn't a browser's, or
 * a kind that isn't the admin's.
 */
export async function adminAlerts(
  env: Env,
  now: Date,
  input: Record<string, unknown>,
  email: string,
): Promise<{ on: boolean; topics: AdminAlertTopic[] } | null> {
  if (subscriptionProblem({ ...input, topics: [] }) !== null) return null
  const asked = adminTopicsAsked(input)
  if (asked === null) return null
  const { keys } = input as { keys: { p256dh: string; auth: string } }
  if (!(await isBrowserKey(keys.p256dh))) return null
  const endpoint = pushAddress(input.endpoint as string)
  if (asked !== undefined) {
    // Only the admin's kinds: a rider's alerts on the same phone stay.
    const set = setTopics(env, now, endpoint, keys, ADMIN_TOPICS, asked)
    // Whose they are, so they stop when that person's taken off (PLAN item
    // 20). A phone shared by two admins is the last one's to turn on.
    await env.DB.batch(
      asked.length === 0
        ? set
        : [
            ...set,
            env.DB.prepare(
              `INSERT INTO admin_subscriber (endpoint, email) VALUES (?, ?)
               ON CONFLICT (endpoint) DO UPDATE SET email = excluded.email`,
            ).bind(endpoint, email.toLowerCase()),
          ],
    )
  }
  const { results } = await env.DB.prepare(
    'SELECT topic FROM push_topic WHERE endpoint = ?',
  )
    .bind(endpoint)
    .all<{ topic: string }>()
  const has = new Set(results.map((r) => r.topic))
  const topics = ADMIN_TOPICS.filter((t) => has.has(t))
  if (asked === undefined && topics.length > 0) {
    // Alerts turned on before phones were kept with an email become the
    // email of whoever first opens the admin on that phone.
    await env.DB.prepare(
      `INSERT INTO admin_subscriber (endpoint, email) VALUES (?, ?)
       ON CONFLICT (endpoint) DO NOTHING`,
    )
      .bind(endpoint, email.toLowerCase())
      .run()
  }
  return { on: topics.length > 0, topics }
}

/**
 * Gives a browser exactly `topics` from among `scope`, its other topics left
 * alone, so a phone's rider alerts and admin alerts stay apart (D32). With
 * none of any kind left, the site forgets it.
 */
export function setTopics(
  env: Env,
  now: Date,
  endpoint: string,
  keys: { p256dh: string; auth: string },
  scope: readonly string[],
  topics: readonly string[],
): D1PreparedStatement[] {
  const dropScope = env.DB.prepare(
    `DELETE FROM push_topic WHERE endpoint = ? AND topic IN (${scope.map(() => '?').join(', ')})`,
  ).bind(endpoint, ...scope)
  if (topics.length === 0) return [dropScope, forgetIfUnused(env, endpoint)]
  return [
    env.DB.prepare(
      `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (endpoint) DO UPDATE SET
         p256dh = excluded.p256dh, auth = excluded.auth`,
    ).bind(endpoint, keys.p256dh, keys.auth, now.toISOString()),
    dropScope,
    ...topics.map((topic) =>
      env.DB.prepare(
        'INSERT INTO push_topic (topic, endpoint) VALUES (?, ?)',
      ).bind(topic, endpoint),
    ),
  ]
}

/**
 * Stops admin alerts on every phone `email` turned them on for, leaving
 * that phone's rider alerts, and forgets a phone left with none.
 */
export function dropAdminAlerts(
  env: Env,
  email: string,
): D1PreparedStatement[] {
  const theirs = 'SELECT endpoint FROM admin_subscriber WHERE email = ?'
  return [
    env.DB.prepare(
      `DELETE FROM push_topic WHERE endpoint IN (${theirs})
       AND topic IN (${ADMIN_TOPICS.map(() => '?').join(', ')})`,
    ).bind(email, ...ADMIN_TOPICS),
    env.DB.prepare(
      `DELETE FROM push_subscription WHERE endpoint IN (${theirs})
       AND NOT EXISTS (SELECT 1 FROM push_topic t
                       WHERE t.endpoint = push_subscription.endpoint)`,
    ).bind(email),
    env.DB.prepare('DELETE FROM admin_subscriber WHERE email = ?').bind(email),
  ]
}

/** Forgets a browser that no longer has any alerts. */
export function forgetIfUnused(
  env: Env,
  endpoint: string,
): D1PreparedStatement {
  return env.DB.prepare(
    `DELETE FROM push_subscription WHERE endpoint = ?1
     AND NOT EXISTS (SELECT 1 FROM push_topic WHERE endpoint = ?1)`,
  ).bind(endpoint)
}

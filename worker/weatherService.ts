import { Header } from '../shared/http'
import { SITE_USER_AGENT } from '../shared/place'
import {
  WEATHER_SERVICE_EVERY_MINUTES,
  WEATHER_SERVICE_FRESH_HOURS,
  WEATHER_SERVICE_URL,
  readWeatherServiceRun,
  weatherServiceHours,
  type WeatherServiceRun,
} from '../shared/weatherService'
import type { Env } from './api'

/** Past this, the Weather Service is asked again next minute. */
const TIMEOUT_MS = 5000

const before = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60_000)

/**
 * The Weather Service's forecast grid for the track, or null when it can't
 * be had, logging why for `npx wrangler tail`.
 */
export async function weatherServiceReply(): Promise<unknown> {
  try {
    const response = await fetch(WEATHER_SERVICE_URL, {
      headers: { [Header.USER_AGENT]: SITE_USER_AGENT },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (response.ok) return await response.json()
    console.warn(
      `Weather Service forecast not read: it replied ${response.status}`,
    )
  } catch (error) {
    console.warn(
      `Weather Service forecast not read: ${error instanceof Error ? error.name : 'unknown'}`,
    )
  }
  return null
}

/** Whether forecasters updated it recently enough to use (at `now`). */
const fresh = (run: WeatherServiceRun, now: Date) =>
  Date.parse(run.updated) >=
  before(now, WEATHER_SERVICE_FRESH_HOURS * 60).getTime()

/**
 * The every-minute job's part (user, 2027-01-01): keeps the Weather
 * Service's newest forecast every 30 minutes, in place of the last. One it
 * can't read, or one its forecasters haven't updated in 12 hours, isn't
 * kept, and it's asked again the next minute.
 */
export async function keepWeatherService(
  env: Env,
  now: Date,
  reply: () => Promise<unknown> = weatherServiceReply,
): Promise<void> {
  const recent = await env.DB.prepare(
    'SELECT 1 FROM weather_service_run WHERE fetched_at > ? LIMIT 1',
  )
    // Half a minute's slack: the every-minute job doesn't start on the second.
    .bind(before(now, WEATHER_SERVICE_EVERY_MINUTES - 0.5).toISOString())
    .first()
  if (recent) return
  const run = weatherServiceHours(await reply())
  if (run === null || !fresh(run, now)) return
  // An older copy than the one kept (the Weather Service can send one):
  // the kept one stays, and it's asked again in 30 minutes.
  const kept = await readWeatherService(env, now)
  if (kept && Date.parse(kept.updated) > Date.parse(run.updated)) {
    await env.DB.prepare('UPDATE weather_service_run SET fetched_at = ?')
      .bind(now.toISOString())
      .run()
    return
  }
  await env.DB.batch([
    env.DB.prepare('DELETE FROM weather_service_run'),
    env.DB.prepare(
      'INSERT INTO weather_service_run (fetched_at, run) VALUES (?, ?)',
    ).bind(now.toISOString(), JSON.stringify(run)),
  ])
}

/** The kept forecast, or null when there's none recent enough to use. */
export async function readWeatherService(
  env: Env,
  now: Date,
): Promise<WeatherServiceRun | null> {
  const row = await env.DB.prepare(
    'SELECT run FROM weather_service_run WHERE fetched_at >= ? ORDER BY fetched_at DESC LIMIT 1',
  )
    .bind(before(now, WEATHER_SERVICE_FRESH_HOURS * 60).toISOString())
    .first<{ run: string }>()
  if (row === null) return null
  let run: WeatherServiceRun | null = null
  try {
    run = readWeatherServiceRun(JSON.parse(row.run))
  } catch {
    run = null
  }
  return run && fresh(run, now) ? run : null
}

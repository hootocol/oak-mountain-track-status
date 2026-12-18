import { noteError } from './siteErrors'
import { Header } from '../shared/http'
import {
  MEASURED_DAYS,
  OBSERVATIONS_PAGE,
  RAIN_STATIONS,
  hourEnding,
  observationsUrl,
  stationHours,
  type MeasuredRain,
  type RainStation,
} from '../shared/measuredRain'
import { REMEMBER_EVERY_MINUTES } from '../shared/rainMemory'
import { SITE_USER_AGENT } from '../shared/place'
import type { Env } from './api'

/** A station's observations since a time, as the Weather Service sends them. */
export type FetchStation = (
  station: RainStation,
  since: Date,
) => Promise<unknown>

/** Past this, a station's observations are left for the next look. */
const STATION_TIMEOUT_MS = 10_000
/** A look reaches back this far before the last, for observations sent late. */
const OVERLAP_MINUTES = 120
/**
 * A station unread this long is a problem for the admin's list; a slower
 * look before then is left unsaid, as the next catches it up (user,
 * 2026-12-18: the Weather Service is slow now and then).
 */
const QUIET_GAP_MINUTES = 120

const minutesBefore = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60_000)
const oldest = (now: Date) => minutesBefore(now, MEASURED_DAYS * 24 * 60)
/**
 * A look reaches back at most this far: a week of a station's observations
 * is several megabytes, too much to read at once on Workers' free plan
 * (review, 2026-12-14), so the week fills in as the days go by.
 */
const LOOK_BACK_DAYS = 2
const furthestLook = (now: Date) => minutesBefore(now, LOOK_BACK_DAYS * 24 * 60)

/** Whether a page's oldest observation is from `since` or before. */
function reachesBack(features: unknown[], since: Date): boolean {
  const oldest = features.at(-1) as
    { properties?: { timestamp?: unknown } } | undefined
  const at = Date.parse(String(oldest?.properties?.timestamp))
  return !Number.isNaN(at) && at <= since.getTime()
}

/** Pages of observations read at most: 2 days of a busy station's fit in 2. */
const MOST_PAGES = 6

/**
 * A station's observations since a time: the Weather Service sends a page at
 * a time, newest first, with the next page's address, so pages are read
 * until one isn't full or reaches back to `since`.
 */
export const fetchStation: FetchStation = async (station, since) => {
  const features: unknown[] = []
  let url: string | undefined = observationsUrl(station, since)
  for (let page = 0; url && page < MOST_PAGES; page++) {
    const response = await fetch(url, {
      headers: { [Header.USER_AGENT]: SITE_USER_AGENT },
      signal: AbortSignal.timeout(STATION_TIMEOUT_MS),
    })
    if (!response.ok)
      throw new Error(`The Weather Service answered ${response.status}.`)
    const reply = (await response.json()) as {
      features?: unknown
      pagination?: { next?: unknown }
    }
    if (!Array.isArray(reply.features)) throw new Error('Not observations.')
    features.push(...reply.features)
    const next = reply.pagination?.next
    url =
      typeof next === 'string' &&
      reply.features.length >= OBSERVATIONS_PAGE &&
      !reachesBack(reply.features, since)
        ? next
        : undefined
  }
  return { features }
}

/**
 * The every-minute job's part (user, 2026-12-14): each station, every 15
 * minutes whether it answered or not, is read from a little before its last
 * read (2 days back at most), each hour kept at its fullest, and hours past 8
 * days forgotten. A station that can't be read, or a look cut short, is
 * tried again in 15 minutes, and then catches up from its own last read;
 * it's a problem on the admin's list only once 2 hours go unread.
 */
export async function rememberMeasured(
  env: Env,
  now: Date,
  fetch: FetchStation = fetchStation,
): Promise<void> {
  const { results } = await env.DB.prepare(
    'SELECT station, tried_at, read_at FROM rain_station',
  ).all<{ station: string; tried_at: string; read_at: string | null }>()
  const looked = new Map(results.map((row) => [row.station, row]))
  // Half a minute's slack: the every-minute job doesn't start on the second.
  const due = RAIN_STATIONS.filter(
    (station) =>
      !looked.has(station) ||
      new Date(looked.get(station)!.tried_at) <=
        minutesBefore(now, REMEMBER_EVERY_MINUTES - 0.5),
  )
  if (due.length === 0) return
  const at = now.toISOString()
  const tried = (station: RainStation, read: string | null) =>
    env.DB.prepare(
      `INSERT INTO rain_station (station, tried_at, read_at)
       VALUES (?1, ?2, ?3)
       ON CONFLICT (station) DO UPDATE
         SET tried_at = ?2, read_at = COALESCE(?3, read_at)`,
    ).bind(station, at, read)
  // Kept as tried before the look, so one cut short waits its 15 minutes.
  await env.DB.batch(due.map((station) => tried(station, null)))
  const keep = await Promise.all(
    due.map(async (station) => {
      const readAt = looked.get(station)?.read_at
      const fromRead = readAt
        ? minutesBefore(new Date(readAt), OVERLAP_MINUTES)
        : null
      const since =
        fromRead && fromRead > furthestLook(now) ? fromRead : furthestLook(now)
      try {
        const hours = stationHours(await fetch(station, since), now)
        if (!hours) throw new Error('Not observations.')
        return [
          ...[...hours].map(([hour, inches]) =>
            env.DB.prepare(
              `INSERT INTO measured_rain (station, hour, inches, fetched_at)
               VALUES (?1, ?2, ?3, ?4)
               ON CONFLICT (station, hour) DO UPDATE
                 SET inches = MAX(inches, ?3), fetched_at = ?4`,
            ).bind(station, hour, inches, at),
          ),
          tried(station, at),
        ]
      } catch (error) {
        if (
          !readAt ||
          new Date(readAt) <= minutesBefore(now, QUIET_GAP_MINUTES)
        )
          await noteError(env, `${station}'s rain wasn't read:`, error)
        return []
      }
    }),
  )
  await env.DB.batch([
    ...keep.flat(),
    env.DB.prepare('DELETE FROM measured_rain WHERE hour < ?').bind(
      hourEnding(oldest(now)),
    ),
  ])
}

/** Each hour measured in the last 8 days, the higher station's; null with none. */
export async function readMeasuredRain(
  env: Env,
  now: Date,
): Promise<MeasuredRain | null> {
  const { results } = await env.DB.prepare(
    `SELECT hour, MAX(inches) AS inches FROM measured_rain
     WHERE hour >= ? GROUP BY hour ORDER BY hour`,
  )
    .bind(hourEnding(oldest(now)))
    .all<{ hour: string; inches: number }>()
  if (results.length === 0) return null
  return {
    time: results.map((r) => r.hour),
    inches: results.map((r) => r.inches),
  }
}

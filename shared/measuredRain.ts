import { isRainAmount } from './rainMemory'
import { trackDate, trackTimeOfDay } from './trackTime'

/**
 * Rain measured near the track (user, 2026-12-14): forecasts for hours
 * already past can be far off (0.52 in forecast on a day the airports
 * nearby measured 0.02 in), so a past hour's rain is what was measured, the
 * higher of the two stations, and the forecast only for hours ahead or an
 * hour neither reported. A storm over the track that misses both can still
 * be missed: the operator's notes catch that (D40).
 */

/** The Weather Service stations nearest the track: Alabaster's airport and Birmingham's. */
export const RAIN_STATIONS = ['KEET', 'KBHM'] as const
export type RainStation = (typeof RAIN_STATIONS)[number]

/** Days of measurements kept: the track forecast's week back, and one more. */
export const MEASURED_DAYS = 8
/** Observations the Weather Service sends a page; fewer means the last page. */
export const OBSERVATIONS_PAGE = 500

/** A station's observations from `since` on. */
export function observationsUrl(station: RainStation, since: Date): string {
  const url = new URL(
    `https://api.weather.gov/stations/${station}/observations`,
  )
  url.searchParams.set('start', since.toISOString())
  url.searchParams.set('limit', String(OBSERVATIONS_PAGE))
  return url.toString()
}

/**
 * Each hour's rain, in inches, stamped in UTC for the hour ending then
 * (`2026-12-14T13:00Z`): the forecast's hours are stamped with one offset
 * for the whole week, so each is matched to them by that offset.
 */
export interface MeasuredRain {
  time: string[]
  inches: number[]
}

/** An hour, in milliseconds. */
export const HOUR_MS = 3_600_000
const MM_PER_INCH = 25.4

/** The UTC stamp of the hour an observation ends: 12:53 is 13:00's. */
export function hourEnding(at: Date): string {
  const end = new Date(Math.ceil(at.getTime() / HOUR_MS) * HOUR_MS)
  return `${end.toISOString().slice(0, 13)}:00Z`
}

/**
 * One station's rain each hour that's over by `now`, from the Weather
 * Service's observations; null for a reply that isn't one. Only the
 * station's reports count (an observation with its report's text): a report
 * without rain means none fell, but the readings in between say nothing of
 * rain, so an hour without a report isn't measured. An hour's extra reports
 * count up to its last, so each hour takes its fullest.
 */
export function stationHours(
  reply: unknown,
  now: Date,
): Map<string, number> | null {
  const features = (reply as { features?: unknown } | null)?.features
  if (!Array.isArray(features)) return null
  const hours = new Map<string, number>()
  for (const feature of features) {
    const seen = (feature as { properties?: Record<string, unknown> })
      ?.properties
    const at = new Date(String(seen?.timestamp))
    if (
      !seen ||
      typeof seen.rawMessage !== 'string' ||
      seen.rawMessage.trim() === '' ||
      Number.isNaN(at.getTime())
    )
      continue
    const hour = hourEnding(at)
    if (Date.parse(hour) > now.getTime()) continue
    const mm = (seen.precipitationLastHour as { value?: unknown } | undefined)
      ?.value
    const inches =
      typeof mm === 'number' ? Math.round((mm / MM_PER_INCH) * 1000) / 1000 : 0
    hours.set(hour, Math.max(hours.get(hour) ?? 0, inches))
  }
  return hours
}

/** Measured rain as sent to the page, or null if it can't be read. */
export function readMeasured(value: unknown): MeasuredRain | null {
  const { time, inches } = (value ?? {}) as Record<string, unknown>
  if (
    !Array.isArray(time) ||
    !Array.isArray(inches) ||
    time.length !== inches.length ||
    !time.every((t) => typeof t === 'string') ||
    !inches.every((n) => typeof n === 'number')
  )
    return null
  return { time, inches }
}

/**
 * The forecast's stamp for a UTC hour: by the forecast's one offset, or the
 * track's clock without one.
 */
export function forecastStamp(
  utc: string,
  offsetSeconds: number | null,
): string {
  const ms = Date.parse(utc)
  if (offsetSeconds === null) {
    const at = new Date(ms)
    return `${trackDate(at)}T${trackTimeOfDay(at).slice(0, 2)}:00`
  }
  return new Date(ms + offsetSeconds * 1000).toISOString().slice(0, 16)
}

/** How far back measured rain counts as raining now, in hours (user, 2026-12-14). */
export const RAINED_LATELY_HOURS = 2

/**
 * An hour's rain that counts as rain measured lately: less is a trace, at
 * a station miles away, that may not have reached the track (user,
 * 2027-01-02).
 */
export const RAINED_LATELY_IN = 0.02
/**
 * Whether RAINED_LATELY_IN or more was measured in an hour that ended in the RAINED_LATELY_HOURS
 * before `now`, a forecast stamp (`2026-12-19T14:15`): the hour under way
 * isn't measured yet. Matched by the forecast's offset from UTC as
 * `withMeasured` matches them; a stamp that can't be read has no rain.
 */
export function rainedLately(
  measured: MeasuredRain | null,
  now: string,
  offsetSeconds: number | null = null,
): boolean {
  // The stamp is the forecast's own time, so it's counted back as if in UTC.
  const at = Date.parse(`${now}Z`)
  if (!measured || Number.isNaN(at)) return false
  const since = new Date(at - RAINED_LATELY_HOURS * HOUR_MS)
    .toISOString()
    .slice(0, 16)
  return measured.time.some(
    (t, i) =>
      measured.inches[i] >= RAINED_LATELY_IN &&
      forecastStamp(t, offsetSeconds) > since,
  )
}

/**
 * The forecast's hourly readings with each measured hour's rain in the
 * forecast's place; chances and other hours as they were. `offsetSeconds` is
 * the forecast's offset from UTC (Open-Meteo's `utc_offset_seconds`).
 */
export function withMeasured<T extends Record<string, unknown> | undefined>(
  hourly: T,
  measured: MeasuredRain | null,
  offsetSeconds: number | null = null,
): T {
  const time = hourly?.time
  if (!hourly || !measured || !Array.isArray(time)) return hourly
  const at = new Map(
    measured.time.map((t, i) => [
      forecastStamp(t, offsetSeconds),
      measured.inches[i],
    ]),
  )
  const replaced: Record<string, unknown> = { ...hourly }
  for (const [name, list] of Object.entries(hourly)) {
    if (!isRainAmount(name) || !Array.isArray(list)) continue
    replaced[name] = list.map((value, i) => at.get(time[i]) ?? value)
  }
  return replaced as T
}

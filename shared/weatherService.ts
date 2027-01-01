import { forecastStamp, hourEnding } from './measuredRain'
import { readRemembered, type RememberedRun } from './rainMemory'

/**
 * The National Weather Service's forecast for the track (user, 2027-01-01:
 * "Weather Service first"). Its forecasters' rain and chance of rain, for
 * the hours ahead they cover (about 8 days), take the place of the blend's:
 * the week the blend saw 0.1 in, they saw 0.9 in and thunderstorms. The
 * blend stays for everything else, and for every hour when this can't be
 * had.
 */

/**
 * The track's cell of the Birmingham office's forecast grid, from
 * api.weather.gov/points/33.3502,-86.7269. Free, no key.
 */
export const WEATHER_SERVICE_URL =
  'https://api.weather.gov/gridpoints/BMX/63,77'
/** Kept this often: forecasters update the grid through the day. */
export const WEATHER_SERVICE_EVERY_MINUTES = 30
/**
 * Older than this, it isn't used: the grid can go unupdated for a while,
 * and a forecast that old has been overtaken by the blend's newer runs.
 */
export const WEATHER_SERVICE_FRESH_HOURS = 12

/**
 * Its rain and chance each hour, by Open-Meteo's names, stamped in UTC
 * (`2027-01-04T13:00Z`) as it's kept; `inForecastTime` stamps it as the
 * forecast is.
 */
export interface WeatherServiceRun extends RememberedRun {
  /** When the forecasters last updated the grid. */
  updated: string
}

const HOUR_MS = 3_600_000
const MM_PER_INCH = 25.4
const DURATION = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?)?$/
const RAIN = 'precipitation'
const CHANCE = 'precipitation_probability'

/**
 * A layer's readings, one per hour: each block's hours get its value (or its
 * share of it, for an amount). An hour's reading covers the hour up to its
 * stamp, as Open-Meteo's do. Null if it can't be read.
 */
function hoursOf(
  layer: unknown,
  unit: string,
  share: boolean,
): Map<string, number | null> | null {
  const { uom, values } = (layer ?? {}) as Record<string, unknown>
  if (uom !== unit || !Array.isArray(values)) return null
  const hours = new Map<string, number | null>()
  for (const entry of values) {
    const { validTime, value } = (entry ?? {}) as Record<string, unknown>
    if (typeof validTime !== 'string') return null
    const [start, length] = validTime.split('/')
    const from = Date.parse(start)
    const duration = DURATION.exec(length ?? '')
    if (Number.isNaN(from) || !duration) return null
    const count = Number(duration[1] ?? 0) * 24 + Number(duration[2] ?? 0)
    if (count === 0) return null
    const reading =
      typeof value === 'number' && Number.isFinite(value)
        ? share
          ? Math.round((value / MM_PER_INCH / count) * 10_000) / 10_000
          : value
        : null
    for (let k = 1; k <= count; k++)
      hours.set(hourEnding(new Date(from + k * HOUR_MS)), reading)
  }
  return hours
}

/** The grid's rain and chance by hour, from api.weather.gov; null if it can't be read. */
export function weatherServiceHours(reply: unknown): WeatherServiceRun | null {
  const { properties } = (reply ?? {}) as Record<string, unknown>
  const grid = (properties ?? {}) as Record<string, unknown>
  if (typeof grid.updateTime !== 'string') return null
  const rain = hoursOf(grid.quantitativePrecipitation, 'wmoUnit:mm', true)
  const chance = hoursOf(
    grid.probabilityOfPrecipitation,
    'wmoUnit:percent',
    false,
  )
  if (rain === null || chance === null) return null
  const time = [...new Set([...rain.keys(), ...chance.keys()])].sort()
  return {
    updated: grid.updateTime,
    time,
    hourly: {
      [RAIN]: time.map((t) => rain.get(t) ?? null),
      [CHANCE]: time.map((t) => chance.get(t) ?? null),
    },
  }
}

/**
 * The run stamped as a forecast is, by its one offset from UTC (Open-Meteo's
 * `utc_offset_seconds`): Open-Meteo stamps a whole reply at one offset, even
 * across a change of clocks (review, 2027-01-01), so each hour lines up with
 * the forecast's own. Without an offset, the track's clock.
 */
export function inForecastTime(
  run: WeatherServiceRun,
  offsetSeconds: number | null,
): WeatherServiceRun {
  return {
    ...run,
    time: run.time.map((t) => forecastStamp(t, offsetSeconds)),
  }
}

/**
 * Open-Meteo's hourly readings with each hour after `now` (its
 * `YYYY-MM-DDTHH:MM`) that the Weather Service gave a rain or chance taking
 * that; hours past, and the rest, as they were.
 */
export function withWeatherService<
  T extends Record<string, unknown> | undefined,
>(
  hourly: T,
  /** Stamped as the forecast is (`inForecastTime`). */
  service: WeatherServiceRun | null,
  now: string,
): T {
  const time = hourly?.time
  if (!hourly || !service || !Array.isArray(time)) return hourly
  const at = new Map(service.time.map((t, i) => [t, i]))
  const taken: Record<string, unknown> = { ...hourly }
  for (const name of [RAIN, CHANCE]) {
    const list = hourly[name]
    const theirs = service.hourly[name]
    if (!Array.isArray(list) || !theirs) continue
    taken[name] = list.map((value: unknown, i) => {
      const j = at.get(time[i])
      const reading = j === undefined ? null : theirs[j]
      return time[i] > now && reading != null ? reading : value
    })
  }
  return taken as T
}

/** A kept run as stored or sent, or null if it isn't one. */
export function readWeatherServiceRun(
  value: unknown,
): WeatherServiceRun | null {
  const run = readRemembered(value)
  const { updated } = (value ?? {}) as Record<string, unknown>
  return run && typeof updated === 'string' ? { ...run, updated } : null
}

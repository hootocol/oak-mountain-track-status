import { API } from './adminApp'
import { addDays } from './trackTime'

/**
 * The track forecast remembers (user, 2026-12-13): a forecast run can drop
 * rain an earlier one saw, and then the rain falls anyway. So the site keeps
 * each run's hourly rain and chance of rain for yesterday through 2 days
 * ahead, and for each hour already past uses the most any run in the last
 * `REMEMBER_HOURS` gave it. Hours ahead are the newest forecast's: runs that
 * disagreed on a storm's timing had its rain counted twice, 2.13 in for the
 * newest forecast's 1.04 (user, 2026-12-22).
 */
export const RAIN_MEMORY_PATH = `${API}/rain-memory`
/** Runs this recent are remembered. */
export const REMEMBER_HOURS = 12
/** A run is kept this often: the weather models' newest runs come out hourly. */
export const REMEMBER_EVERY_MINUTES = 15
/** Days of hours a run keeps, from yesterday. */
const DAYS_KEPT = 4

/** A forecast run's rain and chance of rain each hour, by Open-Meteo's names. */
export interface RememberedRun {
  time: string[]
  hourly: Record<string, (number | null)[]>
}

const isReading = (v: unknown): v is number | null =>
  v === null || (typeof v === 'number' && Number.isFinite(v))
const RAIN = 'precipitation'
const CHANCE = `${RAIN}_probability`
/** The rain and its chance, for each model: `precipitation_probability_ecmwf_ifs025`. */
const isRemembered = (name: string) => name.startsWith(RAIN)
/** The rain fallen, for each model (not its chance): `precipitation_icon_seamless`. */
export const isRainAmount = (name: string) =>
  isRemembered(name) && !name.startsWith(CHANCE)

/** A run's hours to keep, from Open-Meteo's reply; null if it can't be read. */
export function runToRemember(reply: unknown): RememberedRun | null {
  const { current, hourly } = (reply ?? {}) as Record<
    string,
    Record<string, unknown> | undefined
  >
  const now = current?.time
  const time = hourly?.time
  if (
    typeof now !== 'string' ||
    !Array.isArray(time) ||
    !time.every((t) => typeof t === 'string')
  )
    return null
  const from = addDays(now.slice(0, 10), -1)
  const until = addDays(from, DAYS_KEPT - 1)
  const kept = time.flatMap((t: string, i) => {
    const day = t.slice(0, 10)
    return day >= from && day <= until ? [i] : []
  })
  const run: RememberedRun = { time: kept.map((i) => time[i]), hourly: {} }
  for (const [name, list] of Object.entries(hourly!)) {
    if (isRemembered(name) && Array.isArray(list) && list.every(isReading))
      run.hourly[name] = kept.map((i) => list[i])
  }
  return run
}

/** A remembered run as stored or sent, or null if it isn't one. */
export function readRemembered(value: unknown): RememberedRun | null {
  const { time, hourly } = (value ?? {}) as Record<string, unknown>
  if (
    !Array.isArray(time) ||
    !time.every((t) => typeof t === 'string') ||
    typeof hourly !== 'object' ||
    hourly === null
  )
    return null
  const lists = Object.values(hourly)
  return lists.every(
    (list) =>
      Array.isArray(list) &&
      list.length === time.length &&
      list.every(isReading),
  )
    ? { time, hourly: hourly as RememberedRun['hourly'] }
    : null
}

const most = (a: number | null | undefined, b: number | null | undefined) =>
  a == null ? (b ?? null) : b == null ? a : Math.max(a, b)

/** Each hour's most rain and highest chance in any of `runs`; null with none. */
export function mostOf(runs: readonly RememberedRun[]): RememberedRun | null {
  if (runs.length === 0) return null
  const time = [...new Set(runs.flatMap((run) => run.time))].sort()
  const at = new Map(time.map((t, i) => [t, i]))
  const hourly: RememberedRun['hourly'] = {}
  for (const run of runs) {
    for (const [name, list] of Object.entries(run.hourly)) {
      const merged = (hourly[name] ??= time.map(() => null))
      run.time.forEach((t, i) => {
        const j = at.get(t)!
        merged[j] = most(merged[j], list[i])
      })
    }
  }
  return { time, hourly }
}

/**
 * Open-Meteo's hourly readings with each remembered hour up to `now` (its
 * `YYYY-MM-DDTHH:MM`) raised to what was remembered where that's more; the
 * rest as forecast. An hour's rain is the hour up to its stamp, so 2 AM's is
 * past at 2:30.
 */
export function withRemembered<T extends Record<string, unknown> | undefined>(
  hourly: T,
  memory: RememberedRun | null,
  now: string,
): T {
  const time = hourly?.time
  if (!hourly || !memory || !Array.isArray(time)) return hourly
  const at = new Map(memory.time.map((t, i) => [t, i]))
  const raised: Record<string, unknown> = { ...hourly }
  for (const [name, remembered] of Object.entries(memory.hourly)) {
    const list = hourly[name]
    if (!Array.isArray(list) || !list.every(isReading)) continue
    raised[name] = list.map((value, i) => {
      const j = at.get(time[i])
      return j === undefined || !(time[i] <= now)
        ? value
        : most(value, remembered[j])
    })
  }
  return raised as T
}

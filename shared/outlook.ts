import { ADMIN_API } from './adminApp'
import { addDays } from './trackTime'
import { OpenChance, type DayChance } from './trackDrying'

/**
 * The 7-day track forecast on the front page (user, 2026-12-13): each of the
 * next 7 days likely open or closed, from the weather's rain rules (D32),
 * unless the operator set the day (a planned work day, or a day they know
 * better). Only a forecast: it never changes the track's status.
 */
export const OUTLOOK_DAYS = 7

/** Riders get the days the operator set with the track status (`/api/track`). */
export const OutlookPath = {
  /** Sets a day: `{ date, forecast }`, a null forecast for the weather's. */
  ADMIN: `${ADMIN_API}/forecast`,
} as const

export const OutlookProblem = {
  DATE: 'Pick one of the next 7 days.',
  FORECAST:
    "The forecast has to be likely open, likely closed for wet, closed for track work, or the weather's guess.",
} as const

/** What the operator can set a day to; "back to the weather" deletes it. */
export const PlannedForecast = {
  OPEN: 'open',
  WET: 'wet',
  WORK: 'work',
} as const
export type PlannedForecast =
  (typeof PlannedForecast)[keyof typeof PlannedForecast]

const PLANNED = new Set<unknown>(Object.values(PlannedForecast))
export const isPlannedForecast = (value: unknown): value is PlannedForecast =>
  PLANNED.has(value)

/** A day the operator set. */
export interface PlannedDay {
  date: string
  forecast: PlannedForecast
}

/** What a day of the forecast says. */
export const OutlookKind = {
  OPEN: 'open',
  UNSURE: 'unsure',
  WET: 'wet',
  WORK: 'work',
  /** No weather that far ahead, and nothing set. */
  UNKNOWN: 'unknown',
} as const
export type OutlookKind = (typeof OutlookKind)[keyof typeof OutlookKind]

export interface OutlookDay {
  date: string
  kind: OutlookKind
  /** Set by the operator, not worked out from the weather. */
  isSet: boolean
}

/** How each kind is said. */
export const OUTLOOK_WORDS: Record<OutlookKind, string> = {
  [OutlookKind.OPEN]: 'Likely open',
  [OutlookKind.UNSURE]: 'Could go either way',
  [OutlookKind.WET]: 'Likely closed: wet track',
  [OutlookKind.WORK]: 'Closed for track work',
  [OutlookKind.UNKNOWN]: 'No forecast yet',
}

/** The rain rules' chance as the forecast riders see. */
export const FROM_CHANCE: Record<OpenChance, OutlookKind> = {
  [OpenChance.LIKELY_OPEN]: OutlookKind.OPEN,
  [OpenChance.UNSURE]: OutlookKind.UNSURE,
  [OpenChance.LIKELY_CLOSED]: OutlookKind.WET,
}

/** The forecast's days: tomorrow on, since today is the real status. */
export function outlookDates(today: string): string[] {
  return Array.from({ length: OUTLOOK_DAYS }, (_, i) => addDays(today, i + 1))
}

/** Each day of the forecast: the operator's setting, else the weather's. */
export function outlookDays(
  today: string,
  chances: readonly DayChance[],
  planned: readonly PlannedDay[],
): OutlookDay[] {
  const byWeather = new Map(chances.map((c) => [c.date, c.chance]))
  const bySetting = new Map(planned.map((p) => [p.date, p.forecast]))
  return outlookDates(today).map((date) => {
    const set = bySetting.get(date)
    if (set) return { date, kind: set, isSet: true }
    const chance = byWeather.get(date)
    return {
      date,
      kind: chance ? FROM_CHANCE[chance] : OutlookKind.UNKNOWN,
      isSet: false,
    }
  })
}

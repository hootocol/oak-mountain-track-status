import { addDays, formatShortDate } from './trackTime'
import type { RainDay } from './weather'

/**
 * How likely the track is to be open, from the rain (D32): the operator's own
 * rules of thumb (user, 2026-12-13), worked out here rather than by the AI.
 * The track's own status always wins over this.
 */
export const OpenChance = {
  LIKELY_OPEN: 'likely_open',
  UNSURE: 'unsure',
  LIKELY_CLOSED: 'likely_closed',
} as const
export type OpenChance = (typeof OpenChance)[keyof typeof OpenChance]

/** How each chance is said. */
export const CHANCE_WORDS: Record<OpenChance, string> = {
  [OpenChance.LIKELY_OPEN]: 'likely open',
  [OpenChance.UNSURE]: 'could go either way',
  [OpenChance.LIKELY_CLOSED]: 'likely closed',
}

export interface DayChance {
  date: string
  chance: OpenChance
  /** Why, in plain words, for Moto and the admin page. */
  why: string
}

const Warmth = { HOT: 'hot', MILD: 'mild', COLD: 'cold' } as const
type Warmth = (typeof Warmth)[keyof typeof Warmth]
const Heaviness = { LIGHT: 0, MODERATE: 1, HEAVY: 2 } as const
type Heaviness = (typeof Heaviness)[keyof typeof Heaviness]

/** °F: hot from 80, cold under 50 (under 40 dries no slower that anyone can tell). */
export const HOT_F = 80
export const COLD_F = 50
/** Inches: moderate from half an inch, heavy over an inch. */
const MODERATE_IN = 0.5
const HEAVY_IN = 1
/**
 * Rain overnight, or in a day from 7 PM the night before to 7 PM (the night
 * and the day together; user, 2026-12-13), that wets the track: less goes by.
 * Raised from 0.2 / 0.15 / 0.1 by the operator (2026-12-14).
 */
export const WETTING_IN: Record<Warmth, number> = {
  hot: 0.3,
  mild: 0.25,
  cold: 0.2,
}
/**
 * On a day the forecast shows sunny or windy, more rain goes by: the
 * operator's change (2026-12-14), each 0.05 in over the usual. Sunny is
 * this many hours of sunshine or more, windy a top wind of this many mph or
 * more, from the forecast's own day (not the operator's notes); not known
 * counts as neither.
 */
export const WETTING_IN_SUNNY_OR_WINDY: Record<Warmth, number> = {
  hot: 0.35,
  mild: 0.3,
  cold: 0.25,
}
export const SUNNY_HOURS = 6
export const WINDY_MPH = 15
const sunnyOrWindy = (day: RainDay) =>
  (day.sunHours !== null && day.sunHours >= SUNNY_HOURS) ||
  (day.windMph !== null && day.windMph >= WINDY_MPH)
/** The rain that wets the track on `day`. */
const wettingIn = (day: RainDay) =>
  (sunnyOrWindy(day) ? WETTING_IN_SUNNY_OR_WINDY : WETTING_IN)[
    warmthOf(day.high)
  ]
/** Days of drying a rain needs, at each warmth. */
const DRYING_DAYS: Record<Heaviness, Record<Warmth, number>> = {
  [Heaviness.LIGHT]: { hot: 1, mild: 1, cold: 2 },
  [Heaviness.MODERATE]: { hot: 1, mild: 2, cold: 3 },
  [Heaviness.HEAVY]: { hot: 2, mild: 3, cold: 4 },
}
/** Forecast rain counts at this chance, and makes a day uncertain from the next. */
export const LIKELY_RAIN_PERCENT = 60
export const FAIR_RAIN_PERCENT = 30
/** Most of the way dry: it may be rideable. */
const NEARLY_DRY = 0.6
/** The most drying any rain needs: rain not known from longer ago can't matter. */
const LONGEST_DRYING = 4

const HEAVINESS_WORDS: Record<Heaviness, string> = {
  [Heaviness.LIGHT]: 'light rain',
  [Heaviness.MODERATE]: 'moderate rain',
  [Heaviness.HEAVY]: 'heavy rain',
}
const HEAVINESSES = Object.values(Heaviness)
const WARMTHS = Object.values(Warmth)

/**
 * The rules above in plain words, for the forecast review (user,
 * 2026-12-14): built from the same numbers, so what the AI is told can't
 * drift from what the site does.
 */
export const RULES_IN_WORDS = [
  `A day is hot at ${HOT_F}°F or more, cold under ${COLD_F}°F, and mild between, by its high.`,
  `Rain is light under ${MODERATE_IN} in, moderate from ${MODERATE_IN} in to ${HEAVY_IN} in, and heavy over ${HEAVY_IN} in.`,
  `A day's rain counts from 7 PM the night before to 7 PM. It closes the track at ${WARMTHS.map((w) => `${WETTING_IN[w]} in on a ${w} day`).join(', ')}.`,
  `On a day the forecast shows sunny (${SUNNY_HOURS} hours of sunshine or more) or windy (a top wind of ${WINDY_MPH} mph or more), it closes the track at ${WARMTHS.map((w) => `${WETTING_IN_SUNNY_OR_WINDY[w]} in on a ${w} day`).join(', ')}.`,
  `After rain the track needs dry days (${HEAVINESSES.map((h) => `${HEAVINESS_WORDS[h]}: ${WARMTHS.map((w) => `${DRYING_DAYS[h][w]} ${w}`).join(', ')}`).join('; ')}). Each dry day does its share at its own warmth, the day of the rain included, and more rain before it's dry starts the drying over at the total since.`,
  `A day at least ${NEARLY_DRY * 100}% of the way dry could go either way.`,
  `Forecast rain counts as rain at a ${LIKELY_RAIN_PERCENT}% chance or more, and makes a day could go either way from ${FAIR_RAIN_PERCENT}% when enough is forecast to wet the track.`,
  `When the rain for any of the last ${LONGEST_DRYING} days isn't known, a day that would be likely open could go either way instead.`,
  'The rain is from weather models for the park (the most any recent run had), not a gauge at the track.',
].join('\n')

const warmthOf = (high: number | null): Warmth =>
  high === null
    ? Warmth.MILD
    : high >= HOT_F
      ? Warmth.HOT
      : high < COLD_F
        ? Warmth.COLD
        : Warmth.MILD
const heavinessOf = (inches: number): Heaviness =>
  inches > HEAVY_IN
    ? Heaviness.HEAVY
    : inches >= MODERATE_IN
      ? Heaviness.MODERATE
      : Heaviness.LIGHT
const WARMTH_WORDS: Record<Warmth, string> = {
  hot: `hot (${HOT_F}°F or more)`,
  mild: 'mild',
  cold: `cold (under ${COLD_F}°F)`,
}

/** Inches as said: `0.42 in`. */
export const inches = (n: number) => `${Math.round(n * 100) / 100} in`

/** Whether a day's rain wets the track: forecast rain only when likely. */
function wets(day: RainDay, today: string): boolean {
  if (day.rain === null || day.rain < wettingIn(day)) return false
  return (
    day.date < today || day.chance === null || day.chance >= LIKELY_RAIN_PERCENT
  )
}

interface Wet {
  /** The rain since the track was last dry, and when it last fell. */
  total: number
  last: string
  /** How much of its drying is done, 0 to 1. */
  dried: number
}

/**
 * Today and each day ahead in `days` (oldest first, a week back to the end of
 * the forecast), each likely open, uncertain or likely closed, and why.
 */
export function openChances(
  days: readonly RainDay[],
  today: string,
): DayChance[] {
  const chances: DayChance[] = []
  let wet: Wet | null = null
  const warmths: Warmth[] = []
  let before: RainDay | null = null
  let unknown: string | null = null
  for (const day of days) {
    const warmth = warmthOf(day.high)
    if (wets(day, today)) {
      const total: number = (wet?.total ?? 0) + (day.rain ?? 0)
      wet = { total, last: day.date, dried: 0 }
      warmths.length = 0
    } else if (wet) {
      wet.dried += 1 / DRYING_DAYS[heavinessOf(wet.total)][warmth]
      warmths.push(warmth)
    }
    if (day.date >= today)
      chances.push(chanceOn(day, today, wet, warmths, before, unknown))
    if (wet && wet.dried >= 1) wet = null
    if (day.rain === null) unknown = day.date
    before = day
  }
  return chances
}

function chanceOn(
  day: RainDay,
  today: string,
  wet: Wet | null,
  warmths: readonly Warmth[],
  before: RainDay | null,
  unknown: string | null,
): DayChance {
  const { date } = day
  const warmth = warmthOf(day.high)
  const said = (chance: OpenChance, why: string) => ({ date, chance, why })
  const ahead = date > today ? 'forecast' : 'expected'

  if (day.nightRain !== null && day.nightRain >= wettingIn(day)) {
    const overnight = `${inches(day.nightRain)} of rain overnight, on a ${warmth} day`
    // Last night's has fallen; a night ahead's is only as likely as forecast.
    const likely = Math.max(before?.chance ?? 0, day.chance ?? 0)
    if (date === today || likely >= LIKELY_RAIN_PERCENT)
      return said(
        OpenChance.LIKELY_CLOSED,
        `${overnight}${date === today ? '' : ` is forecast (${likely}% chance)`}: that's enough to wet the track.`,
      )
    if (likely >= FAIR_RAIN_PERCENT)
      return said(
        OpenChance.UNSURE,
        `${overnight} is forecast, at a ${likely}% chance: it may be wet.`,
      )
  }
  if (wet && wet.last === date)
    return said(
      OpenChance.LIKELY_CLOSED,
      `Rain is ${ahead} (${day.chance ?? '?'}% chance, about ${inches(day.rain ?? 0)} from 7 PM the night before to 7 PM).`,
    )
  if (wet && wet.dried < 1) {
    const since = warmths.length
      ? `, and it's been ${[...new Set(warmths)].map((w) => WARMTH_WORDS[w]).join(' then ')} since`
      : ''
    return said(
      wet.dried >= NEARLY_DRY ? OpenChance.UNSURE : OpenChance.LIKELY_CLOSED,
      `${inches(wet.total)} of rain by ${formatShortDate(wet.last)}${since}: ${
        wet.dried >= NEARLY_DRY
          ? 'it may have dried out enough by then'
          : 'the track likely needs more drying time'
      }.`,
    )
  }
  if (
    day.chance !== null &&
    day.chance >= FAIR_RAIN_PERCENT &&
    (day.rain === null || day.rain >= wettingIn(day))
  )
    return said(
      OpenChance.UNSURE,
      `A ${day.chance}% chance of rain ${ahead === 'forecast' ? 'is forecast' : 'today'}.`,
    )
  if (unknown !== null && unknown >= addDays(date, -LONGEST_DRYING))
    return said(
      OpenChance.UNSURE,
      `The rain for ${formatShortDate(unknown)} isn't known, so it may still be wet.`,
    )
  return said(
    OpenChance.LIKELY_OPEN,
    wet === null && day.chance !== null && day.chance < FAIR_RAIN_PERCENT
      ? 'No rain to speak of, from the weather the site has.'
      : 'The track should have dried out, from the weather the site has.',
  )
}

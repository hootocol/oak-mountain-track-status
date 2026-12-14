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
 * 0.2 in on every day (user, 2026-12-14: it was 0.15 mild and 0.1 cold).
 */
export const WETTING_IN: Record<Warmth, number> = {
  hot: 0.2,
  mild: 0.2,
  cold: 0.2,
}
/**
 * Sun and wind dry the track faster (user, 2026-12-14). A day is sunny when
 * at least this share of its daylight is, and windy when its strongest wind
 * reaches this.
 */
export const SUNNY_SHARE = 0.6
export const WINDY_MPH = 15
/** What wets the track on a sunny, windy mild or cold day. */
export const SUNNY_WINDY_WETTING_IN = 0.25
/**
 * A day's rain of this or more that doesn't close the track adds to the
 * next's, while each day has this much (user, 2026-12-14).
 */
export const ADDS_UP_IN = 0.1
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
  `A day is sunny and windy when at least ${SUNNY_SHARE * 100}% of its daylight is sunny and its strongest wind reaches ${WINDY_MPH} mph.`,
  `A day's rain counts from 7 PM the night before to 7 PM. It closes the track at ${WARMTHS.map((w) => `${WETTING_IN[w]} in on a ${w} day`).join(', ')}, or ${SUNNY_WINDY_WETTING_IN} in on a sunny and windy mild or cold day.`,
  `A day's rain of ${ADDS_UP_IN} in or more that doesn't close the track adds to the next day's, while each day has at least ${ADDS_UP_IN} in, and the total is what closes it.`,
  `After rain the track needs dry days (${HEAVINESSES.map((h) => `${HEAVINESS_WORDS[h]}: ${WARMTHS.map((w) => `${DRYING_DAYS[h][w]} ${w}`).join(', ')}`).join('; ')}). Each dry day does its share at its own warmth, the day of the rain included, and more rain before it's dry starts the drying over at the total since. A sunny and windy dry day counts one step warmer (cold as mild, mild as hot) when it's the first dry day after the rain, and two steps warmer (cold or mild as hot) after that.`,
  `A day at least ${NEARLY_DRY * 100}% of the way dry could go either way.`,
  `Forecast rain counts as rain at a ${LIKELY_RAIN_PERCENT}% chance or more, and makes a day could go either way from ${FAIR_RAIN_PERCENT}% when enough is forecast to wet the track.`,
  `When the rain for any of the last ${LONGEST_DRYING} days isn't known, a day that would be likely open could go either way instead.`,
  'The rain is from weather models for the park (the most any recent run had), not a gauge at the track.',
  "The rules use only the rain, its chance, and each day's high, sunshine and strongest wind: not humidity, the ground or the time of day.",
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

const sunnyAndWindy = (day: RainDay): boolean =>
  (day.sun ?? 0) >= SUNNY_SHARE && (day.windMph ?? 0) >= WINDY_MPH

/** The rain that wets the track on a day, from its warmth, sun and wind. */
function wettingOn(day: RainDay): number {
  const warmth = warmthOf(day.high)
  return warmth !== Warmth.HOT && sunnyAndWindy(day)
    ? SUNNY_WINDY_WETTING_IN
    : WETTING_IN[warmth]
}

/** The warmth a dry day counts at: sun and wind count as warmer (user, 2026-12-14). */
function dryingWarmth(day: RainDay, firstDry: boolean): Warmth {
  const warmth = warmthOf(day.high)
  if (!sunnyAndWindy(day)) return warmth
  const order = [Warmth.COLD, Warmth.MILD, Warmth.HOT]
  const steps = firstDry ? 1 : 2
  return order[Math.min(order.indexOf(warmth) + steps, order.length - 1)]
}

/** Whether a day's rain counts: forecast rain only when likely. */
const counts = (day: RainDay, today: string): boolean =>
  day.date < today || day.chance === null || day.chance >= LIKELY_RAIN_PERCENT

/**
 * A day's rain with what it adds to (user, 2026-12-14): the days just before
 * it that had `ADDS_UP_IN` or more each, when it has too.
 */
const addedUp = (day: RainDay, carried: number): number =>
  (day.rain ?? 0) + ((day.rain ?? 0) >= ADDS_UP_IN ? carried : 0)

/** Whether a day's rain, added up, wets the track. */
function wets(day: RainDay, today: string, carried: number): boolean {
  if (day.rain === null || addedUp(day, carried) < wettingOn(day)) return false
  return counts(day, today)
}

interface Wet {
  /** The rain since the track was last dry, and when it last fell. */
  total: number
  last: string
  /** How much of its drying is done, 0 to 1. */
  dried: number
  /** Whether sun and wind have sped the drying up. */
  sunAndWind: boolean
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
  // Rain that didn't close the track, to add to the next day's.
  let carried = 0
  for (const day of days) {
    const warmth = warmthOf(day.high)
    const carriedIn = carried
    if (wets(day, today, carried)) {
      const total: number = (wet?.total ?? 0) + addedUp(day, carried)
      wet = { total, last: day.date, dried: 0, sunAndWind: false }
      warmths.length = 0
      carried = 0
    } else {
      if (wet) {
        const drying = dryingWarmth(day, warmths.length === 0)
        wet.dried += 1 / DRYING_DAYS[heavinessOf(wet.total)][drying]
        if (drying !== warmth) wet.sunAndWind = true
        warmths.push(warmth)
      }
      carried =
        day.rain !== null && day.rain >= ADDS_UP_IN && counts(day, today)
          ? addedUp(day, carried)
          : 0
    }
    if (day.date >= today)
      chances.push(
        chanceOn(day, today, wet, warmths, before, unknown, carriedIn),
      )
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
  carried: number,
): DayChance {
  const { date } = day
  const warmth = warmthOf(day.high)
  const said = (chance: OpenChance, why: string) => ({ date, chance, why })
  const ahead = date > today ? 'forecast' : 'expected'
  const together = addedUp(day, carried)

  if (day.nightRain !== null && day.nightRain >= wettingOn(day)) {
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
      `Rain is ${ahead} (${day.chance ?? '?'}% chance, about ${inches(day.rain ?? 0)} from 7 PM the night before to 7 PM${
        together > (day.rain ?? 0)
          ? `, ${inches(together)} with the rain just before`
          : ''
      }).`,
    )
  if (wet && wet.dried < 1) {
    const since = warmths.length
      ? `, and it's been ${[...new Set(warmths)].map((w) => WARMTH_WORDS[w]).join(' then ')} since${
          wet.sunAndWind ? ', sunny and windy at times' : ''
        }`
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
    (day.rain === null || together >= wettingOn(day))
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

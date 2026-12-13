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
/** Rain overnight, or in a day, that wets the track: less goes by. */
export const WETTING_IN: Record<Warmth, number> = {
  hot: 0.2,
  mild: 0.15,
  cold: 0.1,
}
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

const DAY = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
})
const dayName = (date: string) => DAY.format(new Date(`${date}T12:00:00Z`))
const inches = (n: number) => `${Math.round(n * 100) / 100} in`

/** Whether a day's rain wets the track: forecast rain only when likely. */
function wets(day: RainDay, today: string): boolean {
  if (day.rain === null || day.rain < WETTING_IN[warmthOf(day.high)])
    return false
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
    if (day.date >= today) chances.push(chanceOn(day, today, wet, warmths))
    if (wet && wet.dried >= 1) wet = null
  }
  return chances
}

function chanceOn(
  day: RainDay,
  today: string,
  wet: Wet | null,
  warmths: readonly Warmth[],
): DayChance {
  const { date } = day
  const warmth = warmthOf(day.high)
  const said = (chance: OpenChance, why: string) => ({ date, chance, why })
  const ahead = date > today ? 'forecast' : 'expected'

  if (date === today && day.nightRain !== null) {
    if (day.nightRain >= WETTING_IN[warmth])
      return said(
        OpenChance.LIKELY_CLOSED,
        `${inches(day.nightRain)} of rain overnight, on a ${warmth} day: that's enough to wet the track.`,
      )
  }
  if (wet && wet.last === date)
    return said(
      OpenChance.LIKELY_CLOSED,
      `Rain is ${ahead} that day (${day.chance ?? '?'}% chance, about ${inches(day.rain ?? 0)}).`,
    )
  if (wet && wet.dried < 1) {
    const since = warmths.length
      ? `, and it's been ${[...new Set(warmths)].map((w) => WARMTH_WORDS[w]).join(' then ')} since`
      : ''
    return said(
      wet.dried >= NEARLY_DRY ? OpenChance.UNSURE : OpenChance.LIKELY_CLOSED,
      `${inches(wet.total)} of rain by ${dayName(wet.last)}${since}: ${
        wet.dried >= NEARLY_DRY
          ? 'it may have dried out enough by then'
          : 'the track likely needs more drying time'
      }.`,
    )
  }
  if (
    day.chance !== null &&
    day.chance >= FAIR_RAIN_PERCENT &&
    (day.rain === null || day.rain >= WETTING_IN[warmth])
  )
    return said(
      OpenChance.UNSURE,
      `A ${day.chance}% chance of rain ${ahead === 'forecast' ? 'is forecast' : 'today'}.`,
    )
  return said(
    OpenChance.LIKELY_OPEN,
    wet === null && day.chance !== null && day.chance < FAIR_RAIN_PERCENT
      ? 'No rain to speak of, from the weather the site has.'
      : 'The track should have dried out, from the weather the site has.',
  )
}

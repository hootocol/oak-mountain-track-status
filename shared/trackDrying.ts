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

/** What a day's chance comes from, for the noon heads-up (user, 2027-01-02). */
export const ChanceCause = {
  /** Rain on the day or the night before: fallen, or a chance of it. */
  RAIN: 'rain',
  /** Water left in the track from rain before. */
  WET: 'wet',
  /** Rain on a recent day isn't known. */
  UNKNOWN: 'unknown',
  /** Nothing to keep it wet. */
  DRY: 'dry',
} as const
export type ChanceCause = (typeof ChanceCause)[keyof typeof ChanceCause]

export interface DayChance {
  date: string
  chance: OpenChance
  /** Why, in plain words, for Moto and the admin page. */
  why: string
  cause: ChanceCause
  /** Why in a few words, for an alert: `a 45% chance of rain`. */
  brief: string
}

const Warmth = { HOT: 'hot', MILD: 'mild', COLD: 'cold' } as const
type Warmth = (typeof Warmth)[keyof typeof Warmth]

/**
 * °F: hot from 80, cold at 40 and under (was under 50: user, 2026-12-22, "40° and
 * under"). The typical evaporation below was measured at the old cutoff.
 */
export const HOT_F = 80
export const COLD_F = 40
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
/**
 * On a day that will barely dry, gray, still and humid, less rain wets the
 * track, each 0.05 in under the usual (user, 2027-01-02: a shower at 6 AM
 * soaked the ground on such a day, 0.21 in counted, and the site said
 * likely open). Its forecast evaporation says it: this much or less, about
 * a quarter of a typical mild day's, was about 1 day in 17 at the park in
 * Open-Meteo's history for November 2025 to March 2026. Sunny or windy,
 * the operator's rule, wins over it.
 */
export const SLOW_DRYING_IN = 0.03
export const WETTING_IN_SLOW: Record<Warmth, number> = {
  hot: 0.25,
  mild: 0.2,
  cold: 0.15,
}
/**
 * On a day that will barely dry, rain measured nearby since 7 PM the night
 * before makes today could go either way from this much, short of what
 * closes it (user, 2027-01-02: 0.17 in by 11 AM on a gray, still day left
 * the track wet, and the site said likely open).
 */
export const MAY_BE_WET_IN_SLOW = 0.1
/**
 * Whether `day` will barely dry: its forecast evaporation, and never on a
 * day sunny or windy, as the operator's rule wins.
 */
export const barelyDries = (day: RainDay) =>
  day.evaporation !== null &&
  day.evaporation <= SLOW_DRYING_IN &&
  !sunnyOrWindy(day)
/** The rain that wets the track on `day`. */
const wettingIn = (day: RainDay) =>
  (barelyDries(day)
    ? WETTING_IN_SLOW
    : sunnyOrWindy(day)
      ? WETTING_IN_SUNNY_OR_WINDY
      : WETTING_IN)[warmthOf(day.high)]

/**
 * The track as a meter of the water in it (user, 2026-12-18): rain fills
 * it, and each day it keeps e^-(DRAIN_PER_DAY + PULL_PER_INCH × the day's
 * evaporation) of what it had. So old rain counts for less as it ages, more
 * rain takes longer to dry, and a day that takes up more water dries it
 * faster: from the forecast's sun, wind, warmth and dryness, or the typical
 * day at its warmth when the forecast doesn't give it. Fitted to "3-4 days
 * of clear weather" after the 2.4 in forecast for Christmas week 2026, the
 * 4th day could go either way (user, 2026-12-18), and to the operator's
 * days of drying (light, moderate and heavy rain at each warmth,
 * 2026-12-13). Typical days, against those: light rain on a cold day dries
 * a day sooner, and moderate rain on a mild day could go either way the day
 * after rather than closed.
 */
export const DRAIN_PER_DAY = 0.12
export const PULL_PER_INCH = 4.5
/**
 * Inches of evaporation on a typical dry day at the park at each warmth
 * (Open-Meteo's history, Dec 2024 to Nov 2026), for a day without it.
 */
const TYPICAL_EVAPORATION: Record<Warmth, number> = {
  hot: 0.197,
  mild: 0.112,
  cold: 0.063,
}
/**
 * Inches in the meter: likely closed from CLOSED_IN, could go either way
 * from EITHER_WAY_IN, likely open below. The same whatever the day's
 * weather, so a drying track only gets better (review, 2026-12-18), but
 * for a day that will barely dry and follows a day that wasn't likely open,
 * or has more water in it than that day (its doubtful rain too): it could
 * go either way from
 * EITHER_WAY_IN_SLOW (user,
 * 2027-01-02: 0.35 in the day before leaves about 0.28 in on a gray, still
 * day, which stays wet). So with no more water in the track it holds a
 * track at could go either way longer, never brings it back ("If a sunny
 * day is followed by a grey day with no extra rain... the forecast should
 * not read worse"). A day's sun
 * and warmth otherwise say only how much new rain closes it (WETTING_IN).
 */
export const CLOSED_IN = 0.45
export const EITHER_WAY_IN = 0.3
export const EITHER_WAY_IN_SLOW = 0.2
/**
 * A day's own forecast rain closes it at this chance or more, and makes it
 * could go either way from the next.
 */
export const LIKELY_RAIN_PERCENT = 60
export const FAIR_RAIN_PERCENT = 30
/**
 * Forecast rain fills the meter in full at this chance or more, more likely
 * than not, and by its chance below it: the amount is already a blend of
 * the models, so taking only part of it for a likely chance would count the
 * doubt twice (user, 2026-12-18: "55% is too high to ignore").
 */
export const FULL_RAIN_PERCENT = 50
/**
 * Days back that rain not known may still matter: the meter can hold heavy
 * rain on cold days most of a week.
 */
const LONGEST_DRYING = 6
/** Less rain than this isn't said as rain. */
const RAIN_NOTED_IN = 0.01
/** Below this much water the track is dry: what fell before no longer says why. */
const DRY_IN = 0.1

const WARMTHS = Object.values(Warmth)

/**
 * The rules above in plain words, for the forecast review (user,
 * 2026-12-14) and for Moto to explain the forecast from (user, 2026-12-18):
 * built from the same numbers, so what the AI is told can't drift from what
 * the site does. They say every rule `openChances` runs, in its order.
 */
export const RULES_IN_WORDS = [
  `The rain is from the National Weather Service's National Blend of Models for the park (through Open-Meteo: the newest forecast for hours ahead), but for hours already past, which are the rain measured at the Weather Service's stations at the Alabaster and Birmingham airports (the higher of the two) where they reported, and where neither reported the most any recent forecast run had. None of it is a gauge at the track.`,
  `A day is hot at ${HOT_F}°F or more, cold at ${COLD_F}°F or under, and mild between, by its high.`,
  `A day's rain counts from 7 PM the night before to 7 PM. It closes the track at ${WARMTHS.map((w) => `${WETTING_IN[w]} in on a ${w} day`).join(', ')}.`,
  `On a day the forecast shows sunny (${SUNNY_HOURS} hours of sunshine or more) or windy (a top wind of ${WINDY_MPH} mph or more), it closes the track at ${WARMTHS.map((w) => `${WETTING_IN_SUNNY_OR_WINDY[w]} in on a ${w} day`).join(', ')}.`,
  `On a day that will barely dry (the forecast's evaporation ${SLOW_DRYING_IN} in or less: gray, still and humid) and isn't sunny or windy, it closes the track at ${WARMTHS.map((w) => `${WETTING_IN_SLOW[w]} in on a ${w} day`).join(', ')}, and today could go either way from ${MAY_BE_WET_IN_SLOW} in measured near the track since 7 PM the night before.`,
  `The track is a meter of the water in it, starting empty a week back (the oldest weather the site reads). Each day it keeps e^-(${DRAIN_PER_DAY} + ${PULL_PER_INCH} × the day's evaporation in inches) of the water it had (${WARMTHS.map((w) => `a typical ${w} day keeps about ${Math.round(100 * Math.exp(-(DRAIN_PER_DAY + PULL_PER_INCH * TYPICAL_EVAPORATION[w])))}%`).join(', ')}), then the day's rain goes in. Rain that has fallen counts in full. Today, its overnight rain and the rain measured nearby so far count as fallen, and enough of it closes the track at the same amounts; the rest of today's rain counts as forecast. Forecast rain counts in full at a ${FULL_RAIN_PERCENT}% chance or more, or with no chance given. Less likely rain counts by its chance (a ${FULL_RAIN_PERCENT / 2}% chance counts half), but alone it can make a day only could go either way: only rain that fell or is at least ${FULL_RAIN_PERCENT}% likely can make the meter say likely closed. A day's own forecast rain under a ${LIKELY_RAIN_PERCENT}% chance isn't in that day's own meter (its chance is said instead), only in the days after. The evaporation is the forecast's (its sun, wind, warmth and dryness in one), or when not given ${WARMTHS.map((w) => `${TYPICAL_EVAPORATION[w]} in on a ${w} day`).join(', ')}. So old rain counts for less as it ages, and more rain takes longer to dry.`,
  `Rain overnight, from 7 PM the night before to 8 AM, closes the track at the same amounts. Last night's counts as it fell; a night ahead closes it only at a ${LIKELY_RAIN_PERCENT}% chance or more (the higher of the day before's and the day's), and makes it could go either way from ${FAIR_RAIN_PERCENT}%.`,
  `A day is likely closed while the meter holds ${CLOSED_IN} in or more, could go either way from ${EITHER_WAY_IN} in (${EITHER_WAY_IN_SLOW} in on a day that will barely dry and follows a day that wasn't likely open, or has more water in it than that day (its forecast rain under a ${LIKELY_RAIN_PERCENT}% chance too), so it never reads worse as it dries), and likely open below.`,
  `A day's own forecast rain closes it at a ${LIKELY_RAIN_PERCENT}% chance or more (or with no chance given), and makes it could go either way from ${FAIR_RAIN_PERCENT}% when enough is forecast to wet the track or the amount isn't known.`,
  `When the rain for any of the last ${LONGEST_DRYING} days isn't known, a day that would be likely open could go either way instead.`,
  `Each day is judged in this order, the first that applies deciding: rain measured today enough to close the track; overnight rain; its own rain enough to close the track, at a ${LIKELY_RAIN_PERCENT}% chance or more (likely closed); the meter; on a day that will barely dry, ${MAY_BE_WET_IN_SLOW} in or more of rain measured since 7 PM the night before (could go either way); a ${FAIR_RAIN_PERCENT}% chance or more of its own rain enough to wet the track (could go either way); rain not known for any of the last ${LONGEST_DRYING} days (could go either way); and otherwise likely open.`,
].join('\n')

const warmthOf = (high: number | null): Warmth =>
  high === null
    ? Warmth.MILD
    : high >= HOT_F
      ? Warmth.HOT
      : high <= COLD_F
        ? Warmth.COLD
        : Warmth.MILD
const WARMTH_WORDS: Record<Warmth, string> = {
  hot: `hot (${HOT_F}°F or more)`,
  mild: 'mild',
  cold: `cold (${COLD_F}°F or under)`,
}

/** A chance as said after "a": `an 8% chance`, `a 45% chance`. */
const aChance = (percent: number) =>
  `${/^(8|11|18)/.test(String(percent)) ? 'an' : 'a'} ${percent}% chance`

const capitalized = (words: string) =>
  words.charAt(0).toUpperCase() + words.slice(1)

/** Inches as said: `0.42 in`. */
export const inches = (n: number) => `${Math.round(n * 100) / 100} in`

/** Whether a day's rain wets the track on its own: forecast rain only when likely. */
function wets(day: RainDay, today: string): boolean {
  if (day.rain === null || day.rain < wettingIn(day)) return false
  return (
    day.date < today || day.chance === null || day.chance >= LIKELY_RAIN_PERCENT
  )
}

/** Of the water in the track, what's left after `day`'s drying. */
const keeps = (day: RainDay) =>
  Math.exp(
    -(
      DRAIN_PER_DAY +
      PULL_PER_INCH *
        (day.evaporation ?? TYPICAL_EVAPORATION[warmthOf(day.high)])
    ),
  )

/**
 * The rain that has fallen on today's `day`: last night's, or what was
 * measured nearby so far (user, 2027-01-02), the more.
 */
const fallenToday = (day: RainDay) =>
  Math.max(day.nightRain ?? 0, day.fell ?? 0)

/**
 * `day`'s rain for the meter: what has fallen (today, last night's or what
 * was measured nearby so far, user, 2027-01-02), what's forecast at least
 * as likely as not, in full, and the rest of the forecast by its chance.
 */
function rainOf(
  day: RainDay,
  today: string,
): { fell: number; likely: number; maybe: number } {
  const rain = day.rain ?? 0
  if (day.date < today) return { fell: rain, likely: 0, maybe: 0 }
  const fell = day.date === today ? Math.min(fallenToday(day), rain) : 0
  const ahead = rain - fell
  if (day.chance === null || day.chance >= FULL_RAIN_PERCENT)
    return { fell, likely: ahead, maybe: 0 }
  return { fell, likely: 0, maybe: (ahead * day.chance) / FULL_RAIN_PERCENT }
}

/** Rain said in a day's reason, from the day it fell. */
function noteRain(wet: Wet, inches: number, date: string) {
  if (inches < RAIN_NOTED_IN) return
  wet.total += inches
  wet.lastIn = inches
  wet.last = date
  wet.warmths.length = 0
}

interface Wet {
  /** The meter: inches of water in the track. */
  water: number
  /**
   * The part of it from rain that fell or was at least as likely as not:
   * only this can say likely closed (second review, 2026-12-18).
   */
  sure: number
  /** The latest less likely rain in the meter, for its reason. */
  maybe: { date: string; rain: number; chance: number } | null
  /** The rain since the track was last dry, as said, and when it last fell. */
  total: number
  last: string | null
  /** The rain said on `last` itself. */
  lastIn: number
  /** The warmth of each dry day since. */
  warmths: Warmth[]
  /** The water that makes this day could go either way. */
  eitherWay: number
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
  const wet: Wet = {
    water: 0,
    sure: 0,
    maybe: null,
    total: 0,
    last: null,
    lastIn: 0,
    warmths: [],
    eitherWay: EITHER_WAY_IN,
  }
  // What the day before read, and the water in the track then, its own
  // doubtful rain too, as the next day's meter counts it.
  let held = false
  let heldWater = 0
  let before: RainDay | null = null
  let unknown: string | null = null
  for (const day of days) {
    const { fell, likely, maybe } = rainOf(day, today)
    const kept = keeps(day)
    wet.water = wet.water * kept + fell + likely + maybe
    wet.sure = wet.sure * kept + fell + likely
    // A day's own forecast rain short of a likely chance is for its chance
    // to say, not its meter; the days after count it (review, 2026-12-18).
    const doubted =
      day.date >= today &&
      day.chance !== null &&
      day.chance < LIKELY_RAIN_PERCENT
    const ownDoubt = doubted ? likely + maybe : 0
    const ownSureDoubt = doubted ? likely : 0
    const meter = {
      water: wet.water - ownDoubt,
      sure: wet.sure - ownSureDoubt,
    }
    wet.eitherWay =
      barelyDries(day) && (held || meter.water > heldWater)
        ? EITHER_WAY_IN_SLOW
        : EITHER_WAY_IN
    // Said as rain when it fell or is at least as likely as not; a slighter
    // chance fills the meter without being said.
    if (fell + (doubted ? 0 : likely) >= RAIN_NOTED_IN)
      noteRain(wet, fell + (doubted ? 0 : likely), day.date)
    else if (wet.last !== null) wet.warmths.push(warmthOf(day.high))
    // Days before today too, so the next is held by what they read.
    const chance = chanceOn(day, today, wet, meter, before, unknown)
    if (day.date >= today) chances.push(chance)
    held = chance.chance !== OpenChance.LIKELY_OPEN
    heldWater = wet.water
    if (doubted) noteRain(wet, likely, day.date)
    if (maybe >= RAIN_NOTED_IN && day.chance !== null)
      wet.maybe = {
        date: day.date,
        rain: (day.rain ?? 0) - fell,
        chance: day.chance,
      }
    // Dry: what fell before no longer says why.
    if (wet.sure < DRY_IN) {
      wet.total = 0
      wet.last = null
      wet.warmths.length = 0
    }
    if (wet.water < EITHER_WAY_IN_SLOW) wet.maybe = null
    if (day.rain === null) unknown = day.date
    before = day
  }
  return chances
}

function chanceOn(
  day: RainDay,
  today: string,
  wet: Wet,
  /** The meter and its sure part, less the day's own doubtful rain. */
  meter: { water: number; sure: number },
  before: RainDay | null,
  unknown: string | null,
): DayChance {
  const { date } = day
  const warmth = warmthOf(day.high)
  const said = (
    chance: OpenChance,
    why: string,
    cause: ChanceCause,
    brief: string,
  ): DayChance => ({ date, chance, why, cause, brief })
  const ahead = date > today ? 'forecast' : 'expected'
  const wetting = wettingIn(day)
  const chanceOfRain =
    day.chance === null ? 'rain forecast' : `${aChance(day.chance)} of rain`

  const kind = barelyDries(day)
    ? `${warmth} day that will barely dry`
    : `${warmth} day`
  // Rain measured nearby today past last night's: fallen, whatever the
  // forecast's chance (user, 2027-01-02).
  const fellToday =
    date === today && day.fell !== undefined && day.fell > (day.nightRain ?? 0)
      ? day.fell
      : null
  if (fellToday !== null && fellToday >= wetting)
    return said(
      OpenChance.LIKELY_CLOSED,
      `${inches(fellToday)} of rain has fallen today, on a ${kind}: that's enough to wet the track.`,
      ChanceCause.RAIN,
      `${inches(fellToday)} of rain today`,
    )
  if (day.nightRain !== null && day.nightRain >= wetting) {
    const overnight = `${inches(day.nightRain)} of rain overnight, on a ${kind}`
    // Last night's has fallen; a night ahead's is only as likely as forecast.
    const likely = Math.max(before?.chance ?? 0, day.chance ?? 0)
    if (date === today || likely >= LIKELY_RAIN_PERCENT)
      return said(
        OpenChance.LIKELY_CLOSED,
        `${overnight}${date === today ? '' : ` is forecast (${likely}% chance)`}: that's enough to wet the track.`,
        ChanceCause.RAIN,
        date === today
          ? `${inches(day.nightRain)} of rain overnight`
          : `${aChance(likely)} of rain overnight`,
      )
    if (likely >= FAIR_RAIN_PERCENT)
      return said(
        OpenChance.UNSURE,
        `${overnight} is forecast, at a ${likely}% chance: it may be wet.`,
        ChanceCause.RAIN,
        `${aChance(likely)} of rain overnight`,
      )
  }
  if (wets(day, today))
    return said(
      OpenChance.LIKELY_CLOSED,
      `Rain is ${ahead} (${day.chance ?? '?'}% chance, about ${inches(day.rain ?? 0)} from 7 PM the night before to 7 PM).`,
      ChanceCause.RAIN,
      chanceOfRain,
    )
  // Said by the rain that holds most of the water: fallen or likely, or
  // less likely forecast rain, which alone can't say likely closed.
  const sureSays = wet.last !== null && meter.sure >= meter.water - meter.sure
  if (wet.last !== null && sureSays && meter.water >= wet.eitherWay) {
    const closed = meter.sure >= CLOSED_IN
    const since = wet.warmths.length
      ? `, and it's been ${[...new Set(wet.warmths)].map((w) => WARMTH_WORDS[w]).join(' then ')} since`
      : ''
    return said(
      closed ? OpenChance.LIKELY_CLOSED : OpenChance.UNSURE,
      `${inches(wet.total)} of rain by ${formatShortDate(wet.last)}${since}: ${
        closed
          ? 'the track likely needs more drying time'
          : 'it may have dried out enough by then'
      }.`,
      ChanceCause.WET,
      `wet from ${inches(wet.total)} of rain`,
    )
  }
  if (wet.maybe !== null && meter.water >= wet.eitherWay) {
    const { date: on, rain, chance } = wet.maybe
    return said(
      OpenChance.UNSURE,
      `About ${inches(rain)} of rain at ${aChance(chance)} ${on < today ? 'was forecast' : 'is forecast'} for ${formatShortDate(on)}: it may leave the track wet.`,
      ChanceCause.WET,
      'maybe wet from rain before',
    )
  }
  // Rain measured today short of closing it (that's said above), on a day
  // that will barely dry: it may be wet, unless more rain says worse. Only
  // what was measured: today's overnight hours not yet measured are still
  // forecast (review, 2027-01-02).
  const measuredToday = date === today ? (day.fell ?? 0) : 0
  if (barelyDries(day) && measuredToday >= MAY_BE_WET_IN_SLOW)
    return said(
      OpenChance.UNSURE,
      `${inches(measuredToday)} of rain ${fellToday !== null ? 'has fallen today' : 'overnight'}, on a ${kind}: it may be wet.`,
      ChanceCause.RAIN,
      `${inches(measuredToday)} of rain ${fellToday !== null ? 'today' : 'overnight'}`,
    )
  if (
    day.chance !== null &&
    day.chance >= FAIR_RAIN_PERCENT &&
    (day.rain === null || day.rain >= wetting)
  )
    return said(
      OpenChance.UNSURE,
      `${capitalized(aChance(day.chance))} of rain ${ahead === 'forecast' ? 'is forecast' : 'today'}.`,
      ChanceCause.RAIN,
      chanceOfRain,
    )
  if (unknown !== null && unknown >= addDays(date, -LONGEST_DRYING))
    return said(
      OpenChance.UNSURE,
      `The rain for ${formatShortDate(unknown)} isn't known, so it may still be wet.`,
      ChanceCause.UNKNOWN,
      "recent rain isn't known",
    )
  // Rain on the day itself, too little to wet the track, is said as that,
  // not as drying from before (user, 2027-01-02).
  // The day's own forecast rain at a chance short of likely isn't noted
  // as rain, so it's said with its chance.
  const doubted =
    day.rain !== null &&
    day.rain >= RAIN_NOTED_IN &&
    day.chance !== null &&
    day.chance >= FAIR_RAIN_PERCENT
      ? { rain: day.rain, chance: day.chance }
      : null
  const own =
    wet.last === date
      ? `Only ${inches(wet.lastIn)} of rain ${date > today ? 'is forecast' : fellToday !== null ? 'so far today' : day.chance !== null && day.chance < LIKELY_RAIN_PERCENT ? 'overnight' : 'today'}: not enough to wet the track.`
      : doubted
        ? `Only ${inches(doubted.rain)} of rain ${date > today ? 'is forecast' : 'today'}, at ${aChance(doubted.chance)}: not enough to wet the track.`
        : null
  return said(
    OpenChance.LIKELY_OPEN,
    own ??
      (wet.total === 0 && day.chance !== null && day.chance < FAIR_RAIN_PERCENT
        ? 'No rain to speak of, from the weather the site has.'
        : 'The track should have dried out, from the weather the site has.'),
    ChanceCause.DRY,
    'likely open',
  )
}

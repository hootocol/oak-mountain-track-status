import { RaceState, type Race } from './track'
import {
  clockWindow,
  formatTrackDate,
  isClockTime,
  isTrackDate,
  practiceWindow,
} from './trackTime'

/** Who runs the free clinics (D19). */
export const CLINIC_COACH = 'Coach Donna'

/**
 * What every rider should wear, new or not (D29): encouraged every ride,
 * required at races and other sanctioned events, and never said to be
 * optional for just riding (user, 2026-12-17). Gloves are recommended, as a
 * way to avoid injury, not required (user, 2026-12-29).
 */
export const RIDER_GEAR =
  "Wear long sleeves, long pants and closed-toed shoes every time you ride, for safety. They're required at races and other sanctioned events. Gloves are recommended, not required: they help avoid hand injuries in a fall."

/**
 * Where the loaner bikes and helmets are, free: the track's events, not
 * every day it's open (D29).
 */
const LOANER_PLACES = 'practice, races and clinics'

/** The free loaners, said plainly (D29). */
export const LOANERS = `Free loaner bikes and helmets at ${LOANER_PLACES}`

/**
 * Only a new rider's first single point race is free (user, 2026-12-13), not
 * any first race: said the same everywhere.
 */
export const FIRST_RACE_FREE = 'Your first single point race is free'

/**
 * What a race with a clinic tells new riders. The first single point race is
 * free; the USA BMX one-day membership behind that isn't mentioned (D19).
 */
export const NEW_RIDERS_INVITE = `New riders: come to the free clinic, then race the same day. ${FIRST_RACE_FREE}, and loaner bikes and helmets are free at ${LOANER_PLACES}. ${RIDER_GEAR}`

/** What each part of a race day is called, wherever it's written. */
export const RaceWords = {
  CLINIC: `Free clinic with ${CLINIC_COACH}`,
  /** Where there's no room for the coach's name: an alert. */
  CLINIC_SHORT: 'Free clinic',
  PRACTICE: 'Practice & registration',
  RACING: 'Racing',
  RACING_AFTER: 'Racing starts right after',
  /** A race with no event name (user, 2026-12-15). */
  LOCAL: 'Local race',
} as const

/** What's wrong with moving the race on `date` to `postponedTo`, if anything: it has to be later than both (D27). */
export function postponedToProblem(
  date: string,
  postponedTo: unknown,
  today: string,
): RaceProblem | null {
  return isTrackDate(postponedTo) && postponedTo > today && postponedTo > date
    ? null
    : RaceProblem.POSTPONED_TO
}

/** What a race that's off is called (D27). */
export const RaceOffWord = {
  [RaceState.POSTPONED]: 'Postponed',
  [RaceState.CANCELLED]: 'Cancelled',
} as const

/**
 * Why a race is off, wherever it's shown: `'Cancelled'`, `'Postponed to
 * Saturday, January 9'` or `'Postponed, new date to come'`; null when it's on.
 */
export function raceOff(race: Race): string | null {
  switch (race.state) {
    case RaceState.ON:
      return null
    case RaceState.CANCELLED:
      return RaceOffWord[race.state]
    case RaceState.POSTPONED:
      return race.postponedTo === null
        ? `${RaceOffWord[race.state]}, new date to come`
        : `${RaceOffWord[race.state]} to ${formatTrackDate(race.postponedTo)}`
  }
}

/** What a makeup race is called, wherever it's shown (user, 2026-12-15; D42). */
export const MakeupWords = {
  RACE: 'Makeup race',
  /** On a calendar day, where there's room for one word. */
  DAY: 'Makeup',
  RACE_DAY: 'Makeup race day!',
} as const

/**
 * Whether a race makes up a postponed one (D42). A race from a server rolled
 * back to before makeups has no `makeupFor` at all, and isn't one (review,
 * 2026-12-15).
 */
export const isMakeup = (
  race: Pick<Race, 'makeupFor'>,
): race is { makeupFor: string } => race.makeupFor != null

/**
 * A race's name as shown: its event name, said to be a makeup when it is
 * ("Gold Cup makeup", or "Makeup race"); null for a plain local race. So a
 * makeup is never taken for a race of its own (D42).
 */
export function raceName(
  race: Pick<Race, 'name' | 'makeupFor'>,
): string | null {
  if (!isMakeup(race)) return race.name
  return race.name ? `${race.name} makeup` : MakeupWords.RACE
}

/** `'Makeup for the race on Saturday, March 6'`; null for any other race (D42). */
export const makeupNote = (race: Pick<Race, 'makeupFor'>): string | null =>
  isMakeup(race)
    ? `Makeup for the race on ${formatTrackDate(race.makeupFor)}`
    : null

/** A race day's phrases, a makeup's note first: for posts. (Alerts say less, to read whole.) */
export function raceDayLines(race: Race): string[] {
  const note = makeupNote(race)
  return [...(note ? [note] : []), ...raceDayPhrases(race)]
}

/** A race day in order, one phrase each, for posts and the calendar. */
export function raceDayPhrases(race: Race): string[] {
  return [
    ...(race.clinic
      ? [
          `${RaceWords.CLINIC} ${clockWindow(race.clinic.start, race.clinic.end)}`,
        ]
      : []),
    `${RaceWords.PRACTICE} ${practiceWindow(race)}`,
    RaceWords.RACING_AFTER,
  ]
}

/** Practice & registration at most races (24 of 2027's 33), for a new race. */
export const USUAL_RACE = {
  practiceStart: '12:00',
  practiceEnd: '13:30',
} as const

/** Longest race name: room for "State Championship Prerace" and then some. */
export const MAX_NAME = 60
/** Highest entry fee, in dollars: well past any race's. */
export const MAX_FEE = 1000

export const RaceProblem = {
  TIME: 'Enter the practice & registration times.',
  ORDER: 'Practice & registration has to start before it ends.',
  CLINIC_TIME: 'Enter both clinic times, or leave both empty for no clinic.',
  CLINIC_ORDER: 'The clinic has to start before it ends.',
  CLINIC_BEFORE:
    'The clinic has to end by the time practice & registration starts.',
  NAME: `Give the race a name of ${MAX_NAME} letters at most, or leave it empty.`,
  FEE: `Enter the entry fee in whole dollars, up to $${MAX_FEE}, or leave it empty.`,
  POSTPONED_TO: 'Postpone a race to a later date, after today.',
  POINTS: 'Pick single, double or triple points.',
} as const
export type RaceProblem = (typeof RaceProblem)[keyof typeof RaceProblem]

/**
 * What's wrong with a race's practice & registration times, and its clinic's
 * (null or missing for none), if anything.
 */
export function raceTimesProblem(
  start: unknown,
  end: unknown,
  clinic: unknown = null,
): RaceProblem | null {
  if (!isClockTime(start) || !isClockTime(end)) return RaceProblem.TIME
  // `HH:MM` strings order the same way the times do.
  if (start >= end) return RaceProblem.ORDER
  if (clinic === null || clinic === undefined) return null
  const { start: from, end: to } = clinic as Record<string, unknown>
  if (!isClockTime(from) || !isClockTime(to)) return RaceProblem.CLINIC_TIME
  if (from >= to) return RaceProblem.CLINIC_ORDER
  return to <= start ? null : RaceProblem.CLINIC_BEFORE
}

/** A race's points: what a win counts for in the standings (user, 2026-12-13). */
export const RacePoints = { SINGLE: 1, DOUBLE: 2, TRIPLE: 3 } as const
export type RacePoints = (typeof RacePoints)[keyof typeof RacePoints]

/** The points a race can be, in order, in words. */
export const RACE_POINT_CHOICES: readonly {
  points: RacePoints
  words: string
  /** On the admin's choice. */
  short: string
}[] = [
  { points: RacePoints.SINGLE, words: 'Single point', short: 'Single' },
  { points: RacePoints.DOUBLE, words: 'Double points', short: 'Double' },
  { points: RacePoints.TRIPLE, words: 'Triple points', short: 'Triple' },
]

const POINT_WORDS = new Map<unknown, string>(
  RACE_POINT_CHOICES.map(({ points, words }) => [points, words]),
)

export const isRacePoints = (value: unknown): value is RacePoints =>
  POINT_WORDS.has(value)

/** `'Double points'`. */
export const pointsPhrase = (points: RacePoints): string =>
  POINT_WORDS.get(points) ?? ''

/** Practice & registration, short, for a race in a short row. */
export const PRACTICE_SHORT = 'P/R'

/**
 * What's wrong with a race's name and fee (null or missing for none), and
 * its points (missing for single), if anything.
 */
export function raceDetailsProblem(
  name: unknown,
  fee: unknown,
  points: unknown = RacePoints.SINGLE,
): RaceProblem | null {
  if (
    name !== null &&
    name !== undefined &&
    (typeof name !== 'string' ||
      name.trim() === '' ||
      name.trim().length > MAX_NAME)
  ) {
    return RaceProblem.NAME
  }
  if (
    fee !== null &&
    fee !== undefined &&
    !(
      Number.isInteger(fee) &&
      (fee as number) >= 0 &&
      (fee as number) <= MAX_FEE
    )
  ) {
    return RaceProblem.FEE
  }
  return isRacePoints(points) ? null : RaceProblem.POINTS
}

/** Marks a race's entry fee, pointing to MEMBERSHIP_NOTE. */
export const NOTE_MARK = '*'

/** What a rider needs beyond the entry fee (user, 2026-12-12). */
export const MEMBERSHIP_NOTE = `${FIRST_RACE_FREE}. After that, a USA BMX membership is required.`

/** `'Entry $35'`, or `'Free entry'`. */
export function entryPhrase(fee: number): string {
  return fee === 0 ? 'Free entry' : `Entry $${fee}`
}

/** After the race-day times: its points, and what entry costs when it's set. */
export function termsSentence(race: Race): string {
  const points = pointsPhrase(race.points)
  return `${points ? ` ${points}.` : ''}${race.fee === null ? '' : ` ${entryPhrase(race.fee)}.`}`
}

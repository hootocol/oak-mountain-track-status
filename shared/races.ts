import type { Race } from './track'
import { clockWindow, isClockTime, practiceWindow } from './trackTime'

/** Who runs the free clinics (D19). */
export const CLINIC_COACH = 'Coach Donna'

/**
 * What a race with a clinic tells new riders. The first race is free; the
 * USA BMX one-day membership behind that isn't mentioned (D19).
 */
export const NEW_RIDERS_INVITE =
  'New riders: come to the free clinic, then race the same day. Your first race is free, and we have loaner bikes and helmets.'

/** What each part of a race day is called, wherever it's written. */
export const RaceWords = {
  CLINIC: `Free clinic with ${CLINIC_COACH}`,
  PRACTICE: 'Practice & registration',
  RACING: 'Racing',
  RACING_AFTER: 'Racing starts right after',
} as const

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

export const RaceProblem = {
  TIME: 'Enter the practice & registration times.',
  ORDER: 'Practice & registration has to start before it ends.',
  CLINIC_TIME: 'Enter both clinic times, or leave both empty for no clinic.',
  CLINIC_ORDER: 'The clinic has to start before it ends.',
  CLINIC_BEFORE:
    'The clinic has to end by the time practice & registration starts.',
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

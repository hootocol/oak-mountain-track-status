import { isClockTime } from './trackTime'

/** Who runs the free clinics (D19). */
export const CLINIC_COACH = 'Coach Donna'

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

import { isClockTime } from './trackTime'

export const RaceProblem = {
  TIME: 'Enter the practice & registration times.',
  ORDER: 'Practice & registration has to start before it ends.',
} as const
export type RaceProblem = (typeof RaceProblem)[keyof typeof RaceProblem]

/** What's wrong with a race's practice & registration times, if anything. */
export function raceTimesProblem(
  start: unknown,
  end: unknown,
): RaceProblem | null {
  if (!isClockTime(start) || !isClockTime(end)) return RaceProblem.TIME
  // `HH:MM` strings order the same way the times do.
  return start < end ? null : RaceProblem.ORDER
}

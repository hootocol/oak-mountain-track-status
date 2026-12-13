import { isClockTime } from './trackTime'

/** Practice most weeks (D18): announced, or cancelled, on the day. */
export const USUAL_PRACTICE = {
  day: 'Tuesday',
  start: '17:00',
  end: '19:00',
} as const

export const PracticeProblem = {
  TIME: 'Enter the practice times.',
  ORDER: 'Practice has to start before it ends.',
} as const
export type PracticeProblem =
  (typeof PracticeProblem)[keyof typeof PracticeProblem]

/** What's wrong with practice times, if anything. */
export function practiceTimesProblem(
  start: unknown,
  end: unknown,
): PracticeProblem | null {
  if (!isClockTime(start) || !isClockTime(end)) return PracticeProblem.TIME
  return start < end ? null : PracticeProblem.ORDER
}

/** What riders are told when there's no practice: they can still ride. */
export const NO_PRACTICE_NOTE = 'The track is still open for riding.'

/** From 4 pm on, practice is "tonight". */
const EVENING = '16:00'

export function practiceWhen(practice: { start: string }): string {
  return practice.start >= EVENING ? 'tonight' : 'today'
}

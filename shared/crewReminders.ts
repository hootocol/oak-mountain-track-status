import type { Alert } from './alerts'
import { SitePath } from './sitePages'
import {
  addDays,
  formatClock,
  formatTrackDate,
  trackDate,
  trackTimeOfDay,
} from './trackTime'

/**
 * A volunteer's race reminders (PLAN item 19; user, 2026-12-31): an alert
 * three days before each race they're helping at, and "Still coming
 * tomorrow?" the evening before, on their own phone. They can answer from
 * the first one until race day ends, and change it; their lead sees the
 * answers, and "Hasn't answered" from the evening before.
 */

/** A volunteer's answer to "Still coming?". */
export const CrewAnswer = { YES: 'yes', NO: 'no' } as const
export type CrewAnswer = (typeof CrewAnswer)[keyof typeof CrewAnswer]

const ANSWERS = new Set<unknown>(Object.values(CrewAnswer))
export const isCrewAnswer = (value: unknown): value is CrewAnswer =>
  ANSWERS.has(value)

/** The two reminders before a race. */
export const CrewReminder = { AHEAD: 'ahead', EVENING: 'evening' } as const
export type CrewReminder = (typeof CrewReminder)[keyof typeof CrewReminder]

/**
 * When each goes: days before the race, from what track time, and until
 * when (a run that missed its time sends nothing at night).
 */
const WHEN: Record<
  CrewReminder,
  { daysBefore: number; from: string; until: string }
> = {
  [CrewReminder.AHEAD]: { daysBefore: 3, from: '10:00', until: '20:00' },
  [CrewReminder.EVENING]: { daysBefore: 1, from: '17:00', until: '21:00' },
}

/** The day a race's reminder of this kind goes. */
export const reminderDate = (kind: CrewReminder, raceDate: string) =>
  addDays(raceDate, -WHEN[kind].daysBefore)

/** The date of the race whose reminder of this kind is due now, or null. */
export function reminderDue(kind: CrewReminder, now: Date): string | null {
  const { daysBefore, from, until } = WHEN[kind]
  const time = trackTimeOfDay(now)
  return time >= from && time < until
    ? addDays(trackDate(now), daysBefore)
    : null
}

/** Whether `now` is on or after `date` at `time`, track time. */
const since = (date: string, time: string, now: Date) => {
  const today = trackDate(now)
  return today > date || (today === date && trackTimeOfDay(now) >= time)
}

/** Whether "Still coming?" is asked: from the first reminder until race day ends. */
export const isAsking = (raceDate: string, now: Date) =>
  trackDate(now) <= raceDate &&
  since(
    reminderDate(CrewReminder.AHEAD, raceDate),
    WHEN[CrewReminder.AHEAD].from,
    now,
  )

/** Whether a volunteer who hasn't answered shows so: from the evening question. */
export const isAnswerDue = (raceDate: string, now: Date) =>
  since(
    reminderDate(CrewReminder.EVENING, raceDate),
    WHEN[CrewReminder.EVENING].from,
    now,
  )

const weekday = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
})

/**
 * A reminder's words, short to read whole on a lock screen (D28; user,
 * 2026-12-31). Tapped, it opens the volunteer page, where the question is.
 */
export function crewReminderAlert(
  kind: CrewReminder,
  race: { date: string; practiceStart: string },
): Alert {
  const said =
    kind === CrewReminder.AHEAD
      ? {
          title: `You're helping ${formatTrackDate(race.date)}`,
          body: `Registration ${formatClock(race.practiceStart)}. Tap if your plans changed.`,
        }
      : {
          title: 'Still coming tomorrow?',
          body: `${weekday.format(new Date(`${race.date}T12:00:00Z`))}'s race. Tap to say yes or that you can't make it.`,
        }
  return { ...said, url: SitePath.VOLUNTEER, tag: `crew-${race.date}` }
}

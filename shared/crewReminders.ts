import { AlertTag, type Alert } from './alerts'
import { SitePath } from './sitePages'
import {
  formatClock,
  formatTrackDate,
  formatWeekday,
  hasPassed,
  trackDate,
  windowDay,
  windowDue,
  type DayWindow,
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

/** When each goes, before the race. */
const WHEN: Record<CrewReminder, DayWindow> = {
  [CrewReminder.AHEAD]: { daysBefore: 3, from: '10:00', until: '20:00' },
  [CrewReminder.EVENING]: { daysBefore: 1, from: '17:00', until: '21:00' },
}

/** The day a race's reminder of this kind goes. */
export const reminderDate = (kind: CrewReminder, raceDate: string) =>
  windowDay(WHEN[kind], raceDate)

/** The date of the race whose reminder of this kind is due now, or null. */
export const reminderDue = (kind: CrewReminder, now: Date) =>
  windowDue(WHEN[kind], now)

/** Whether a race's reminder of this kind has gone, or would have by now. */
const hasGone = (kind: CrewReminder, raceDate: string, now: Date) =>
  hasPassed(reminderDate(kind, raceDate), WHEN[kind].from, now)

/** Whether "Still coming?" is asked: from the first reminder until race day ends. */
export const isAsking = (raceDate: string, now: Date) =>
  trackDate(now) <= raceDate && hasGone(CrewReminder.AHEAD, raceDate, now)

/** Whether a volunteer who hasn't answered shows so: from the evening question. */
export const isAnswerDue = (raceDate: string, now: Date) =>
  hasGone(CrewReminder.EVENING, raceDate, now)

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
          body: `${formatWeekday(race.date)}'s race. Tap to say yes or that you can't make it.`,
        }
  return { ...said, url: SitePath.VOLUNTEER, tag: AlertTag.crew(race.date) }
}

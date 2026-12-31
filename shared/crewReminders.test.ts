import { describe, expect, it } from 'vitest'
import { ALERT_BODY_MAX, ALERT_TITLE_MAX, characterCount } from './alerts'
import {
  CrewAnswer,
  CrewReminder,
  crewReminderAlert,
  isAnswerDue,
  isAsking,
  isCrewAnswer,
  reminderDate,
  reminderDue,
} from './crewReminders'
import { SitePath } from './sitePages'

/** A track time on a day in March (CST, 6 hours behind UTC). */
const at = (date: string, time: string) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(Date.parse(`${date}T00:00:00Z`) + ((h + 6) * 60 + m) * 60_000)
}

const RACE = { date: '2027-03-06', practiceStart: '12:00' }

describe("a volunteer's race reminders (user, 2026-12-31)", () => {
  it('reminds 3 days before, and asks "Still coming?" the evening before', () => {
    expect(crewReminderAlert(CrewReminder.AHEAD, RACE)).toEqual({
      title: "You're helping Saturday, March 6",
      body: 'Registration 12:00 pm. Tap if your plans changed.',
      url: SitePath.VOLUNTEER,
      tag: 'crew-2027-03-06',
    })
    expect(crewReminderAlert(CrewReminder.EVENING, RACE)).toEqual({
      title: 'Still coming tomorrow?',
      body: "Saturday's race. Tap to say yes or that you can't make it.",
      url: SitePath.VOLUNTEER,
      tag: 'crew-2027-03-06',
    })
  })

  it('reads whole on a lock screen, whatever the day', () => {
    // The longest day and time.
    const longest = { date: '2027-09-29', practiceStart: '10:30' }
    for (const kind of Object.values(CrewReminder)) {
      const alert = crewReminderAlert(kind, longest)
      expect(characterCount(alert.title)).toBeLessThanOrEqual(ALERT_TITLE_MAX)
      expect(characterCount(alert.body)).toBeLessThanOrEqual(ALERT_BODY_MAX)
    }
  })

  it('goes at 10 am three days before, and at 5 pm the evening before', () => {
    expect(reminderDate(CrewReminder.AHEAD, RACE.date)).toBe('2027-03-03')
    expect(reminderDate(CrewReminder.EVENING, RACE.date)).toBe('2027-03-05')
    expect(reminderDue(CrewReminder.AHEAD, at('2027-03-03', '09:59'))).toBe(
      null,
    )
    expect(reminderDue(CrewReminder.AHEAD, at('2027-03-03', '10:00'))).toBe(
      RACE.date,
    )
    expect(reminderDue(CrewReminder.EVENING, at('2027-03-05', '16:59'))).toBe(
      null,
    )
    expect(reminderDue(CrewReminder.EVENING, at('2027-03-05', '17:00'))).toBe(
      RACE.date,
    )
    // Not at night: a run that missed the evening sends nothing at midnight.
    expect(reminderDue(CrewReminder.AHEAD, at('2027-03-03', '20:00'))).toBe(
      null,
    )
    expect(reminderDue(CrewReminder.EVENING, at('2027-03-05', '21:00'))).toBe(
      null,
    )
  })

  it('asks from the first reminder until race day ends (user, 2026-12-31)', () => {
    expect(isAsking(RACE.date, at('2027-03-03', '09:59'))).toBe(false)
    expect(isAsking(RACE.date, at('2027-03-03', '10:00'))).toBe(true)
    expect(isAsking(RACE.date, at('2027-03-06', '23:59'))).toBe(true)
    expect(isAsking(RACE.date, at('2027-03-07', '00:00'))).toBe(false)
  })

  it('says "Hasn\'t answered" from 5 pm the evening before', () => {
    expect(isAnswerDue(RACE.date, at('2027-03-05', '16:59'))).toBe(false)
    expect(isAnswerDue(RACE.date, at('2027-03-05', '17:00'))).toBe(true)
    expect(isAnswerDue(RACE.date, at('2027-03-06', '12:00'))).toBe(true)
  })

  it('takes only yes or no for an answer', () => {
    expect(isCrewAnswer(CrewAnswer.YES)).toBe(true)
    expect(isCrewAnswer(CrewAnswer.NO)).toBe(true)
    for (const other of ['maybe', '', null, undefined, 1, 'YES'])
      expect(isCrewAnswer(other)).toBe(false)
  })
})

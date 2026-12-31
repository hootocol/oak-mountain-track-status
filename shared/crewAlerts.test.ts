import { describe, expect, it } from 'vitest'
import { AlertTag } from './alerts'
import { crewChangeAlert, makeupOffAlert } from './crewAlerts'
import { SitePath } from './sitePages'
import { RaceState } from './track'

const race = (state: RaceState, postponedTo: string | null = null) => ({
  date: '2027-03-06',
  state,
  postponedTo,
})

describe("a race's crew is told when it changes (user, 2026-12-31)", () => {
  it('says the date first, and the new date when there is one', () => {
    expect(crewChangeAlert(race(RaceState.POSTPONED, '2027-03-13'))).toEqual({
      title: 'Race postponed: Sat, Mar 6',
      body: "It's now Sat, Mar 13. Tap to help at the new date if you're free.",
      url: SitePath.VOLUNTEER,
      tag: AlertTag.crew('2027-03-06'),
    })
    // Its makeup may wait months, held in reserve (user, 2026-12-31).
    expect(crewChangeAlert(race(RaceState.POSTPONED))).toMatchObject({
      title: 'Race postponed: Sat, Mar 6',
      body: "Its new date isn't set yet. We'll tell you when it is.",
    })
    expect(crewChangeAlert(race(RaceState.CANCELLED))).toMatchObject({
      title: 'Race cancelled: Sat, Mar 6',
      body: 'Thanks for signing up. Tap to see your other races.',
    })
    expect(crewChangeAlert(race(RaceState.ON))).toMatchObject({
      title: 'Race back on: Sat, Mar 6',
      body: "You're on its crew again. Tap if you can't make it.",
    })
  })

  it('tells the crew of a makeup that is dropped', () => {
    expect(makeupOffAlert('2027-03-13')).toEqual({
      title: 'Makeup race off: Sat, Mar 13',
      body: "You're off its crew. Tap to see when the race is on now.",
      url: SitePath.VOLUNTEER,
      tag: AlertTag.crew('2027-03-13'),
    })
  })
})

import { describe, expect, it } from 'vitest'
import { dropOutAlert, noLeadAlert } from './adminAlerts'
import { ALERT_TITLE_MAX, characterCount } from './alerts'
import { NO_LEAD_ALERT } from './crew'

describe('the race lead is told when someone drops out (user, 2026-12-31)', () => {
  it('names them, and says who is left', () => {
    expect(dropOutAlert('Kim Lee', '2027-03-06', 5)).toEqual({
      title: "Kim Lee can't help Sat, Mar 6",
      body: "5 left on your crew. Tap to see who's coming.",
    })
    expect(dropOutAlert('Kim Lee', '2027-03-06', 0).body).toBe(
      'Nobody left on your crew. Tap to see the race.',
    )
  })

  it('cuts a long name, never the date', () => {
    const { title } = dropOutAlert(
      'Bartholomew-Alexander Montgomery-Whitfield',
      '2027-09-29',
      3,
    )
    expect(characterCount(title)).toBe(ALERT_TITLE_MAX)
    expect(title.endsWith("… can't help Wed, Sep 29")).toBe(true)
  })
})

describe('admins are told a race has no race lead (user, 2026-12-31)', () => {
  it('says how far off the race is', () => {
    // At 10 am 4 days before (user, 2026-12-31: "Maybe it's four days
    // before the race").
    expect(NO_LEAD_ALERT).toMatchObject({ daysBefore: 4, from: '10:00' })
    expect(noLeadAlert('2027-03-06', 4)).toEqual({
      title: 'No race lead for Sat, Mar 6',
      body: 'The race is 4 days off. Tap to pick a lead or ask one to.',
    })
    expect(noLeadAlert('2027-03-06', 2).body).toBe(
      'The race is 2 days off. Tap to pick a lead or ask one to.',
    )
    expect(noLeadAlert('2027-03-06', 1).body).toBe(
      'The race is tomorrow. Tap to pick a lead or ask one to.',
    )
    expect(noLeadAlert('2027-03-06', 0).body).toBe(
      'The race is today. Tap to pick a lead or ask one to.',
    )
  })
})

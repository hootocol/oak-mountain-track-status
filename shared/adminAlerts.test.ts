import { describe, expect, it } from 'vitest'
import { dropOutAlert, noLeadAlert, weatherAheadAlert } from './adminAlerts'
import { ALERT_BODY_MAX, ALERT_TITLE_MAX, characterCount } from './alerts'
import { NO_LEAD_ALERT } from './crew'
import { ChanceCause, OpenChance, openChances } from './trackDrying'
import type { RainDay } from './weather'

describe('the noon heads-up about tomorrow (user, 2027-01-02)', () => {
  const TODAY = '2027-01-02'
  /** Tomorrow's chance, from a week of weather with some days changed. */
  const tomorrow = (changes: Record<number, Partial<RainDay>>) => {
    const days = Array.from({ length: 10 }, (_, i): RainDay => ({
      date: new Date(Date.parse(`${TODAY}T12:00:00Z`) + (i - 7) * 86_400_000)
        .toISOString()
        .slice(0, 10),
      rain: 0,
      high: 65,
      chance: 0,
      nightRain: 0,
      sunHours: null,
      windMph: null,
      evaporation: null,
      ...changes[i - 7],
    }))
    return openChances(days, TODAY)[1]
  }

  it('reads whole, whatever tomorrow is said for, drying slowly too', () => {
    const said = [
      tomorrow({ 1: { nightRain: 0.5, chance: 100 } }),
      tomorrow({ 1: { nightRain: 0.5, chance: 45 } }),
      tomorrow({ 1: { rain: 0.5, chance: 100 } }),
      tomorrow({ 1: { rain: 0.5, chance: null } }),
      tomorrow({ 1: { rain: 0.5, chance: 45 } }),
      tomorrow({ [-1]: { rain: 12.34 } }),
      tomorrow({ [-1]: { rain: 1.2 } }),
      tomorrow({ 0: { rain: 0.9, chance: 45 } }),
    ]
    expect(new Set(said.map((c) => c.cause))).toEqual(
      new Set([ChanceCause.RAIN, ChanceCause.WET]),
    )
    expect(new Set(said.map((c) => c.chance))).toEqual(
      new Set([OpenChance.LIKELY_CLOSED, OpenChance.UNSURE]),
    )
    for (const chance of said) {
      const { title, body } = weatherAheadAlert(chance, true)!
      expect(characterCount(title)).toBeLessThanOrEqual(ALERT_TITLE_MAX)
      expect(characterCount(body)).toBeLessThanOrEqual(ALERT_BODY_MAX)
      expect(body).not.toContain('…')
      expect(body.endsWith(', drying slowly.')).toBe(true)
    }
  })

  it("has nothing to say of a likely open day, or rain the site didn't get", () => {
    expect(weatherAheadAlert(tomorrow({}), true)).toBeNull()
    const unknown = tomorrow({ [-2]: { rain: null } })
    expect(unknown).toMatchObject({
      chance: OpenChance.UNSURE,
      cause: ChanceCause.UNKNOWN,
    })
    expect(weatherAheadAlert(unknown, false)).toBeNull()
  })
})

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

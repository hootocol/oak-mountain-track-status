import { describe, expect, it } from 'vitest'
import {
  Holiday,
  easterSunday,
  holidayAt,
  santaFlies,
  santaHatOn,
} from './holidays'

/** An instant given as the track's own clock (Central time). */
function central(local: string): Date {
  // Standard time is UTC-6, daylight time UTC-5; try both and keep the one
  // that reads back as the same wall clock at the track.
  for (const offset of ['-06:00', '-05:00']) {
    const at = new Date(`${local}:00${offset}`)
    const back = new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'America/Chicago',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(at)
    if (back === local.replace('T', ' ')) return at
  }
  throw new Error(`not a wall-clock time at the track: ${local}`)
}

const at = (local: string) => holidayAt(central(local))?.holiday ?? null

describe('easterSunday', () => {
  it.each([
    [2024, '2024-03-31'],
    [2025, '2025-04-20'],
    [2026, '2026-04-05'],
    [2027, '2027-03-28'],
    [2038, '2038-04-25'],
    [2285, '2285-03-22'],
  ])('%i is %s', (year, date) => {
    expect(easterSunday(year)).toBe(date)
  })
})

describe('holidayAt (user, 2026-12-14)', () => {
  it('is an ordinary day most of the year', () => {
    expect(holidayAt(central('2026-06-10T12:00'))).toBeNull()
    expect(holidayAt(central('2026-12-23T18:00'))).toBeNull()
  })

  it('darkens the sky on Christmas Eve from 5 pm, by the track clock', () => {
    expect(at('2026-12-24T16:59')).toBeNull()
    expect(at('2026-12-24T17:00')).toBe(Holiday.CHRISTMAS_EVE)
    expect(at('2026-12-24T23:59')).toBe(Holiday.CHRISTMAS_EVE)
    expect(at('2026-12-25T00:00')).toBe(Holiday.CHRISTMAS)
    expect(at('2026-12-25T23:59')).toBe(Holiday.CHRISTMAS)
  })

  it('sends Santa up at noon on Christmas Eve, while the night sky waits for 5 pm (user, 2026-12-23)', () => {
    const flies = (local: string) => santaFlies(central(local))
    expect(flies('2026-12-24T11:59')).toBe(false)
    expect(flies('2026-12-24T12:00')).toBe(true)
    expect(at('2026-12-24T12:00')).toBeNull()
    expect(flies('2026-12-24T17:00')).toBe(true)
    expect(flies('2026-12-24T23:59')).toBe(true)
    expect(flies('2026-12-25T00:00')).toBe(false)
    expect(flies('2026-12-23T12:00')).toBe(false)
    expect(flies('2027-12-24T12:00')).toBe(true)
    // By the track clock: noon at the track is 6 pm UTC in December.
    expect(santaFlies(new Date('2026-12-24T17:59:00Z'))).toBe(false)
    expect(santaFlies(new Date('2026-12-24T18:00:00Z'))).toBe(true)
  })

  it('puts Moto’s Santa hat on from December 22 until Christmas Day ends (user, 2026-12-23)', () => {
    const on = (local: string) => santaHatOn(central(local))
    expect(on('2026-12-21T23:59')).toBe(false)
    expect(on('2026-12-22T00:00')).toBe(true)
    expect(on('2026-12-24T12:00')).toBe(true)
    expect(on('2026-12-25T23:59')).toBe(true)
    expect(on('2026-12-26T00:00')).toBe(false)
    expect(on('2026-07-23T12:00')).toBe(false)
    expect(on('2027-12-22T00:00')).toBe(true)
    // By the track clock: midnight at the track is 6 am UTC in December.
    expect(santaHatOn(new Date('2026-12-22T05:59:00Z'))).toBe(false)
    expect(santaHatOn(new Date('2026-12-22T06:00:00Z'))).toBe(true)
    expect(santaHatOn(new Date('2026-12-26T05:59:00Z'))).toBe(true)
    expect(santaHatOn(new Date('2026-12-26T06:00:00Z'))).toBe(false)
  })

  it('reads the track clock, not the visitor’s or UTC', () => {
    // 11 pm on Christmas Eve UTC is still 5 pm at the track.
    expect(holidayAt(new Date('2026-12-24T23:00:00Z'))?.holiday).toBe(
      Holiday.CHRISTMAS_EVE,
    )
    expect(holidayAt(new Date('2026-12-24T22:59:00Z'))).toBeNull()
  })

  it('sets off fireworks from 6 pm on New Year’s Eve, then confetti all New Year’s Day', () => {
    expect(at('2026-12-31T17:59')).toBeNull()
    expect(at('2026-12-31T18:00')).toBe(Holiday.NEW_YEARS_EVE)
    expect(at('2027-01-01T00:00')).toBe(Holiday.NEW_YEARS_DAY)
    expect(at('2027-01-01T23:59')).toBe(Holiday.NEW_YEARS_DAY)
    expect(at('2027-01-02T00:00')).toBeNull()
  })

  it('knows the fixed-date days', () => {
    expect(at('2027-02-14T08:00')).toBe(Holiday.VALENTINES)
    expect(at('2027-03-17T08:00')).toBe(Holiday.ST_PATRICKS)
    expect(at('2026-10-31T08:00')).toBe(Holiday.HALLOWEEN)
    expect(at('2026-11-11T08:00')).toBe(Holiday.VETERANS_DAY)
    expect(at('2027-07-04T08:00')).toBe(Holiday.FOURTH_OF_JULY)
  })

  it('follows Easter weekend wherever Easter falls', () => {
    expect(at('2027-03-26T08:00')).toBe(Holiday.GOOD_FRIDAY)
    expect(at('2027-03-27T08:00')).toBe(Holiday.HOLY_SATURDAY)
    expect(at('2027-03-28T08:00')).toBe(Holiday.EASTER)
    expect(at('2027-03-29T08:00')).toBeNull()
    expect(at('2026-04-03T08:00')).toBe(Holiday.GOOD_FRIDAY)
    expect(at('2026-04-05T08:00')).toBe(Holiday.EASTER)
  })

  it('finds the last Monday in May and the fourth Thursday in November', () => {
    expect(at('2026-05-25T08:00')).toBe(Holiday.MEMORIAL_DAY)
    expect(at('2026-05-18T08:00')).toBeNull()
    expect(at('2027-05-31T08:00')).toBe(Holiday.MEMORIAL_DAY)
    expect(at('2027-05-24T08:00')).toBeNull()
    expect(at('2026-11-26T08:00')).toBe(Holiday.THANKSGIVING)
    expect(at('2026-11-19T08:00')).toBeNull()
    expect(at('2027-11-25T08:00')).toBe(Holiday.THANKSGIVING)
  })

  it('flies the Memorial Day flag at half-staff until noon, then at the top', () => {
    expect(holidayAt(central('2026-05-25T11:59'))?.halfStaff).toBe(true)
    expect(holidayAt(central('2026-05-25T12:00'))?.halfStaff).toBe(false)
    expect(holidayAt(central('2026-11-11T08:00'))?.halfStaff).toBe(false)
  })

  it('brings out the Fourth of July fireworks after dark', () => {
    expect(holidayAt(central('2027-07-04T20:29'))?.dark).toBe(false)
    expect(holidayAt(central('2027-07-04T20:30'))?.dark).toBe(true)
    expect(holidayAt(central('2027-07-04T08:00'))?.dark).toBe(false)
  })
})

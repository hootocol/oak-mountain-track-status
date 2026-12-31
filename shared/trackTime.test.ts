import { describe, expect, it } from 'vitest'
import {
  addDays,
  formatClock,
  formatDuration,
  formatInstant,
  datePlate,
  byMonth,
  formatMonth,
  shiftClock,
  formatDayMonth,
  formatShortDate,
  formatTodayDate,
  formatTrackDate,
  formatUpdated,
  daysBetween,
  formatWeekday,
  hasPassed,
  isClockTime,
  isTrackDate,
  saturdaysIn,
  trackDate,
  trackInstant,
  utcMinute,
  windowDay,
  windowDue,
} from './trackTime'

describe('a time at the track, as an instant', () => {
  it("turns the track's date and time into an instant, across daylight saving", () => {
    expect(trackInstant('2026-12-22', '15:05')).toBe('2026-12-22T21:05:00.000Z')
    expect(trackInstant('2026-07-04', '08:00')).toBe('2026-07-04T13:00:00.000Z')
    // The days the clocks change, in 2026: March 8 and November 1.
    expect(trackInstant('2026-03-08', '19:00')).toBe('2026-03-09T00:00:00.000Z')
    // Just after the clocks go forward: the first guess lands an hour out.
    expect(trackInstant('2026-03-08', '03:30')).toBe('2026-03-08T08:30:00.000Z')
    expect(trackInstant('2026-11-01', '08:00')).toBe('2026-11-01T14:00:00.000Z')
    expect(trackInstant('2026-12-31', '23:30')).toBe('2027-01-01T05:30:00.000Z')
  })
})

describe('a moment as the site keeps it', () => {
  it('is UTC to the minute', () => {
    expect(utcMinute(new Date('2026-12-16T18:05:59.900Z'))).toBe(
      '2026-12-16T18:05Z',
    )
  })
})

describe('the date at the track (America/Chicago)', () => {
  it('is still the evening before when it is already tomorrow in UTC', () => {
    // 11:30 pm CST on Dec 18 is 05:30 UTC on Dec 19.
    expect(trackDate(new Date('2026-12-19T05:30:00Z'))).toBe('2026-12-18')
  })

  it('follows daylight saving time', () => {
    // 11:30 pm CDT on Jul 4 is 04:30 UTC on Jul 5.
    expect(trackDate(new Date('2026-07-05T04:30:00Z'))).toBe('2026-07-04')
    expect(trackDate(new Date('2026-07-05T05:30:00Z'))).toBe('2026-07-05')
  })
})

describe('checking dates and times sent to the track', () => {
  it('takes real calendar dates only', () => {
    expect(isTrackDate('2026-12-19')).toBe(true)
    expect(isTrackDate('2028-02-29')).toBe(true)
    expect(isTrackDate('2026-02-29')).toBe(false)
    expect(isTrackDate('2026-13-01')).toBe(false)
    expect(isTrackDate('2026-12-1')).toBe(false)
    expect(isTrackDate('20261219')).toBe(false)
    expect(isTrackDate(20261219)).toBe(false)
  })

  it('takes 24-hour clock times only', () => {
    expect(isClockTime('00:00')).toBe(true)
    expect(isClockTime('23:59')).toBe(true)
    expect(isClockTime('24:00')).toBe(false)
    expect(isClockTime('9:00')).toBe(false)
    expect(isClockTime('09:60')).toBe(false)
    expect(isClockTime(900)).toBe(false)
  })
})

describe('writing dates and times for riders', () => {
  it('writes clock times the way people say them', () => {
    expect(formatClock('09:00')).toBe('9:00 am')
    expect(formatClock('10:30')).toBe('10:30 am')
    expect(formatClock('12:15')).toBe('12:15 pm')
    expect(formatClock('00:05')).toBe('12:05 am')
    expect(formatClock('18:45')).toBe('6:45 pm')
  })

  it('writes a race date with its weekday', () => {
    expect(formatTrackDate('2026-12-19')).toBe('Saturday, December 19')
  })

  it('moves a clock time, staying within the day', () => {
    expect(shiftClock('09:00', -60)).toBe('08:00')
    expect(shiftClock('10:30', 120)).toBe('12:30')
    expect(shiftClock('00:30', -60)).toBe('00:00')
    expect(shiftClock('22:30', 120)).toBe('23:59')
  })

  it('names the month a date is in', () => {
    expect(formatMonth('2027-01-09')).toBe('January 2027')
  })

  it("writes today's date for the status, the weekday whole (user, 2026-12-30)", () => {
    expect(formatTodayDate('2026-12-30')).toBe('Wednesday, Dec 30')
    expect(formatTodayDate('2027-09-29')).toBe('Wednesday, Sep 29')
  })

  it('counts the days from one date to another, across a clock change', () => {
    expect(daysBetween('2027-03-02', '2027-03-06')).toBe(4)
    expect(daysBetween('2027-03-13', '2027-03-15')).toBe(2)
    expect(daysBetween('2027-03-06', '2027-03-06')).toBe(0)
    expect(daysBetween('2027-03-07', '2027-03-06')).toBe(-1)
  })

  it("writes a race's weekday", () => {
    expect(formatWeekday('2027-03-06')).toBe('Saturday')
    expect(formatWeekday('2027-09-29')).toBe('Wednesday')
  })

  it('finds the day an alert some days ahead of a date is open (user, 2026-12-31)', () => {
    /** A track time in March (CST, 6 hours behind UTC). */
    const at = (date: string, time: string) =>
      new Date(`${date}T${time}:00-06:00`)
    const AHEAD = { daysBefore: 3, from: '10:00', until: '20:00' }
    expect(windowDay(AHEAD, '2027-03-06')).toBe('2027-03-03')
    expect(windowDue(AHEAD, at('2027-03-03', '09:59'))).toBeNull()
    expect(windowDue(AHEAD, at('2027-03-03', '10:00'))).toBe('2027-03-06')
    expect(windowDue(AHEAD, at('2027-03-03', '19:59'))).toBe('2027-03-06')
    expect(windowDue(AHEAD, at('2027-03-03', '20:00'))).toBeNull()
    expect(hasPassed('2027-03-03', '10:00', at('2027-03-03', '09:59'))).toBe(
      false,
    )
    expect(hasPassed('2027-03-03', '10:00', at('2027-03-03', '10:00'))).toBe(
      true,
    )
    expect(hasPassed('2027-03-03', '10:00', at('2027-03-04', '00:00'))).toBe(
      true,
    )
    expect(hasPassed('2027-03-03', '10:00', at('2027-03-02', '23:59'))).toBe(
      false,
    )
  })

  it('writes a race date short', () => {
    expect(formatShortDate('2027-01-09')).toBe('Sat, Jan 9')
    expect(formatDayMonth('2026-12-14')).toBe('Dec 14')
  })

  it('splits a race date for its number plate', () => {
    expect(datePlate('2027-01-09')).toEqual({
      weekday: 'Sat',
      day: '9',
      month: 'Jan',
    })
  })

  it('says when the status was set, in track time', () => {
    const now = new Date('2026-12-19T18:00:00Z') // noon at the track
    expect(formatUpdated('2026-12-19T13:42:00Z', now)).toBe('today at 7:42 am')
    expect(formatUpdated('2026-12-18T23:05:00Z', now)).toBe(
      'yesterday at 5:05 pm',
    )
    expect(formatUpdated('2026-12-03T15:10:00Z', now)).toBe('Dec 3 at 9:10 am')
    expect(formatUpdated('2025-12-19T15:00:00Z', now)).toBe(
      'Dec 19, 2025 at 9:00 am',
    )
  })
})

describe('dated things, month by month', () => {
  it('groups them under their month, in the order given', () => {
    expect(
      byMonth([
        { date: '2027-03-06' },
        { date: '2027-03-20' },
        { date: '2027-04-03' },
      ]),
    ).toEqual([
      {
        month: 'March 2027',
        items: [{ date: '2027-03-06' }, { date: '2027-03-20' }],
      },
      { month: 'April 2027', items: [{ date: '2027-04-03' }] },
    ])
    expect(byMonth([])).toEqual([])
  })
})

describe('the closure log', () => {
  it('writes when a closure started or ended, in track time', () => {
    expect(formatInstant('2026-12-03T15:10:00Z')).toBe(
      'Thu, Dec 3, 2026, 9:10 am',
    )
  })

  it('says how long a closure lasted', () => {
    const from = '2026-12-01T12:00:00Z'
    expect(formatDuration(from, '2026-12-01T12:40:00Z')).toBe('under an hour')
    expect(formatDuration(from, '2026-12-01T13:30:00Z')).toBe('1 hour')
    expect(formatDuration(from, '2026-12-01T17:00:00Z')).toBe('5 hours')
    expect(formatDuration(from, '2026-12-02T12:59:00Z')).toBe('1 day')
    expect(formatDuration(from, '2026-12-03T15:00:00Z')).toBe('2 days 3 hours')
  })
})

describe('counting days', () => {
  it('moves across months, years and daylight saving', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it("lists a month's Saturdays", () => {
    expect(saturdaysIn(2026, 12)).toEqual([
      '2026-12-05',
      '2026-12-12',
      '2026-12-19',
      '2026-12-26',
    ])
    expect(saturdaysIn(2027, 1)).toEqual([
      '2027-01-02',
      '2027-01-09',
      '2027-01-16',
      '2027-01-23',
      '2027-01-30',
    ])
  })
})

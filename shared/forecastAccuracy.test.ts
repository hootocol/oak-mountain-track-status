import { describe, expect, it } from 'vitest'
import {
  Grade,
  Happened,
  accuracy,
  grade,
  happenings,
  tally,
  type GradedDay,
} from './forecastAccuracy'
import { OutlookKind } from './outlook'
import { TrackStatus } from './track'

/** An instant at the track in December (6 hours behind UTC). */
const at = (date: string, time: string) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(
    Date.parse(`${date}T00:00:00Z`) + ((h + 6) * 60 + m) * 60_000,
  ).toISOString()
}

describe('what happened each day, from the status the site showed', () => {
  it('is wet if the site showed closed for wet at any point that day', () => {
    const days = happenings('2026-12-10', '2026-12-13', [
      { status: TrackStatus.OPEN, changedAt: at('2026-12-01', '08:00') },
      { status: TrackStatus.CLOSED_WET, changedAt: at('2026-12-11', '15:00') },
      { status: TrackStatus.OPEN, changedAt: at('2026-12-12', '10:00') },
    ])
    expect(Object.fromEntries(days)).toEqual({
      '2026-12-10': Happened.OPEN,
      '2026-12-11': Happened.WET,
      // Still closed from the night before until 10 am.
      '2026-12-12': Happened.WET,
      '2026-12-13': Happened.OPEN,
    })
  })

  it('uses track time, not UTC, for which day a change is on', () => {
    // 11 pm on the 10th at the track is the 11th in UTC.
    const days = happenings('2026-12-10', '2026-12-11', [
      { status: TrackStatus.OPEN, changedAt: at('2026-12-01', '08:00') },
      { status: TrackStatus.CLOSED_WET, changedAt: at('2026-12-10', '23:00') },
    ])
    expect(days.get('2026-12-10')).toBe(Happened.WET)
  })

  it('marks a day closed for track work at any point, to be left out (user, 2026-12-15)', () => {
    const days = happenings('2026-12-09', '2026-12-12', [
      {
        status: TrackStatus.CLOSED_TRACK_WORK,
        changedAt: at('2026-12-10', '07:00'),
      },
      { status: TrackStatus.OPEN, changedAt: at('2026-12-11', '16:00') },
      {
        status: TrackStatus.CLOSED_TRACK_WORK,
        changedAt: at('2026-12-12', '06:00'),
      },
    ])
    // Before any status: not known.
    expect(days.has('2026-12-09')).toBe(false)
    expect(days.get('2026-12-10')).toBe(Happened.WORK)
    // Closed for work part of the day, open the rest: still work.
    expect(days.get('2026-12-11')).toBe(Happened.WORK)
    expect(days.get('2026-12-12')).toBe(Happened.WORK)
  })

  it('leaves out a day closed for work even if it was wet too', () => {
    const days = happenings('2026-12-10', '2026-12-10', [
      { status: TrackStatus.CLOSED_WET, changedAt: at('2026-12-10', '07:00') },
      {
        status: TrackStatus.CLOSED_TRACK_WORK,
        changedAt: at('2026-12-10', '12:00'),
      },
    ])
    expect(days.get('2026-12-10')).toBe(Happened.WORK)
  })
})

describe('grading a forecast', () => {
  it('is a hit when likely open stayed open, or likely closed was wet', () => {
    expect(grade(OutlookKind.OPEN, Happened.OPEN)).toBe(Grade.HIT)
    expect(grade(OutlookKind.WET, Happened.WET)).toBe(Grade.HIT)
  })

  it('is a miss when likely open closed for rain, or likely closed stayed open', () => {
    expect(grade(OutlookKind.OPEN, Happened.WET)).toBe(Grade.MISS)
    expect(grade(OutlookKind.WET, Happened.OPEN)).toBe(Grade.MISS)
  })

  it("counts could go either way, but doesn't grade it", () => {
    expect(grade(OutlookKind.UNSURE, Happened.OPEN)).toBe(Grade.MAYBE)
  })

  it("doesn't grade track work, no forecast, or a day not known", () => {
    expect(grade(OutlookKind.WORK, Happened.OPEN)).toBeNull()
    expect(grade(OutlookKind.UNKNOWN, Happened.OPEN)).toBeNull()
    expect(grade(null, Happened.WET)).toBeNull()
    expect(grade(OutlookKind.OPEN, null)).toBeNull()
  })

  it("doesn't grade or count a day closed for track work (user, 2026-12-15)", () => {
    expect(grade(OutlookKind.OPEN, Happened.WORK)).toBeNull()
    expect(grade(OutlookKind.WET, Happened.WORK)).toBeNull()
    expect(grade(OutlookKind.UNSURE, Happened.WORK)).toBeNull()
  })
})

describe('accuracy over a period', () => {
  const days: GradedDay[] = [
    {
      date: '2026-12-01',
      dayBefore: OutlookKind.OPEN,
      morning: OutlookKind.OPEN,
      happened: Happened.OPEN,
    },
    {
      date: '2026-12-02',
      dayBefore: OutlookKind.OPEN,
      morning: OutlookKind.WET,
      happened: Happened.WET,
    },
    {
      date: '2026-12-03',
      dayBefore: OutlookKind.WET,
      morning: OutlookKind.WET,
      happened: Happened.OPEN,
    },
    {
      date: '2026-12-04',
      dayBefore: OutlookKind.UNSURE,
      morning: OutlookKind.OPEN,
      happened: Happened.OPEN,
    },
    {
      date: '2026-12-05',
      dayBefore: null,
      morning: OutlookKind.WET,
      happened: Happened.WET,
    },
  ]

  it('counts hits and each kind of miss, for each forecast', () => {
    expect(tally(days, '2026-12-01', 'dayBefore')).toEqual({
      hits: 1,
      misses: 2,
      maybes: 1,
      saidOpenWasWet: 1,
      saidWetWasOpen: 1,
    })
    expect(tally(days, '2026-12-01', 'morning')).toEqual({
      hits: 4,
      misses: 1,
      maybes: 0,
      saidOpenWasWet: 0,
      saidWetWasOpen: 1,
    })
  })

  it('counts only days from the start of the period', () => {
    expect(tally(days, '2026-12-04', 'morning').hits).toBe(2)
  })

  it('is the share of hits among the days graded, or none with none graded', () => {
    expect(accuracy(tally(days, '2026-12-01', 'morning'))).toBe(0.8)
    expect(accuracy(tally([], '2026-12-01', 'morning'))).toBeNull()
  })
})

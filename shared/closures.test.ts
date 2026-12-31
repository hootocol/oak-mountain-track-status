import { describe, expect, it } from 'vitest'
import {
  DayKind,
  calendarMonths,
  closureDay,
  closureLog,
  closureLength,
  closureSpan,
  closureStart,
  dayNote,
  logByMonth,
  monthDays,
  monthSummary,
  type Closure,
} from './closures'
import { TrackStatus } from './track'
import { trackInstant } from './trackTime'

const WET = TrackStatus.CLOSED_WET
const WORK = TrackStatus.CLOSED_TRACK_WORK

/** A December 2026 day and time at the track, as an instant. */
const at = (day: number, time: string) =>
  trackInstant(`2026-12-${String(day).padStart(2, '0')}`, time)

const closure = (
  id: number,
  reason: Closure['reason'],
  from: string,
  to: string | null,
): Closure => ({ id, reason, from, to })

describe('the closure log', () => {
  it('runs each closure from when it was set until the track opened', () => {
    expect(
      closureLog([
        { id: 1, status: WET, changedAt: at(1, '06:00') },
        { id: 2, status: TrackStatus.OPEN, changedAt: at(3, '09:00') },
        { id: 3, status: WORK, changedAt: at(8, '08:00') },
        { id: 4, status: TrackStatus.OPEN, changedAt: at(8, '14:00') },
      ]),
    ).toEqual([
      closure(3, WORK, at(8, '08:00'), at(8, '14:00')),
      closure(1, WET, at(1, '06:00'), at(3, '09:00')),
    ])
  })

  it('counts setting the same closure again as the same closure, named by its first', () => {
    expect(
      closureLog([
        { id: 5, status: WET, changedAt: at(1, '06:00') },
        { id: 6, status: WET, changedAt: at(2, '07:00') },
        { id: 7, status: TrackStatus.OPEN, changedAt: at(3, '09:00') },
        { id: 8, status: TrackStatus.OPEN, changedAt: at(4, '09:00') },
      ]),
    ).toEqual([closure(5, WET, at(1, '06:00'), at(3, '09:00'))])
  })

  it('starts a new closure when the reason changes', () => {
    expect(
      closureLog([
        { id: 1, status: WET, changedAt: at(1, '06:00') },
        { id: 2, status: WORK, changedAt: at(2, '07:00') },
      ]),
    ).toEqual([
      closure(2, WORK, at(2, '07:00'), null),
      closure(1, WET, at(1, '06:00'), at(2, '07:00')),
    ])
  })
})

describe("a day's closures (user, 2026-12-30)", () => {
  const SINCE = at(12, '18:53')
  // 10 am, Wednesday, December 30.
  const NOW = new Date(at(30, '10:00'))
  const LONG = closure(9, WET, at(22, '15:05'), at(26, '09:57'))
  const day = (n: number, closures: Closure[], now = NOW) =>
    closureDay(closures, `2026-12-${String(n).padStart(2, '0')}`, SINCE, now)

  it('has no record before the log began', () => {
    expect(day(11, [LONG]).kind).toBe(DayKind.NONE)
    expect(closureDay([], '2026-12-20', null, NOW).kind).toBe(DayKind.NONE)
    // The day it began is on record.
    expect(day(12, []).kind).toBe(DayKind.OPEN)
  })

  it('is closed all day when closed from 8 am to 7 pm, and part of the day otherwise', () => {
    expect(day(22, [LONG])).toMatchObject({ kind: DayKind.PART, reason: WET })
    expect(day(23, [LONG])).toMatchObject({ kind: DayKind.ALL, reason: WET })
    expect(day(25, [LONG]).kind).toBe(DayKind.ALL)
    expect(day(26, [LONG]).kind).toBe(DayKind.PART)
    expect(day(27, [LONG]).kind).toBe(DayKind.OPEN)
    // Exactly 8 am to 7 pm is all of it.
    expect(
      day(14, [closure(1, WORK, at(14, '08:00'), at(14, '19:00'))]),
    ).toMatchObject({ kind: DayKind.ALL, reason: WORK })
    // A minute short of it isn't.
    expect(
      day(14, [closure(1, WORK, at(14, '08:01'), at(14, '19:00'))]).kind,
    ).toBe(DayKind.PART)
    expect(
      day(14, [closure(1, WORK, at(14, '08:00'), at(14, '18:59'))]).kind,
    ).toBe(DayKind.PART)
  })

  it('leaves a day open when the track was closed only overnight', () => {
    const night = [
      closure(1, WET, at(12, '22:07'), at(12, '22:10')),
      closure(2, WET, at(13, '20:00'), at(14, '07:30')),
    ]
    expect(day(12, night).kind).toBe(DayKind.OPEN)
    expect(day(13, night).kind).toBe(DayKind.OPEN)
    expect(day(14, night).kind).toBe(DayKind.OPEN)
  })

  it('counts a closure still going on through the end of today', () => {
    expect(day(30, [closure(1, WET, at(30, '07:00'), null)]).kind).toBe(
      DayKind.ALL,
    )
    expect(day(30, [closure(1, WET, at(30, '09:00'), null)]).kind).toBe(
      DayKind.PART,
    )
    // Set before 8 am, still closed at 9 pm.
    expect(
      day(
        30,
        [closure(1, WET, at(30, '07:00'), null)],
        new Date(at(30, '21:00')),
      ).kind,
    ).toBe(DayKind.ALL)
  })

  it('takes the reason that closed the most of the day, and lists them oldest first', () => {
    const both = [
      closure(2, WORK, at(15, '12:00'), at(15, '19:30')),
      closure(1, WET, at(15, '07:00'), at(15, '12:00')),
    ]
    const shown = day(15, both)
    expect(shown).toMatchObject({ kind: DayKind.ALL, reason: WORK })
    expect(shown.closures.map((c) => c.id)).toEqual([1, 2])
    // Wet the longer: wet.
    expect(
      day(15, [
        closure(2, WORK, at(15, '16:00'), at(15, '17:00')),
        closure(1, WET, at(15, '08:00'), at(15, '15:00')),
      ]),
    ).toMatchObject({ kind: DayKind.PART, reason: WET })
  })

  it('gives a month up to today, and a past month whole', () => {
    const december = monthDays([LONG], '2026-12', SINCE, NOW)
    expect(december).toHaveLength(30)
    expect(december[0]).toMatchObject({
      date: '2026-12-01',
      kind: DayKind.NONE,
    })
    expect(december[22]).toMatchObject({
      date: '2026-12-23',
      kind: DayKind.ALL,
    })
    expect(
      monthDays([], '2026-11', at(1, '00:00'), NOW).map((d) => d.kind),
    ).toHaveLength(30)
    expect(monthDays([], '2027-01', SINCE, NOW)).toEqual([])
  })

  it('sums a month up in a line', () => {
    const december = monthDays([LONG], '2026-12', SINCE, NOW)
    expect(monthSummary(december)).toBe(
      '3 days closed all day, 2 closed part of the day',
    )
    expect(
      monthSummary(
        monthDays(
          [closure(1, WET, at(14, '07:38'), at(14, '09:03'))],
          '2026-12',
          SINCE,
          NOW,
        ),
      ),
    ).toBe('1 day closed part of the day')
    expect(monthSummary(monthDays([], '2026-12', SINCE, NOW))).toBe(
      'Open every day on record',
    )
    expect(monthSummary(monthDays([], '2026-11', SINCE, NOW))).toBe(
      'No record yet',
    )
    expect(
      monthSummary([
        { date: '2026-12-01', kind: DayKind.ALL, reason: WET, closures: [] },
      ]),
    ).toBe('1 day closed all day')
  })

  it('says what happened on a day, for a tap', () => {
    expect(dayNote(day(23, [LONG]))).toBe(
      'Wednesday, Dec 23: closed all day, wet track (closed Tue, Dec 22 at 3:05 pm, reopened Sat, Dec 26 at 9:57 am).',
    )
    expect(
      dayNote(
        day(15, [
          closure(2, WORK, at(15, '12:00'), at(15, '15:00')),
          closure(1, WET, at(15, '07:00'), at(15, '12:00')),
        ]),
      ),
    ).toBe(
      'Tuesday, Dec 15: closed part of the day: wet track (closed Tue, Dec 15 at 7:00 am, reopened Tue, Dec 15 at 12:00 pm); track work (closed Tue, Dec 15 at 12:00 pm, reopened Tue, Dec 15 at 3:00 pm).',
    )
    expect(dayNote(day(30, [closure(1, WET, at(29, '18:00'), null)]))).toBe(
      'Wednesday, Dec 30: closed all day, wet track (closed Tue, Dec 29 at 6:00 pm, still closed).',
    )
    expect(dayNote(day(27, [LONG]))).toBe('Sunday, Dec 27: open.')
    expect(dayNote(day(11, [LONG]))).toBe(
      'Friday, Dec 11: before the log began.',
    )
  })
})

describe('the months to look back through', () => {
  it('goes back a year at most, and no further than the log', () => {
    expect(calendarMonths(at(12, '18:53'), '2026-12-30')).toEqual(['2026-12'])
    expect(calendarMonths('2025-06-01T12:00:00Z', '2026-12-30')).toEqual([
      '2026-01',
      '2026-02',
      '2026-03',
      '2026-04',
      '2026-05',
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
      '2026-11',
      '2026-12',
    ])
    expect(calendarMonths('2026-10-31T12:00:00Z', '2027-01-02')).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
    ])
    expect(calendarMonths(null, '2026-12-30')).toEqual(['2026-12'])
    // A phone's clock behind the log's start (review, 2026-12-30).
    expect(calendarMonths('2027-01-01T12:00:00Z', '2026-12-30')).toEqual([
      '2026-12',
    ])
  })
})

describe('the compact log (user, 2026-12-30)', () => {
  it('says when each closure ran in a line', () => {
    expect(closureSpan(closure(1, WET, at(22, '15:05'), at(26, '09:57')))).toBe(
      'Tue, Dec 22, 3:05 pm to Sat, Dec 26, 9:57 am',
    )
    // The same day: the end's time alone.
    expect(closureSpan(closure(1, WET, at(14, '07:38'), at(14, '09:03')))).toBe(
      'Mon, Dec 14, 7:38 am to 9:03 am',
    )
    expect(closureSpan(closure(1, WET, at(30, '06:40'), null))).toBe(
      'Since Wed, Dec 30, 6:40 am',
    )
  })

  // The admin's one-line view of a closure (user, 2026-12-30).
  it('says when a closure began and how long it ran', () => {
    const done = closure(1, WET, at(22, '15:05'), at(26, '09:57'))
    expect(closureStart(done)).toBe('Tue, Dec 22, 3:05 pm')
    expect(closureLength(done)).toBe('3 days 18 hours')
    const going = closure(2, WET, at(30, '06:40'), null)
    expect(closureStart(going)).toBe('Wed, Dec 30, 6:40 am')
    expect(closureLength(going)).toBe('Still closed')
  })

  it('groups the closures by the month each began, newest first', () => {
    const log = [
      closure(4, WET, at(1, '06:00'), null),
      closure(3, WORK, trackInstant('2026-11-30', '23:00'), at(1, '06:00')),
      closure(2, WORK, trackInstant('2026-11-30', '22:00'), at(1, '05:00')),
      closure(
        1,
        WET,
        trackInstant('2025-11-10', '10:00'),
        trackInstant('2025-11-11', '10:00'),
      ),
    ]
    expect(
      logByMonth(log).map(({ month, closures }) => [
        month,
        closures.map((c) => c.id),
      ]),
    ).toEqual([
      ['December 2026', [4]],
      ['November 2026', [3, 2]],
      ['November 2025', [1]],
    ])
  })
})

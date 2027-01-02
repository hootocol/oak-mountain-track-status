import { describe, expect, it } from 'vitest'
import { TrackStatus, TrackView, type TrackViewState } from './track'
import { trackInstant } from './trackTime'
import type { RainDay, RainFell } from './weather'
import {
  WetNoticeWords,
  operatorSaidAt,
  showsWetNotice,
  wetNotice,
} from './wetNotice'

const TODAY = '2027-01-02'

const day = (n: number, over: Partial<RainDay> = {}): RainDay => ({
  date: new Date(Date.parse(`${TODAY}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10),
  rain: 0,
  high: 60,
  chance: 0,
  nightRain: 0,
  sunHours: null,
  windMph: null,
  evaporation: null,
  ...over,
})
const week = (today: Partial<RainDay>, before: Partial<RainDay> = {}) =>
  Array.from({ length: 13 }, (_, i) =>
    day(i - 7, i === 7 ? today : i === 6 ? before : {}),
  )

// Jan 2: 0.21 in by 7 AM on a gray, still day.
const GRAY = { evaporation: 0.021, sunHours: 0, windMph: 4 }
const JAN_2 = { rain: 0.21, nightRain: 0.21, fell: 0.21, chance: 40, ...GRAY }
/** Rain measured in the hours ending at `ends` (the track's HH:MM), today. */
const measured = (...hours: [string, number][]): RainFell => ({
  inches: Math.round(hours.reduce((sum, [, n]) => sum + n, 0) * 100) / 100,
  hours: hours.map(([ends, inches]) => hour(`${TODAY}T${ends}`, inches)),
})
/** A measured hour ending at a forecast stamp, and when it began. */
const hour = (at: string, inches: number) => ({
  at,
  began: new Date(
    Date.parse(trackInstant(at.slice(0, 10), at.slice(11))) - 3_600_000,
  ).toISOString(),
  inches,
})
const FELL = measured(['07:00', 0.21])
/** The operator's last word: set open in December. */
const SAID_IN_DECEMBER = '2026-12-13T04:26:00.000Z'
const OPEN: TrackViewState = { kind: TrackView.OPEN }
const PRACTICE = {
  date: TODAY,
  start: '18:00',
  end: '20:00',
  isOn: true,
}

/** The notice for today's weather and rain measured, on an open track. */
const notice = (
  today: Partial<RainDay>,
  rainFell: RainFell | null,
  before: Partial<RainDay> = {},
  saidAt: string | null = SAID_IN_DECEMBER,
) => wetNotice({ rainDays: week(today, before), rainFell }, TODAY, OPEN, saidAt)

describe('telling riders the track may be wet (user, 2027-01-02)', () => {
  it('is for rain measured today that wets the track while it is open', () => {
    expect(notice(JAN_2, FELL)).toEqual({
      inches: 0.21,
      fromHour: 6,
      barelyDries: true,
    })
    // On a day that dries, it says so.
    expect(
      notice(
        { rain: 0.4, nightRain: 0.4, fell: 0.4 },
        measured(['07:00', 0.4]),
      ),
    ).toEqual({ inches: 0.4, fromHour: 6, barelyDries: false })
    // With nothing said yet, too.
    expect(notice(JAN_2, FELL, {}, null)).not.toBeNull()
  })

  // The afternoon of Jan 2: 0.17 in by 11 AM, the track wet and open.
  it('is for 0.1 in or more on a day that will barely dry (user, 2027-01-02)', () => {
    const later = { rain: 0.25, nightRain: 0.16, chance: 53, ...GRAY }
    const rain = measured(['07:00', 0.15], ['08:00', 0.01], ['11:00', 0.01])
    expect(notice({ ...later, fell: 0.17 }, rain)).toEqual({
      inches: 0.17,
      fromHour: 6,
      barelyDries: true,
    })
    expect(
      notice({ ...later, fell: 0.09 }, measured(['07:00', 0.09])),
    ).toBeNull()
    // A day that dries at all still takes more.
    expect(notice({ ...later, fell: 0.17, evaporation: 0.05 }, rain)).toBeNull()
  })

  it('is for an open track, practice or not, and never a closed one or race day', () => {
    const views: [TrackViewState, boolean][] = [
      [OPEN, true],
      [{ kind: TrackView.PRACTICE, practice: PRACTICE }, true],
      [
        { kind: TrackView.NO_PRACTICE, practice: { ...PRACTICE, isOn: false } },
        true,
      ],
      [{ kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET }, false],
      [
        { kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_TRACK_WORK },
        false,
      ],
      [
        {
          kind: TrackView.RACE_DAY,
          race: {
            date: TODAY,
          } as Extract<TrackViewState, { race: unknown }>['race'],
        },
        false,
      ],
    ]
    for (const [view, shown] of views) {
      expect(showsWetNotice(view)).toBe(shown)
      expect(
        wetNotice(
          { rainDays: week(JAN_2), rainFell: FELL },
          TODAY,
          view,
          SAID_IN_DECEMBER,
        ) !== null,
      ).toBe(shown)
    }
  })

  it('counts only the rain after the operator last said, by the status or "Leave it as it is"', () => {
    // The hour ending 7 AM at the track began at noon UTC: rain in an hour
    // begun before they said may have fallen before it (review, 2027-01-02).
    expect(notice(JAN_2, FELL, {}, '2027-01-02T12:00:00.000Z')).not.toBeNull()
    expect(notice(JAN_2, FELL, {}, '2027-01-02T12:01:00.000Z')).toBeNull()
    // Drizzle the operator said was fine doesn't come back an hour at a
    // time (review): 0.03 in an hour from 1 AM, said fine at 8:20.
    const drizzle = (to: number) =>
      measured(
        ...Array.from({ length: to }, (_, h): [string, number] => [
          `${String(h + 1).padStart(2, '0')}:00`,
          0.03,
        ]),
      )
    const said = '2027-01-02T14:20:00.000Z'
    expect(notice({ rain: 0.3, fell: 0.3 }, drizzle(10), {}, said)).toBeNull()
    // A shower after it does, and says when.
    const shower = measured(
      ...drizzle(8).hours.map((h): [string, number] => [
        h.at.slice(11),
        h.inches,
      ]),
      ['10:00', 0.3],
    )
    expect(notice({ rain: 0.54, fell: 0.54 }, shower, {}, said)).toEqual({
      inches: 0.3,
      fromHour: 9,
      barelyDries: false,
    })
  })

  // The hour's own start, as measured, not its forecast stamp read back:
  // on a day the clocks change the two differ (review, 2027-01-02).
  it('judges each hour by when it began, as measured', () => {
    const said = '2027-01-02T12:30:00.000Z'
    const late = { ...FELL.hours[0], began: '2027-01-02T12:30:00.000Z' }
    expect(notice(JAN_2, { ...FELL, hours: [late] }, {}, said)).not.toBeNull()
    const early = { ...FELL.hours[0], began: '2027-01-02T12:29:00.000Z' }
    expect(notice(JAN_2, { ...FELL, hours: [early] }, {}, said)).toBeNull()
  })

  it('takes the last word of the status and "Leave it as it is today"', () => {
    const status = {
      status: TrackStatus.OPEN,
      changedAt: '2027-01-02T13:00:00.000Z',
    }
    expect(operatorSaidAt(null, null)).toBeNull()
    expect(operatorSaidAt(status, null)).toBe(status.changedAt)
    expect(operatorSaidAt(null, '2027-01-02T14:00:00.000Z')).toBe(
      '2027-01-02T14:00:00.000Z',
    )
    expect(operatorSaidAt(status, '2027-01-02T12:00:00.000Z')).toBe(
      status.changedAt,
    )
    expect(operatorSaidAt(status, '2027-01-02T14:00:00.000Z')).toBe(
      '2027-01-02T14:00:00.000Z',
    )
  })

  it('says the later of two hours with the most rain', () => {
    expect(
      notice(JAN_2, measured(['07:00', 0.11], ['10:00', 0.11])),
    ).toMatchObject({ inches: 0.22, fromHour: 9 })
    expect(
      notice(JAN_2, measured(['07:00', 0.2], ['10:00', 0.02])),
    ).toMatchObject({ fromHour: 6 })
  })

  it("is only for today's track day, from 7 PM the night before", () => {
    const at = (stamp: string): RainFell => ({
      inches: 0.21,
      hours: [hour(stamp, 0.21)],
    })
    // A page left open past midnight has yesterday's rain.
    expect(notice(JAN_2, at('2027-01-01T19:00'))).toBeNull()
    expect(notice(JAN_2, at('2027-01-01T20:00'))).not.toBeNull()
    expect(notice(JAN_2, at(`${TODAY}T19:00`))).not.toBeNull()
    expect(notice(JAN_2, at(`${TODAY}T20:00`))).toBeNull()
  })

  it('is for the rain measured alone, whatever else is forecast', () => {
    expect(notice(JAN_2, null)).toBeNull()
    // Too little to wet it.
    expect(
      notice(
        { rain: 0.05, nightRain: 0.05, fell: 0.05 },
        measured(['07:00', 0.05]),
      ),
    ).toBeNull()
    // Forecast rain that hasn't fallen doesn't say it fell: a day read
    // closed at 3 AM by the hours to 8 AM, with a trace measured.
    const trace = measured(['03:00', 0.02])
    expect(
      notice({ rain: 0.52, nightRain: 0.52, fell: 0.02, chance: 30 }, trace),
    ).toBeNull()
    expect(notice({ rain: 0.6, fell: 0.02, chance: 90 }, trace)).toBeNull()
    // Enough measured says so, though more is forecast on top (review).
    expect(
      notice(
        { rain: 0.8, nightRain: 0.3, fell: 0.3, chance: 70 },
        measured(['07:00', 0.3]),
      ),
    ).not.toBeNull()
    // Could go either way from rain the day before anyway.
    expect(notice({ rain: 0.02, fell: 0.02 }, trace, { rain: 0.6 })).toBeNull()
    // But enough to close it, on top of that, does.
    expect(
      notice({ rain: 0.3, fell: 0.3 }, measured(['07:00', 0.3]), { rain: 0.6 }),
    ).not.toBeNull()
  })

  it('says when it fell, how much, and whether today will dry it', () => {
    const wet = { inches: 0.21, fromHour: 6, barelyDries: true }
    expect(WetNoticeWords.WORD).toBe('May be wet')
    expect(WetNoticeWords.why(wet, 'Open')).toBe(
      'Open, but it rained this morning.',
    )
    expect(WetNoticeWords.sub(wet)).toBe(
      "About 0.2 in fell near the track around 6 am, and today won't dry it much. It may not be worth the trip.",
    )
    expect(WetNoticeWords.fell(wet)).toBe(
      'About 0.2 in fell near the track around 6 am.',
    )
    expect(
      WetNoticeWords.sub({ inches: 0.34, fromHour: 14, barelyDries: false }),
    ).toBe(
      'About 0.3 in fell near the track around 2 pm. It may not be worth the trip.',
    )
    expect(WetNoticeWords.sub({ ...wet, fromHour: 12 })).toMatch(/around 12 pm/)
    expect(WetNoticeWords.why({ ...wet, fromHour: 14 }, 'Open')).toBe(
      'Open, but it rained today.',
    )
    // From 7 PM the night before to 5 AM: last night.
    for (const fromHour of [19, 23, 0, 4]) {
      const night = { ...wet, fromHour }
      expect(WetNoticeWords.why(night, 'Practice tonight')).toBe(
        'Practice tonight, but it rained last night.',
      )
      expect(WetNoticeWords.sub(night)).toBe(
        "About 0.2 in fell near the track overnight, and today won't dry it much. It may not be worth the trip.",
      )
    }
    expect(WetNoticeWords.why({ ...wet, fromHour: 5 }, 'Open')).toBe(
      'Open, but it rained this morning.',
    )
    // Under a twentieth, not "about 0 in".
    expect(WetNoticeWords.sub({ ...wet, inches: 0.03 })).toMatch(
      /^About 0.1 in fell/,
    )
  })
})

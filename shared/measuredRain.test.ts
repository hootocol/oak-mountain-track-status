import { describe, expect, it } from 'vitest'
import {
  OBSERVATIONS_PAGE,
  RAIN_STATIONS,
  observationsUrl,
  readMeasured,
  stationHours,
  withMeasured,
} from './measuredRain'

/** A station's report at a UTC time, with its last hour's rain in mm. */
const report = (timestamp: string, mm: number | null) => ({
  properties: {
    timestamp,
    rawMessage: `KEET ${timestamp.slice(8, 10)}${timestamp.slice(11, 13)}53Z AUTO`,
    precipitationLastHour: { unitCode: 'wmoUnit:mm', value: mm },
  },
})
/** A reading between reports: it says nothing of rain. */
const between = (timestamp: string) => ({
  properties: {
    timestamp,
    rawMessage: '',
    precipitationLastHour: { value: null },
  },
})
/** Noon at the track on Monday, December 14 (UTC-6). */
const NOW = new Date('2026-12-14T18:00:00Z')

describe('rain measured at the stations nearby (user, 2026-12-14)', () => {
  it("asks the Weather Service for a station's observations since a time, a full page at a time", () => {
    const url = new URL(
      observationsUrl(RAIN_STATIONS[0], new Date('2026-12-06T18:00:00Z')),
    )
    expect(url.origin + url.pathname).toBe(
      `https://api.weather.gov/stations/${RAIN_STATIONS[0]}/observations`,
    )
    expect(url.searchParams.get('start')).toBe('2026-12-06T18:00:00.000Z')
    expect(url.searchParams.get('limit')).toBe(String(OBSERVATIONS_PAGE))
  })

  it('turns reports into inches for the hour each ends, in UTC', () => {
    const hours = stationHours(
      {
        features: [
          report('2026-12-14T12:53:00+00:00', 0.3),
          report('2026-12-14T11:53:00+00:00', 25.4),
        ],
      },
      NOW,
    )
    expect(hours).toEqual(
      new Map([
        ['2026-12-14T13:00Z', 0.012],
        ['2026-12-14T12:00Z', 1],
      ]),
    )
  })

  it('counts a report without rain as none, and one on the hour as that hour', () => {
    const hours = stationHours(
      { features: [report('2026-12-14T13:00:00+00:00', null)] },
      NOW,
    )
    expect(hours).toEqual(new Map([['2026-12-14T13:00Z', 0]]))
  })

  // Readings between reports carry no rain, rain or not (review, 2026-12-14).
  it('leaves an hour with only readings between reports unmeasured', () => {
    const hours = stationHours(
      {
        features: [
          between('2026-12-14T14:05:00+00:00'),
          between('2026-12-14T13:30:00+00:00'),
          report('2026-12-14T12:53:00+00:00', 0),
        ],
      },
      NOW,
    )
    expect(hours).toEqual(new Map([['2026-12-14T13:00Z', 0]]))
  })

  it('leaves the hour still going unmeasured, until it ends', () => {
    const special = { features: [report('2026-12-14T17:01:00+00:00', 0.3)] }
    expect(stationHours(special, new Date('2026-12-14T17:59:00Z'))).toEqual(
      new Map(),
    )
    expect(stationHours(special, NOW)).toEqual(
      new Map([['2026-12-14T18:00Z', 0.012]]),
    )
  })

  it("takes an hour's fullest report: the extra ones in between add up to it", () => {
    const hours = stationHours(
      {
        features: [
          // Newest first, as the Weather Service sends them.
          report('2026-12-14T12:53:00+00:00', 2.54),
          report('2026-12-14T12:38:00+00:00', 1.5),
          report('2026-12-14T12:20:00+00:00', 0.5),
        ],
      },
      NOW,
    )
    expect(hours).toEqual(new Map([['2026-12-14T13:00Z', 0.1]]))
  })

  it("skips what can't be read, and gives null for a reply that isn't one", () => {
    expect(
      stationHours(
        {
          features: [
            { properties: { timestamp: 'soon', rawMessage: 'KEET' } },
            { nope: true },
            report('2026-12-14T12:53:00+00:00', 0),
          ],
        },
        NOW,
      ),
    ).toEqual(new Map([['2026-12-14T13:00Z', 0]]))
    expect(stationHours({ error: 'Down' }, NOW)).toBeNull()
    expect(stationHours(null, NOW)).toBeNull()
  })

  it('reads measured rain sent to the page, or null', () => {
    const measured = { time: ['2026-12-14T13:00Z'], inches: [0.012] }
    expect(readMeasured(measured)).toEqual(measured)
    expect(readMeasured({ time: ['2026-12-14T13:00Z'], inches: [] })).toBeNull()
    expect(readMeasured({ time: ['x'], inches: ['wet'] })).toBeNull()
    expect(readMeasured(undefined)).toBeNull()
  })
})

describe('measured rain in place of the forecast', () => {
  const hourly = {
    time: ['2026-12-14T06:00', '2026-12-14T07:00', '2026-12-14T08:00'],
    precipitation_best_match: [0.3, 0.4, 0.2],
    precipitation_ecmwf_ifs025: [0.1, 0.2, 0.3],
    precipitation_probability_best_match: [90, 90, 90],
  }
  // 1 PM UTC is 7 AM at the track in December.
  const measured = {
    time: ['2026-12-14T11:00Z', '2026-12-14T13:00Z'],
    inches: [0.5, 0.01],
  }

  it("puts each measured hour's rain in every model's place, and leaves the rest", () => {
    expect(withMeasured(hourly, measured)).toEqual({
      ...hourly,
      precipitation_best_match: [0.3, 0.01, 0.2],
      precipitation_ecmwf_ifs025: [0.1, 0.01, 0.3],
    })
  })

  // Open-Meteo stamps a week of hours with today's one offset (review, 2026-12-14).
  it("matches hours by the forecast's offset when it gives one", () => {
    // Stamped as if on daylight time: 11 AM UTC is 6 AM, 1 PM is 8 AM.
    expect(withMeasured(hourly, measured, -5 * 3600)).toEqual({
      ...hourly,
      precipitation_best_match: [0.5, 0.4, 0.01],
      precipitation_ecmwf_ifs025: [0.5, 0.2, 0.01],
    })
  })

  it('changes nothing without a measurement', () => {
    expect(withMeasured(hourly, null)).toBe(hourly)
    expect(withMeasured(undefined, null)).toBeUndefined()
  })
})

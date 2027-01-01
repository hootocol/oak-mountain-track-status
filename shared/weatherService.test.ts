import { describe, expect, it } from 'vitest'
import {
  inForecastTime,
  weatherServiceHours,
  withWeatherService,
  type WeatherServiceRun,
} from './weatherService'

/** The grid as api.weather.gov sends it, rain in mm, times in UTC. */
const grid = (
  rain: [string, number | null][],
  chance: [string, number | null][],
  updateTime = '2027-01-01T11:06:11+00:00',
) => ({
  properties: {
    updateTime,
    quantitativePrecipitation: {
      uom: 'wmoUnit:mm',
      values: rain.map(([validTime, value]) => ({ validTime, value })),
    },
    probabilityOfPrecipitation: {
      uom: 'wmoUnit:percent',
      values: chance.map(([validTime, value]) => ({ validTime, value })),
    },
  },
})

describe('weatherServiceHours', () => {
  it("spreads each block's rain over its hours, in UTC, in inches", () => {
    const run = weatherServiceHours(
      grid(
        [['2027-01-04T06:00:00+00:00/PT6H', 15.24]],
        [['2027-01-04T06:00:00+00:00/PT3H', 80]],
      ),
    )
    expect(run?.updated).toBe('2027-01-01T11:06:11+00:00')
    // Each hour's rain is the hour up to its stamp, as Open-Meteo's is.
    expect(run?.time).toEqual([
      '2027-01-04T07:00Z',
      '2027-01-04T08:00Z',
      '2027-01-04T09:00Z',
      '2027-01-04T10:00Z',
      '2027-01-04T11:00Z',
      '2027-01-04T12:00Z',
    ])
    expect(run?.hourly.precipitation).toEqual([0.1, 0.1, 0.1, 0.1, 0.1, 0.1])
    // A chance covers only its own hours.
    expect(run?.hourly.precipitation_probability).toEqual([
      80,
      80,
      80,
      null,
      null,
      null,
    ])
  })

  it('reads durations of days and hours', () => {
    const run = weatherServiceHours(
      grid([['2027-01-04T06:00:00+00:00/P1DT1H', 0]], []),
    )
    expect(run?.time).toHaveLength(25)
  })

  it("leaves out a reading it doesn't have", () => {
    const run = weatherServiceHours(
      grid(
        [
          ['2027-01-04T06:00:00+00:00/PT1H', null],
          ['2027-01-04T07:00:00+00:00/PT1H', 2.54],
        ],
        [],
      ),
    )
    expect(run?.hourly.precipitation).toEqual([null, 0.1])
  })

  it("is null for a reply it can't read", () => {
    expect(weatherServiceHours(null)).toBeNull()
    expect(weatherServiceHours({ properties: {} })).toBeNull()
    expect(
      weatherServiceHours(grid([['not a time', 1]], [['also not', 1]])),
    ).toBeNull()
    // Rain in another unit isn't guessed at.
    const inches = grid([['2027-01-04T06:00:00+00:00/PT1H', 1]], [])
    inches.properties.quantitativePrecipitation.uom = 'wmoUnit:in'
    expect(weatherServiceHours(inches)).toBeNull()
  })
})

describe('inForecastTime', () => {
  // Open-Meteo stamps a whole reply at one offset from UTC, even across a
  // change of clocks (review, 2027-01-01).
  it("stamps each hour by the forecast's one offset, across a change of clocks", () => {
    // Six inches over the six hours around 2 AM on November 7, 2027.
    const run = weatherServiceHours({
      properties: {
        updateTime: '2027-11-06T12:00:00+00:00',
        quantitativePrecipitation: {
          uom: 'wmoUnit:mm',
          values: [
            { validTime: '2027-11-07T04:00:00+00:00/PT6H', value: 152.4 },
          ],
        },
        probabilityOfPrecipitation: { uom: 'wmoUnit:percent', values: [] },
      },
    })!
    // Fetched before the change, at 5 hours behind UTC.
    const local = inForecastTime(run, -5 * 3600)
    expect(local.time).toEqual([
      '2027-11-07T00:00',
      '2027-11-07T01:00',
      '2027-11-07T02:00',
      '2027-11-07T03:00',
      '2027-11-07T04:00',
      '2027-11-07T05:00',
    ])
    expect(
      local.hourly.precipitation.reduce((sum, n) => sum! + n!, 0),
    ).toBeCloseTo(6)
    expect(local.updated).toBe(run.updated)
  })

  it("uses the track's clock for a forecast without an offset", () => {
    const run: WeatherServiceRun = {
      updated: 'x',
      time: ['2027-01-04T07:00Z'],
      hourly: { precipitation: [0.1] },
    }
    expect(inForecastTime(run, null).time).toEqual(['2027-01-04T01:00'])
  })
})

describe('withWeatherService', () => {
  const service: WeatherServiceRun = {
    updated: '2027-01-01T11:06:11+00:00',
    time: ['2027-01-01T09:00', '2027-01-01T10:00', '2027-01-01T11:00'],
    hourly: {
      precipitation: [0.5, 0.2, null],
      precipitation_probability: [90, 80, 70],
    },
  }
  const hourly = {
    time: [
      '2027-01-01T09:00',
      '2027-01-01T10:00',
      '2027-01-01T11:00',
      '2027-01-01T12:00',
    ],
    precipitation: [0, 0, 0.01, 0.02],
    precipitation_probability: [5, 5, 10, 20],
    temperature_2m: [50, 51, 52, 53],
  }

  it("takes the Weather Service's rain and chance for hours ahead it covers", () => {
    expect(withWeatherService(hourly, service, '2027-01-01T09:30')).toEqual({
      ...hourly,
      // 9:00 is past: as it was. 11:00's rain it didn't say: the blend's.
      precipitation: [0, 0.2, 0.01, 0.02],
      precipitation_probability: [5, 80, 70, 20],
    })
  })

  it('is the blend alone without it', () => {
    expect(withWeatherService(hourly, null, '2027-01-01T09:30')).toBe(hourly)
  })
})

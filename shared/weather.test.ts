// Replies with gaps, as Open-Meteo sends them.
/* oxlint-disable typescript/no-explicit-any */
import { describe, expect, it } from 'vitest'
import {
  Sky,
  readWeather,
  weatherLabel,
  weatherSky,
  WEATHER_MODELS,
  weatherUrl,
} from './weather'
import { runToRemember } from './rainMemory'

/** An Open-Meteo reply in track time, 2:15 pm on Saturday, December 19. */
function reply() {
  const hours = Array.from({ length: 48 }, (_, i) => {
    const day = i < 24 ? '2026-12-18' : '2026-12-19'
    return `${day}T${String(i % 24).padStart(2, '0')}:00`
  })
  // 0.1 in every hour of the 18th until noon, then 0.05 in at 1 and 2 pm on the 19th.
  const rain: number[] = hours.map((h, i) =>
    i < 12
      ? 0.1
      : h === '2026-12-19T13:00' || h === '2026-12-19T14:00'
        ? 0.05
        : 0,
  )
  return {
    current: {
      time: '2026-12-19T14:15',
      temperature_2m: 54.4,
      weather_code: 61,
      wind_speed_10m: 7.6,
    },
    hourly: { time: hours, precipitation: rain },
    daily: {
      time: [
        '2026-12-18',
        '2026-12-19',
        '2026-12-20',
        '2026-12-21',
        '2026-12-22',
        '2026-12-23',
        '2026-12-24',
      ],
      weather_code: [63, 61, 3, 0, 1, 80, 95],
      temperature_2m_max: [50, 56.2, 60, 62, 58, 55, 52],
      temperature_2m_min: [40, 41.6, 45, 44, 39, 38, 36],
      precipitation_probability_max: [90, 70, 20, 0, 5, 60, 80],
    },
  }
}

describe('the weather at the track', () => {
  it('asks Open-Meteo for the track, in track time and US units', () => {
    const url = new URL(weatherUrl())
    expect(url.origin + url.pathname).toBe(
      'https://api.open-meteo.com/v1/forecast',
    )
    expect(url.searchParams.get('latitude')).toBe('33.350202')
    expect(url.searchParams.get('longitude')).toBe('-86.726911')
    expect(url.searchParams.get('timezone')).toBe('America/Chicago')
    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit')
    expect(url.searchParams.get('precipitation_unit')).toBe('inch')
    // Today and 10 days ahead, so "next weekend" can be estimated (user, 2026-12-13).
    expect(url.searchParams.get('forecast_days')).toBe('11')
    expect(url.searchParams.get('wind_speed_unit')).toBe('mph')
    // A week back, for how wet the track still is (D32).
    expect(url.searchParams.get('past_days')).toBe('7')
    expect(url.searchParams.get('daily')).toContain('precipitation_sum')
    // Each day's sunshine and top wind, for how fast the track dries (user,
    // 2026-12-14: "It needs to read sunshine and wind").
    expect(url.searchParams.get('daily')).toContain('sunshine_duration')
    expect(url.searchParams.get('daily')).toContain('wind_speed_10m_max')
    // And how much water each day takes up, for how fast the track dries:
    // its sun, wind, warmth and dryness in one (user, 2026-12-18).
    expect(url.searchParams.get('daily')).toContain(
      'et0_fao_evapotranspiration',
    )
    // And each day's top gusts, for Moto's wind forecast (user, 2026-12-17).
    expect(url.searchParams.get('daily')).toContain('wind_gusts_10m_max')
    // Three models, so one running dry doesn't hide rain (user, 2026-12-13).
    expect(url.searchParams.get('models')).toBe(WEATHER_MODELS.join(','))
    // Each hour's chance, for a day's chance from 7 PM to 7 PM (user, 2026-12-13).
    expect(url.searchParams.get('hourly')).toBe(
      'precipitation,precipitation_probability',
    )
    // Day or night, for the sun or the moon in the corner (user, 2026-12-14).
    expect(url.searchParams.get('current')).toBe(
      'temperature_2m,weather_code,wind_speed_10m,is_day',
    )
  })

  it('reads the conditions now, rounded', () => {
    expect(readWeather(reply())?.now).toEqual({
      temperature: 54,
      label: 'Light rain',
      windMph: 8,
      sky: Sky.RAIN,
      isDay: true,
      rainMeasured: false,
    })
  })

  it("knows it's night when Open-Meteo says so, and day when it doesn't say", () => {
    const night = reply() as any
    night.current.is_day = 0
    expect(readWeather(night)!.now.isDay).toBe(false)
    night.current.is_day = 1
    expect(readWeather(night)!.now.isDay).toBe(true)
  })

  it('has no picture for a weather code Open-Meteo doesn’t document', () => {
    const odd = reply()
    odd.current.weather_code = 42
    expect(readWeather(odd)!.now.sky).toBeNull()
  })

  // Drops only for rain that really fell (user, 2026-12-14): the forecast's
  // rain is a guess.
  it('says rain was measured when a station saw it in the two hours just ended', () => {
    // 2:15 pm at the track, on the offset Open-Meteo sends: the hours ending
    // 1 and 2 pm count, noon's doesn't.
    const standard = { ...reply(), utc_offset_seconds: -6 * 3600 }
    const rained = (utc: string, inches: number, weather: object = standard) =>
      readWeather(weather, null, { time: [utc], inches: [inches] })!.now
        .rainMeasured
    expect(rained('2026-12-19T20:00Z', 0.02)).toBe(true)
    expect(rained('2026-12-19T19:00Z', 0.01)).toBe(true)
    expect(rained('2026-12-19T18:00Z', 0.3)).toBe(false)
    expect(rained('2026-12-19T20:00Z', 0)).toBe(false)
    // On the hour, the hour ending two hours back is out.
    const onTheHour = {
      ...standard,
      current: { ...standard.current, time: '2026-12-19T14:00' },
    }
    expect(rained('2026-12-19T19:00Z', 0.1, onTheHour)).toBe(true)
    expect(rained('2026-12-19T18:00Z', 0.1, onTheHour)).toBe(false)
    // Without an offset, by the track's clock.
    expect(rained('2026-12-19T19:00Z', 0.1, reply())).toBe(true)
    expect(rained('2026-12-19T18:00Z', 0.1, reply())).toBe(false)
  })

  it("matches the last two hours by the forecast's own offset from UTC", () => {
    // On daylight time, 1 pm is 6 PM UTC; by the track's clock in December
    // that hour would be noon, and out.
    const daylight = { ...reply(), utc_offset_seconds: -5 * 3600 }
    const rained = (utc: string) =>
      readWeather(daylight, null, { time: [utc], inches: [0.1] })!.now
        .rainMeasured
    expect(rained('2026-12-19T18:00Z')).toBe(true)
    expect(rained('2026-12-19T17:00Z')).toBe(false)
  })

  it("says no rain was measured, rather than failing, when the time now can't be read", () => {
    const garbled = reply()
    garbled.current.time = 'soon'
    const weather = readWeather(garbled, null, {
      time: ['2026-12-19T20:00Z'],
      inches: [0.2],
    })
    expect(weather?.now.rainMeasured).toBe(false)
  })

  it('adds up the rain in the 24 hours to now', () => {
    // From 3 pm on the 18th through 2 pm on the 19th: only the 19th's rain.
    expect(readWeather(reply())?.rainLast24h).toBe(0.1)
    const wetter = reply()
    wetter.hourly.precipitation[15] = 0.25 // 3 pm on the 18th counts
    wetter.hourly.precipitation[14] = 9 // 2 pm on the 18th doesn't
    expect(readWeather(wetter)?.rainLast24h).toBe(0.35)
  })

  it('has the next five days, starting today', () => {
    const days = readWeather(reply())?.days
    expect(days?.map((d) => d.date)).toEqual([
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
    ])
    expect(days?.[0]).toEqual({
      date: '2026-12-19',
      label: 'Light rain',
      sky: Sky.RAIN,
      high: 56,
      low: 42,
      rainChance: 70,
      // Not in this reply.
      windMph: null,
      gustMph: null,
    })
  })

  it('leaves the rain total out when the hours are missing', () => {
    const short = reply()
    short.hourly.time = short.hourly.time.slice(0, 20)
    expect(readWeather(short)?.rainLast24h).toBeNull()
  })

  it('leaves the rain total out with under 24 hours of readings', () => {
    const today = reply()
    today.hourly.time = today.hourly.time.slice(24)
    today.hourly.precipitation = today.hourly.precipitation.slice(24)
    expect(readWeather(today)?.rainLast24h).toBeNull()
  })

  it('drops a day with a missing reading, and keeps the rest', () => {
    const gappy: Record<string, any> = reply()
    gappy.daily.temperature_2m_max[2] = null
    expect(readWeather(gappy)?.days.map((d) => d.date)).toEqual([
      '2026-12-19',
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
    ])
  })

  it('adds up the rain when an hour outside the last 24 is missing', () => {
    const gappy: Record<string, any> = reply()
    gappy.hourly.precipitation[47] = null
    expect(readWeather(gappy)?.rainLast24h).toBe(
      readWeather(reply())?.rainLast24h,
    )
    expect(readWeather(gappy)?.rainLast24h).not.toBeNull()
  })

  it('leaves the rain total out when an hour of it is missing', () => {
    const gappy: Record<string, any> = reply()
    gappy.hourly.precipitation[30] = null
    expect(readWeather(gappy)?.rainLast24h).toBeNull()
    expect(readWeather(gappy)?.days).toHaveLength(5)
  })

  it("keeps each day's rain and high, past and forecast, for the drying (D32)", () => {
    const withRain = {
      ...reply(),
      daily: {
        ...reply().daily,
        precipitation_sum: [1.2, 0.1, 0, 0, null, 0.3, 0.8],
      },
    }
    const days = readWeather(withRain)!.rainDays
    expect(days.map((d) => d.date)).toEqual(withRain.daily.time)
    expect(days[0]).toMatchObject({
      date: '2026-12-18',
      rain: 1.2,
      high: 50,
      chance: 90,
    })
    expect(days[4]).toMatchObject({ rain: null, high: 58, chance: 5 })
  })

  it("has no sunshine or wind for a day when the reply doesn't give them", () => {
    const days = readWeather(reply())!.rainDays
    expect(days[0]).toMatchObject({ sunHours: null, windMph: null })
    expect(days[0].evaporation).toBeNull()
  })

  it('adds up the rain the night before each day, 7 PM to 8 AM', () => {
    const night = reply()
    // Readings are stamped at the end of their hour: 8 PM on the 18th covers
    // 7 to 8 PM; 8 AM on the 19th, 7 to 8 AM.
    night.hourly.precipitation = night.hourly.time.map((h) =>
      h === '2026-12-18T19:00' // 6 to 7 PM: too early
        ? 5
        : h === '2026-12-18T20:00' || h === '2026-12-19T08:00'
          ? 0.1
          : h === '2026-12-19T09:00' // 8 to 9 AM: too late
            ? 5
            : 0,
    )
    const days = readWeather(night)!.rainDays
    expect(days.find((d) => d.date === '2026-12-19')!.nightRain).toBe(0.2)
    // The 18th's night began on the 17th, before the readings start.
    expect(days.find((d) => d.date === '2026-12-18')!.nightRain).toBeNull()
  })

  it("leaves a night's rain out when an hour of it is missing", () => {
    const gappy = reply() as any
    gappy.hourly.precipitation[24 + 3] = null // 3 AM on the 19th
    const days = readWeather(gappy)!.rainDays
    expect(days.find((d: any) => d.date === '2026-12-19')?.nightRain).toBeNull()
  })

  // The night and the day added together (user, 2026-12-13): each hour counts
  // once, toward the day it can close.
  it("counts a day's rain from 7 PM the night before to 7 PM", () => {
    const both = {
      ...reply(),
      daily: { ...reply().daily, precipitation_sum: [1.2, 9, 0, 0, 0, 0, 0] },
    }
    both.hourly.precipitation = both.hourly.time.map((h) =>
      h === '2026-12-18T19:00' // 6 to 7 PM on the 18th: the 18th's
        ? 5
        : h === '2026-12-18T20:00' // 7 to 8 PM: the 19th's night
          ? 0.08
          : h === '2026-12-19T03:00'
            ? 0.02
            : h === '2026-12-19T13:00' // the day
              ? 0.03
              : h === '2026-12-19T19:00' // 6 to 7 PM: its last hour
                ? 0.01
                : h === '2026-12-19T20:00' // 7 to 8 PM: the 20th's
                  ? 5
                  : 0,
    )
    const days = readWeather(both)!.rainDays
    const day = days.find((d) => d.date === '2026-12-19')!
    // Under 0.15 in by night (0.1) or by day (0.04), but 0.14 in together.
    expect(day.rain).toBe(0.14)
    expect(day.nightRain).toBe(0.1)
  })

  it("falls back to the calendar day's rain when an hour of the 7 PM to 7 PM isn't known", () => {
    const gappy = {
      ...reply(),
      daily: { ...reply().daily, precipitation_sum: [1.2, 9, 0, 0, 0, 0, 0] },
    } as any
    gappy.hourly.precipitation[24 + 10] = null // 10 AM on the 19th
    const days = readWeather(gappy)!.rainDays
    expect(days[1].rain).toBe(9)
    // The 18th's began on the 17th, before the readings start.
    expect(days[0].rain).toBe(1.2)
  })

  it("takes a day's chance of rain over the same hours, 7 PM to 7 PM", () => {
    const chances = reply() as any
    chances.hourly.precipitation_probability = chances.hourly.time.map(
      (h: string) =>
        h === '2026-12-18T19:00' // the 18th's
          ? 99
          : h === '2026-12-18T22:00' // 9 to 10 PM: the 19th's night
            ? 65
            : h === '2026-12-19T12:00'
              ? 30
              : h === '2026-12-19T20:00' // the 20th's
                ? 99
                : 0,
    )
    const days = readWeather(chances)!.rainDays
    // Not the calendar day's 70%.
    expect(days[1].chance).toBe(65)
    // The 18th's began on the 17th: the calendar day's.
    expect(days[0].chance).toBe(90)
  })

  // A run can drop rain an earlier one saw (user, 2026-12-13).
  it("raises the track forecast's rain and chance to what recent runs saw", () => {
    const earlier = reply() as any
    earlier.hourly.precipitation = earlier.hourly.time.map((h: string) =>
      h === '2026-12-19T01:00' ? 0.27 : 0,
    )
    earlier.hourly.precipitation_probability = earlier.hourly.time.map(
      (h: string) => (h === '2026-12-19T01:00' ? 65 : 0),
    )
    const memory = runToRemember(earlier)
    const fresh = reply() as any
    fresh.hourly.precipitation = fresh.hourly.time.map(() => 0)
    fresh.hourly.precipitation_probability = fresh.hourly.time.map(() => 0)
    const day = (w: ReturnType<typeof readWeather>) =>
      w!.rainDays.find((d) => d.date === '2026-12-19')!
    expect(day(readWeather(fresh))).toMatchObject({ rain: 0, chance: 0 })
    const remembered = readWeather(fresh, memory)!
    expect(day(remembered)).toMatchObject({
      rain: 0.27,
      chance: 65,
      nightRain: 0.27,
    })
    // What's shown as fallen stays as the forecast has it.
    expect(remembered.rainLast24h).toBe(0)
  })

  // Runs that disagreed on a storm's timing counted its rain twice (user,
  // 2026-12-22): the hours ahead are the newest forecast's.
  it('leaves the hours ahead as the newest forecast has them', () => {
    const earlier = reply() as any
    earlier.hourly.precipitation = earlier.hourly.time.map((h: string) =>
      h === '2026-12-19T16:00' ? 0.27 : 0,
    )
    earlier.hourly.precipitation_probability = earlier.hourly.time.map(
      (h: string) => (h === '2026-12-19T16:00' ? 65 : 0),
    )
    const fresh = reply() as any
    fresh.hourly.precipitation = fresh.hourly.time.map(() => 0)
    fresh.hourly.precipitation_probability = fresh.hourly.time.map(() => 0)
    const day = readWeather(fresh, runToRemember(earlier))!.rainDays.find(
      (d) => d.date === '2026-12-19',
    )!
    expect(day).toMatchObject({ rain: 0, chance: 0 })
  })

  // Forecast rain for hours already past can be far off (user, 2026-12-14).
  it("puts rain measured nearby in place of the forecast's and the remembered runs'", () => {
    const earlier = reply() as any
    earlier.hourly.precipitation = earlier.hourly.time.map((h: string) =>
      h === '2026-12-19T13:00' ? 0.9 : 0,
    )
    const memory = runToRemember(earlier)
    // 1 and 2 PM at the track, in UTC.
    const measured = {
      time: ['2026-12-19T19:00Z', '2026-12-19T20:00Z'],
      inches: [0, 0.02],
    }
    const day = (w: ReturnType<typeof readWeather>) =>
      w!.rainDays.find((d) => d.date === '2026-12-19')!
    // The forecast had 0.05 in at 1 and 2 pm; a run remembered 0.9 in at 1.
    expect(day(readWeather(reply(), memory)).rain).toBe(0.95)
    const weather = readWeather(reply(), memory, measured)!
    expect(day(weather).rain).toBe(0.02)
    // What's shown as fallen is what was measured.
    expect(weather.rainLast24h).toBe(0.02)
  })

  it("matches measured hours by the forecast's own offset from UTC", () => {
    // A week stamped on daylight time: 1 and 2 PM are 6 and 7 PM UTC.
    const daylight = { ...reply(), utc_offset_seconds: -5 * 3600 }
    const measured = {
      time: ['2026-12-19T18:00Z', '2026-12-19T19:00Z'],
      inches: [0, 0],
    }
    expect(readWeather(daylight, null, measured)!.rainLast24h).toBe(0)
  })

  describe('with several models, as the site asks for (user, 2026-12-13)', () => {
    /** The reply as Open-Meteo sends it for three models: each reading named for its model. */
    function models() {
      const one = reply()
      const named = (block: Record<string, unknown>, model: string) =>
        Object.fromEntries(
          Object.entries(block)
            .filter(([key]) => key !== 'time')
            .map(([key, value]) => [`${key}_${model}`, value]),
        )
      const daily = {
        ...one.daily,
        precipitation_sum: [1.2, 0.1, 0, 0, 0, 0.3, 0.8],
      }
      return {
        current: one.current,
        hourly: {
          time: one.hourly.time,
          ...named(one.hourly, 'best_match'),
          // Twice the rain, and nothing known after noon on the 19th.
          precipitation_ecmwf_ifs025: one.hourly.precipitation.map(
            (r) => r * 2,
          ),
          precipitation_icon_seamless: one.hourly.precipitation.map((r, i) =>
            i < 36 ? r * 3 : null,
          ),
        },
        daily: {
          time: daily.time,
          ...named(daily, 'best_match'),
          precipitation_probability_max_ecmwf_ifs025: [
            100, 80, 50, 0, 5, 90, 80,
          ],
          precipitation_sum_ecmwf_ifs025: [1.5, 0.4, 0.3, 0, 0, 0.6, null],
          precipitation_probability_max_icon_seamless: [
            80,
            60,
            50,
            3,
            5,
            null,
            null,
          ],
          precipitation_sum_icon_seamless: [0.9, 0.1, 0.3, 0, 0, null, null],
        },
      }
    }

    it("averages the models' rain chance and amount for each day", () => {
      const days = readWeather(models())!.rainDays
      // 20, 50 and 50%: 40%. 0, 0.3 and 0.3 in: 0.2 in.
      expect(days[2]).toMatchObject({ chance: 40, rain: 0.2 })
      // Only two models go that far.
      expect(days[5]).toMatchObject({ chance: 75, rain: 0.45 })
      expect(days[6]).toMatchObject({ chance: 80, rain: 0.8 })
    })

    it("averages the models' hours of sunshine and top wind for each day", () => {
      const asked = models() as any
      asked.daily.sunshine_duration_best_match = [0, 3600, 36000, 0, 0, 0, 0]
      asked.daily.sunshine_duration_ecmwf_ifs025 = [
        0,
        7200,
        28800,
        0,
        0,
        0,
        null,
      ]
      asked.daily.sunshine_duration_icon_seamless = [
        0,
        0,
        30600,
        0,
        0,
        null,
        null,
      ]
      asked.daily.wind_speed_10m_max_best_match = [9, 12.4, 20, 5, 5, 5, 8]
      asked.daily.wind_speed_10m_max_ecmwf_ifs025 = [11, 14, 16, 5, 5, 5, null]
      asked.daily.wind_speed_10m_max_icon_seamless = [
        10,
        13,
        18.6,
        5,
        5,
        null,
        null,
      ]
      const days = readWeather(asked)!.rainDays
      // 1, 2 and 0 hours: 1 hour. 10, 8 and 8.5 hours: 8.8 hours.
      expect(days[1]).toMatchObject({ sunHours: 1, windMph: 13 })
      expect(days[2]).toMatchObject({ sunHours: 8.8, windMph: 18 })
      // Only the main model goes that far.
      expect(days[6]).toMatchObject({ sunHours: 0, windMph: 8 })
    })

    it("averages the models' evaporation for each day", () => {
      const asked = models() as any
      asked.daily.et0_fao_evapotranspiration_best_match = [
        0.06, 0.03, 0.2, 0, 0, 0, 0.07,
      ]
      asked.daily.et0_fao_evapotranspiration_ecmwf_ifs025 = [
        0.08,
        0.05,
        0.1,
        0,
        0,
        0,
        null,
      ]
      asked.daily.et0_fao_evapotranspiration_icon_seamless = [
        0.07,
        0.04,
        0.12,
        0,
        0,
        null,
        null,
      ]
      const days = readWeather(asked)!.rainDays
      expect(days[0].evaporation).toBe(0.07)
      expect(days[2].evaporation).toBe(0.14)
      // Only the main model goes that far.
      expect(days[6].evaporation).toBe(0.07)
    })

    // A wind forecast Moto can give (user, 2026-12-17).
    it("gives the days ahead the models' averaged top wind and gusts, rounded", () => {
      const asked = models() as any
      asked.daily.wind_speed_10m_max_best_match = [9, 12.4, 20, 5, 5, 5, 8]
      asked.daily.wind_speed_10m_max_ecmwf_ifs025 = [11, 14, 16, 5, 5, 5, null]
      asked.daily.wind_speed_10m_max_icon_seamless = [
        10,
        13,
        18.6,
        5,
        5,
        null,
        null,
      ]
      asked.daily.wind_gusts_10m_max_best_match = [20, 25, 31, 9, 9, 9, 15]
      asked.daily.wind_gusts_10m_max_ecmwf_ifs025 = [22, 27, 33, 9, 9, 9, null]
      asked.daily.wind_gusts_10m_max_icon_seamless = [
        21,
        26,
        32.5,
        9,
        9,
        null,
        null,
      ]
      const days = readWeather(asked)!.days
      expect(days[0]).toMatchObject({
        date: '2026-12-19',
        windMph: 13,
        gustMph: 26,
      })
      // 20, 16 and 18.6 mph: 18. 31, 33 and 32.5 mph: 32.
      expect(days[1]).toMatchObject({
        date: '2026-12-20',
        windMph: 18,
        gustMph: 32,
      })
    })

    it("shows the averaged chance in the days ahead, and the main model's sky and warmth", () => {
      const days = readWeather(models())!.days
      expect(days[1]).toMatchObject({
        date: '2026-12-20',
        rainChance: 40,
        high: 60,
        label: 'Cloudy',
      })
    })

    it("averages each model's highest hourly chance from 7 PM to 7 PM", () => {
      const asked = models() as any
      const peak = (hour: string, percent: number) =>
        asked.hourly.time.map((h: string) => (h === hour ? percent : 10))
      asked.hourly.precipitation_probability_best_match = peak(
        '2026-12-18T21:00',
        70,
      )
      asked.hourly.precipitation_probability_ecmwf_ifs025 = peak(
        '2026-12-19T06:00',
        40,
      )
      // Nothing known after noon on the 19th: left out of that day.
      asked.hourly.precipitation_probability_icon_seamless = peak(
        '2026-12-19T05:00',
        100,
      ).map((p: number, i: number) => (i < 36 ? p : null))
      const days = readWeather(asked)!.rainDays
      expect(days[1].chance).toBe(55)
    })

    it("raises each model's rain to what recent runs saw, then averages", () => {
      const earlier = models() as any
      earlier.hourly.precipitation_ecmwf_ifs025 = earlier.hourly.time.map(
        (h: string) => (h === '2026-12-19T15:00' ? 0.9 : 0),
      )
      // Late enough that 3 PM is past: hours ahead aren't raised.
      const fresh = models() as any
      fresh.current = { ...fresh.current, time: '2026-12-19T16:15' }
      const day = (w: ReturnType<typeof readWeather>) =>
        w!.rainDays.find((d) => d.date === '2026-12-19')!.rain
      // The 19th's 7 PM to 7 PM: 0.05 and 0.1 in at 1 and 2 PM (ICON knows
      // nothing after noon), and ECMWF's remembered 0.9 in at 3 PM.
      expect(day(readWeather(fresh))).toBe(0.15)
      expect(day(readWeather(fresh, runToRemember(earlier)))).toBe(0.6)
    })

    it('averages the rain each hour, for the last 24 hours and each night', () => {
      const weather = readWeather(models())!
      // 0.1 in (1, 2 and 3 times over) every hour until noon on the 18th, and
      // 0.05 in at 1 and 2 pm on the 19th, when one model knows nothing more.
      expect(weather.rainLast24h).toBe(0.15)
      expect(
        weather.rainDays.find((d) => d.date === '2026-12-19')!.nightRain,
      ).toBe(0)
    })
  })

  it("gives up on a reply it can't read", () => {
    expect(readWeather({})).toBeNull()
    expect(readWeather(null)).toBeNull()
    expect(readWeather({ ...reply(), current: { time: 3 } })).toBeNull()
  })

  it('names the weather codes', () => {
    expect(weatherLabel(0)).toBe('Clear')
    expect(weatherLabel(2)).toBe('Partly cloudy')
    expect(weatherLabel(53)).toBe('Drizzle')
    expect(weatherLabel(65)).toBe('Heavy rain')
    expect(weatherLabel(81)).toBe('Showers')
    expect(weatherLabel(95)).toBe('Thunderstorms')
    expect(weatherLabel(42)).toBe('')
  })

  it('picks a picture for the weather codes', () => {
    expect(readWeather(reply())?.days.map((d) => d.sky)).toEqual([
      Sky.RAIN,
      Sky.CLOUDY,
      Sky.CLEAR,
      Sky.PARTLY,
      Sky.RAIN,
    ])
    expect(weatherSky(2)).toBe(Sky.PARTLY)
    expect(weatherSky(45)).toBe(Sky.FOG)
    expect(weatherSky(57)).toBe(Sky.RAIN)
    expect(weatherSky(73)).toBe(Sky.SNOW)
    expect(weatherSky(86)).toBe(Sky.SNOW)
    expect(weatherSky(99)).toBe(Sky.STORM)
    expect(weatherSky(42)).toBeNull()
  })
})

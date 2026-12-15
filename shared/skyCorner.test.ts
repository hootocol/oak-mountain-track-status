import { describe, expect, it } from 'vitest'
import { COLD_F, CornerSky, cornerPicture, HOT_F, WINDY_MPH } from './skyCorner'
import { Sky, type Weather } from './weather'

/** A mild, still, clear day with no rain measured. */
const now = (change: Partial<Weather['now']> = {}): Weather['now'] => ({
  temperature: 65,
  label: 'Clear',
  windMph: 5,
  sky: Sky.CLEAR,
  isDay: true,
  rainMeasured: false,
  ...change,
})

const skyOf = (change: Partial<Weather['now']>) =>
  cornerPicture(now(change))?.sky

describe("the picture in the front page's corner (user, 2026-12-14)", () => {
  it('draws the sky by day, and the moon at night', () => {
    expect(skyOf({ sky: Sky.CLEAR })).toBe(CornerSky.SUN)
    expect(skyOf({ sky: Sky.PARTLY })).toBe(CornerSky.PARTLY)
    expect(skyOf({ sky: Sky.CLOUDY })).toBe(CornerSky.CLOUD)
    expect(skyOf({ sky: Sky.FOG })).toBe(CornerSky.FOG)
    expect(skyOf({ sky: Sky.STORM })).toBe(CornerSky.STORM)
    expect(skyOf({ sky: Sky.CLEAR, isDay: false })).toBe(CornerSky.MOON)
    expect(skyOf({ sky: Sky.PARTLY, isDay: false })).toBe(CornerSky.MOON_PARTLY)
  })

  it('shows rain only when it was measured, and a plain cloud for forecast rain', () => {
    expect(skyOf({ sky: Sky.RAIN })).toBe(CornerSky.CLOUD)
    expect(cornerPicture(now({ sky: Sky.RAIN }))?.drops).toBe(false)
    const measured = cornerPicture(now({ sky: Sky.RAIN, rainMeasured: true }))
    expect(measured?.sky).toBe(CornerSky.RAIN)
    expect(measured?.drops).toBe(true)
    // Measured rain outranks a dry sky; only a storm outranks it.
    expect(skyOf({ sky: Sky.PARTLY, rainMeasured: true })).toBe(CornerSky.RAIN)
    expect(skyOf({ sky: Sky.FOG, rainMeasured: true })).toBe(CornerSky.RAIN)
    const storm = cornerPicture(now({ sky: Sky.STORM, rainMeasured: true }))
    expect(storm?.sky).toBe(CornerSky.STORM)
    expect(storm?.drops).toBe(true)
    expect(cornerPicture(now({ sky: Sky.STORM }))?.drops).toBe(false)
  })

  it('draws snow as a cloud with snowflakes, whatever the temperature', () => {
    const snow = cornerPicture(now({ sky: Sky.SNOW, temperature: 50 }))
    expect(snow?.sky).toBe(CornerSky.CLOUD)
    expect(snow?.snow).toBe(true)
    expect(cornerPicture(now({ sky: Sky.CLOUDY }))?.snow).toBe(false)
  })

  it('keeps the snowflakes for snow, and the cold thermometer for a cold day that isn’t snowing (user, 2026-12-15)', () => {
    const coldDay = cornerPicture(now({ temperature: 30 }))!
    expect([coldDay.cold, coldDay.snow]).toEqual([true, false])
    const snowing = cornerPicture(now({ sky: Sky.SNOW, temperature: 30 }))!
    expect([snowing.cold, snowing.snow]).toEqual([false, true])
  })

  it('adds wind at 12 mph, heat at 85° and cold at 45° (user, 2026-12-14)', () => {
    expect([WINDY_MPH, HOT_F, COLD_F]).toEqual([12, 85, 45])
    const add = (change: Partial<Weather['now']>) => {
      const p = cornerPicture(now(change))!
      return { windy: p.windy, hot: p.hot, cold: p.cold }
    }
    expect(add({})).toEqual({ windy: false, hot: false, cold: false })
    expect(add({ windMph: 11 }).windy).toBe(false)
    expect(add({ windMph: 12 }).windy).toBe(true)
    expect(add({ temperature: 84 }).hot).toBe(false)
    expect(add({ temperature: 85 }).hot).toBe(true)
    expect(add({ temperature: 46 }).cold).toBe(false)
    expect(add({ temperature: 45 }).cold).toBe(true)
  })

  it('draws a cold rain as drops with the cold thermometer, never snowflakes', () => {
    const coldRain = cornerPicture(
      now({ sky: Sky.RAIN, temperature: 40, rainMeasured: true }),
    )!
    expect([coldRain.drops, coldRain.cold, coldRain.snow]).toEqual([
      true,
      true,
      false,
    ])
    const snow = cornerPicture(
      now({ sky: Sky.SNOW, temperature: 31, rainMeasured: true }),
    )!
    expect(snow.snow).toBe(true)
  })

  it('knows night, for a darker cloud after sunset (user, 2026-12-14)', () => {
    expect(cornerPicture(now({ sky: Sky.CLOUDY }))?.night).toBe(false)
    expect(cornerPicture(now({ sky: Sky.CLOUDY, isDay: false }))?.night).toBe(
      true,
    )
  })

  it("has no picture for weather it can't name", () => {
    expect(cornerPicture(now({ sky: null }))).toBeNull()
  })
})

import { Sky, type Weather } from './weather'

/**
 * The picture hanging off the top right corner of the front page, chosen
 * from the weather at the track now (user, 2026-12-14): one sky, with wind,
 * heat, cold or snow added.
 */
export const CornerSky = {
  SUN: 'sun',
  PARTLY: 'partly',
  CLOUD: 'cloud',
  RAIN: 'rain',
  STORM: 'storm',
  FOG: 'fog',
  MOON: 'moon',
  MOON_PARTLY: 'moon_partly',
} as const
export type CornerSky = (typeof CornerSky)[keyof typeof CornerSky]

/** Wind lines from this speed, mph (user, 2026-12-14). */
export const WINDY_MPH = 12
/** The thermometer from this temperature, °F. */
export const HOT_F = 85
/** The cold thermometer at or below this temperature, °F. */
export const COLD_F = 45

export interface CornerPicture {
  sky: CornerSky
  /** Rain measured near the track: forecast rain alone is a plain cloud. */
  drops: boolean
  /** After sunset, when the cloud is darker (user, 2026-12-14). */
  night: boolean
  windy: boolean
  hot: boolean
  /** A low, blue, shivering thermometer, when it isn't snowing (user, 2026-12-15). */
  cold: boolean
  /** Snowflakes, only when it's snowing (user, 2026-12-15). */
  snow: boolean
}

/** The sky, first that fits: storm, measured rain, then the weather code's. */
function skyOf(now: Weather['now']): CornerSky | null {
  if (now.sky === Sky.STORM) return CornerSky.STORM
  if (now.rainMeasured) return CornerSky.RAIN
  switch (now.sky) {
    case Sky.RAIN:
    case Sky.SNOW:
    case Sky.CLOUDY:
      return CornerSky.CLOUD
    case Sky.FOG:
      return CornerSky.FOG
    case Sky.PARTLY:
      return now.isDay ? CornerSky.PARTLY : CornerSky.MOON_PARTLY
    case Sky.CLEAR:
      return now.isDay ? CornerSky.SUN : CornerSky.MOON
    default:
      return null
  }
}

/** The picture for the weather now; null when the weather can't be named. */
export function cornerPicture(now: Weather['now']): CornerPicture | null {
  const sky = skyOf(now)
  if (sky === null) return null
  return {
    sky,
    drops: now.rainMeasured,
    night: !now.isDay,
    windy: now.windMph >= WINDY_MPH,
    hot: now.temperature >= HOT_F,
    // Snow already says cold, and the flakes need the room.
    cold: now.temperature <= COLD_F && now.sky !== Sky.SNOW,
    snow: now.sky === Sky.SNOW,
  }
}

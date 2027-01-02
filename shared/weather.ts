import { TRACK_LOCATION } from './place'
import {
  HOUR_MS,
  forecastStamp,
  rainedLately,
  withMeasured,
  type MeasuredRain,
} from './measuredRain'
import { withRemembered, type RememberedRun } from './rainMemory'
import { TRACK_TIME_ZONE, addDays } from './trackTime'
import {
  inForecastTime,
  withWeatherService,
  type WeatherServiceRun,
} from './weatherService'

/** Free for non-commercial sites, no key; credit it next to the data (D7). */
export const WEATHER_CREDIT = {
  text: 'Weather data by Open-Meteo.com and the National Weather Service',
  url: 'https://open-meteo.com/',
}

/** Days ahead the site shows. */
const FORECAST_DAYS = 5
/** Days ahead the rain is read for the track forecast: "next weekend" (D32). */
const RAIN_DAYS_AHEAD = 10

/**
 * The forecast asked for: the National Weather Service's National Blend of
 * Models alone (user, 2027-01-01), its own calibrated blend of the American,
 * European, Canadian and other models. It replaced an even average of three
 * models (user, 2026-12-13, so one alone couldn't miss rain the others saw),
 * which thinned a storm they disagreed on: for Jan 4 and 5, 2027, the
 * American model had no rain and the European 0.4 in, averaged to 0.07 and
 * 0.15 in, under every amount that closes the track, while the blend had
 * 0.24 and 0.37 in and the Weather Service about 0.33 and 0.45 in.
 */
export const WEATHER_MODEL = 'ncep_nbm_conus'

export function weatherUrl(): string {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  const params = {
    latitude: String(TRACK_LOCATION.latitude),
    longitude: String(TRACK_LOCATION.longitude),
    current: 'temperature_2m,weather_code,wind_speed_10m,is_day',
    hourly: 'precipitation,precipitation_probability',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,precipitation_sum,sunshine_duration,wind_speed_10m_max,wind_gusts_10m_max,et0_fao_evapotranspiration',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    timezone: TRACK_TIME_ZONE,
    // The last week, for the rain in the last 24 hours and how wet the track
    // still is (D32).
    past_days: '7',
    forecast_days: String(RAIN_DAYS_AHEAD + 1),
    models: WEATHER_MODEL,
  }
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }
  return url.toString()
}

/** Which picture goes with the weather. */
export const Sky = {
  CLEAR: 'clear',
  PARTLY: 'partly',
  CLOUDY: 'cloudy',
  FOG: 'fog',
  RAIN: 'rain',
  SNOW: 'snow',
  STORM: 'storm',
} as const
export type Sky = (typeof Sky)[keyof typeof Sky]

export interface WeatherDay {
  date: string
  label: string
  /** Null for a weather code Open-Meteo doesn't document. */
  sky: Sky | null
  high: number
  low: number
  /** Percent; null when Open-Meteo hasn't got it. */
  rainChance: number | null
  /**
   * The day's top wind and top gusts in mph, for Moto's wind forecast (user,
   * 2026-12-17); null when not given.
   */
  windMph: number | null
  gustMph: number | null
}

/** A day's rain and warmth, past or forecast, for how wet the track is (D32). */
export interface RainDay {
  date: string
  /**
   * Inches from 7 PM the day before to 7 PM: the night and the day together
   * (user, 2026-12-13), so each hour counts once, toward the day it can
   * close. The calendar day's when an hour of it isn't known; null when
   * neither is.
   */
  rain: number | null
  /** °F, not rounded; null when not given. */
  high: number | null
  /** Percent chance of rain over the same hours as `rain`; null when not given. */
  chance: number | null
  /** Inches from 7 PM the day before to 8 AM; null unless every hour is known. */
  nightRain: number | null
  /**
   * Hours of sunshine in the day, and its top wind in mph; null when not
   * given (user, 2026-12-14: "It needs to read sunshine and wind").
   */
  sunHours: number | null
  windMph: number | null
  /**
   * Inches of water the day takes up (reference evaporation): its sun, wind,
   * warmth and dryness in one, for how fast the track dries (user,
   * 2026-12-18); null when not given.
   */
  evaporation: number | null
  /**
   * Today's only: inches measured nearby so far in the track day (7 PM the
   * day before on), the rain that has fallen (user, 2027-01-02); undefined
   * when nothing was measured.
   */
  fell?: number
}

/**
 * Rain measured nearby so far in today's track day (user, 2027-01-02: a
 * shower no forecast saw wet the track before it opened), and each hour it
 * fell in, in order: what fell after the operator last said is what riders
 * are told of.
 */
export interface RainFell {
  inches: number
  /**
   * `at` is the hour's forecast stamp (hour ending), to say it by; `began`
   * the instant it began, as measured, to compare with when the operator
   * said: on a day the clocks change, a stamp read back is an hour out
   * (review, 2027-01-02).
   */
  hours: { at: string; began: string; inches: number }[]
}

export interface Weather {
  now: {
    temperature: number
    label: string
    windMph: number
    /** Null for a weather code Open-Meteo doesn't document. */
    sky: Sky | null
    /** Day unless Open-Meteo says it's night. */
    isDay: boolean
    /**
     * 0.02 in or more measured near the track in one of the two whole hours
     * just ended (user, 2026-12-14 and 2027-01-02: RAINED_LATELY_IN); the
     * hour under way isn't measured yet.
     */
    rainMeasured: boolean
  }
  /** Inches; null when the reply doesn't cover the whole 24 hours. */
  rainLast24h: number | null
  days: WeatherDay[]
  /** Every day in the reply, from a week back. */
  rainDays: RainDay[]
  /** Null or left out when none was measured today. */
  rainFell?: RainFell | null
}

const isNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isReading = (v: unknown): v is number | null => v === null || isNumber(v)
const listOf = <T>(v: unknown, is: (x: unknown) => x is T): T[] | null =>
  Array.isArray(v) && v.every(is) ? v : null

const rounded = (n: number, places: number) =>
  Math.round(n * 10 ** places) / 10 ** places

/**
 * A reading's list, each rounded to `places`, null where Open-Meteo hasn't
 * got it; null if the list isn't there or can't be read.
 */
function readings(
  block: Record<string, unknown> | undefined,
  name: string,
  places: number,
): (number | null)[] | null {
  const list = listOf(block?.[name], isReading)
  return list && list.map((n) => (n === null ? null : rounded(n, places)))
}

/**
 * Open-Meteo's reply (requested by `weatherUrl`), or null if it can't be
 * read. With `memory`, the track forecast's rain and chance of rain for each
 * hour already past are its most from recent runs (user, 2026-12-13; hours
 * ahead the newest forecast's, user, 2026-12-22); with `measured`, each hour
 * measured nearby takes what was measured, over both, and so does the rain
 * shown as fallen (user, 2026-12-14). With `service`, each hour ahead the
 * Weather Service gave takes its rain and chance, and each day it covers
 * whole its chance of rain (user, 2027-01-01: "Weather Service first").
 */
export function readWeather(
  reply: unknown,
  memory: RememberedRun | null = null,
  measured: MeasuredRain | null = null,
  service: WeatherServiceRun | null = null,
): Weather | null {
  if (typeof reply !== 'object' || reply === null) return null
  const { current, hourly, daily } = reply as Record<
    string,
    Record<string, unknown> | undefined
  >
  if (
    !isText(current?.time) ||
    !isNumber(current.temperature_2m) ||
    !isNumber(current.weather_code) ||
    !isNumber(current.wind_speed_10m)
  ) {
    return null
  }
  const dayDates = listOf(daily?.time, isText)
  // Open-Meteo sends null for a reading it doesn't have.
  const codes = listOf(daily?.weather_code, isReading)
  const highs = listOf(daily?.temperature_2m_max, isReading)
  const lows = listOf(daily?.temperature_2m_min, isReading)
  const chances = readings(daily, 'precipitation_probability_max', 0)
  if (!dayDates || !codes || !highs || !lows || !chances) return null
  const sums = readings(daily, 'precipitation_sum', 3) ?? []
  const sunSeconds = readings(daily, 'sunshine_duration', 0) ?? []
  const winds = readings(daily, 'wind_speed_10m_max', 0) ?? []
  const gusts = readings(daily, 'wind_gusts_10m_max', 0) ?? []
  const evaporation = readings(daily, 'et0_fao_evapotranspiration', 3) ?? []
  // Rain measured nearby, in place of any forecast for the hours it covers,
  // matched by the forecast's one offset from UTC.
  const { utc_offset_seconds: replyOffset } = reply as Record<string, unknown>
  const offset = isNumber(replyOffset) ? replyOffset : null
  const measuredHours = <T extends Record<string, unknown> | undefined>(
    readings: T,
  ) => withMeasured(readings, measured, offset)
  const serviceHours = service && inForecastTime(service, offset)
  const ahead = withWeatherService(hourly, serviceHours, current.time)
  const hourlyRain = readings(measuredHours(ahead), 'precipitation', 4)
  const remembered = measuredHours(withRemembered(ahead, memory, current.time))
  const rememberedRain = readings(remembered, 'precipitation', 4)
  const nights = nightRain(remembered, rememberedRain)
  const trackDay = trackDayRain(remembered, rememberedRain)

  const today = current.time.slice(0, 10)
  const fell = measuredOn(today, measured, offset)
  const serviceChance = (date: string) => dayChance(serviceHours, date)
  const days: WeatherDay[] = []
  dayDates.forEach((date, i) => {
    const [code, high, low, chance] = [codes[i], highs[i], lows[i], chances[i]]
    if (date < today || !isNumber(high) || !isNumber(low)) return
    days.push({
      date,
      label: isNumber(code) ? weatherLabel(code) : '',
      sky: isNumber(code) ? weatherSky(code) : null,
      high: Math.round(high),
      low: Math.round(low),
      rainChance: serviceChance(date) ?? (isNumber(chance) ? chance : null),
      windMph: winds[i] ?? null,
      gustMph: gusts[i] ?? null,
    })
  })

  return {
    now: {
      temperature: Math.round(current.temperature_2m),
      label: weatherLabel(current.weather_code),
      windMph: Math.round(current.wind_speed_10m),
      sky: weatherSky(current.weather_code),
      isDay: current.is_day !== 0,
      rainMeasured: rainedLately(measured, current.time, offset),
    },
    rainLast24h: rainBefore(current.time, hourly, hourlyRain),
    days: days.slice(0, FORECAST_DAYS),
    rainFell: fell && fell.inches > 0 ? fell : null,
    rainDays: dayDates.map((date, i) => ({
      ...(date === today && fell ? { fell: fell.inches } : {}),
      date,
      rain: trackDay.rain(date) ?? sums[i] ?? null,
      high: highs[i],
      chance: trackDay.chance(date) ?? chances[i],
      nightRain: nights(date),
      sunHours: isNumber(sunSeconds[i])
        ? rounded(sunSeconds[i] / 3600, 1)
        : null,
      windMph: winds[i] ?? null,
      evaporation: evaporation[i] ?? null,
    })),
  }
}

/**
 * The Weather Service's highest chance of rain on a day it gives every hour
 * of (stamped 1 AM through midnight after), or null.
 */
function dayChance(
  service: WeatherServiceRun | null,
  date: string,
): number | null {
  const chances = service?.hourly.precipitation_probability
  if (!service || !chances) return null
  const at = new Map(service.time.map((t, i) => [t, chances[i]]))
  const hours = Array.from({ length: 24 }, (_, i) =>
    i < 23 ? hourOn(date, i + 1) : hourOn(addDays(date, 1), 0),
  ).map((hour) => at.get(hour))
  return hours.every(isNumber) ? Math.max(...hours) : null
}

/**
 * Rain measured nearby in `date`'s track day (hours stamped 8 PM the day
 * before through 7 PM), with the hours it fell in; null when no
 * hour of it was measured.
 */
function measuredOn(
  date: string,
  measured: MeasuredRain | null,
  offset: number | null,
): RainFell | null {
  // A date that can't be read has no track day.
  if (!measured || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  const from = hourOn(dayBefore(date), NIGHT_HOURS_BEFORE[0])
  const to = hourOn(date, TRACK_DAY_HOURS_OF.at(-1)!)
  let inches = 0
  let any = false
  const hours: RainFell['hours'] = []
  measured.time.forEach((t, i) => {
    const at = forecastStamp(t, offset)
    if (at < from || at > to) return
    any = true
    const rain = measured.inches[i]
    inches += rain
    if (rain > 0) {
      const began = new Date(Date.parse(t) - HOUR_MS).toISOString()
      hours.push({ at, began, inches: rain })
    }
  })
  if (!any) return null
  return { inches: Math.round(inches * 100) / 100, hours }
}

/** The hours of a night: stamped 8 PM the day before through 8 AM. */
const NIGHT_HOURS_BEFORE = [20, 21, 22, 23]
const NIGHT_HOURS_OF = [0, 1, 2, 3, 4, 5, 6, 7, 8]
const hourOn = (date: string, hour: number) =>
  `${date}T${String(hour).padStart(2, '0')}:00`
const dayBefore = (date: string) =>
  new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10)

/** Rain the night before a date, 7 PM to 8 AM; null unless every hour is known. */
function nightRain(
  hourly: Record<string, unknown> | undefined,
  rain: (number | null)[] | null,
): (date: string) => number | null {
  const hours = listOf(hourly?.time, isText)
  if (!hours || !rain) return () => null
  const at = new Map(hours.map((hour, i) => [hour, rain[i]]))
  return (date) => {
    const before = dayBefore(date)
    const readings = [
      ...NIGHT_HOURS_BEFORE.map((h) => at.get(hourOn(before, h))),
      ...NIGHT_HOURS_OF.map((h) => at.get(hourOn(date, h))),
    ]
    if (!readings.every(isNumber)) return null
    const total = readings.reduce((sum, inches) => sum + inches, 0)
    return Math.round(total * 100) / 100
  }
}

/** A track day's hours: stamped 8 PM the day before through 7 PM. */
const TRACK_DAY_HOURS_BEFORE = NIGHT_HOURS_BEFORE
const TRACK_DAY_HOURS_OF = Array.from({ length: 20 }, (_, h) => h)

/**
 * A track day's rain and chance of rain, 7 PM the day before to 7 PM (user,
 * 2026-12-13): the night and the day added together. The rain is each hour's
 * added up, and the chance the highest hourly chance; each null unless every
 * hour is known.
 */
function trackDayRain(
  hourly: Record<string, unknown> | undefined,
  rain: (number | null)[] | null,
): {
  rain: (date: string) => number | null
  chance: (date: string) => number | null
} {
  const hours = listOf(hourly?.time, isText)
  if (!hours) return { rain: () => null, chance: () => null }
  const index = new Map(hours.map((hour, i) => [hour, i]))
  const hoursOf = (date: string) => {
    const before = dayBefore(date)
    return [
      ...TRACK_DAY_HOURS_BEFORE.map((h) => index.get(hourOn(before, h))),
      ...TRACK_DAY_HOURS_OF.map((h) => index.get(hourOn(date, h))),
    ]
  }
  const readingsOf = (list: (number | null)[], date: string) => {
    const readings = hoursOf(date).map((i) =>
      i === undefined ? undefined : list[i],
    )
    return readings.every(isNumber) ? readings : null
  }
  const chances = listOf(hourly?.precipitation_probability, isReading)
  return {
    rain: (date) => {
      const hours = rain && readingsOf(rain, date)
      return hours
        ? rounded(
            hours.reduce((sum, inches) => sum + inches, 0),
            3,
          )
        : null
    },
    chance: (date) => {
      const hours = chances && readingsOf(chances, date)
      return hours ? Math.max(...hours) : null
    },
  }
}

/** Rain in the 24 hourly readings up to the current hour; each covers the hour before it. */
function rainBefore(
  now: string,
  hourly: Record<string, unknown> | undefined,
  rain: (number | null)[] | null,
): number | null {
  const hours = listOf(hourly?.time, isText)
  if (!hours || !rain) return null
  const end = hours.indexOf(`${now.slice(0, 13)}:00`)
  if (end < 23 || end >= rain.length) return null
  // Only these 24 hours count: a gap elsewhere in the forecast doesn't matter.
  const window = rain.slice(end - 23, end + 1)
  if (!window.every(isNumber)) return null
  const total = window.reduce((sum, inches) => sum + inches, 0)
  return Math.round(total * 100) / 100
}

/** WMO weather codes, as Open-Meteo documents them. */
const CODES: [codes: number[], label: string, sky: Sky][] = [
  [[0], 'Clear', Sky.CLEAR],
  [[1], 'Mostly clear', Sky.PARTLY],
  [[2], 'Partly cloudy', Sky.PARTLY],
  [[3], 'Cloudy', Sky.CLOUDY],
  [[45, 48], 'Fog', Sky.FOG],
  [[51, 53, 55], 'Drizzle', Sky.RAIN],
  [[56, 57], 'Freezing drizzle', Sky.RAIN],
  [[61], 'Light rain', Sky.RAIN],
  [[63], 'Rain', Sky.RAIN],
  [[65], 'Heavy rain', Sky.RAIN],
  [[66, 67], 'Freezing rain', Sky.RAIN],
  [[71, 73, 75, 77], 'Snow', Sky.SNOW],
  [[80, 81, 82], 'Showers', Sky.RAIN],
  [[85, 86], 'Snow showers', Sky.SNOW],
  [[95], 'Thunderstorms', Sky.STORM],
  [[96, 99], 'Thunderstorms with hail', Sky.STORM],
]
const BY_CODE = new Map(
  CODES.flatMap(([codes, label, sky]) =>
    codes.map((c) => [c, { label, sky }] as const),
  ),
)

export function weatherLabel(code: number): string {
  return BY_CODE.get(code)?.label ?? ''
}

export function weatherSky(code: number): Sky | null {
  return BY_CODE.get(code)?.sky ?? null
}

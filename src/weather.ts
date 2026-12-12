import { TRACK_LOCATION } from '../shared/place'
import { TRACK_TIME_ZONE } from '../shared/trackTime'

/** Free for non-commercial sites, no key; credit it next to the data (D7). */
export const WEATHER_CREDIT = {
  text: 'Weather data by Open-Meteo.com',
  url: 'https://open-meteo.com/',
}

const FORECAST_DAYS = 5

export function weatherUrl(): string {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  const params = {
    latitude: String(TRACK_LOCATION.latitude),
    longitude: String(TRACK_LOCATION.longitude),
    current: 'temperature_2m,weather_code,wind_speed_10m',
    hourly: 'precipitation',
    daily:
      'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    temperature_unit: 'fahrenheit',
    wind_speed_unit: 'mph',
    precipitation_unit: 'inch',
    timezone: TRACK_TIME_ZONE,
    // Yesterday's hours, for the rain in the last 24 hours.
    past_days: '1',
    forecast_days: String(FORECAST_DAYS + 1),
  }
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }
  return url.toString()
}

export interface WeatherDay {
  date: string
  label: string
  high: number
  low: number
  /** Percent; null when Open-Meteo hasn't got it. */
  rainChance: number | null
}

export interface Weather {
  now: { temperature: number; label: string; windMph: number }
  /** Inches; null when the reply doesn't cover the whole 24 hours. */
  rainLast24h: number | null
  days: WeatherDay[]
}

const isNumber = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v)
const isText = (v: unknown): v is string => typeof v === 'string'
const isReading = (v: unknown): v is number | null => v === null || isNumber(v)
const listOf = <T>(v: unknown, is: (x: unknown) => x is T): T[] | null =>
  Array.isArray(v) && v.every(is) ? v : null

/** Open-Meteo's reply (requested by `weatherUrl`), or null if it can't be read. */
export function readWeather(reply: unknown): Weather | null {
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
  const chances = listOf(daily?.precipitation_probability_max, isReading)
  if (!dayDates || !codes || !highs || !lows || !chances) return null

  const today = current.time.slice(0, 10)
  const days: WeatherDay[] = []
  dayDates.forEach((date, i) => {
    const [code, high, low, chance] = [codes[i], highs[i], lows[i], chances[i]]
    if (date < today || !isNumber(high) || !isNumber(low)) return
    days.push({
      date,
      label: isNumber(code) ? weatherLabel(code) : '',
      high: Math.round(high),
      low: Math.round(low),
      rainChance: isNumber(chance) ? chance : null,
    })
  })

  return {
    now: {
      temperature: Math.round(current.temperature_2m),
      label: weatherLabel(current.weather_code),
      windMph: Math.round(current.wind_speed_10m),
    },
    rainLast24h: rainBefore(current.time, hourly),
    days: days.slice(0, FORECAST_DAYS),
  }
}

/** Rain in the 24 hourly readings up to the current hour; each covers the hour before it. */
function rainBefore(
  now: string,
  hourly: Record<string, unknown> | undefined,
): number | null {
  const hours = listOf(hourly?.time, isText)
  const rain = listOf(hourly?.precipitation, isReading)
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
const LABELS: [codes: number[], label: string][] = [
  [[0], 'Clear'],
  [[1], 'Mostly clear'],
  [[2], 'Partly cloudy'],
  [[3], 'Cloudy'],
  [[45, 48], 'Fog'],
  [[51, 53, 55], 'Drizzle'],
  [[56, 57], 'Freezing drizzle'],
  [[61], 'Light rain'],
  [[63], 'Rain'],
  [[65], 'Heavy rain'],
  [[66, 67], 'Freezing rain'],
  [[71, 73, 75, 77], 'Snow'],
  [[80, 81, 82], 'Showers'],
  [[85, 86], 'Snow showers'],
  [[95], 'Thunderstorms'],
  [[96, 99], 'Thunderstorms with hail'],
]
const LABEL = new Map(
  LABELS.flatMap(([codes, label]) => codes.map((c) => [c, label])),
)

export function weatherLabel(code: number): string {
  return LABEL.get(code) ?? ''
}

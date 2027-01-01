import { noteError } from '../siteErrors'
import { adminRoute } from '../../shared/apiPaths'
import { ACCURACY_PATH } from '../../shared/forecastAccuracy'
import { Method } from '../../shared/http'
import { OutlookPath } from '../../shared/outlook'
import { RAIN_MEMORY_PATH } from '../../shared/rainMemory'
import { addDays, trackDate } from '../../shared/trackTime'
import { readWeather, weatherUrl, type Weather } from '../../shared/weather'
import { WEATHER_CHECK_PATH, WeatherProblem } from '../../shared/weatherCheck'
import { readAccuracy } from '../accuracy'
import type { Env } from '../api'
import { readPlanned, setPlanned } from '../outlook'
import { readMeasuredRain } from '../measuredRain'
import { readMemory } from '../rainMemory'
import { answerWeather, weatherCard } from '../trackDays'
import { readWeatherService } from '../weatherService'
import { Problem, allow, body, reply } from './http'

/** Past this, a question goes without the weather rather than wait. */
const WEATHER_TIMEOUT_MS = 3000

const WEATHER_ROUTE = adminRoute(WEATHER_CHECK_PATH)
/** Forecast accuracy (D36). */
const ACCURACY_ROUTE = adminRoute(ACCURACY_PATH)
/** The 7-day track forecast the operator sets (D35). */
const OUTLOOK_ROUTE = adminRoute(OutlookPath.ADMIN)

/**
 * Open-Meteo's reply for the track (D7), or null when it can't be read,
 * logging why (user, 2026-12-13: the admin sometimes had none), for
 * `npx wrangler tail`.
 */
export async function weatherReply(): Promise<unknown> {
  try {
    const response = await fetch(weatherUrl(), {
      signal: AbortSignal.timeout(WEATHER_TIMEOUT_MS),
    })
    if (response.ok) return await response.json()
    console.warn(`Weather not read: Open-Meteo replied ${response.status}`)
  } catch (error) {
    console.warn(
      `Weather not read: ${error instanceof Error ? error.name : 'unknown'}`,
    )
  }
  return null
}

/**
 * The weather at the track, its rain and chance of rain for hours already
 * past raised to what recent forecast runs saw (user, 2026-12-13; hours
 * ahead the newest run's, user, 2026-12-22), and each hour measured nearby
 * as measured (user, 2026-12-14), and the hours ahead the Weather Service's
 * (user, 2027-01-01); null when Open-Meteo can't be read. Without what's
 * remembered, measured or the Weather Service's, the forecast alone.
 */
export async function forecast(
  env: Env,
  now: Date = new Date(),
): Promise<Weather | null> {
  const [reply, memory, measured, service] = await Promise.all([
    weatherReply(),
    readMemory(env, now).catch(async (error: unknown) => {
      await noteError(env, "Remembered forecasts weren't read:", error)
      return null
    }),
    readMeasuredRain(env, now).catch(async (error: unknown) => {
      await noteError(env, "Measured rain wasn't read:", error)
      return null
    }),
    weatherServiceRun(env, now),
  ])
  return reply === null ? null : readWeather(reply, memory, measured, service)
}

/** The Weather Service's kept forecast; none, noted, if it can't be read. */
const weatherServiceRun = (env: Env, now: Date) =>
  readWeatherService(env, now).catch(async (error: unknown) => {
    await noteError(env, "The Weather Service's forecast wasn't read:", error)
    return null
  })

/**
 * What recent forecast runs saw, the rain measured nearby and the Weather
 * Service's forecast, for riders; null for other paths.
 */
export async function forecastRoute(
  request: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  if (path !== RAIN_MEMORY_PATH) return null
  allow(request, Method.GET)
  const [memory, measured, weatherService] = await Promise.all([
    readMemory(env, now),
    readMeasuredRain(env, now).catch(async (error: unknown) => {
      await noteError(env, "Measured rain wasn't read:", error)
      return null
    }),
    weatherServiceRun(env, now),
  ])
  return reply({ memory, measured, weatherService })
}

/**
 * The admin's weather check, forecast accuracy and 7-day forecast, or null
 * for any other admin route.
 */
export async function forecastAdmin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
  weather: () => Promise<Weather | null>,
): Promise<Response | null> {
  if (route === WEATHER_ROUTE) {
    if (request.method === Method.GET) {
      return reply(await weatherCard(env, now, weather))
    }
    allow(request, Method.POST)
    const answer = await answerWeather(env, now, await body(request))
    if (answer === null) throw new Problem(400, WeatherProblem.ANSWER)
    return reply({ answer })
  }
  if (route === ACCURACY_ROUTE) {
    allow(request, Method.GET)
    return reply({ days: await readAccuracy(env, trackDate(now)) })
  }
  if (route === OUTLOOK_ROUTE) {
    allow(request, Method.POST)
    const problem = await setPlanned(
      env,
      trackDate(now),
      email,
      now,
      await body(request),
    )
    if (problem) throw new Problem(400, problem)
    return reply({
      planned: await readPlanned(env, addDays(trackDate(now), 1)),
    })
  }
  return null
}

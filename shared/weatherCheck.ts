import { ADMIN_API } from './adminApp'
import type { DayChance } from './trackDrying'

/** The admin page's weather check (D32). */
export const WEATHER_CHECK_PATH = `${ADMIN_API}/weather`
export const ADMIN_ALERTS_PATH = `${ADMIN_API}/alerts`

/** What the admin page asks, when the weather and the track disagree. */
export const WeatherQuestion = { CLOSE: 'close', REOPEN: 'reopen' } as const
export type WeatherQuestion =
  (typeof WeatherQuestion)[keyof typeof WeatherQuestion]

/** The operator's answer, kept in the log. */
export const WeatherAnswer = {
  FINE: 'fine',
  CLOSED: 'closed',
  OPENED: 'opened',
} as const
export type WeatherAnswer = (typeof WeatherAnswer)[keyof typeof WeatherAnswer]

export const WeatherProblem = {
  ANSWER: 'Pick one of the answers offered.',
} as const

export interface WeatherCard {
  chances: DayChance[]
  question: WeatherQuestion | null
  answer: WeatherAnswer | null
}

import { TrackStatus } from '../../../shared/track'
import { CHANCE_WORDS } from '../../../shared/trackDrying'
import {
  WeatherAnswer,
  WeatherQuestion,
  type WeatherCard,
} from '../../../shared/weatherCheck'
import { api } from '../../api'
import type { AdminTools } from './tools'
import type { WeatherCheckState } from './useWeatherCheck'

const TodayWeatherWords = {
  LINE: (chance: string, why: string) => `Weather today: ${chance}. ${why}`,
  ASK: {
    [WeatherQuestion.CLOSE]:
      "The weather says today is likely wet, but the track isn't closed for wet.",
    [WeatherQuestion.REOPEN]:
      'The weather says today is likely dry, but the track is closed for wet.',
  },
  HOW: {
    [WeatherQuestion.CLOSE]: 'To close it, tap Closed: wet above.',
    [WeatherQuestion.REOPEN]: 'To reopen it, tap Open above.',
  },
  LEAVE: {
    [WeatherQuestion.CLOSE]: 'Leave it as it is today',
    [WeatherQuestion.REOPEN]: 'Keep it closed today',
  },
  LEFT: 'Left as it is today.',
} as const

/** Whether the question still stands with the status as it is now. */
const stillAsked = (question: WeatherQuestion, status: TrackStatus | null) =>
  question === WeatherQuestion.CLOSE
    ? status !== TrackStatus.CLOSED_WET
    : status === TrackStatus.CLOSED_WET

/**
 * Today's weather estimate under the status buttons (user, 2026-12-13: the
 * advice belongs by the control that sets the status). When it disagrees
 * with the status, it says so and points to the button above; leaving it
 * as it is only stops the asking for today.
 */
export function TodayWeather({
  tools,
  weather,
}: {
  tools: AdminTools
  weather: WeatherCheckState
}) {
  const { reply, today, busy, change } = tools
  const { check, setCheck } = weather
  const todays = check?.chances.find((c) => c.date === today)
  if (!check || !todays) return null
  const status = reply.status?.status ?? null
  const question =
    check.question && stillAsked(check.question, status) ? check.question : null

  const leave = () =>
    void change(async () => {
      await api.answerWeather(WeatherAnswer.FINE)
      setCheck(
        (c: WeatherCard | null) =>
          c && { ...c, question: null, answer: WeatherAnswer.FINE },
      )
      return { text: TodayWeatherWords.LEFT }
    })

  if (!question)
    return (
      <div className="now__weather">
        <p>{TodayWeatherWords.LINE(CHANCE_WORDS[todays.chance], todays.why)}</p>
        {check.answer === WeatherAnswer.FINE && <p>{TodayWeatherWords.LEFT}</p>}
      </div>
    )
  return (
    <div className="now__weather now__weather--ask">
      <p className="now__weather-ask">{TodayWeatherWords.ASK[question]}</p>
      <p>{todays.why}</p>
      <p>{TodayWeatherWords.HOW[question]}</p>
      <button
        type="button"
        className="now__weather-leave"
        disabled={busy}
        onClick={leave}
      >
        {TodayWeatherWords.LEAVE[question]}
      </button>
    </div>
  )
}

import { useEffect, useId, useState } from 'react'
import { addDays } from '../../../shared/trackTime'
import { CHANCE_WORDS } from '../../../shared/trackDrying'
import {
  AlertsMode,
  adminAlertsNow,
  turnOffAdminAlerts,
  turnOnAdminAlerts,
  type AlertsState,
} from '../../pushAlerts'
import { ForecastDays } from './ForecastDays'
import type { AdminTools } from './tools'
import type { WeatherCheckState } from './useWeatherCheck'

const WeatherWords = {
  HEADING: 'Track forecast',
  FAILED: "Couldn't load the track forecast.",
  NO_WEATHER: "The weather can't be had just now.",
  NOTE: 'From the rain and temperatures at the park, by your rules of thumb. An estimate: you know the track.',
  ALERTS_ON: 'Weather alerts are on for this phone.',
  ALERTS_OFF: 'Weather alerts are off for this phone.',
  ALERTS_HOW:
    "At 6 AM when today looks wet and the track isn't closed for it (or dry while it is), and at noon when tomorrow looks wet.",
  ALERTS_INSTALL:
    'On an iPhone, weather alerts work once this admin page is on your Home Screen: tap Share, then Add to Home Screen, and open it from there.',
  ALERTS_UNSUPPORTED: "This browser can't show alerts.",
  ALERTS_BLOCKED:
    'Alerts are blocked for this site. Allow notifications in your browser settings to get them.',
  ALERTS_FAILED: 'Something went wrong. Try again in a minute.',
} as const

/**
 * The Track forecast card (D32, D35): tomorrow's chance and why, the next 7
 * days the operator can set, and admin alerts for this phone. Today's
 * estimate sits under the status buttons instead (user, 2026-12-13), so
 * one place sets the status.
 */
export function WeatherCheck({
  tools,
  weather,
}: {
  tools: AdminTools
  weather: WeatherCheckState
}) {
  const { today } = tools
  const { check, failed } = weather
  const headingId = useId()
  const tomorrow = check?.chances.find((c) => c.date === addDays(today, 1))

  return (
    <section className="admin-card weather-check" aria-labelledby={headingId}>
      <h2 id={headingId} className="admin-card__title">
        {WeatherWords.HEADING}
      </h2>
      {failed ? (
        <p className="admin-card__note">{WeatherWords.FAILED}</p>
      ) : (
        check && (
          <>
            {check.chances.length === 0 && (
              <p className="admin-card__note">{WeatherWords.NO_WEATHER}</p>
            )}
            {tomorrow && (
              <div className="weather-check__day">
                <p className="weather-check__chance">
                  {`Tomorrow: ${CHANCE_WORDS[tomorrow.chance]}`}
                </p>
                <p className="admin-card__note">{tomorrow.why}</p>
              </div>
            )}
            <p className="admin-card__note">{WeatherWords.NOTE}</p>
          </>
        )
      )}
      {/* Set even when the weather can't be read: a work day is still a work day. */}
      <ForecastDays tools={tools} chances={check?.chances ?? null} />
      <WeatherAlerts />
    </section>
  )
}

/** Admin alerts for this phone. */
function WeatherAlerts() {
  const [state, setState] = useState<AlertsState | null>(null)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState(false)

  useEffect(() => {
    let current = true
    adminAlertsNow().then(
      (now) => current && setState(now),
      () => current && setState({ mode: AlertsMode.HIDDEN }),
    )
    return () => {
      current = false
    }
  }, [])

  const act = async (work: () => Promise<AlertsState>) => {
    setWorking(true)
    setProblem(false)
    try {
      setState(await work())
    } catch {
      setProblem(true)
    } finally {
      setWorking(false)
    }
  }

  if (state === null || state.mode === AlertsMode.HIDDEN) return null
  const isOn = state.mode === AlertsMode.ON
  return (
    <div className="weather-check__alerts">
      {state.mode === AlertsMode.INSTALL && (
        <p className="admin-card__note">{WeatherWords.ALERTS_INSTALL}</p>
      )}
      {state.mode === AlertsMode.UNSUPPORTED && (
        <p className="admin-card__note">{WeatherWords.ALERTS_UNSUPPORTED}</p>
      )}
      {state.mode === AlertsMode.BLOCKED && (
        <p className="admin-card__note">{WeatherWords.ALERTS_BLOCKED}</p>
      )}
      {(state.mode === AlertsMode.OFF || isOn) && (
        <>
          <p className="weather-check__chance">
            {isOn ? WeatherWords.ALERTS_ON : WeatherWords.ALERTS_OFF}
          </p>
          <p className="admin-card__note">{WeatherWords.ALERTS_HOW}</p>
          <button
            type="button"
            className="pill"
            disabled={working}
            onClick={() =>
              void act(isOn ? turnOffAdminAlerts : turnOnAdminAlerts)
            }
          >
            {isOn ? 'Turn off weather alerts' : 'Turn on weather alerts'}
          </button>
        </>
      )}
      {(state.note || problem) && (
        <p className="admin-card__note" role="status">
          {problem ? WeatherWords.ALERTS_FAILED : state.note}
        </p>
      )}
    </div>
  )
}

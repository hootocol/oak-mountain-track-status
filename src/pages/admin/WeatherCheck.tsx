import { useEffect, useId, useRef, useState } from 'react'
import { TrackStatus } from '../../../shared/track'
import { addDays } from '../../../shared/trackTime'
import { CHANCE_WORDS } from '../../../shared/trackDrying'
import {
  WeatherAnswer,
  WeatherQuestion,
  type WeatherCard,
} from '../../../shared/weatherCheck'
import { api } from '../../api'
import {
  AlertsMode,
  adminAlertsNow,
  turnOffAdminAlerts,
  turnOnAdminAlerts,
  type AlertsState,
} from '../../pushAlerts'
import { ForecastDays } from './ForecastDays'
import type { AdminTools } from './tools'

const WeatherWords = {
  HEADING: 'Track forecast',
  FAILED: "Couldn't load the track forecast.",
  NO_WEATHER: "The weather can't be had just now.",
  NOTE: 'From the rain and temperatures at the park, by your rules of thumb. An estimate: you know the track.',
  /**
   * About today and the status riders see, never the forecast (user,
   * 2026-12-13: it wasn't clear which a choice changed).
   */
  ASK: {
    [WeatherQuestion.CLOSE]:
      "Today looks wet, but the track isn't closed for wet.",
    [WeatherQuestion.REOPEN]:
      'Today looks dry, but the track is closed for wet.',
  },
  WHAT_EACH_DOES: {
    [WeatherQuestion.CLOSE]:
      "Close today changes the status riders see now, and alerts them. Leave the status changes nothing: you won't be asked again today.",
    [WeatherQuestion.REOPEN]:
      "Reopen today changes the status riders see now, and alerts them. Keep it closed changes nothing: you won't be asked again today.",
  },
  NOTED: {
    [WeatherAnswer.FINE]: 'Left the status as it is today.',
    [WeatherAnswer.CLOSED]: 'Closed for wet today: riders see it now.',
    [WeatherAnswer.OPENED]: 'Reopened today: riders see it now.',
  },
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

/** The two answers offered for each question, the change first. */
const CHOICES: Record<
  WeatherQuestion,
  { label: string; status: TrackStatus | null; answer: WeatherAnswer }[]
> = {
  [WeatherQuestion.CLOSE]: [
    {
      label: 'Close today: wet',
      status: TrackStatus.CLOSED_WET,
      answer: WeatherAnswer.CLOSED,
    },
    { label: 'Leave the status', status: null, answer: WeatherAnswer.FINE },
  ],
  [WeatherQuestion.REOPEN]: [
    {
      label: 'Reopen today',
      status: TrackStatus.OPEN,
      answer: WeatherAnswer.OPENED,
    },
    { label: 'Keep it closed', status: null, answer: WeatherAnswer.FINE },
  ],
}

/**
 * The weather check (D32): how likely the track is to be open today and
 * tomorrow, a question when the weather and the track's status disagree, and
 * admin alerts for this phone.
 */
export function WeatherCheck({
  tools,
  onStatusChanged,
}: {
  tools: AdminTools
  /** A status changed here: riders may want to hear about it. */
  onStatusChanged: () => void
}) {
  const { reply, today, busy, update, change } = tools
  const days = [
    { date: today, name: 'Today' },
    { date: addDays(today, 1), name: 'Tomorrow' },
  ]
  const headingId = useId()
  const [check, setCheck] = useState<WeatherCard | null>(null)
  const [failed, setFailed] = useState(false)
  // Asked again whenever the status changes: it may answer the question.
  const changedAt = reply.status?.changedAt
  // Only the latest asking counts, and none once the card is gone.
  const asks = useRef(0)
  const load = () => {
    const mine = ++asks.current
    api.weatherCheck().then(
      (loaded) => {
        if (mine !== asks.current) return
        setCheck(loaded)
        setFailed(false)
      },
      () => mine === asks.current && setFailed(true),
    )
  }

  useEffect(() => {
    load()
    // A count, not a node, so reading it as it is then is right.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
    return () => void asks.current++
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- on each status change
  }, [changedAt])

  const settle = (status: TrackStatus | null, answer: WeatherAnswer) =>
    change(async () => {
      // The status first: if it fails, nothing is noted and it's asked again.
      if (status) {
        const changed = await api.setStatus(status)
        update((r) => ({ ...r, status: changed }))
        // Changed, even if noting the answer fails next.
        onStatusChanged()
      }
      await api.answerWeather(answer)
      setCheck((c) => c && { ...c, question: null, answer })
      load()
      return { text: WeatherWords.NOTED[answer] }
    })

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
            {days.map(({ date, name }) => {
              const day = check.chances.find((c) => c.date === date)
              return (
                day && (
                  <div key={date} className="weather-check__day">
                    <p className="weather-check__chance">
                      {`${name}: ${CHANCE_WORDS[day.chance]}`}
                    </p>
                    <p className="admin-card__note">{day.why}</p>
                  </div>
                )
              )
            })}
            {check.question && (
              <div className="weather-check__ask">
                <p className="weather-check__question">
                  {WeatherWords.ASK[check.question]}
                </p>
                <div className="weather-check__choices">
                  {CHOICES[check.question].map((choice) => (
                    <button
                      key={choice.label}
                      type="button"
                      className={
                        choice.status ? 'button button--plate' : 'button'
                      }
                      disabled={busy}
                      onClick={() => void settle(choice.status, choice.answer)}
                    >
                      {choice.label}
                    </button>
                  ))}
                </div>
                <p className="admin-card__note">
                  {WeatherWords.WHAT_EACH_DOES[check.question]}
                </p>
              </div>
            )}
            {check.answer && (
              <p className="admin-card__note">
                {WeatherWords.NOTED[check.answer]}
              </p>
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

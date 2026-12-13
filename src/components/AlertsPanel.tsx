import { useEffect, useState } from 'react'
import { ALERT_TOPICS, type AlertTopic } from '../../shared/alerts'
import { ApiError } from '../api'
import {
  AlertsMode,
  alertsNow,
  changeAlerts,
  turnOffAlerts,
  turnOnAlerts,
  type AlertsState,
} from '../pushAlerts'

const EVERY_TOPIC = ALERT_TOPICS.map((t) => t.topic)

const Words = {
  OFF: 'Get an alert on this phone when something changes at the track.',
  ON: 'Alerts are on for this phone.',
  TURNED_OFF: 'Alerts are off for this phone.',
  SAVED: 'Saved.',
  INSTALL:
    'On an iPhone or iPad (iOS 16.4 or later), alerts work once the site is on your Home Screen: tap Share, then Add to Home Screen, and open the site from there.',
  UNSUPPORTED: "This browser can't show alerts.",
  BLOCKED:
    "Alerts are blocked for this site. To get them, allow notifications for this site in your browser's settings.",
  FAILED: 'Something went wrong. Try again in a minute.',
} as const

const sameTopics = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((t) => b.includes(t))

/** Alerts on this phone about what riders pick (D28). */
export function AlertsPanel() {
  const [state, setState] = useState<AlertsState | null>(null)
  const [picked, setPicked] = useState<AlertTopic[]>(EVERY_TOPIC)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    alertsNow()
      .catch((): AlertsState => ({ mode: AlertsMode.OFF }))
      .then((now) => {
        if (!live) return
        setState(now)
        if (now.topics) setPicked(now.topics)
      })
    return () => {
      live = false
    }
  }, [])

  if (state === null || state.mode === AlertsMode.HIDDEN) return null

  const act = async (work: () => Promise<AlertsState>) => {
    setBusy(true)
    try {
      const next = await work()
      setState(next)
      if (next.topics) setPicked(next.topics)
    } catch (error) {
      setState({
        ...state,
        note: error instanceof ApiError ? error.message : Words.FAILED,
      })
    } finally {
      setBusy(false)
    }
  }

  const isOn = state.mode === AlertsMode.ON
  const toggle = (topic: AlertTopic) =>
    setPicked((now) =>
      now.includes(topic)
        ? now.filter((t) => t !== topic)
        : EVERY_TOPIC.filter((t) => t === topic || now.includes(t)),
    )

  return (
    <section className="panel alerts" aria-labelledby="alerts-heading">
      <h2 id="alerts-heading">Get alerts</h2>
      {state.mode === AlertsMode.INSTALL && <p>{Words.INSTALL}</p>}
      {state.mode === AlertsMode.UNSUPPORTED && <p>{Words.UNSUPPORTED}</p>}
      {state.mode === AlertsMode.BLOCKED && <p>{Words.BLOCKED}</p>}
      {(state.mode === AlertsMode.OFF || isOn) && (
        <>
          <p>{isOn ? Words.ON : Words.OFF}</p>
          <fieldset className="alerts__topics" disabled={busy}>
            <legend>Alert me when</legend>
            {ALERT_TOPICS.map(({ topic, label }) => (
              <label key={topic} className="alerts__topic">
                <input
                  type="checkbox"
                  value={topic}
                  checked={picked.includes(topic)}
                  onChange={() => toggle(topic)}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="alerts__actions">
            {isOn ? (
              <>
                <button
                  type="button"
                  className="button"
                  disabled={
                    busy ||
                    picked.length === 0 ||
                    sameTopics(picked, state.topics ?? [])
                  }
                  onClick={() =>
                    act(async () => ({
                      mode: AlertsMode.ON,
                      topics: await changeAlerts(picked),
                      note: Words.SAVED,
                    }))
                  }
                >
                  Save changes
                </button>
                <button
                  type="button"
                  className="pill"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await turnOffAlerts()
                      return { mode: AlertsMode.OFF, note: Words.TURNED_OFF }
                    })
                  }
                >
                  Turn off alerts
                </button>
              </>
            ) : (
              <button
                type="button"
                className="button button--plate"
                disabled={busy || picked.length === 0}
                onClick={() => act(() => turnOnAlerts(picked))}
              >
                Turn on alerts
              </button>
            )}
          </div>
        </>
      )}
      {state.note && (
        <p className="alerts__note" role="status">
          {state.note}
        </p>
      )}
    </section>
  )
}

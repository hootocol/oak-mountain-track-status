import { useEffect, useRef, useState, type MouseEvent } from 'react'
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
import { BellIcon } from './icons'
import { Sheet, type RevealFrom } from './Sheet'

const EVERY_TOPIC = ALERT_TOPICS.map((t) => t.topic)

const Words = {
  BELL: 'Alerts',
  BELL_ON: 'Alerts, on',
  HEADING: 'Get alerts',
  OFF: 'Alerts are off for this phone.',
  ON: 'Alerts are on for this phone.',
  HOW_ON: 'Pick what you want alerts about, then tap Turn on alerts.',
  HOW_CHANGE: 'To change what you get, tick or untick, then tap Save changes.',
  PICK_ONE: 'Pick at least one.',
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

/**
 * The bell in the site header (D28): filled when alerts are on for this
 * phone, and opening the alert controls in a pane that grows out of it.
 */
export function AlertsBell() {
  const [state, setState] = useState<AlertsState | null>(null)
  const [revealFrom, setRevealFrom] = useState<RevealFrom | null>(null)
  // Here, not in the pane, so closing it mid-way doesn't allow a second go.
  const [busy, setBusy] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let live = true
    const look = () =>
      alertsNow()
        .catch((): AlertsState => ({ mode: AlertsMode.OFF }))
        .then((now) => {
          if (live) setState(now)
        })
    // Again on coming back into view: after a blip, or a change in Settings.
    const onShow = () => {
      if (document.visibilityState === 'visible') look()
    }
    look()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [])

  // Holds the bell's place while it looks, so the menu doesn't jump.
  if (state === null) return <span className="bell bell--waiting" />
  if (state.mode === AlertsMode.HIDDEN) return null

  const isOn = state.mode === AlertsMode.ON
  const open = (event: MouseEvent<HTMLButtonElement>) => {
    const bell = event.currentTarget.getBoundingClientRect()
    setRevealFrom({
      x: bell.left + bell.width / 2,
      y: bell.top + bell.height / 2,
    })
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        className={isOn ? 'bell bell--on' : 'bell'}
        aria-label={isOn ? Words.BELL_ON : Words.BELL}
        aria-haspopup="dialog"
        aria-expanded={revealFrom !== null}
        onClick={open}
      >
        <BellIcon />
      </button>
      {revealFrom && (
        <Sheet
          heading={Words.HEADING}
          revealFrom={revealFrom}
          returnFocus={button}
          onClose={() => {
            setRevealFrom(null)
            // What was said is for this time only.
            setState({ ...state, note: undefined })
          }}
        >
          <AlertsControls
            state={state}
            onState={setState}
            busy={busy}
            onBusy={setBusy}
          />
        </Sheet>
      )}
    </>
  )
}

/** What to be alerted about, and turning alerts on, changing or off. */
function AlertsControls({
  state,
  onState: setState,
  busy,
  onBusy: setBusy,
}: {
  state: AlertsState
  onState: (state: AlertsState) => void
  busy: boolean
  onBusy: (busy: boolean) => void
}) {
  const [picked, setPicked] = useState<AlertTopic[]>(
    state.topics ?? EVERY_TOPIC,
  )
  // Follows the topics if they change from outside, such as on coming back.
  const [known, setKnown] = useState(state.topics)
  if (!sameTopics(known ?? [], state.topics ?? [])) {
    setKnown(state.topics)
    setPicked(state.topics ?? EVERY_TOPIC)
  }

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
  // Save shows only when there's something to save.
  const canSave =
    isOn && picked.length > 0 && !sameTopics(picked, state.topics ?? [])
  const toggle = (topic: AlertTopic) => {
    setState({ ...state, note: undefined })
    setPicked((now) =>
      now.includes(topic)
        ? now.filter((t) => t !== topic)
        : EVERY_TOPIC.filter((t) => t === topic || now.includes(t)),
    )
  }

  return (
    <div>
      {state.mode === AlertsMode.INSTALL && <p>{Words.INSTALL}</p>}
      {state.mode === AlertsMode.UNSUPPORTED && <p>{Words.UNSUPPORTED}</p>}
      {state.mode === AlertsMode.BLOCKED && <p>{Words.BLOCKED}</p>}
      {(state.mode === AlertsMode.OFF || isOn) && (
        <>
          <p className="alerts__state">{isOn ? Words.ON : Words.OFF}</p>
          <p>{isOn ? Words.HOW_CHANGE : Words.HOW_ON}</p>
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
          {picked.length === 0 && (
            <p className="alerts__hint">{Words.PICK_ONE}</p>
          )}
          <div className="alerts__actions">
            {isOn ? (
              <>
                {canSave && (
                  <button
                    type="button"
                    className="button button--plate"
                    disabled={busy}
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
                )}
                <button
                  type="button"
                  className="pill"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await turnOffAlerts()
                      return { mode: AlertsMode.OFF }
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
    </div>
  )
}

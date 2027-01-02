import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { ApiError } from '../api'
import { AlertsMode, type AlertsState } from '../pushAlerts'
import { RIDER_ALERTS, type AlertsSource } from './alertsSources'
import { ALERTS_FIRST_MS, ALERTS_SHOW_MS, useFloor, useTurns } from './bubbles'
import { AlertsWords } from './alertsWords'
import { GetTheApp } from './GetTheApp'
import { BellIcon } from './icons'
import { Sheet, type RevealFrom } from './Sheet'

const sameTopics = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((t) => b.includes(t))

/** Who the bell's bubble invites: riders who could turn alerts on (D28). */
const INVITED: readonly AlertsMode[] = [AlertsMode.OFF, AlertsMode.INSTALL]

/**
 * The bell in the site header (D28), and the admin page's (user,
 * 2026-12-15): filled when alerts are on for this phone, and opening the
 * alert controls in a pane that grows out of it. On the riders' bell, now
 * and then a bubble invites riders who could get alerts to.
 */
export function AlertsBell({
  source = RIDER_ALERTS,
  quiet = false,
}: {
  source?: AlertsSource
  /** No bubble, where the page asks for the app itself. */
  quiet?: boolean
}) {
  const [state, setState] = useState<AlertsState<string> | null>(null)
  const [revealFrom, setRevealFrom] = useState<RevealFrom | null>(null)
  // Here, not in the pane, so closing it mid-way doesn't allow a second go.
  const [busy, setBusy] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const isOpen = revealFrom !== null
  useFloor(isOpen)
  const invite =
    useTurns({
      firstMs: ALERTS_FIRST_MS,
      showMs: ALERTS_SHOW_MS,
      paused:
        quiet ||
        !source.invites ||
        state === null ||
        !INVITED.includes(state.mode),
    }) > 0

  useEffect(() => {
    let live = true
    const look = () =>
      source
        .now()
        .catch((): AlertsState<string> => ({ mode: AlertsMode.OFF }))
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
  }, [source])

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
        className={
          isOn
            ? 'bell bell--on'
            : // Pulsing, for a rider who could turn alerts on (user, 2026-12-13).
              source.invites && INVITED.includes(state.mode)
              ? 'bell bell--calling'
              : 'bell'
        }
        aria-label={isOn ? AlertsWords.BELL_ON : AlertsWords.BELL}
        aria-haspopup="dialog"
        aria-expanded={revealFrom !== null}
        onClick={open}
      >
        <BellIcon />
        {invite && (
          // Part of the bell, so a tap on it opens alerts; screen readers
          // have the bell's own name.
          <span className="alerts-hi" aria-hidden="true">
            {AlertsWords.HI}
          </span>
        )}
      </button>
      {revealFrom && (
        <Sheet
          heading={source.heading}
          revealFrom={revealFrom}
          returnFocus={button}
          onClose={() => {
            setRevealFrom(null)
            // What was said is for this time only.
            setState({ ...state, note: undefined })
          }}
        >
          <AlertsControls
            source={source}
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
  source,
  state,
  onState: setState,
  busy,
  onBusy: setBusy,
}: {
  source: AlertsSource
  state: AlertsState<string>
  onState: (state: AlertsState<string>) => void
  busy: boolean
  onBusy: (busy: boolean) => void
}) {
  const everyTopic = source.topics.map((t) => t.topic)
  // Ticked to start: every topic but those a rider opts into.
  const startTopics = source.topics.filter((t) => !t.optIn).map((t) => t.topic)
  const [picked, setPicked] = useState<string[]>(state.topics ?? startTopics)
  // Follows the topics if they change from outside, such as on coming back.
  const [known, setKnown] = useState(state.topics)
  if (!sameTopics(known ?? [], state.topics ?? [])) {
    setKnown(state.topics)
    setPicked(state.topics ?? startTopics)
  }

  const act = async (work: () => Promise<AlertsState<string>>) => {
    setBusy(true)
    try {
      const next = await work()
      setState(next)
      if (next.topics) setPicked(next.topics)
    } catch (error) {
      setState({
        ...state,
        note: error instanceof ApiError ? error.message : AlertsWords.FAILED,
      })
    } finally {
      setBusy(false)
    }
  }

  const isOn = state.mode === AlertsMode.ON
  // Save shows only when there's something to save.
  const canSave =
    isOn && picked.length > 0 && !sameTopics(picked, state.topics ?? [])
  const toggle = (topic: string) => {
    setState({ ...state, note: undefined })
    setPicked((now) =>
      now.includes(topic)
        ? now.filter((t) => t !== topic)
        : everyTopic.filter((t) => t === topic || now.includes(t)),
    )
  }

  return (
    <div>
      {state.mode === AlertsMode.INSTALL && (
        <GetTheApp
          app={source.app}
          lead={AlertsWords.GET_APP}
          fallbackLead={AlertsWords.INSTALL}
        />
      )}
      {state.mode === AlertsMode.UNSUPPORTED && (
        <p>{AlertsWords.UNSUPPORTED}</p>
      )}
      {state.mode === AlertsMode.BLOCKED && <p>{AlertsWords.BLOCKED}</p>}
      {(state.mode === AlertsMode.OFF || isOn) && (
        <>
          <p className="alerts__state">
            {isOn ? AlertsWords.ON : AlertsWords.OFF}
          </p>
          <p>{isOn ? AlertsWords.HOW_CHANGE : AlertsWords.HOW_ON}</p>
          <fieldset className="alerts__topics" disabled={busy}>
            <legend>Alert me when</legend>
            {source.topics.map(({ topic, label }) => (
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
            <p className="alerts__hint">{AlertsWords.PICK_ONE}</p>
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
                        topics: await source.change(picked),
                        note: AlertsWords.SAVED,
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
                      await source.turnOff()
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
                onClick={() => act(() => source.turnOn(picked))}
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

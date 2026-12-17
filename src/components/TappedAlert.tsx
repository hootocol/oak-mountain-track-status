import { useEffect, useState } from 'react'
import { WHATS_NEW_PARAM } from '../../shared/releases'
import { alertIdIn, tappedAlertWords, type AlertWords } from '../tappedAlert'
import { BellIcon, CloseIcon } from './icons'
import { TappedAlertWords } from './tappedAlertWords'

/**
 * The alert a rider tapped, whole, at the top of the page it opened: a
 * phone cuts a long alert short, and the rest was lost (user, 2026-12-17).
 */
export function TappedAlert() {
  const [words, setWords] = useState<AlertWords | null>(null)
  // Read once, as the page opens: the address loses it straight after. A
  // release alert opens the release notes, which show all of it.
  const [opened] = useState(() =>
    new URLSearchParams(location.search).has(WHATS_NEW_PARAM)
      ? null
      : alertIdIn(location.hash),
  )

  useEffect(() => {
    let gone = false
    const show = (id: string) =>
      void tappedAlertWords(id).then((found) => {
        if (!gone && found) setWords(found)
      })
    // Opened by the tap: the name comes in the address, then leaves it, so
    // a link shared from here doesn't carry it.
    if (alertIdIn(location.hash))
      history.replaceState(
        history.state,
        '',
        location.pathname + location.search,
      )
    if (opened) show(opened)
    // Already open when the alert was tapped.
    const heard = (event: MessageEvent) => {
      const { type, id } = (event.data ?? {}) as Record<string, unknown>
      if (type === 'alert' && typeof id === 'string') show(id)
    }
    navigator.serviceWorker?.addEventListener?.('message', heard)
    return () => {
      gone = true
      navigator.serviceWorker?.removeEventListener?.('message', heard)
    }
  }, [opened])

  if (!words) return null
  return (
    <div className="tapped-alert-spot">
      <section className="tapped-alert" aria-label={TappedAlertWords.LABEL}>
        <span className="tapped-alert__icon" aria-hidden="true">
          <BellIcon />
        </span>
        <div className="tapped-alert__words">
          {words.title && <p className="tapped-alert__title">{words.title}</p>}
          {words.body && <p className="tapped-alert__body">{words.body}</p>}
        </div>
        <button
          type="button"
          className="tapped-alert__dismiss"
          aria-label={TappedAlertWords.DISMISS}
          onClick={() => setWords(null)}
        >
          <CloseIcon />
        </button>
      </section>
    </div>
  )
}

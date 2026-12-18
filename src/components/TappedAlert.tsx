import { useEffect, useState, type MouseEvent } from 'react'
import { WHATS_NEW_PARAM, WHATS_NEW_URL } from '../../shared/releases'
import { alertIdIn, tappedAlertWords, type AlertWords } from '../tappedAlert'
import { Sheet } from './Sheet'
import { TappedAlertWords } from './tappedAlertWords'
import { openWhatsNew } from './whatsNewWords'

/**
 * The alert a rider tapped, whole, in a popup over the page it opened: a
 * phone cuts a long alert short, and the rest was lost (user, 2026-12-17).
 * The popup is only as tall as its words, scrolling past most of the
 * screen, and closes with the X every popup has (user, 2026-12-18). A
 * release alert is a Feature alert, with a link to the release notes.
 */
export function TappedAlert() {
  // The words, and whether they're a release alert's: each alert says.
  const [words, setWords] = useState<
    (AlertWords & { release: boolean }) | null
  >(null)
  // Read once, as the page opens: the address loses both straight after.
  const [opened] = useState(() => alertIdIn(location.hash))
  const [isRelease] = useState(() =>
    new URLSearchParams(location.search).has(WHATS_NEW_PARAM),
  )

  useEffect(() => {
    let gone = false
    const show = (id: string, release: boolean) =>
      void tappedAlertWords(id).then((found) => {
        if (gone) return
        if (found) setWords({ ...found, release })
        // Its words lost: the release notes say it all instead.
        else if (release) openWhatsNew()
      })
    // Opened by the tap: the name comes in the address, then leaves it, so
    // a link shared from here doesn't carry it.
    if (alertIdIn(location.hash))
      history.replaceState(
        history.state,
        '',
        location.pathname + location.search,
      )
    if (opened) show(opened, isRelease)
    // Already open when the alert was tapped. A release alert always opens
    // a page of its own (its address is never one already open).
    const heard = (event: MessageEvent) => {
      const { type, id } = (event.data ?? {}) as Record<string, unknown>
      if (type === 'alert' && typeof id === 'string') show(id, false)
    }
    navigator.serviceWorker?.addEventListener?.('message', heard)
    return () => {
      gone = true
      navigator.serviceWorker?.removeEventListener?.('message', heard)
    }
  }, [opened, isRelease])

  function seeWhatsNew(event: MouseEvent<HTMLAnchorElement>) {
    // On a page with the release notes, they open over it; elsewhere (the
    // admin's page), the link goes to them.
    if (!openWhatsNew()) return
    event.preventDefault()
    setWords(null)
  }

  if (!words) return null
  return (
    <Sheet
      heading={
        words.release ? TappedAlertWords.FEATURE : TappedAlertWords.ALERT
      }
      onClose={() => setWords(null)}
    >
      <div className="tapped-alert">
        {words.title && <p className="tapped-alert__title">{words.title}</p>}
        {words.body && <p className="tapped-alert__body">{words.body}</p>}
        {words.release && (
          <a
            className="tapped-alert__link"
            href={WHATS_NEW_URL}
            onClick={seeWhatsNew}
          >
            {TappedAlertWords.WHATS_NEW}
          </a>
        )}
      </div>
    </Sheet>
  )
}

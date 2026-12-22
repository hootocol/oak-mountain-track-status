import { useEffect, useState, type MouseEvent } from 'react'
import { FENCE_CLIP_PARAM } from '../../shared/alerts'
import { isClipId } from '../../shared/fence'
import { FENCE_CLIP_SHOWN_EVENT, seeFenceClip } from '../fenceClipSeen'
import { WHATS_NEW_PARAM, WHATS_NEW_URL } from '../../shared/releases'
import { alertIdIn, tappedAlertWords, type AlertWords } from '../tappedAlert'
import { FenceClipVideo } from './FenceClipVideo'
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
/** A fence alert's clip number in the address (D47), when it's one. */
function fenceClipIn(search: string): string | null {
  const asked = new URLSearchParams(search).get(FENCE_CLIP_PARAM)
  return asked && isClipId(asked) ? asked : null
}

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
  // A fence alert's camera clip (D47), shown with its words, or alone when
  // they were lost.
  const [clip, setClip] = useState(() => {
    const asked = fenceClipIn(location.search)
    // Seen here, so the photos pane doesn't open it again by itself.
    if (asked !== null) seeFenceClip(asked)
    return asked
  })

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
    const search = new URLSearchParams(location.search)
    const hasClip = search.has(FENCE_CLIP_PARAM)
    search.delete(FENCE_CLIP_PARAM)
    if (alertIdIn(location.hash) || hasClip)
      history.replaceState(
        history.state,
        '',
        location.pathname + (search.toString() ? `?${search}` : ''),
      )
    if (opened) show(opened, isRelease)
    // Already open when the alert was tapped: the service worker says
    // which, and the address it would have opened, with a fence alert's
    // clip or a release alert's mark (user, 2026-12-22).
    const heard = (event: MessageEvent) => {
      const { type, id, url } = (event.data ?? {}) as Record<string, unknown>
      if (type !== 'alert') return
      const tapped = new URL(
        typeof url === 'string' ? url : '/',
        location.origin,
      ).search
      // The tapped alert replaces whatever one was up, clip and words.
      const clipped = fenceClipIn(tapped)
      setClip(clipped)
      if (clipped !== null) {
        seeFenceClip(clipped)
        window.dispatchEvent(
          new CustomEvent(FENCE_CLIP_SHOWN_EVENT, { detail: clipped }),
        )
      }
      const release = new URLSearchParams(tapped).has(WHATS_NEW_PARAM)
      if (typeof id === 'string') show(id, release)
      else {
        setWords(null)
        if (release) openWhatsNew()
      }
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

  if (!words && clip === null) return null
  return (
    <Sheet
      heading={
        words?.release ? TappedAlertWords.FEATURE : TappedAlertWords.ALERT
      }
      onClose={() => {
        setWords(null)
        setClip(null)
      }}
    >
      <div className="tapped-alert">
        {words?.title && <p className="tapped-alert__title">{words.title}</p>}
        {words?.body && <p className="tapped-alert__body">{words.body}</p>}
        {clip !== null && (
          <FenceClipVideo id={clip} className="tapped-alert__clip" />
        )}
        {words?.release && (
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

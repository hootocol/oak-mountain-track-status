import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MOTO_MET_EVENT, hasMetMoto } from '../ask'
import {
  RELEASES,
  WHATS_NEW_PARAM,
  isNewerVersion,
  type Release,
} from '../../shared/releases'
import { formatTrackDate } from '../../shared/trackTime'
import { SparkleIcon } from './icons'
import { Sheet } from './Sheet'
import {
  OPEN_WHATS_NEW_EVENT,
  RELEASE_SEEN_KEY,
  WhatsNewWords,
} from './whatsNewWords'
import { alertIdIn } from '../tappedAlert'

const NEWEST = RELEASES[0]
const KINDS = Object.keys(
  WhatsNewWords.KINDS,
) as (keyof typeof WhatsNewWords.KINDS)[]

/**
 * Whether this phone hasn't seen the newest release. A phone that can't
 * remember seeing it never shows it, or it would show on every visit.
 */
function isUnseen(): boolean {
  try {
    const seen = localStorage.getItem(RELEASE_SEEN_KEY)
    if (seen !== null && !isNewerVersion(NEWEST.version, seen)) return false
    localStorage.setItem(RELEASE_SEEN_KEY, seen ?? '')
    if (seen === null) localStorage.removeItem(RELEASE_SEEN_KEY)
    return true
  } catch {
    return false
  }
}

function markSeen() {
  try {
    localStorage.setItem(RELEASE_SEEN_KEY, NEWEST.version)
  } catch {
    // No storage (a private window): nothing to remember it in.
  }
}

/** Whether a release alert opened the site, to show its notes. */
const openedByAlert = () =>
  new URLSearchParams(location.search).has(WHATS_NEW_PARAM)

/**
 * The notes open at once only when the tapped alert's words didn't come
 * with it: when they did, the alert shows first, with a link here (user,
 * 2026-12-18).
 */
const openAtOnce = () => openedByAlert() && !alertIdIn(location.hash)

function ReleaseNotes({ release }: { release: Release }) {
  return (
    <article className="release">
      <p className="release__version">
        {WhatsNewWords.VERSION(release.version)}
      </p>
      <h3 className="release__title">{release.title}</h3>
      <p className="release__date">
        {WhatsNewWords.RELEASED(
          `${formatTrackDate(release.date)}, ${release.date.slice(0, 4)}`,
        )}
      </p>
      {KINDS.map((kind) => {
        const lines = release[kind]
        return lines ? (
          <section key={kind} className="release__kind">
            <h4>{WhatsNewWords.KINDS[kind]}</h4>
            <ul>
              {lines.map(({ what, how }) => (
                <li key={what}>
                  {what}
                  {how && (
                    <span className="release__how">
                      <strong>{WhatsNewWords.TRY}</strong> {how}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ) : null
      })}
    </article>
  )
}

/**
 * Riders' "What's new" (user, 2026-12-13): a light notice at the top of the
 * page once per release, a link in the footer, and the release notes,
 * newest first, in a pane over the page.
 */
export interface WhatsNewParts {
  notice: ReactNode
  link: ReactNode
  sheet: ReactNode
}

/** Hands the page its parts, for it to place: `{(parts) => …}`. */
export function WhatsNew({
  children,
}: {
  children: (parts: WhatsNewParts) => ReactNode
}) {
  const [unseen, setUnseen] = useState(isUnseen)
  // Not while Moto's hello is up: it would sit over the notice.
  const [metMoto, setMetMoto] = useState(hasMetMoto)
  // Open at once when a release alert opened the site (user, 2026-12-17).
  const [isOpen, setOpen] = useState(openAtOnce)
  // Where focus goes back to when the notice that opened the notes is gone.
  const spot = useRef<HTMLDivElement>(null)

  // Seen, and out of the address, so a reload or a shared link doesn't open
  // the notes again.
  useEffect(() => {
    if (!openedByAlert()) return
    markSeen()
    const search = new URLSearchParams(location.search)
    search.delete(WHATS_NEW_PARAM)
    const rest = search.toString()
    history.replaceState(
      history.state,
      '',
      `${location.pathname}${rest && `?${rest}`}${location.hash}`,
    )
  }, [])

  // Asked from a tapped release alert's link (user, 2026-12-18).
  useEffect(() => {
    const asked = (event: Event) => {
      event.preventDefault()
      markSeen()
      setOpen(true)
    }
    window.addEventListener(OPEN_WHATS_NEW_EVENT, asked)
    return () => window.removeEventListener(OPEN_WHATS_NEW_EVENT, asked)
  }, [])

  useEffect(() => {
    const met = () => setMetMoto(true)
    window.addEventListener(MOTO_MET_EVENT, met)
    return () => window.removeEventListener(MOTO_MET_EVENT, met)
  }, [])
  const seen = () => {
    markSeen()
    setUnseen(false)
  }
  // Seen at once, but the notice stays put until the notes close: taking it
  // away as they opened shifted the page under them, and an iPhone then
  // scrolled the page instead of the notes (user, 2026-12-15).
  const open = () => {
    markSeen()
    setOpen(true)
  }
  const close = () => {
    setOpen(false)
    setUnseen(false)
  }

  return children({
    notice: (
      <div ref={spot} tabIndex={-1} className="whats-new-spot">
        {unseen && metMoto && (
          <section
            className="whats-new"
            aria-label={WhatsNewWords.NOTICE_LABEL}
          >
            {/* One tap target: the sparkle, which pulses to draw the eye
                without a banner (user, 2026-12-13), and two short lines. */}
            <button type="button" className="whats-new__open" onClick={open}>
              <span className="whats-new__icon" aria-hidden="true">
                <SparkleIcon />
              </span>
              <span className="whats-new__words">
                <span className="whats-new__notice">
                  {WhatsNewWords.NOTICE}
                </span>{' '}
                <span className="whats-new__see">{WhatsNewWords.SEE}</span>
              </span>
            </button>
            <button
              type="button"
              className="whats-new__dismiss"
              aria-label={WhatsNewWords.DISMISS}
              onClick={seen}
            >
              ×
            </button>
          </section>
        )}
      </div>
    ),
    link: (
      <button type="button" className="site-footer__whats-new" onClick={open}>
        {WhatsNewWords.FOOTER}
      </button>
    ),
    sheet: isOpen && (
      <Sheet heading={WhatsNewWords.HEADING} returnFocus={spot} onClose={close}>
        <div className="releases">
          {RELEASES.map((release) => (
            <ReleaseNotes key={release.version} release={release} />
          ))}
        </div>
      </Sheet>
    ),
  })
}

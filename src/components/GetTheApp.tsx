import { useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SafariBar, safariBar } from '../homeScreen'
import { SITE_NAV_CLASS } from '../navigation'
import { useOnScreen } from '../useOnScreen'
import { AlertsWords } from './alertsWords'
import { AddSquareIcon, MoreIcon, SafariMenuIcon, ShareIcon } from './icons'

interface Tap {
  icon: ReactNode
  label?: string
}

/** The taps, picture by picture, by where Safari keeps Share. */
const TAPS: Record<SafariBar, Tap[]> = {
  // Menu, Share, More, then Add (user, 2027-01-01: "hamburger share more
  // add to Home Screen").
  [SafariBar.MENU]: [
    { icon: <SafariMenuIcon /> },
    { icon: <ShareIcon />, label: AlertsWords.SHARE },
    { icon: <MoreIcon />, label: AlertsWords.MORE },
    { icon: <AddSquareIcon />, label: AlertsWords.ADD },
  ],
  [SafariBar.SHARE]: [
    { icon: <ShareIcon />, label: AlertsWords.SHARE },
    { icon: <AddSquareIcon />, label: AlertsWords.ADD },
  ],
}

/** One bounce of the arrow, and one beat of its box. */
const BEAT_MS = 1200

/**
 * The beat, set on the arrow and on the box alike, in step with the page's
 * clock: every box and arrow is then in time with every other, so with the
 * bell's pane over the volunteer page's card, both boxes beat with whichever
 * of the two arrows shows (review, 2027-01-01).
 */
const beatAt = (now: number) =>
  ({
    '--get-app-beat': `${BEAT_MS}ms`,
    '--get-app-phase': `-${Math.round(now % BEAT_MS)}ms`,
  }) as CSSProperties

/**
 * How much of the screen's bottom the site's tab bar covers: on a phone it's
 * fixed there; wider (a phone turned sideways) it's in the header, covering
 * none of it (review, 2027-01-01).
 */
const tabBarCovers = () => {
  const bar = document.querySelector(`.${SITE_NAV_CLASS}`)
  if (!bar || getComputedStyle(bar).position !== 'fixed') return 0
  // Hidden (the keyboard up), it has no size and covers nothing.
  const { top, height } = bar.getBoundingClientRect()
  if (height === 0) return 0
  return Math.max(0, window.innerHeight - top)
}

/**
 * How to put the site on an iPhone's Home Screen (D28; user, 2027-01-01): a
 * line, one row of pictures with the first tap marked, and an arrow bouncing
 * at Safari's own button for it, while the steps are on screen (user,
 * 2027-01-01: "Arrow only with steps"): the arrow is fixed at the button,
 * and the steps scroll with the page; their box beats in time with it, so
 * the two read as one (user, 2027-01-01: "A"). Where Share could be
 * anywhere (an iPad, another browser), the written steps instead.
 */
export function GetTheApp({
  app,
  lead,
  fallbackLead = lead,
  there,
  fallbackThere = there,
  haveIt,
}: {
  /** The app's name on the Home Screen. */
  app: string
  lead: string
  /** Above the written steps, where they're given instead. */
  fallbackLead?: string
  /** The last words: what to do in the app. */
  there?: string
  /** The written steps' last words, where they differ. */
  fallbackThere?: string
  /** For one who already has the app, where "Just open it" isn't all. */
  haveIt?: string
}) {
  const bar = safariBar()
  // The row of taps, all of it above the tab bar (review, 2027-01-01).
  const [row, setRow] = useState<HTMLElement | null>(null)
  const onScreenSince = useOnScreen(row, tabBarCovers)
  const onScreen = onScreenSince !== null
  const beat = onScreen ? beatAt(onScreenSince) : undefined
  if (bar === null) {
    return (
      <>
        <p>{fallbackLead}</p>
        <ol className="alerts__steps">
          {AlertsWords.installSteps(app, fallbackThere).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {haveIt && <p>{haveIt}</p>}
      </>
    )
  }
  return (
    // The box beats with the arrow (user, 2027-01-01: "A").
    <div
      className={onScreen ? 'get-app get-app--beat' : 'get-app'}
      style={beat}
    >
      <p>{lead}</p>
      <p className="get-app__row" ref={setRow}>
        <span className="sr-only">{AlertsWords.rowSays[bar]}</span>
        {/* Each › stays with the tap after it, so a line never ends on one. */}
        {TAPS[bar].map((tap, i) => (
          <span key={i} className="get-app__step" aria-hidden="true">
            {i > 0 && <span className="get-app__then">›</span>}
            <span
              className={
                i === 0 ? 'get-app__tap get-app__tap--first' : 'get-app__tap'
              }
            >
              {tap.icon}
              {tap.label}
            </span>
          </span>
        ))}
      </p>
      <p>{AlertsWords.thenOpen(app, there)}</p>
      <p className="get-app__have">{haveIt ?? AlertsWords.HAVE_IT}</p>
      {/* Outside any pane, whose reveal would carry it along. */}
      {onScreen &&
        createPortal(
          <div
            className={`get-app__arrow get-app__arrow--${bar}`}
            style={beat}
            aria-hidden="true"
          >
            <svg viewBox="0 0 40 54">
              <path d="M13 1h14v31h11L20 53 2 32h11z" />
            </svg>
          </div>,
          document.body,
        )}
    </div>
  )
}

import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { SafariBar, safariBar } from '../homeScreen'
import { AlertsWords } from './alertsWords'
import { AddSquareIcon, MoreIcon, SafariMenuIcon, ShareIcon } from './icons'

interface Tap {
  icon: ReactNode
  label?: string
}

/** The taps, picture by picture, by where Safari keeps Share. */
const TAPS: Record<SafariBar, Tap[]> = {
  [SafariBar.MENU]: [
    { icon: <SafariMenuIcon /> },
    { icon: <MoreIcon />, label: AlertsWords.MORE },
    { icon: <AddSquareIcon />, label: AlertsWords.ADD },
  ],
  [SafariBar.SHARE]: [
    { icon: <ShareIcon />, label: AlertsWords.SHARE },
    { icon: <AddSquareIcon />, label: AlertsWords.ADD },
  ],
}

/**
 * How to put the site on an iPhone's Home Screen (D28; user, 2027-01-01): a
 * line, one row of pictures with the first tap marked, and an arrow bouncing
 * at Safari's own button for it, while this shows. Where Share could be
 * anywhere (an iPad, another browser), the written steps instead.
 */
export function GetTheApp({
  app,
  lead,
  fallbackLead = lead,
  there,
}: {
  /** The app's name on the Home Screen. */
  app: string
  lead: string
  /** Above the written steps, where they're given instead. */
  fallbackLead?: string
  /** The written steps' last words: what to do in the app. */
  there?: string
}) {
  const bar = safariBar()
  if (bar === null) {
    return (
      <>
        <p>{fallbackLead}</p>
        <ol className="alerts__steps">
          {AlertsWords.installSteps(app, there).map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </>
    )
  }
  return (
    <div className="get-app">
      <p>{lead}</p>
      <p className="get-app__row">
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
      <p className="get-app__have">{AlertsWords.HAVE_IT}</p>
      {/* Outside any pane, whose reveal would carry it along. */}
      {createPortal(
        <div
          className={`get-app__arrow get-app__arrow--${bar}`}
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

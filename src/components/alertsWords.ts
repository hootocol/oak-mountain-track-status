import type { SafariBar } from '../homeScreen'

/** What the alerts bell and its pane say (D28). */
export const AlertsWords = {
  BELL: 'Alerts',
  BELL_ON: 'Alerts, on',
  HI: "Don't miss updates. Get alerts!",
  HEADING: 'Get alerts',
  /** The admin page's bell (user, 2026-12-15). */
  ADMIN_HEADING: 'Admin alerts',
  OFF: 'Alerts are off for this phone.',
  ON: 'Alerts are on for this phone.',
  HOW_ON: 'Pick what you want alerts about, then tap Turn on alerts.',
  HOW_CHANGE: 'To change what you get, tick or untick, then tap Save changes.',
  PICK_ONE: 'Pick at least one.',
  SAVED: 'Saved.',
  INSTALL:
    'On an iPhone or iPad, alerts only work from the Home Screen (iOS 16.4 or later). Add this site to your Home Screen first:',
  /**
   * The steps, naming the app as it shows on the Home Screen; the last
   * says what to do there, the bell by default.
   */
  installSteps: (app: string, there?: string) => [
    "Tap the Share button, the square with an arrow pointing up. If you don't see it, tap ⋯ first.",
    "Tap Add to Home Screen (scroll down if it isn't there), then tap Add.",
    AlertsWords.thenOpen(app, there),
  ],
  /** The last step: what to do once the app is on the Home Screen. */
  thenOpen: (app: string, there = 'tap the bell to turn on alerts') =>
    `Then open ${app} from your Home Screen and ${there}.`,
  /**
   * On an iPhone in Safari: one row of pictures, no paragraphs (user,
   * 2027-01-01: "too long and confusing for someone who doesn't want to be
   * hassled"), with an arrow at the button to tap first.
   */
  GET_APP: 'Get the app first:',
  SHARE: 'Share',
  MORE: 'More',
  ADD: 'Add to Home Screen',
  /** What the row shows, for screen readers, by where Safari keeps Share. */
  rowSays: {
    menu: 'Tap the menu button at the left of the address, then Share, then More, then Add to Home Screen.',
    share: 'Tap Share at the bottom, then Add to Home Screen.',
  } satisfies Record<SafariBar, string>,
  /** A page can't tell the app is already on the Home Screen. */
  HAVE_IT: 'Already have it? Just open it.',
  UNSUPPORTED: "This browser can't show alerts.",
  BLOCKED:
    "Alerts are blocked for this site. To get them, allow notifications for this site in your browser's settings.",
  FAILED: 'Something went wrong. Try again in a minute.',
} as const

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
  installSteps: (app: string, there = 'tap the bell to turn on alerts') => [
    "Tap the Share button, the square with an arrow pointing up. If you don't see it, tap ⋯ first.",
    "Tap Add to Home Screen (scroll down if it isn't there), then tap Add.",
    `Open ${app} from your Home Screen and ${there}.`,
  ],
  UNSUPPORTED: "This browser can't show alerts.",
  BLOCKED:
    "Alerts are blocked for this site. To get them, allow notifications for this site in your browser's settings.",
  FAILED: 'Something went wrong. Try again in a minute.',
} as const

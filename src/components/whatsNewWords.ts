/** Set on a rider's phone to the last release they've seen (user, 2026-12-13). */
export const RELEASE_SEEN_KEY = 'release-seen'

/**
 * Asks the page to open its release notes, as a tapped release alert's link
 * does (user, 2026-12-18). What's new answers by cancelling it; uncancelled,
 * no notes are on the page to open.
 */
export const OPEN_WHATS_NEW_EVENT = 'open-whats-new'

/** Opens the page's release notes: false when the page has none. */
export function openWhatsNew(): boolean {
  const asking = new Event(OPEN_WHATS_NEW_EVENT, { cancelable: true })
  window.dispatchEvent(asking)
  return asking.defaultPrevented
}

export const WhatsNewWords = {
  HEADING: "What's new",
  NOTICE_LABEL: 'Something new',
  NOTICE: "Something's new on the site",
  SEE: "See what's new",
  DISMISS: "Dismiss what's new",
  FOOTER: "What's new",
  VERSION: (version: string) => `Version ${version}`,
  RELEASED: (day: string) => `Released ${day}`,
  /** Before how to use or try something new. */
  TRY: 'Try it:',
  KINDS: { newThings: 'New', improved: 'Improved', fixed: 'Fixed' },
} as const

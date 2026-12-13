/** Set on a rider's phone to the last release they've seen (user, 2026-12-13). */
export const RELEASE_SEEN_KEY = 'release-seen'

export const WhatsNewWords = {
  HEADING: "What's new",
  NOTICE_LABEL: 'Something new',
  NOTICE: "Something's new on the site.",
  SEE: "See what's new",
  DISMISS: "Dismiss what's new",
  FOOTER: (version: string) => `What's new, version ${version}`,
  VERSION: (version: string) => `Version ${version}`,
  RELEASED: (day: string) => `Released ${day}`,
  /** Before how to use or try something new. */
  TRY: 'Try it:',
  KINDS: { newThings: 'New', improved: 'Improved', fixed: 'Fixed' },
} as const

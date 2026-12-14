import { ADMIN_API, ADMIN_PATH, API } from './adminApp'

/**
 * Feedback about the site from riders and families (user, 2026-12-13): what
 * they'd like added, what they don't like, anything. It alerts the admins,
 * and the alert opens the Feedback page in the admin center.
 */

/** Where riders send it. */
export const FEEDBACK_PATH = `${API}/feedback`
/** Where the admin page reads it. */
export const FEEDBACK_ADMIN_PATH = `${ADMIN_API}/feedback`
/** The admin center's Feedback page, which an alert opens. */
export const FEEDBACK_PAGE = `${ADMIN_PATH}/feedback`

/** Characters, at most. */
export const MAX_FEEDBACK = 1000

/** Sends a day: each visitor's, and the whole site's, so it can't flood the alerts. */
export const FEEDBACK_LIMITS = { visitor: 5, site: 100 } as const

/** Kept a year (riders are mostly kids: COPPA), then deleted. */
export const FEEDBACK_KEEP_DAYS = 365

/** The most the admin page shows. */
export const FEEDBACK_SHOWN = 500

export const FeedbackKind = {
  IDEA: 'idea',
  PROBLEM: 'problem',
  LIKE: 'like',
} as const
export type FeedbackKind = (typeof FeedbackKind)[keyof typeof FeedbackKind]

/** The kinds, in the order they're offered, in a rider's words. */
export const FEEDBACK_KINDS: readonly { kind: FeedbackKind; words: string }[] =
  [
    { kind: FeedbackKind.IDEA, words: 'Something to add' },
    { kind: FeedbackKind.PROBLEM, words: "Something's not right" },
    { kind: FeedbackKind.LIKE, words: 'Something I like' },
  ]

export const FeedbackProblem = {
  EMPTY: 'Write a few words first.',
  LONG: `Keep it under ${MAX_FEEDBACK} characters.`,
  KIND: "That kind of feedback isn't one of the choices.",
  VISITOR_LIMIT: "That's all the feedback one phone can send today. Thank you!",
  SITE_LIMIT:
    'The site has had all the feedback it can take today. Try again tomorrow.',
} as const

const KINDS = new Set<unknown>(Object.values(FeedbackKind))

/** What's wrong with feedback as sent, if anything. A kind is optional. */
export function feedbackProblem(
  message: unknown,
  kind: unknown,
): string | null {
  if (typeof message !== 'string' || message.trim() === '')
    return FeedbackProblem.EMPTY
  if (message.trim().length > MAX_FEEDBACK) return FeedbackProblem.LONG
  if (kind !== null && kind !== undefined && !KINDS.has(kind))
    return FeedbackProblem.KIND
  return null
}

/** Feedback as the admin page shows it. */
export interface FeedbackNote {
  /** To the minute only, UTC: `2026-12-19T15:00Z`. */
  sentAt: string
  kind: FeedbackKind | null
  message: string
  /** The page it was sent from, such as /schedule. */
  page: string | null
}

export interface FeedbackLog {
  /** Newest first, at most FEEDBACK_SHOWN. */
  notes: FeedbackNote[]
  /** All kept, not only those shown. */
  total: number
}

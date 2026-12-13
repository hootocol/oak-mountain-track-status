import { addDays, isTrackDate, trackDate } from '../shared/trackTime'

/** When the site asks a rider for feedback (user, 2026-12-13). */

/** The first day this browser saw the site, for asking only riders who come back. */
const FIRST_SEEN_KEY = 'feedback-first-seen'
/** The day the rider last sent feedback, or said not now. */
const ASKED_KEY = 'feedback-asked'
/** A rider is asked once they first saw the site this many days back or more... */
const ASK_AFTER_DAYS = 3
/** ...and not again for this long after they send feedback or say not now. */
const ASK_AGAIN_DAYS = 60

/** A day kept in this browser, or null if there's none (or it isn't a day). */
function readDay(key: string): string | null {
  try {
    const value = localStorage.getItem(key)
    return isTrackDate(value) ? value : null
  } catch {
    return null
  }
}

function writeDay(key: string, day: string) {
  try {
    localStorage.setItem(key, day)
  } catch {
    // Private browsing: they'll be asked again, no harm.
  }
}

/**
 * Whether to ask: a rider who first saw the site a few days back or more,
 * not asked lately. A stored value that isn't a day counts as none.
 */
export function shouldAskForFeedback(
  firstSeen: string | null,
  asked: string | null,
  today: string,
): boolean {
  if (!isTrackDate(firstSeen)) return false
  return (
    today >= addDays(firstSeen, ASK_AFTER_DAYS) &&
    (!isTrackDate(asked) || today >= addDays(asked, ASK_AGAIN_DAYS))
  )
}

/** Whether this browser's rider is asked today. */
export const askingToday = (today: string) =>
  shouldAskForFeedback(readDay(FIRST_SEEN_KEY), readDay(ASKED_KEY), today)

/** Notes the first day this browser saw the site, once. */
export function markFirstSeen(today: string) {
  if (readDay(FIRST_SEEN_KEY) === null) writeDay(FIRST_SEEN_KEY, today)
}

/** Notes that the rider sent feedback or said not now, today (by default). */
export const markAsked = (today = trackDate(new Date())) =>
  writeDay(ASKED_KEY, today)

import { Header } from '../shared/http'
import { isVisitorId } from '../shared/visits'

/** Where the phone keeps its own random number (D26). */
export const VISITOR_ID_KEY = 'visitor-id'

/**
 * The phone's own random number, made the first time: the site counts the
 * phone by it, for its visitor counts and Moto's daily limits, as its
 * address changes (user, 2026-12-22). Sent only to this site, and used only
 * for those. Undefined where the phone keeps nothing: then it's counted by
 * its address and browser.
 */
export function visitorId(): string | undefined {
  try {
    const kept = localStorage.getItem(VISITOR_ID_KEY)
    if (kept !== null && isVisitorId(kept)) return kept
    const made = crypto.randomUUID()
    localStorage.setItem(VISITOR_ID_KEY, made)
    return made
  } catch {
    return undefined
  }
}

/** The phone's own number as a request header, when it has one. */
export function visitorHeader(): Record<string, string> {
  const id = visitorId()
  return id === undefined ? {} : { [Header.VISITOR_ID]: id }
}

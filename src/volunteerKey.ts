import { toBase64Url } from '../shared/base64url'
import { VOLUNTEER_HEADER, isVolunteerToken } from '../shared/crew'

/** Where the phone keeps who it is as a volunteer (PLAN item 19). */
export const VOLUNTEER_KEY = 'volunteer-key'

/**
 * The phone's own secret as a volunteer, made the first time: the site
 * knows the volunteer by it, with no account or sign-in, and keeps only a
 * code made from it. Separate from the visitor number, which is only for
 * counting visits. Undefined where the phone keeps nothing.
 */
export function volunteerKey(): string | undefined {
  try {
    const kept = localStorage.getItem(VOLUNTEER_KEY)
    if (kept !== null && isVolunteerToken(kept)) return kept
    const made = toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
    localStorage.setItem(VOLUNTEER_KEY, made)
    return made
  } catch {
    return undefined
  }
}

/**
 * Whether this phone is on the volunteer list, as the volunteer page last
 * saw it: the front page's star reads it to offer "My races" without asking
 * the site (user, 2026-12-31). Only a hint, set right on each visit there.
 */
export const VOLUNTEER_SIGNED_UP = 'volunteer-signed-up'

export function isSignedUp(): boolean {
  try {
    return localStorage.getItem(VOLUNTEER_SIGNED_UP) !== null
  } catch {
    return false
  }
}

export function rememberSignedUp(on: boolean) {
  try {
    if (on) localStorage.setItem(VOLUNTEER_SIGNED_UP, '1')
    else localStorage.removeItem(VOLUNTEER_SIGNED_UP)
  } catch {
    // A phone that keeps nothing just sees the star's ask.
  }
}

/** The phone's secret as a request header, when it has one. */
export function volunteerHeader(): Record<string, string> {
  const key = volunteerKey()
  return key === undefined ? {} : { [VOLUNTEER_HEADER]: key }
}

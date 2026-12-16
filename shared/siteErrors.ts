import { ADMIN_API } from './adminApp'

/**
 * The site's errors, for the admin page (user, 2026-12-16): what failed and
 * why, one line for each kind, so a read that keeps failing is seen without
 * anyone checking Cloudflare's logs.
 */
export const SITE_ERRORS_PATH = `${ADMIN_API}/errors`

/** Errors are kept this long after they last happened. */
export const ERROR_KEEP_DAYS = 14

/** The most shown, newest first. */
export const ERRORS_SHOWN = 50

/** Clears the errors last seen at or before `through`, the newest shown. */
export const ErrorsQuery = { THROUGH: 'through' } as const
export const clearPath = (through: string) =>
  `${SITE_ERRORS_PATH}?${ErrorsQuery.THROUGH}=${encodeURIComponent(through)}`

/** Why a clear was refused. */
export const ERRORS_NOT_CLEARED = 'Say which errors were seen.'

/** One kind of error, as the admin page shows it. */
export interface SiteError {
  /** What failed, in words. */
  what: string
  /** Why, as the error said it, the last time. */
  reason: string
  /** To the minute, UTC: `2026-12-16T15:00Z`. */
  firstAt: string
  lastAt: string
  /** How many times since it first happened. */
  times: number
}

export interface SiteErrors {
  errors: SiteError[]
}

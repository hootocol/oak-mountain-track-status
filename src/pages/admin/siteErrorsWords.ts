import { ERROR_KEEP_DAYS, type SiteError } from '../../../shared/siteErrors'
import { formatInstant } from '../../../shared/trackTime'
import { plural } from './tools'

const SINCE = `in the last ${ERROR_KEEP_DAYS} days`

/** The error list's words (user, 2026-12-16). */
export const SiteErrorsWords = {
  NONE: `No problems ${SINCE}`,
  LOADING: 'Checking for problems…',
  FAILED: "Couldn't check for problems.",
  problems: (count: number) => `${plural(count, 'problem')} ${SINCE}`,
  times: ({ times, firstAt, lastAt }: SiteError) =>
    times === 1
      ? `Once, ${formatInstant(lastAt)}`
      : `${times} times since ${formatInstant(firstAt)}, last ${formatInstant(lastAt)}`,
  CLEAR: 'Clear all',
  CLEARED: 'Problems cleared. Any that happen again will show here.',
} as const

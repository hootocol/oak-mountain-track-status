import { ADMIN_API, ADMIN_PATH } from './adminApp'
import type { AskedQuestion } from './questionLog'

/**
 * Who used Moto today, for the admin page: enough to tell misuse from
 * someone getting a lot out of it (user, 2026-12-15). A person is only the
 * day's one-way code, shown as "Person 1"; nothing says who they are, and
 * their questions are tied to them for that day only (COPPA).
 */
export const MOTO_USE_PATH = `${ADMIN_API}/moto-use`

/** The admin page that shows it: the Questions tab. */
export const MOTO_USE_PAGE = `${ADMIN_PATH}/questions`

/**
 * Sets Moto's daily limits (user, 2026-12-15): POST `{ visitor, site }` for
 * today only, back to the usual at midnight, or with `fromNowOn: true` as the
 * usual from now on. Gives `{ limits, usual }`.
 */
export const MOTO_LIMITS_PATH = `${ADMIN_API}/moto-limits`

/** A limit goes up to this many times the site's own, to keep the bill small. */
export const MOTO_LIMIT_TIMES = 5

export const MotoLimitProblem = {
  LIMIT: `Each limit is a whole number, no lower than the usual and no more than ${MOTO_LIMIT_TIMES} times the site's own.`,
} as const

/** The most people the admin page shows, those who asked most first. */
export const PEOPLE_SHOWN = 10

export interface MotoPerson {
  /** "Person 1" is whoever asked most today. */
  label: string
  /** Questions counted against their daily limit today. */
  asks: number
  /** Today's questions, oldest first. */
  questions: AskedQuestion[]
  /** How often they opened the site's pages today. */
  visits: number
  /** Questions sent without the site header a browser adds (Origin). */
  notFromSite: number
}

/** Questions a day: each person's, and the whole site's. */
export interface MotoLimits {
  visitor: number
  site: number
}

export interface MotoUse {
  /** Today's limits, each person's and the whole site's: raised, or the usual. */
  limits: MotoLimits
  /** The usual limits, for any day not raised. */
  usual: MotoLimits
  /** The highest either can be set. */
  most: MotoLimits
  /** Questions counted against the site's limit today. */
  siteAsks: number
  people: MotoPerson[]
}

/** What looks like a script rather than a rider. */
export const MotoSign = {
  FAST: 'fast',
  NO_VISITS: 'no-visits',
  NOT_FROM_SITE: 'not-from-site',
} as const
export type MotoSign = (typeof MotoSign)[keyof typeof MotoSign]

/** As the admin page says them. */
export const MOTO_SIGN_WORDS: Record<MotoSign, string> = {
  [MotoSign.FAST]: 'Asks faster than a person types',
  // A tab left open since yesterday, or a phone that changed network, shows
  // this too: a hint, not proof.
  [MotoSign.NO_VISITS]: 'No site visits today from that phone and network',
  // Every browser adds it on the site; a script can too, so it only catches
  // the careless ones.
  [MotoSign.NOT_FROM_SITE]: 'Sent without the site header a browser adds',
}

/** The pace that looks like a script: this many questions in this many minutes. */
export const FAST_ASKS = 8
export const FAST_MINUTES = 10

const MINUTE_MS = 60_000

/** The most of these times (to the minute) that fall in any `minutes` minutes. */
export function busiest(times: readonly string[], minutes = FAST_MINUTES) {
  const ms = times.map((t) => Date.parse(t)).sort((a, b) => a - b)
  let most = 0
  let from = 0
  for (let to = 0; to < ms.length; to++) {
    while (ms[to] - ms[from] >= minutes * MINUTE_MS) from++
    most = Math.max(most, to - from + 1)
  }
  return most
}

/** The signs of a script in a person's day; none for a rider asking a lot. */
export function signsOf(person: MotoPerson): MotoSign[] {
  return [
    ...(busiest(person.questions.map((q) => q.askedAt)) >= FAST_ASKS
      ? [MotoSign.FAST]
      : []),
    ...(person.visits === 0 ? [MotoSign.NO_VISITS] : []),
    ...(person.notFromSite > 0 ? [MotoSign.NOT_FROM_SITE] : []),
  ]
}

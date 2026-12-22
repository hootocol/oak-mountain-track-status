import { API } from './adminApp'
/** Visits and visitors over a stretch of days (D26). */
export interface VisitCount {
  /** Page loads. */
  visits: number
  /** People, counted once a day: one who comes back another day counts again. */
  visitors: number
}

export interface VisitCounts {
  today: VisitCount
  /** Today and the 6 days before. */
  week: VisitCount
  /** Today and the 29 days before. */
  month: VisitCount
  /** Phones and computers with alerts on, now (D28). */
  alerts: number
  /** People on the site, and on the admin pages, right now (D26). */
  now: { site: number; admin: number }
}

/** Where the site reports a page load. */
export const VISIT_PATH = `${API}/visit`
/**
 * Where an open page says it's still open (D26): the same address as a
 * visit, so the same limit covers both, but not counted as one.
 */
export const STILL_HERE_PARAM = 'here'
export const STILL_HERE_PATH = `${VISIT_PATH}?${STILL_HERE_PARAM}`
/** Someone seen this recently is on the site right now. */
export const HERE_MS = 5 * 60_000
/**
 * A phone's own random number, kept on it and sent with each visit, so
 * it counts as one person as its address changes (user, 2026-12-22).
 */
const VISITOR_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isVisitorId(text: string): boolean {
  return VISITOR_ID.test(text)
}

/** How often an open page that's showing says it's still open. */
export const HERE_EVERY_MS = 60_000

/** The two sites counted right now: the public one and the admin pages. */
export const HereSite = { SITE: 'site', ADMIN: 'admin' } as const
export type HereSite = (typeof HereSite)[keyof typeof HereSite]

const BOT =
  /bot|crawl|spider|slurp|facebookexternalhit|headless|preview|lighthouse/i

/** Search engines, link previews and scripts: not people. */
export function isBot(userAgent: string): boolean {
  return userAgent.trim() === '' || BOT.test(userAgent)
}

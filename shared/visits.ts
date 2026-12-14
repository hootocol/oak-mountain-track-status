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
}

/** Where the site reports a page load. */
export const VISIT_PATH = `${API}/visit`

const BOT =
  /bot|crawl|spider|slurp|facebookexternalhit|headless|preview|lighthouse/i

/** Search engines, link previews and scripts: not people. */
export function isBot(userAgent: string): boolean {
  return userAgent.trim() === '' || BOT.test(userAgent)
}

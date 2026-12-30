import { ADMIN_API, API } from './adminApp'

/**
 * The API's addresses, as the site calls them and the Worker answers them:
 * written once, so the two can't drift apart. Areas with their own shared
 * file (alerts, Moto, feedback, the photo library) keep theirs there.
 */
export const ApiPath = {
  TRACK: `${API}/track`,
  CLOSURES: `${API}/closures`,
  /** Riders' points, by name: `?name=` (D44). */
  RIDERS: `${API}/riders`,
} as const

export const AdminPath = {
  ME: `${ADMIN_API}/me`,
  VISITS: `${ADMIN_API}/visits`,
  /** An admin page still open, for who's on them right now (D26). */
  HERE: `${ADMIN_API}/here`,
  STATUS: `${ADMIN_API}/status`,
  CLOSURES: `${ADMIN_API}/closures`,
  PRACTICE: `${ADMIN_API}/practice`,
  RACES: `${ADMIN_API}/races`,
  /** Postponed races not made up yet, past ones too (user, 2026-12-15). */
  TO_MAKE_UP: `${ADMIN_API}/races-to-make-up`,
} as const

/** One race, to remove it. */
export const racePath = (date: string) => `${AdminPath.RACES}/${date}`

/** One closure in the log, by the id of its first change (user, 2026-12-30). */
export const closurePath = (id: number) => `${AdminPath.CLOSURES}/${id}`

/** One race's state: on, postponed or cancelled. */
export const raceStatePath = (date: string) => `${racePath(date)}/state`

/** An admin address as the Worker routes it, under the admin's API. */
export const adminRoute = (path: string) => path.slice(ADMIN_API.length)

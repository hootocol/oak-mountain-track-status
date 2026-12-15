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
  PRACTICE: `${ADMIN_API}/practice`,
  RACES: `${ADMIN_API}/races`,
} as const

/** One race, to remove it. */
export const racePath = (date: string) => `${AdminPath.RACES}/${date}`

/** One race's state: on, postponed or cancelled. */
export const raceStatePath = (date: string) => `${racePath(date)}/state`

/** An admin address as the Worker routes it, under the admin's API. */
export const adminRoute = (path: string) => path.slice(ADMIN_API.length)

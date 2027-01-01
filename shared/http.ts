/** HTTP words the site and the Worker share, each written once. */

export const Method = {
  GET: 'GET',
  HEAD: 'HEAD',
  POST: 'POST',
  PUT: 'PUT',
  PATCH: 'PATCH',
  DELETE: 'DELETE',
} as const
export type Method = (typeof Method)[keyof typeof Method]

export const Header = {
  AUTHORIZATION: 'Authorization',
  CACHE_CONTROL: 'Cache-Control',
  CONNECTING_IP: 'CF-Connecting-IP',
  CONTENT_DISPOSITION: 'Content-Disposition',
  CONTENT_LENGTH: 'Content-Length',
  CONTENT_TYPE: 'Content-Type',
  ORIGIN: 'Origin',
  /** A part of a file a player asks for, and what it gets. */
  RANGE: 'Range',
  CONTENT_RANGE: 'Content-Range',
  ACCEPT_RANGES: 'Accept-Ranges',
  /** `nosniff`: served only as the type it says. */
  CONTENT_TYPE_OPTIONS: 'X-Content-Type-Options',
  COOKIE: 'Cookie',
  SET_COOKIE: 'Set-Cookie',
  USER_AGENT: 'User-Agent',
  /** The phone's own random number, on the site's requests (D26). */
  VISITOR_ID: 'X-Visitor-Id',
} as const

export const ContentType = {
  JSON: 'application/json',
  HTML: 'text/html',
  CALENDAR: 'text/calendar; charset=utf-8',
  BYTES: 'application/octet-stream',
  MP4: 'video/mp4',
} as const

/** A key sent as its bearer's: `Bearer <key>`. */
export const bearer = (key: string) => `Bearer ${key}`

/** Kept by no browser or cache: for answers that must be the latest. */
export const NO_STORE = 'no-store'

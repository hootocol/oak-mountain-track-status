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
  USER_AGENT: 'User-Agent',
} as const

export const ContentType = {
  JSON: 'application/json',
  HTML: 'text/html',
  MP3: 'audio/mpeg',
  CALENDAR: 'text/calendar; charset=utf-8',
  BYTES: 'application/octet-stream',
} as const

/** A key sent as its bearer's: `Bearer <key>`. */
export const bearer = (key: string) => `Bearer ${key}`

/** Kept by no browser or cache: for answers that must be the latest. */
export const NO_STORE = 'no-store'

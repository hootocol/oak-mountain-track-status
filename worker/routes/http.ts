import { ContentType, Header, Method, NO_STORE } from '../../shared/http'
import { RaceState, TrackStatus } from '../../shared/track'

export const ApiProblem = {
  SIGN_IN: 'Sign in to the admin page first.',
  ORIGIN: 'Changes can only come from this site.',
  JSON: 'Send the change as JSON.',
  STATUS: `The status has to be one of: ${Object.values(TrackStatus).join(', ')}.`,
  DATES: 'Pick at least one date for the races.',
  PAST: 'Races can only go on today or later.',
  NO_RACE: 'There is no race on that date.',
  RACE_STATE: `A race has to be one of: ${Object.values(RaceState).join(', ')}.`,
  TAKEN: 'There is already a race on that date.',
  PRACTICE: 'Say whether practice is on.',
  NOT_FOUND: 'Nothing here.',
  METHOD: 'That method is not allowed here.',
  TOO_BIG: 'That is too much to send at once.',
} as const

/** A request turned away, with the status and the reason riders see. */
export class Problem extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

/** The most a request body may be, unless its route allows more. */
export const MAX_BODY = 64 * 1024

// No browser keeps an answer: the status must be the latest every time.
export const reply = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { [Header.CACHE_CONTROL]: NO_STORE } })

/** Turns away a request by any method but these. */
export function allow(request: Request, ...methods: Method[]) {
  if (!(methods as string[]).includes(request.method)) {
    throw new Problem(405, ApiProblem.METHOD)
  }
}

/** The JSON sent, turned away unread when it's bigger than any real one. */
export async function body(
  request: Request,
  limit = MAX_BODY,
): Promise<Record<string, unknown>> {
  if (Number(request.headers.get(Header.CONTENT_LENGTH) ?? 0) > limit) {
    throw new Problem(413, ApiProblem.TOO_BIG)
  }
  const text = await request.text()
  if (text.length > limit) throw new Problem(413, ApiProblem.TOO_BIG)
  try {
    const value: unknown = JSON.parse(text)
    if (typeof value === 'object' && value !== null) {
      return value as Record<string, unknown>
    }
  } catch {
    // Falls through to the problem below.
  }
  throw new Problem(400, ApiProblem.JSON)
}

/**
 * Changes come only as JSON and, from a browser, only from this site, so
 * another site can't send them while the operator is signed in.
 */
export function guardChange(request: Request) {
  guardOrigin(request)
  if (request.method === Method.DELETE) return
  const type = request.headers.get(Header.CONTENT_TYPE) ?? ''
  if (!type.startsWith(ContentType.JSON)) {
    throw new Problem(415, ApiProblem.JSON)
  }
}

/** From a browser, only this site may send it. */
export function guardOrigin(request: Request) {
  const origin = request.headers.get(Header.ORIGIN)
  if (origin !== null && origin !== new URL(request.url).origin) {
    throw new Problem(403, ApiProblem.ORIGIN)
  }
}

/** Why something failed, for the logs: the reason only, never what was sent. */
export const reason = (error: unknown) =>
  error instanceof Error ? error.message : error

/** A one-way code for text, as hex: the first `bytes` of its SHA-256. */
export async function hexDigest(text: string, bytes = 32): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(text),
  )
  return [...new Uint8Array(digest).slice(0, bytes)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

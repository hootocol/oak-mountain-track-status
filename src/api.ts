import type { Closure } from '../shared/closures'
import type {
  Clinic,
  Practice,
  Race,
  StatusChange,
  TrackStatus,
} from '../shared/track'

export interface TrackReply {
  status: StatusChange | null
  races: Race[]
  /** Today's practice, if announced. */
  practice: Practice | null
}

export class ApiError extends Error {}

const OFFLINE = "Couldn't reach the site. Check your connection and try again."
const FAILED = 'Something went wrong. Try again in a minute.'

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, init)
  } catch {
    throw new ApiError(OFFLINE)
  }
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (body as { error?: unknown } | null)?.error
    throw new ApiError(typeof error === 'string' ? error : FAILED)
  }
  return body as T
}

const send = (method: string, body?: unknown): RequestInit =>
  body === undefined
    ? { method }
    : {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }

export const api = {
  track: () => call<TrackReply>('/api/track'),
  closures: () => call<{ closures: Closure[] }>('/api/closures'),
  me: () => call<{ email: string }>('/admin/api/me'),
  setStatus: (status: TrackStatus) =>
    call<StatusChange>('/admin/api/status', send('POST', { status })),
  scheduleRaces: (
    dates: string[],
    practiceStart: string,
    practiceEnd: string,
    clinic: Clinic | null,
  ) =>
    call<{ races: Race[] }>(
      '/admin/api/races',
      send('POST', { dates, practiceStart, practiceEnd, clinic }),
    ),
  announcePractice: (isOn: boolean, start: string, end: string) =>
    call<{ practice: Practice }>(
      '/admin/api/practice',
      send('POST', { isOn, start, end }),
    ),
  removeRace: (date: string) =>
    call<{ races: Race[] }>(`/admin/api/races/${date}`, send('DELETE')),
}

export function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : FAILED
}

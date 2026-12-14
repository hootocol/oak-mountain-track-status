import { ACCURACY_PATH, type AccuracyReply } from '../shared/forecastAccuracy'
import {
  OutlookPath,
  type PlannedDay,
  type PlannedForecast,
} from '../shared/outlook'
import { PushPath, type AlertTopic } from '../shared/alerts'
import type { Closure } from '../shared/closures'
import {
  RaceState,
  type Practice,
  type Race,
  type RaceSetup,
  type StatusChange,
  type TrackStatus,
} from '../shared/track'
import type { VisitCounts } from '../shared/visits'
import { QUESTIONS_PATH, type QuestionLog } from '../shared/questionLog'
import {
  FEEDBACK_ADMIN_PATH,
  FEEDBACK_PATH,
  type FeedbackKind,
  type FeedbackLog,
} from '../shared/feedback'
import {
  ADMIN_ALERTS_PATH,
  WEATHER_CHECK_PATH,
  type WeatherAnswer,
  type WeatherCard,
} from '../shared/weatherCheck'

import {
  FILE_NAME_HEADER,
  MEDIA_PATH,
  type MediaItem,
  type MediaLibrary,
} from '../shared/media'

export interface TrackReply {
  status: StatusChange | null
  races: Race[]
  /** Today's practice, if announced. */
  practice: Practice | null
  /** Days of the 7-day track forecast the operator set, tomorrow on (D35). */
  planned: PlannedDay[]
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
  /** Sets one of the next 7 days, or (null) puts it back to the weather's. */
  setPlanned: (date: string, forecast: PlannedForecast | null) =>
    call<{ planned: PlannedDay[] }>(
      OutlookPath.ADMIN,
      send('POST', { date, forecast }),
    ),
  /** The site's public key for alerts (D28); fails when they aren't set up. */
  pushKey: () => call<{ key: string }>(PushPath.KEY),
  /** Saves which alerts a browser gets; no topics stops them. */
  saveAlerts: (subscription: PushSubscriptionJSON, topics: AlertTopic[]) =>
    call<{ topics: AlertTopic[] }>(
      PushPath.SUBSCRIPTION,
      send('POST', {
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        topics,
      }),
    ),
  alertTopics: (endpoint: string) =>
    call<{ topics: AlertTopic[] }>(PushPath.TOPICS, send('POST', { endpoint })),
  closures: () => call<{ closures: Closure[] }>('/api/closures'),
  me: () => call<{ email: string }>('/admin/api/me'),
  /** The weather check (D32): today's and the coming days' chances. */
  weatherCheck: () => call<WeatherCard>(WEATHER_CHECK_PATH),
  answerWeather: (answer: WeatherAnswer) =>
    call<{ answer: WeatherAnswer }>(
      WEATHER_CHECK_PATH,
      send('POST', { answer }),
    ),
  /** Admin alerts for this browser: on, off, or (left out) just say. */
  adminAlerts: (subscription: PushSubscriptionJSON, on?: boolean) =>
    call<{ on: boolean }>(
      ADMIN_ALERTS_PATH,
      send('POST', {
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        on,
      }),
    ),
  visits: () => call<VisitCounts>('/admin/api/visits'),
  /** Moto's questions, the last 30 days (user, 2026-12-13). */
  questions: () => call<QuestionLog>(QUESTIONS_PATH),
  /** Feedback about the site, from a rider (user, 2026-12-13). */
  sendFeedback: (message: string, kind: FeedbackKind | null, page: string) =>
    call<{ sent: true }>(FEEDBACK_PATH, send('POST', { message, kind, page })),
  /** The feedback kept, for the admin page. */
  feedback: () => call<FeedbackLog>(FEEDBACK_ADMIN_PATH),
  /** How the track forecast did, a year back (D36). */
  accuracy: () => call<AccuracyReply>(ACCURACY_PATH),
  setStatus: (status: TrackStatus) =>
    call<StatusChange>('/admin/api/status', send('POST', { status })),
  /** Puts races on the dates, or replaces what's set for them. */
  scheduleRaces: (dates: string[], setup: RaceSetup) =>
    call<{ races: Race[] }>(
      '/admin/api/races',
      send('POST', { dates, ...setup }),
    ),
  /** Takes back today's practice announcement. */
  clearPractice: () =>
    call<{ practice: null }>('/admin/api/practice', send('DELETE')),
  announcePractice: (isOn: boolean, start: string, end: string) =>
    call<{ practice: Practice }>(
      '/admin/api/practice',
      send('POST', { isOn, start, end }),
    ),
  /** Puts a race on, postponed (to a date, once known) or cancelled. */
  setRaceState: (date: string, state: RaceState, postponedTo?: string | null) =>
    call<{ races: Race[] }>(
      `/admin/api/races/${date}/state`,
      send(
        'POST',
        state === RaceState.POSTPONED ? { state, postponedTo } : { state },
      ),
    ),
  /** The photo library (D39), newest first. */
  media: () => call<MediaLibrary>(MEDIA_PATH),
  /** Adds a photo or video: the file itself, with its name. */
  addMedia: (file: File) =>
    call<{ item: MediaItem }>(MEDIA_PATH, {
      method: 'POST',
      headers: {
        'Content-Type': file.type,
        [FILE_NAME_HEADER]: encodeURIComponent(file.name),
      },
      body: file,
    }),
  describeMedia: (id: number, description: string) =>
    call<{ item: MediaItem }>(
      `${MEDIA_PATH}/${id}`,
      send('POST', { description }),
    ),
  removeMedia: (id: number) =>
    call<{ removed: number }>(`${MEDIA_PATH}/${id}`, send('DELETE')),
  removeRace: (date: string) =>
    call<{ races: Race[] }>(`/admin/api/races/${date}`, send('DELETE')),
}

export function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : FAILED
}

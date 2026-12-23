import { API } from './adminApp'
import { fromBase64Url } from './base64url'
import { NO_PRACTICE_NOTE, practiceWhen } from './practice'
import { MakeupWords, isMakeup, raceDayLines, raceName } from './races'
import { WHATS_NEW_URL, type Release } from './releases'
import { RaceState, TrackStatus, type Practice, type Race } from './track'
import {
  clockWindow,
  formatClock,
  formatTrackDate,
  shiftClock,
  trackTimeOfDay,
} from './trackTime'

/** What riders can ask to be alerted about (D28). */
export const AlertTopic = {
  TRACK: 'track',
  PRACTICE: 'practice',
  RACES: 'races',
  RACE_DAY: 'race-day',
  /** A new release of the site (user, 2026-12-13; D34). */
  WHATS_NEW: 'whats-new',
  /** Someone at the track while fence alerts are on, with the clip (D47). */
  FENCE: 'fence',
} as const
export type AlertTopic = (typeof AlertTopic)[keyof typeof AlertTopic]

/**
 * Admin alerts (D32), for signed-in admins only: never riders' topics, so the
 * public routes can't pick them. Each is ticked on its own under the admin
 * page's bell (user, 2026-12-15); the weather check keeps the name all admin
 * alerts had before.
 */
export const AdminAlertTopic = {
  WEATHER: 'admin',
  FEEDBACK: 'admin-feedback',
  /** Blink needs signing in again, for the track photos (D45). */
  CAMERAS: 'admin-cameras',
  /** Moto nears its daily limits, the site's or a person's (user, 2026-12-15). */
  MOTO_LIMITS: 'admin-moto-limits',
} as const
export type AdminAlertTopic =
  (typeof AdminAlertTopic)[keyof typeof AdminAlertTopic]

/** The admin's topics as the bell lists them, in order. */
export const ADMIN_ALERT_TOPICS: readonly {
  topic: AdminAlertTopic
  label: string
}[] = [
  {
    topic: AdminAlertTopic.WEATHER,
    label: 'The weather may change the track (6 AM, and noon for tomorrow)',
  },
  { topic: AdminAlertTopic.FEEDBACK, label: 'Someone sends feedback' },
  {
    topic: AdminAlertTopic.CAMERAS,
    label: 'Blink needs signing in again, for the track photos',
  },
  {
    topic: AdminAlertTopic.MOTO_LIMITS,
    label: "Moto nears today's limit, the site's or one person's",
  },
]

/**
 * The topics as riders choose them, in order. One `optIn` starts unticked:
 * a rider ticks it to get it (fence alerts, user, 2026-12-18).
 */
export const ALERT_TOPICS: readonly {
  topic: AlertTopic
  label: string
  optIn?: boolean
}[] = [
  { topic: AlertTopic.TRACK, label: 'The track closes or opens' },
  { topic: AlertTopic.PRACTICE, label: 'Practice is on or off' },
  { topic: AlertTopic.RACES, label: 'A race is postponed or cancelled' },
  { topic: AlertTopic.RACE_DAY, label: 'Race day, that morning' },
  { topic: AlertTopic.WHATS_NEW, label: 'Something new on the site' },
  {
    topic: AlertTopic.FENCE,
    label: "Someone's at the track while it's locked up, with the camera clip",
    optIn: true,
  },
]

const TOPICS = new Set<string>(Object.values(AlertTopic))

/** Alerts' addresses (D28). */
const PUSH = `${API}/push`

export const PushPath = {
  /** The site's public key, for the browser to subscribe with. */
  KEY: `${PUSH}/key`,
  /** Subscribe, change topics, or (no topics) stop. */
  SUBSCRIPTION: `${PUSH}/subscription`,
  /** A subscription's topics, for the browser holding it. */
  TOPICS: `${PUSH}/topics`,
} as const

export type PushPath = (typeof PushPath)[keyof typeof PushPath]

/**
 * What an alert is about. A phone shows the newest alert for a tag in place
 * of older ones, and the site queues one alert per tag at a time.
 */
export const AlertTag = {
  track: () => 'track',
  practice: (date: string) => `practice-${date}`,
  race: (date: string) => `race-${date}`,
  raceDay: (date: string) => `race-day-${date}`,
  /** One tag for all releases: a newer one replaces an older one unread. */
  release: () => 'release',
  /** One tag for all feedback: a burst sends one alert (user, 2026-12-13). */
  feedback: () => 'feedback',
  /** Moto near the site's daily limit, and near one person's: one each a day. */
  motoSite: () => 'moto-site',
  motoPerson: () => 'moto-person',
  /** The Blink sign-in for the track photos ended (D45). */
  cameras: () => 'cameras',
  /** One tag for fence alerts: a newer clip replaces an older one unread. */
  fence: () => 'fence',
  /** A test fence alert (D49): never replaces a real one. */
  fenceTest: () => 'fence-test',
} as const

export const PushProblem = {
  NOT_SET_UP: "Alerts aren't set up yet.",
  SUBSCRIPTION: "That isn't a browser's alert subscription.",
  SERVICE: "Alerts only go through the browsers' own push services.",
  TOPICS: 'Pick the alerts from the list.',
} as const

/** What a phone shows: the tag lets a newer alert replace an older one. */
export interface Alert {
  title: string
  body: string
  url: string
  tag: string
}

/** A release has gone live (D34): what it's called, and the site to see it. */
/** Text as a sentence: its own stop if it has one, else a full stop. */
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)

/**
 * The first new thing, said in full, so the alert explains itself; a title
 * alone ("Points on the schedule") left riders guessing (user, 2026-12-14).
 */
export function releaseAlert(release: Release): Alert {
  const [first, ...more] = release.newThings ?? []
  const said = sentence(first?.what ?? release.title)
  return {
    title: "Something's new on the site",
    body: more.length ? `${said} Tap to see everything that's new.` : said,
    url: WHATS_NEW_URL,
    tag: AlertTag.release(),
  }
}

/** The address that opens the app on a fence alert's clip (D47). */
export const FENCE_CLIP_PARAM = 'fence-clip'

/**
 * A motion clip while fence alerts are on (D47): which camera, when, and
 * why they're on, closed or the nightly span.
 */
export function fenceAlert(clip: {
  id: string
  camera: string
  recordedAt: string
  isNightly: boolean
}): Alert {
  const at = formatClock(trackTimeOfDay(new Date(clip.recordedAt)))
  return {
    title: "Someone's at the track",
    // Short enough to read whole on a phone (user, 2026-12-18).
    body: `${clip.camera} camera, ${at}, ${clip.isNightly ? 'after hours' : 'track closed'}. Tap to watch.`,
    url: `/?${FENCE_CLIP_PARAM}=${clip.id}`,
    tag: AlertTag.fence(),
  }
}

/**
 * A test fence alert (D49): word for word as riders get one, marked a
 * test, with a clip already in Blink (user, 2026-12-18: it should say
 * someone was there), opening the riders' site as a real one does (user,
 * 2026-12-19: "I want an actual test").
 */
export function fenceTestAlert(clip: {
  id: string
  camera: string
  recordedAt: string
}): Alert {
  const real = fenceAlert({ ...clip, isNightly: true })
  return {
    title: `Test: ${real.title}`,
    body: real.body,
    url: real.url,
    tag: AlertTag.fenceTest(),
  }
}

/** Why the track is closed, as an alert says it. */
const closedWhy = (status: TrackStatus) =>
  status === TrackStatus.CLOSED_WET
    ? "It's wet."
    : "It's closed for track work."

export function trackAlert(status: TrackStatus): Alert {
  const tag = AlertTag.track()
  if (status === TrackStatus.OPEN) {
    return { title: 'The track is open', body: 'Come ride!', url: '/', tag }
  }
  return {
    title: 'The track is closed',
    body: `${closedWhy(status)} You'll get another alert when it opens.`,
    url: '/',
    tag,
  }
}

/**
 * Practice on or off. With none and the track closed, it says the track is
 * closed and why, not that it's open for riding (user, 2026-12-22). A track
 * never given a status counts as open, as the front page shows it.
 */
export function practiceAlert(
  practice: Practice,
  status: TrackStatus | null,
): Alert {
  const when = practiceWhen(practice)
  const closed = status !== null && status !== TrackStatus.OPEN
  return practice.isOn
    ? {
        title: `Practice is on ${when}`,
        body: `${clockWindow(practice.start, practice.end)}. See you at the track!`,
        url: '/',
        tag: AlertTag.practice(practice.date),
      }
    : {
        title: `No practice ${when}`,
        body: closed
          ? `The track is closed. ${closedWhy(status)}`
          : NO_PRACTICE_NOTE,
        url: '/',
        tag: AlertTag.practice(practice.date),
      }
}

/** When today's practice announcement is taken back after its alert went to anyone. */
export function practiceTakenBackAlert(date: string): Alert {
  return {
    title: 'Practice update',
    body: 'The earlier practice alert was taken back. Check the site before you come.',
    url: '/',
    tag: AlertTag.practice(date),
  }
}

/** A makeup race, mid-sentence. */
const MAKEUP_IN_A_SENTENCE = MakeupWords.RACE.toLowerCase()

export function raceChangeAlert(race: Race): Alert {
  // A makeup says so, so it's never taken for a race of its own (D42).
  const name = raceName(race)
  const which = `The ${name === MakeupWords.RACE ? MAKEUP_IN_A_SENTENCE : (name ?? 'race')} on ${formatTrackDate(race.date)}`
  const kind = isMakeup(race) ? MakeupWords.RACE : 'Race'
  const said = (() => {
    switch (race.state) {
      case RaceState.ON:
        return { title: `${kind} back on`, body: `${which} is back on.` }
      case RaceState.CANCELLED:
        return { title: `${kind} cancelled`, body: `${which} is cancelled.` }
      case RaceState.POSTPONED:
        return {
          title: `${kind} postponed`,
          body:
            race.postponedTo === null
              ? `${which} is postponed. The new date is still to come.`
              : `${which} is postponed to ${formatTrackDate(race.postponedTo)}.`,
        }
    }
  })()
  return { ...said, url: '/schedule', tag: AlertTag.race(race.date) }
}

/** How long before practice & registration the race-day reminder goes. */
const REMINDER_LEAD_MINUTES = 3 * 60
/** The race-day reminder never goes earlier than this. */
export const EARLIEST_REMINDER = '07:30'

/**
 * When the race-day reminder goes: 3 hours before practice & registration,
 * but never before 7:30 am (the user, 2026-12-12).
 */
export function raceDayReminderTime(race: Race): string {
  const lead = shiftClock(race.practiceStart, -REMINDER_LEAD_MINUTES)
  return lead > EARLIEST_REMINDER ? lead : EARLIEST_REMINDER
}

export function raceDayAlert(race: Race): Alert {
  const name = raceName(race)
  return {
    title:
      race.name === null
        ? name === null
          ? 'Race day today!'
          : `${name} today!`
        : `Race day: ${name}`,
    body: `${raceDayLines(race).join('. ')}.`,
    url: '/',
    tag: AlertTag.raceDay(race.date),
  }
}

/**
 * The push services of Chrome and Android, Safari and iPhone, Firefox, and
 * Edge on Windows. The site sends to nowhere else, so a made-up subscription
 * can't turn it against another address.
 */
const PUSH_SERVICES = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
]

/** Longer than any real push service's address. */
const MAX_ENDPOINT = 2048

const keyLength = (value: unknown) => {
  if (typeof value !== 'string' || !/^[\w-]+$/.test(value)) return null
  try {
    return fromBase64Url(value)
  } catch {
    return null
  }
}

/**
 * A push address in one form (lower-case host, no default port), so one
 * browser is one subscription however its address was written.
 */
export function pushAddress(endpoint: string): string {
  try {
    return new URL(endpoint).href
  } catch {
    return endpoint
  }
}

/** What's wrong with a subscription a browser sends, if anything. */
export function subscriptionProblem(value: unknown): string | null {
  const { endpoint, keys, topics } = (value ?? {}) as Record<string, unknown>
  if (typeof endpoint !== 'string' || endpoint.length > MAX_ENDPOINT) {
    return PushProblem.SERVICE
  }
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return PushProblem.SERVICE
  }
  if (
    url.protocol !== 'https:' ||
    url.port !== '' ||
    url.username !== '' ||
    url.password !== '' ||
    url.hash !== '' ||
    !PUSH_SERVICES.some((service) => service.test(url.hostname))
  ) {
    return PushProblem.SERVICE
  }
  const { p256dh, auth } = (keys ?? {}) as Record<string, unknown>
  const point = keyLength(p256dh)
  const secret = keyLength(auth)
  if (point?.length !== 65 || point[0] !== 4 || secret?.length !== 16) {
    return PushProblem.SUBSCRIPTION
  }
  return topicsProblem(topics)
}

export function topicsProblem(topics: unknown): string | null {
  return Array.isArray(topics) &&
    topics.every((t) => typeof t === 'string' && TOPICS.has(t)) &&
    new Set(topics).size === topics.length
    ? null
    : PushProblem.TOPICS
}

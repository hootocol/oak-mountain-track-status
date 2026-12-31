import type { AdminAlertTopic, AlertTopic } from '../shared/alerts'
import type { CrewSeason } from '../shared/crew'
import { fromBase64Url } from '../shared/base64url'
import { api } from './api'
import { inHomeScreenApp } from './homeScreen'

/** Where this browser stands with alerts (D28). */
export const AlertsMode = {
  /** The site's alerts aren't set up: say nothing. */
  HIDDEN: 'hidden',
  /** iPhone and iPad: only from the Home Screen. */
  INSTALL: 'install',
  UNSUPPORTED: 'unsupported',
  BLOCKED: 'blocked',
  OFF: 'off',
  ON: 'on',
} as const
export type AlertsMode = (typeof AlertsMode)[keyof typeof AlertsMode]

export interface AlertsState<T extends string = AlertTopic> {
  mode: AlertsMode
  /** The topics this browser gets, when it's on. */
  topics?: T[]
  /** Something to tell the rider, or the admin. */
  note?: string
}

export const AlertsNote = {
  ALLOW: 'Tap Allow when your browser asks, to get alerts.',
} as const

/** The service worker that shows alerts; it must sit at the site's root. */
const SERVICE_WORKER = '/sw.js'

const isSupported = () =>
  Boolean(navigator.serviceWorker && window.PushManager && window.Notification)

/** iPhones, and iPads (which call themselves Macs, with a touch screen). */
const isAppleMobile = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

function sameBytes(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (a === null || a.byteLength !== b.length) return false
  const bytes = new Uint8Array(a)
  return bytes.every((byte, i) => byte === b[i])
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager.getSubscription()) ?? null
}

/** Why this browser can't take alerts, if it can't. */
function browserProblem(): AlertsMode | null {
  // An iPhone shows alerts only from the Home Screen, so that comes first,
  // whatever Safari itself seems to offer.
  if (isAppleMobile() && !inHomeScreenApp()) return AlertsMode.INSTALL
  if (!isSupported()) return AlertsMode.UNSUPPORTED
  if (Notification.permission === 'denied') return AlertsMode.BLOCKED
  return null
}

/** Asks permission; null once it's given, or what to show instead. */
async function permission(): Promise<AlertsState<never> | null> {
  const answer = await Notification.requestPermission()
  if (answer === 'denied') return { mode: AlertsMode.BLOCKED }
  if (answer !== 'granted') {
    return { mode: AlertsMode.OFF, note: AlertsNote.ALLOW }
  }
  return null
}

/** This browser's subscription under the site's current key, made if need be. */
async function subscribedBrowser(): Promise<PushSubscription> {
  await navigator.serviceWorker.register(SERVICE_WORKER)
  const registration = await navigator.serviceWorker.ready
  const siteKey = fromBase64Url((await api.pushKey()).key)
  let subscription = await registration.pushManager.getSubscription()
  // One made under an earlier site key no longer gets anything: start again.
  if (
    subscription &&
    !sameBytes(subscription.options.applicationServerKey, siteKey)
  ) {
    await subscription.unsubscribe()
    subscription = null
  }
  return (
    subscription ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: siteKey,
    }))
  )
}

/** Where this browser stands, given how to read its topics once subscribed. */
async function standing<T extends string>(
  topicsOf: (subscription: PushSubscription) => Promise<T[]>,
): Promise<AlertsState<T>> {
  try {
    await api.pushKey()
  } catch {
    return { mode: AlertsMode.HIDDEN }
  }
  const problem = browserProblem()
  if (problem) return { mode: problem }
  const subscription = await currentSubscription()
  if (subscription) {
    const topics = await topicsOf(subscription)
    if (topics.length > 0) return { mode: AlertsMode.ON, topics }
  }
  return { mode: AlertsMode.OFF }
}

/**
 * The topics this browser already gets, asking nothing of the rider: none
 * when it can't take alerts or isn't subscribed (D47, for the fence clips).
 */
export async function topicsHere(): Promise<AlertTopic[]> {
  try {
    if (browserProblem()) return []
    const subscription = await currentSubscription()
    return subscription
      ? (await api.alertTopics(subscription.endpoint)).topics
      : []
  } catch {
    return []
  }
}

/** Where this browser stands, for the panel to start from. */
export const alertsNow = () =>
  standing(
    async (subscription) =>
      (await api.alertTopics(subscription.endpoint)).topics,
  )

/**
 * Asks the rider's permission, then subscribes this browser for `topics`.
 * Call it straight from their tap: browsers ask only in answer to one.
 */
export async function turnOnAlerts(topics: AlertTopic[]): Promise<AlertsState> {
  const refused = await permission()
  if (refused) return refused
  const subscription = await subscribedBrowser()
  const saved = await api.saveAlerts(subscription.toJSON(), topics)
  return { mode: AlertsMode.ON, topics: saved.topics }
}

/** Changes which alerts this browser gets. */
export async function changeAlerts(
  topics: AlertTopic[],
): Promise<AlertTopic[]> {
  const subscription = await currentSubscription()
  if (subscription === null) throw new Error('No subscription')
  return (await api.saveAlerts(subscription.toJSON(), topics)).topics
}

/**
 * Stops alerts: the site forgets this browser's topics. The browser stays
 * subscribed, since an admin's weather alerts may go to it too (D32); with
 * no topics left, the site forgets it and sends it nothing.
 */
export async function turnOffAlerts(): Promise<void> {
  const subscription = await currentSubscription()
  if (subscription === null) return
  await api.saveAlerts(subscription.toJSON(), [])
}

/**
 * Where this browser stands with a volunteer's reminders (PLAN item 19),
 * given whether the site has them on for this volunteer.
 */
export const remindersNow = (on: boolean) =>
  standing<string>(async () => (on ? [REMINDERS] : []))

const REMINDERS = 'reminders'

/**
 * Asks the volunteer's permission, then turns their reminders on for this
 * browser; call it straight from their tap. Gives the season back once on.
 */
export async function turnOnReminders(): Promise<
  { refused: AlertsState<never> } | { season: CrewSeason }
> {
  const refused = await permission()
  if (refused) return { refused }
  const subscription = await subscribedBrowser()
  return { season: await api.setReminders(subscription.toJSON()) }
}

/**
 * Stops a volunteer's reminders, on every phone: no subscription needed,
 * so a browser whose alerts were blocked since can stop them too. This
 * browser's other alerts stay.
 */
export const turnOffReminders = (): Promise<CrewSeason> =>
  api.setReminders(null)

/** Where this browser stands with admin alerts (D32). */
export const adminAlertsNow = () =>
  standing(
    async (subscription) =>
      (await api.adminAlerts(subscription.toJSON())).topics,
  )

/**
 * Asks the admin's permission, then gives this browser the kinds of admin
 * alerts in `topics`; call it straight from the admin's tap.
 */
export async function turnOnAdminAlerts(
  topics: AdminAlertTopic[],
): Promise<AlertsState<AdminAlertTopic>> {
  const refused = await permission()
  if (refused) return refused
  const subscription = await subscribedBrowser()
  const saved = await api.adminAlerts(subscription.toJSON(), topics)
  return { mode: AlertsMode.ON, topics: saved.topics }
}

/** Changes which kinds of admin alerts this browser gets. */
export async function changeAdminAlerts(
  topics: AdminAlertTopic[],
): Promise<AdminAlertTopic[]> {
  const subscription = await currentSubscription()
  if (subscription === null) throw new Error('No subscription')
  return (await api.adminAlerts(subscription.toJSON(), topics)).topics
}

/** Stops admin alerts here; a rider's alerts on this phone stay. */
export async function turnOffAdminAlerts(): Promise<void> {
  const subscription = await currentSubscription()
  if (subscription) await api.adminAlerts(subscription.toJSON(), [])
}

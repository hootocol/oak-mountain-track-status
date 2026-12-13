import type { AlertTopic } from '../shared/alerts'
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

export interface AlertsState {
  mode: AlertsMode
  /** The topics this browser gets, when it's on. */
  topics?: AlertTopic[]
  /** Something to tell the rider. */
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

/** Where this browser stands, for the panel to start from. */
export async function alertsNow(): Promise<AlertsState> {
  try {
    await api.pushKey()
  } catch {
    return { mode: AlertsMode.HIDDEN }
  }
  // An iPhone shows alerts only from the Home Screen, so that comes first,
  // whatever Safari itself seems to offer.
  if (isAppleMobile() && !inHomeScreenApp()) return { mode: AlertsMode.INSTALL }
  if (!isSupported()) return { mode: AlertsMode.UNSUPPORTED }
  if (Notification.permission === 'denied') return { mode: AlertsMode.BLOCKED }
  const subscription = await currentSubscription()
  if (subscription) {
    const { topics } = await api.alertTopics(subscription.endpoint)
    if (topics.length > 0) return { mode: AlertsMode.ON, topics }
  }
  return { mode: AlertsMode.OFF }
}

/**
 * Asks the rider's permission, then subscribes this browser for `topics`.
 * Call it straight from their tap: browsers ask only in answer to one.
 */
export async function turnOnAlerts(topics: AlertTopic[]): Promise<AlertsState> {
  const answer = await Notification.requestPermission()
  if (answer === 'denied') return { mode: AlertsMode.BLOCKED }
  if (answer !== 'granted') {
    return { mode: AlertsMode.OFF, note: AlertsNote.ALLOW }
  }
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
  subscription ??= await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: siteKey,
  })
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

/** Stops alerts: the site forgets this browser, then it unsubscribes. */
export async function turnOffAlerts(): Promise<void> {
  const subscription = await currentSubscription()
  if (subscription === null) return
  await api.saveAlerts(subscription.toJSON(), [])
  await subscription.unsubscribe()
}

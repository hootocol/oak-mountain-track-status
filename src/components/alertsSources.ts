import { ADMIN_APP, SITE_APP } from '../../shared/adminApp'
import {
  ADMIN_ALERT_TOPICS,
  ALERT_TOPICS,
  type AdminAlertTopic,
  type AlertTopic,
} from '../../shared/alerts'
import {
  adminAlertsNow,
  alertsNow,
  changeAdminAlerts,
  changeAlerts,
  turnOffAdminAlerts,
  turnOffAlerts,
  turnOnAdminAlerts,
  turnOnAlerts,
  type AlertsState,
} from '../pushAlerts'
import { AlertsWords } from './alertsWords'

/** What a bell offers: its kinds of alerts, and how to read and set them. */
export interface AlertsSource<T extends string = string> {
  topics: readonly { topic: T; label: string; optIn?: boolean }[]
  heading: string
  /** The app's name on the Home Screen, for an iPhone's steps. */
  app: string
  /** Riders' bell only: it pulses, and now and then invites. */
  invites: boolean
  now(): Promise<AlertsState<T>>
  turnOn(topics: T[]): Promise<AlertsState<T>>
  change(topics: T[]): Promise<T[]>
  turnOff(): Promise<void>
}

/** The riders' bell, in the site header (D28). */
export const RIDER_ALERTS: AlertsSource = {
  topics: ALERT_TOPICS,
  heading: AlertsWords.HEADING,
  app: SITE_APP.title,
  invites: true,
  now: alertsNow,
  turnOn: turnOnAlerts,
  change: changeAlerts,
  turnOff: turnOffAlerts,
  // Checked against riders' own topics, so the parts can't be mixed up.
} satisfies AlertsSource<AlertTopic>

/** The admin page's bell (D32; user, 2026-12-15). */
export const ADMIN_ALERTS: AlertsSource = {
  topics: ADMIN_ALERT_TOPICS,
  heading: AlertsWords.ADMIN_HEADING,
  app: ADMIN_APP.title,
  invites: false,
  now: adminAlertsNow,
  turnOn: turnOnAdminAlerts,
  change: changeAdminAlerts,
  turnOff: turnOffAdminAlerts,
} satisfies AlertsSource<AdminAlertTopic>

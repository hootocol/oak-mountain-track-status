import { noteError } from './siteErrors'
import { ADMIN_PATH } from '../shared/adminApp'
import type { AdminAlertText } from '../shared/adminAlerts'
import {
  type AdminAlertTopic,
  AlertTopic,
  EARLIEST_REMINDER,
  fittedMessage,
  raceDayAlert,
  raceDayReminderTime,
  releaseAlert,
  type Alert,
  type LeadTopic,
} from '../shared/alerts'
import type { VolunteerTopic } from '../shared/crew'
import { RELEASES, type Release } from '../shared/releases'
import { TrackView, trackView } from '../shared/track'
import { trackDate, trackTimeOfDay } from '../shared/trackTime'
import type { Env } from './api'
import { CHANGE_KIND, Skip, alertCrew, crewAlertTag } from './crewAlerts'
import { queueCrewReminders } from './crewReminders'
import { queueNoLeadAlert } from './raceLeads'
import { readTrack } from './routes/status'
import { pushRequest, vapid, type PushTarget } from './webPush'

/**
 * Alerts (D28). A change queues an alert, which waits ALERT_DELAY first: one
 * undone in that time sends nothing, and several changes send one alert. The
 * scheduled job sends what's due, in parts small enough for the free plan's
 * limits on each run: 50 requests out, 50 database queries, and 10 ms of
 * processor time (each alert is encrypted for its browser).
 */
export const ALERT_DELAY_MINUTES = 2
export const SENDS_PER_RUN = 10
/**
 * Alerts handled in one run, sent or not: 4 queries each, which with the
 * rest of the every-minute run (the weather check's look and old
 * questions, 1 each; the reminder, 5 with the track's set forecast days;
 * the release check, 1, and 1 more the run it queues, every run 9 am to
 * 8 pm while a release waits for the next day; volunteers' race reminders,
 * 1 from 10 am to 9 pm and at most 2 more with races to remind about
 * (worker/crewReminders.ts); a race with no lead, 1 from 10 am to 8 pm
 * (worker/raceLeads.ts); forgetting at most 10 browsers; the clean-up)
 * keeps it to 48, under the free plan's 50 (6 a run since the reminders,
 * from 7). The weather check's own minutes (06:00 and 12:00) can go a few
 * over in the rare run that also has 6 alerts due.
 */
export const ALERTS_PER_RUN = 6

/** A push service that hasn't answered by now isn't going to. */
const PUSH_TIMEOUT_MS = 10_000

/** Sent alerts are kept this long (so a reminder goes once), then deleted. */
const KEEP_DAYS = 30

/**
 * A push service turning a browser away for good: gone (404, 410), or not a
 * subscription it will take (400, 401, 403, such as one made under an old
 * site key). Busy (429) or broken (5xx) is tried again next alert.
 */
const TURNED_AWAY = new Set([400, 401, 403, 404, 410])

/**
 * One change, for the alert about it: to everyone on a topic, or to each
 * volunteer on the crew of the race on `crewOf` (PLAN item 19), with a tag
 * of their own (crewAlertTag).
 */
export type AlertChange = {
  /** What it was before, and what it is now, as comparable text. */
  was: string
  is: string
  /** What to say about the new state. */
  alert: Alert
} & (
  | {
      topic: AlertTopic | AdminAlertTopic | LeadTopic | VolunteerTopic
      /** What it's about: one alert per tag at a time. */
      tag: string
    }
  | { crewOf: string }
)

/** SQL for an alert that hasn't gone to anyone yet. */
export const UNSENT = 'sent_to IS NULL AND is_done = 0'

/** An admin alert's whole message: its words, where it opens, and its tag. */
export const adminMessage = (
  tag: string,
  text: AdminAlertText,
  url: string = ADMIN_PATH,
): Alert => ({ ...text, url, tag })

/**
 * An admin alert of one kind (`topic`), opening `url` (the admin page, by default); none until
 * alerts are set up. It goes on the next run, or with `waitMinutes`, that
 * many minutes on (to the minute): an alert about the same thing queued
 * while it waits goes at its time instead, and only the newest of them is
 * sent, so a burst sends one alert.
 */
export function adminAlert(
  env: Env,
  now: Date,
  // A rider topic too, for alerts queued as they happen (fence alerts, D47).
  topic: AdminAlertTopic | AlertTopic,
  tag: string,
  title: string,
  body: string,
  {
    url = ADMIN_PATH,
    waitMinutes = 0,
  }: { url?: string; waitMinutes?: number } = {},
): D1PreparedStatement[] {
  if (siteKey(env) === null) return []
  const message = JSON.stringify(adminMessage(tag, { title, body }, url))
  if (waitMinutes === 0)
    return [
      env.DB.prepare(
        `INSERT INTO push_alert (tag, topic, was, message, send_after)
         VALUES (?, ?, '', ?, ?)`,
      ).bind(tag, topic, message, now.toISOString()),
    ]
  const minute = Math.floor(now.getTime() / 60_000) * 60_000
  return [
    env.DB.prepare(
      `INSERT INTO push_alert (tag, topic, was, message, send_after)
       VALUES (?1, ?2, '', ?3, COALESCE(
         (SELECT MIN(send_after) FROM push_alert
          WHERE tag = ?1 AND ${UNSENT}),
         ?4))`,
    ).bind(
      tag,
      topic,
      message,
      new Date(minute + waitMinutes * 60_000).toISOString(),
    ),
  ]
}

/** The site's own key (VAPID), set as a secret; null until it is. */
export function siteKey(env: Env): JsonWebKey | null {
  try {
    const key = JSON.parse(env.VAPID_KEY ?? '') as JsonWebKey
    return key.kty === 'EC' && key.d && key.x && key.y ? key : null
  } catch {
    return null
  }
}

/**
 * The statements that queue the alert for a change, to go in the change's own
 * batch: for each phone it's for (a crew's are one each), from what that
 * phone was last told. One still waiting started from there; for one with
 * none waiting, it's how things were before this change. One waiting is
 * dropped if that's where things are again, or else says the newest news,
 * at the newest time. `onlyWaiting` queues nothing new: a fixed closure (D53)
 * corrects an alert still waiting, but one already sent stands.
 *
 * Accepted (2026-12-31): "none waiting" is taken as told how things were,
 * so a phone that missed that news (alerts turned on since, or not reached
 * before a part-sent alert was replaced) can hear an undo of it. What it
 * hears is still how things are now.
 */
export function alertStatements(
  env: Env,
  change: AlertChange,
  now: Date,
  { onlyWaiting = false }: { onlyWaiting?: boolean } = {},
): D1PreparedStatement[] {
  if (siteKey(env) === null) return []
  const message = JSON.stringify(change.alert)
  const sendAfter = new Date(now.getTime() + ALERT_DELAY_MINUTES * 60_000)
  const crew = 'crewOf' in change
  const [matches, tag] = crew
    ? ["LIKE ?1 || '%'", crewAlertTag(change.crewOf, CHANGE_KIND)]
    : ['= ?1', change.tag]
  const waiting = `tag ${matches} AND ${UNSENT}`
  const statements: D1PreparedStatement[] = []
  // One for each phone with none waiting, from how things were. It comes
  // first: one whose waiting alert is dropped below must not get one here.
  // Things back where they were drops it below as well.
  if (!onlyWaiting) {
    statements.push(
      crew
        ? alertCrew(env, change.crewOf, change.alert, {
            kind: CHANGE_KIND,
            sendAfter,
            was: change.was,
            skip: Skip.WAITING,
          })
        : env.DB.prepare(
            `INSERT INTO push_alert (tag, topic, was, message, send_after)
             SELECT ?1, ?2, ?3, ?4, ?5
             WHERE NOT EXISTS (SELECT 1 FROM push_alert WHERE ${waiting})`,
          ).bind(
            change.tag,
            change.topic,
            change.was,
            message,
            sendAfter.toISOString(),
          ),
    )
  }
  statements.push(
    env.DB.prepare(`DELETE FROM push_alert WHERE ${waiting} AND was = ?2`).bind(
      tag,
      change.is,
    ),
    env.DB.prepare(
      `UPDATE push_alert SET message = ?2, send_after = ?3 WHERE ${waiting}`,
    ).bind(tag, message, sendAfter.toISOString()),
  )
  return statements
}

/** Delivers one message; gives back the push service's answer. */
export type Push = (target: PushTarget, message: string) => Promise<number>

/** Delivery by fetch, signing once per push service for the run. */
function pushByFetch(siteKey: JsonWebKey, now: Date): Push {
  const signed = new Map<string, Promise<string>>()
  return async (target, message) => {
    const service = new URL(target.endpoint).origin
    let authorization = signed.get(service)
    if (authorization === undefined) {
      authorization = vapid(target.endpoint, siteKey, now)
      signed.set(service, authorization)
    }
    // A failure here (the site's key, or encrypting) counts as trouble, not
    // as the browser turned away: it must never forget everyone at once.
    // Browsers' keys are checked when they subscribe.
    const request = await pushRequest(target, message, await authorization)
    const reply = await fetch(request, {
      signal: AbortSignal.timeout(PUSH_TIMEOUT_MS),
    })
    return reply.status
  }
}

/**
 * The scheduled job, every minute: queue today's race-day reminder when it's
 * time, then send what's due, in address order so a part can pick up where
 * the last one stopped. Each part is marked sent before it goes: a run cut
 * off part-way loses that part, rather than sending it again every minute.
 */
export async function runAlerts(
  env: Env,
  {
    now = () => new Date(),
    push,
    releases = RELEASES,
  }: { now?: () => Date; push?: Push; releases?: readonly Release[] } = {},
): Promise<void> {
  const key = siteKey(env)
  if (key === null) return
  const at = now()
  const deliver = push ?? pushByFetch(key, at)
  await queueReminder(env, at)
  // Nor do volunteers' race reminders.
  await queueCrewReminders(env, at).catch((error: unknown) =>
    noteError(env, "Volunteers' reminders weren't queued:", error),
  )
  await queueNoLeadAlert(env, at).catch((error: unknown) =>
    noteError(env, "The no race lead alert wasn't queued:", error),
  )
  // A release alert that can't be queued never holds up the others.
  await queueRelease(env, at, releases).catch((error: unknown) =>
    noteError(env, "Release alert wasn't queued:", error),
  )

  let left = SENDS_PER_RUN
  let sentThisRun = 0
  for (let round = 0; round < ALERTS_PER_RUN && left > 0; round++) {
    // The oldest alert due that no newer due alert about the same thing has
    // replaced: an older one stops only once its replacement really goes, so
    // a replacement undone in time leaves it going.
    const alert = await env.DB.prepare(
      `SELECT id, tag, topic, message, sent_to FROM push_alert a
       WHERE is_done = 0 AND send_after <= ?1 AND NOT EXISTS (
         SELECT 1 FROM push_alert b
         WHERE b.tag = a.tag AND b.id > a.id AND b.is_done = 0 AND b.send_after <= ?1
       )
       ORDER BY id LIMIT 1`,
    )
      .bind(at.toISOString())
      .first<{
        id: number
        tag: string
        topic: string
        message: string
        sent_to: string | null
      }>()
    if (!alert) break
    const { results: targets } = await env.DB.prepare(
      `SELECT s.endpoint, s.p256dh, s.auth FROM push_topic t
       JOIN push_subscription s ON s.endpoint = t.endpoint
       WHERE t.topic = ? AND t.endpoint > ? ORDER BY t.endpoint LIMIT ?`,
    )
      .bind(alert.topic, alert.sent_to ?? '', left)
      .all<PushTarget>()
    await env.DB.batch([
      env.DB.prepare(
        'UPDATE push_alert SET sent_to = ?, is_done = ? WHERE id = ?',
      ).bind(
        targets.at(-1)?.endpoint ?? alert.sent_to,
        targets.length < left ? 1 : 0,
        alert.id,
      ),
      // What it replaces is old news now.
      env.DB.prepare(
        'UPDATE push_alert SET is_done = 1 WHERE tag = ? AND id < ? AND is_done = 0',
      ).bind(alert.tag, alert.id),
    ])
    // Cut to read whole on a lock screen, whatever queued it.
    const message = fittedMessage(alert.message)
    const answers = await Promise.allSettled(
      targets.map((target) => deliver(target, message)),
    )
    const turnedAway = targets.filter((_, i) => {
      const answer = answers[i]
      return answer.status === 'fulfilled' && TURNED_AWAY.has(answer.value)
    })
    if (turnedAway.length > 0) {
      await env.DB.batch(
        turnedAway.map((target) =>
          env.DB.prepare(
            'DELETE FROM push_subscription WHERE endpoint = ?',
          ).bind(target.endpoint),
        ),
      )
    }
    left -= targets.length
    sentThisRun += targets.length
  }
  // A count only, for checking runs keep within their limits (D28).
  if (sentThisRun > 0) console.log(`Alerts: sent ${sentThisRun} this run`)

  await env.DB.prepare(
    'DELETE FROM push_alert WHERE is_done = 1 AND send_after < ?',
  )
    .bind(new Date(at.getTime() - KEEP_DAYS * 24 * 60 * 60_000).toISOString())
    .run()
}

/** The release each database is known to have alerted about, so a warm run skips the check. */
const releaseNoted = new WeakMap<D1Database, string>()

/** Release alerts go between these track times, never at night. */
const RELEASE_ALERT_FROM = '09:00'
const RELEASE_ALERT_UNTIL = '20:00'

/**
 * The newest live release that adds something new, once ever (D34): riders
 * who asked hear something's new. Fixes and improvements alone are in the
 * notes, not on riders' phones, and riders hear at most once a day, 9 am to
 * 8 pm (user, 2026-12-13): a second release that day waits for the next
 * morning, and only the newest then alerts. One query a run at most (none
 * once this instance knows it's noted); the alert and its note go in one
 * batch, so it's never queued twice nor noted without its alert.
 */
async function queueRelease(env: Env, at: Date, releases: readonly Release[]) {
  const release = releases.find((r) => r.newThings)
  if (!release || releaseNoted.get(env.DB) === release.version) return
  const time = trackTimeOfDay(at)
  if (time < RELEASE_ALERT_FROM || time >= RELEASE_ALERT_UNTIL) return
  const seen = await env.DB.prepare(
    `SELECT EXISTS (SELECT 1 FROM release_alert WHERE version = ?) AS noted,
       (SELECT MAX(queued_at) FROM release_alert) AS last`,
  )
    .bind(release.version)
    .first<{ noted: number; last: string | null }>()
  if (seen?.noted) {
    releaseNoted.set(env.DB, release.version)
    return
  }
  // One a day: wait for tomorrow (not noted, so a later run looks again).
  if (seen?.last && trackDate(new Date(seen.last)) === trackDate(at)) return
  const alert = releaseAlert(release)
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO push_alert (tag, topic, was, message, send_after)
       SELECT ?1, ?2, '', ?3, ?4
       WHERE NOT EXISTS (SELECT 1 FROM release_alert WHERE version = ?5)`,
    ).bind(
      alert.tag,
      AlertTopic.WHATS_NEW,
      JSON.stringify(alert),
      at.toISOString(),
      release.version,
    ),
    env.DB.prepare(
      'INSERT OR IGNORE INTO release_alert (version, queued_at) VALUES (?, ?)',
    ).bind(release.version, at.toISOString()),
  ])
  releaseNoted.set(env.DB, release.version)
}

/**
 * On a race day the front page shows (a race that's on, the track not
 * closed), from its reminder time (raceDayReminderTime) until practice &
 * registration ends: once.
 */
async function queueReminder(env: Env, at: Date) {
  const time = trackTimeOfDay(at)
  // Nothing to read before the earliest any reminder goes.
  if (time < EARLIEST_REMINDER) return
  const today = trackDate(at)
  const { status, races } = await readTrack(env, today)
  const view = trackView(status?.status ?? null, races, today)
  if (
    view.kind !== TrackView.RACE_DAY ||
    time < raceDayReminderTime(view.race) ||
    time >= view.race.practiceEnd
  ) {
    return
  }
  const alert = raceDayAlert(view.race)
  await env.DB.prepare(
    `INSERT INTO push_alert (tag, topic, was, message, send_after)
     SELECT ?1, ?2, '', ?3, ?4
     WHERE NOT EXISTS (SELECT 1 FROM push_alert WHERE tag = ?1)`,
  )
    .bind(
      alert.tag,
      AlertTopic.RACE_DAY,
      JSON.stringify(alert),
      at.toISOString(),
    )
    .run()
}

import { AdminAlertTopic, AlertTag } from '../shared/alerts'
import {
  FEEDBACK_KEEP_DAYS,
  FEEDBACK_PAGE,
  FEEDBACK_SHOWN,
  type FeedbackKind,
  type FeedbackLog,
} from '../shared/feedback'
import { scrubPersonal } from '../shared/questionLog'
import { isSitePath } from '../shared/sitePages'
import { addDays, trackDate, utcMinute } from '../shared/trackTime'
import { feedbackAlert } from '../shared/adminAlerts'
import { adminAlert } from './alerts'
import type { Env } from './api'

/** The alert waits this long, so a burst of feedback sends one. */
const ALERT_WAIT_MINUTES = 10

/** The first day still kept: a year back, today included. */
const keptFrom = (now: Date) => addDays(trackDate(now), 1 - FEEDBACK_KEEP_DAYS)

/**
 * Keeps feedback a rider sent (already checked), without phone numbers or
 * emails or anything about who sent it, and alerts the admins.
 */
export async function keepFeedback(
  env: Env,
  now: Date,
  message: string,
  kind: FeedbackKind | null,
  page: unknown,
) {
  const text = scrubPersonal(message.trim())
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO feedback (sent_at, sent_date, kind, message, page)
       VALUES (?, ?, ?, ?, ?)`,
    ).bind(
      // To the minute only.
      utcMinute(now),
      trackDate(now),
      kind,
      text,
      // Only the site's own pages: a made-up path could say anything.
      isSitePath(page) ? page : null,
    ),
    ...adminAlert(
      env,
      now,
      AdminAlertTopic.FEEDBACK,
      AlertTag.feedback(),
      feedbackAlert(text).title,
      feedbackAlert(text).body,
      { url: FEEDBACK_PAGE, waitMinutes: ALERT_WAIT_MINUTES },
    ),
  ])
}

/** Deletes feedback past a year (COPPA); the nightly clean-up. */
export async function forgetOldFeedback(env: Env, now: Date) {
  await env.DB.prepare('DELETE FROM feedback WHERE sent_date < ?')
    .bind(keptFrom(now))
    .run()
}

/** The last year's feedback, newest first, for the admin page. */
export async function feedbackLog(env: Env, now: Date): Promise<FeedbackLog> {
  const from = keptFrom(now)
  const [notes, total] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(
      `SELECT sent_at AS sentAt, kind, message, page FROM feedback
       WHERE sent_date >= ? ORDER BY id DESC LIMIT ?`,
    ).bind(from, FEEDBACK_SHOWN),
    env.DB.prepare(
      'SELECT COUNT(*) AS n FROM feedback WHERE sent_date >= ?',
    ).bind(from),
  ])
  return {
    notes: notes.results as unknown as FeedbackLog['notes'],
    total: Number(total.results[0]?.n ?? 0),
  }
}

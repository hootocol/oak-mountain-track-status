import {
  AlertTag,
  AlertTopic,
  practiceAlert,
  trackAlert,
} from '../../shared/alerts'
import { AdminPath, ApiPath, adminRoute } from '../../shared/apiPaths'
import { closureLog } from '../../shared/closures'
import { Method } from '../../shared/http'
import { FenceProblem } from '../../shared/fence'
import {
  TrackStatus,
  isTrackStatus,
  type StatusChange,
} from '../../shared/track'
import { addDays, trackDate } from '../../shared/trackTime'
import { alertStatements } from '../alerts'
import type { Env } from '../api'
import { readPlanned } from '../outlook'
import { ApiProblem, Problem, allow, body, reply } from './http'
import { practiceOn, races } from './schedule'

const STATUS_ROUTE = adminRoute(AdminPath.STATUS)

/** The status as each change was saved. */
interface StatusRow {
  status: TrackStatus
  changed_at: string
}

const toStatusChange = (row: StatusRow): StatusChange => ({
  status: row.status,
  changedAt: row.changed_at,
})

/** The latest status change, or null before the first. */
const latestStatus = (env: Env) =>
  env.DB.prepare(
    'SELECT status, changed_at FROM status_change ORDER BY id DESC LIMIT 1',
  ).first<StatusRow>()

/** Every status change, oldest first. */
export async function changes(env: Env): Promise<StatusChange[]> {
  // All of them: a few hundred a year at most.
  const { results } = await env.DB.prepare(
    'SELECT status, changed_at FROM status_change ORDER BY id',
  ).all<StatusRow>()
  return results.map(toStatusChange)
}

/**
 * The status, races from `today` on, today's practice, and the days of the
 * 7-day track forecast the operator set (D35), so they refresh with it.
 */
export async function readTrack(env: Env, today: string) {
  const [latest, practice, planned] = await Promise.all([
    latestStatus(env),
    practiceOn(env, today),
    readPlanned(env, addDays(today, 1)),
  ])
  return {
    status: latest ? toStatusChange(latest) : null,
    races: await races(env, today),
    practice,
    planned,
  }
}

/** The track's status and the closure log, for riders; null for other paths. */
export async function statusRoute(
  request: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  if (path !== ApiPath.TRACK && path !== ApiPath.CLOSURES) return null
  allow(request, Method.GET)
  if (path === ApiPath.TRACK) return reply(await readTrack(env, trackDate(now)))
  return reply({ closures: closureLog(await changes(env)) })
}

/** The operator sets the status, or null for any other admin route. */
export async function statusAdmin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (route !== STATUS_ROUTE) return null
  allow(request, Method.POST)
  const { status, fenceAlerts } = await body(request)
  if (!isTrackStatus(status)) throw new Problem(400, ApiProblem.STATUS)
  // Closing carries the fence alerts box (D47): ticked unless sent unticked.
  if (fenceAlerts !== undefined && typeof fenceAlerts !== 'boolean')
    throw new Problem(400, FenceProblem.CLOSING)
  const closing = status !== TrackStatus.OPEN
  const changedAt = now.toISOString()
  const was = await latestStatus(env)
  // Today's practice alert still waiting says whether the track is open
  // (user, 2026-12-22): written for the status it was queued under, it's
  // rewritten for this one. Only that very message, so nothing else
  // waiting under its tag (a taken-back notice) is touched.
  const practice = await practiceOn(env, trackDate(now))
  const before = practice
    ? JSON.stringify(practiceAlert(practice, was?.status ?? null))
    : null
  const after = practice
    ? JSON.stringify(practiceAlert(practice, status))
    : null
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO status_change (status, changed_at, changed_by) VALUES (?, ?, ?)',
    ).bind(status, changedAt, email),
    ...(closing
      ? [
          env.DB.prepare(
            'UPDATE fence_setting SET is_on_when_closed = ? WHERE id = 1',
          ).bind(fenceAlerts === false ? 0 : 1),
        ]
      : []),
    ...(await alertStatements(
      env,
      {
        topic: AlertTopic.TRACK,
        tag: AlertTag.track(),
        was: was?.status ?? '',
        is: status,
        alert: trackAlert(status),
      },
      now,
    )),
    ...(practice && before !== after
      ? [
          env.DB.prepare(
            `UPDATE push_alert SET message = ?
             WHERE tag = ? AND message = ? AND sent_to IS NULL AND is_done = 0`,
          ).bind(after, AlertTag.practice(practice.date), before),
        ]
      : []),
  ])
  return reply({ status, changedAt })
}

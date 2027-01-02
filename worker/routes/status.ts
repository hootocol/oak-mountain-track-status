import {
  AlertTag,
  AlertTopic,
  practiceAlert,
  trackAlert,
} from '../../shared/alerts'
import { AdminPath, ApiPath, adminRoute } from '../../shared/apiPaths'
import { closureLog, type StatusRecord } from '../../shared/closures'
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
import {
  OpKind,
  planDelete,
  planEdit,
  statusAfter,
  type Op,
} from '../closureEdits'
import { readPlanned } from '../outlook'
import { ApiProblem, Problem, allow, body, reply } from './http'
import { practiceOn, races } from './schedule'

const STATUS_ROUTE = adminRoute(AdminPath.STATUS)
/** One closure, by the id of its first change (user, 2026-12-30). */
const CLOSURE_ROUTE = new RegExp(`^${adminRoute(AdminPath.CLOSURES)}/(\\d+)$`)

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

/** Every status change, oldest first, with its id. */
export async function changes(env: Env): Promise<StatusRecord[]> {
  // All of them: a few hundred a year at most.
  const { results } = await env.DB.prepare(
    'SELECT id, status, changed_at FROM status_change ORDER BY id',
  ).all<StatusRow & { id: number }>()
  return results.map((row) => ({ id: row.id, ...toStatusChange(row) }))
}

/** The closure log, and when the log began: the first change kept. */
async function closures(env: Env) {
  const all = await changes(env)
  return { closures: closureLog(all), since: all[0]?.changedAt ?? null }
}

/** A fix's rows as statements. */
function opStatements(env: Env, ops: readonly Op[]) {
  return ops.map((op) =>
    op.kind === OpKind.DELETE
      ? env.DB.prepare('DELETE FROM status_change WHERE id = ?').bind(op.id)
      : env.DB.prepare(
          `UPDATE status_change SET status = COALESCE(?, status),
             changed_at = COALESCE(?, changed_at) WHERE id = ?`,
        ).bind(op.status ?? null, op.changedAt ?? null, op.id),
  )
}

/**
 * Today's practice alert still waiting says whether the track is open (user,
 * 2026-12-22): written for the status it was queued under, it's rewritten for
 * this one. Only that very message, so nothing else waiting under its tag (a
 * taken-back notice) is touched.
 */
async function practiceRewrite(
  env: Env,
  now: Date,
  was: TrackStatus | null,
  is: TrackStatus,
): Promise<D1PreparedStatement[]> {
  const practice = await practiceOn(env, trackDate(now))
  if (!practice) return []
  const before = JSON.stringify(practiceAlert(practice, was))
  const after = JSON.stringify(practiceAlert(practice, is))
  if (before === after) return []
  return [
    env.DB.prepare(
      `UPDATE push_alert SET message = ?
       WHERE tag = ? AND message = ? AND sent_to IS NULL AND is_done = 0`,
    ).bind(after, AlertTag.practice(practice.date), before),
  ]
}

/**
 * The operator fixes a closure's reason or times, or deletes one set by
 * mistake (user, 2026-12-30); the log, the chart and the status follow. A
 * correction, so no new rider alert goes; one still waiting takes the fixed
 * reason (review, 2026-12-30).
 */
async function closureAdmin(
  request: Request,
  env: Env,
  now: Date,
  id: number,
): Promise<Response> {
  allow(request, Method.POST, Method.DELETE)
  const log = await changes(env)
  const ops =
    request.method === Method.DELETE
      ? planDelete(log, id)
      : planEdit(log, id, await fixSent(request), now)
  const was = log.at(-1)?.status ?? null
  const is = statusAfter(log, ops)
  const alerts =
    is === null || is === was
      ? []
      : [
          ...alertStatements(
            env,
            {
              topic: AlertTopic.TRACK,
              tag: AlertTag.track(),
              was: was ?? '',
              is,
              alert: trackAlert(is),
            },
            now,
            { onlyWaiting: true },
          ),
          ...(await practiceRewrite(env, now, was, is)),
        ]
  await env.DB.batch([...opStatements(env, ops), ...alerts])
  const latest = await latestStatus(env)
  return reply({
    ...(await closures(env)),
    status: latest ? toStatusChange(latest) : null,
  })
}

/** A closure's fix as sent: its reason and times. */
async function fixSent(request: Request) {
  const { reason, from, to } = await body(request)
  return { reason, from, to }
}

/**
 * The status, races from `today` on, today's practice, and the days of the
 * 7-day track forecast the operator set (D35), so they refresh with it.
 */
export async function readTrack(env: Env, today: string) {
  const [latest, practice, planned, fine] = await Promise.all([
    latestStatus(env),
    practiceOn(env, today),
    readPlanned(env, addDays(today, 1)),
    // "Leave it" is kept on the calendar day it's said, so one said after
    // 7 PM, for today's track day, is on yesterday's row; the later counts
    // (review, 2027-01-02).
    env.DB.prepare(
      'SELECT MAX(fine_at) AS fine_at FROM track_day WHERE day_date IN (?, ?)',
    )
      .bind(today, addDays(today, -1))
      .first<{ fine_at: string | null }>(),
  ])
  return {
    status: latest ? toStatusChange(latest) : null,
    races: await races(env, today),
    practice,
    planned,
    // When the operator said "Leave it as it is today" (user, 2027-01-02).
    fineAt: fine?.fine_at ?? null,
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
  return reply(await closures(env))
}

/** The operator sets the status, or null for any other admin route. */
export async function statusAdmin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
): Promise<Response | null> {
  const closure = CLOSURE_ROUTE.exec(route)
  if (closure) return await closureAdmin(request, env, now, Number(closure[1]))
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
    ...alertStatements(
      env,
      {
        topic: AlertTopic.TRACK,
        tag: AlertTag.track(),
        was: was?.status ?? '',
        is: status,
        alert: trackAlert(status),
      },
      now,
    ),
    ...(await practiceRewrite(env, now, was?.status ?? null, status)),
  ])
  return reply({ status, changedAt })
}

import { Header, Method } from '../../shared/http'
import { addDays, trackDate } from '../../shared/trackTime'
import {
  VISIT_PATH,
  isBot,
  type VisitCount,
  type VisitCounts,
} from '../../shared/visits'
import type { Env } from '../api'
import { allow, guardOrigin, hexDigest } from './http'

/** A visitor's code is this many bytes of the one-way code, as hex. */
const VISITOR_BYTES = 16

/** A page load, counted for the visitor counts; null for other paths. */
export async function visitRoute(
  request: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  if (path !== VISIT_PATH) return null
  allow(request, Method.POST)
  guardOrigin(request)
  await countVisit(request, env, trackDate(now))
  return new Response(null, { status: 204 })
}

/**
 * One page load (D26). The visitor is a one-way code from their address,
 * browser and today's random key; neither the address nor the browser is
 * stored. An earlier day's key is deleted by the first visit of a later day.
 */
async function countVisit(request: Request, env: Env, today: string) {
  if (isBot(request.headers.get(Header.USER_AGENT) ?? '')) return
  const visitor = await visitorOf(request, env, today)
  await env.DB.prepare(
    `INSERT INTO visitor_day (visit_date, visitor, visits) VALUES (?, ?, 1)
     ON CONFLICT (visit_date, visitor) DO UPDATE SET visits = visits + 1`,
  )
    .bind(today, visitor)
    .run()
}

/** Today's one-way code for a visitor (D26). */
export async function visitorOf(
  request: Request,
  env: Env,
  today: string,
): Promise<string> {
  const agent = request.headers.get(Header.USER_AGENT) ?? ''
  // One batch, so a visit can't read a key another visit is replacing.
  const [, , keys] = await env.DB.batch<{ salt: string }>([
    env.DB.prepare('DELETE FROM visit_salt WHERE visit_date <> ?').bind(today),
    env.DB.prepare(
      'INSERT INTO visit_salt (visit_date, salt) VALUES (?, ?) ON CONFLICT DO NOTHING',
    ).bind(today, crypto.randomUUID()),
    env.DB.prepare('SELECT salt FROM visit_salt WHERE visit_date = ?').bind(
      today,
    ),
  ])
  const salt = keys.results[0]?.salt
  if (salt === undefined) throw new Error("Today's visit key wasn't saved.")
  const address = request.headers.get(Header.CONNECTING_IP) ?? ''
  return hexDigest(`${salt}|${address}|${agent}`, VISITOR_BYTES)
}

/** Visits and visitors today, this week and this month, and alert phones. */
export async function visitCounts(
  env: Env,
  today: string,
): Promise<VisitCounts> {
  const since = (days: number) =>
    env.DB.prepare(
      `SELECT COALESCE(SUM(visits), 0) AS visits, COUNT(*) AS visitors
       FROM visitor_day WHERE visit_date BETWEEN ? AND ?`,
    )
      .bind(addDays(today, -(days - 1)), today)
      .first<VisitCount>()
  const [day, week, month, alerts] = await Promise.all([
    since(1),
    since(7),
    since(30),
    env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscription').first<{
      n: number
    }>(),
  ])
  const count = (row: VisitCount | null): VisitCount => ({
    visits: row?.visits ?? 0,
    visitors: row?.visitors ?? 0,
  })
  return {
    today: count(day),
    week: count(week),
    month: count(month),
    alerts: alerts?.n ?? 0,
  }
}

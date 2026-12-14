import { Header, Method } from '../../shared/http'
import { addDays, trackDate } from '../../shared/trackTime'
import {
  HERE_MS,
  HereSite,
  STILL_HERE_PARAM,
  VISIT_PATH,
  isBot,
  type VisitCount,
  type VisitCounts,
} from '../../shared/visits'
import type { Env } from '../api'
import { allow, guardOrigin, hexDigest } from './http'

/** A visitor's code is this many bytes of the one-way code, as hex. */
const VISITOR_BYTES = 16

/**
 * A page load, counted for the visitor counts, or a page still open (with
 * `?here`), counted only as on the site right now; null for other paths.
 */
export async function visitRoute(
  request: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  if (path !== VISIT_PATH) return null
  allow(request, Method.POST)
  guardOrigin(request)
  const stillHere = new URL(request.url).searchParams.has(STILL_HERE_PARAM)
  await countVisit(request, env, now, !stillHere)
  return new Response(null, { status: 204 })
}

/**
 * One page load, or a page still open (D26). The visitor is a one-way code
 * from their address, browser and today's random key; neither the address
 * nor the browser is stored. An earlier day's key is deleted by the first
 * visit of a later day.
 */
async function countVisit(
  request: Request,
  env: Env,
  now: Date,
  loaded: boolean,
) {
  if (isBot(request.headers.get(Header.USER_AGENT) ?? '')) return
  const today = trackDate(now)
  const visitor = await visitorOf(request, env, today)
  const seen = hereNow(env, HereSite.SITE, visitor, now)
  if (!loaded) return env.DB.batch(seen)
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO visitor_day (visit_date, visitor, visits) VALUES (?, ?, 1)
       ON CONFLICT (visit_date, visitor) DO UPDATE SET visits = visits + 1`,
    ).bind(today, visitor),
    ...seen,
  ])
}

/** An admin page still open, counted as on the admin pages right now (D26). */
export async function adminHere(request: Request, env: Env, now: Date) {
  const visitor = await visitorOf(request, env, trackDate(now))
  await env.DB.batch(hereNow(env, HereSite.ADMIN, visitor, now))
}

/**
 * Marks a visitor on a site now, and forgets everyone seen too long ago to
 * count, so the table holds only the last few minutes.
 */
function hereNow(env: Env, site: HereSite, visitor: string, now: Date) {
  return [
    env.DB.prepare('DELETE FROM visitor_now WHERE seen_at < ?').bind(
      now.getTime() - HERE_MS,
    ),
    env.DB.prepare(
      `INSERT INTO visitor_now (site, visitor, seen_at) VALUES (?, ?, ?)
       ON CONFLICT (site, visitor) DO UPDATE SET seen_at = excluded.seen_at`,
    ).bind(site, visitor, now.getTime()),
  ]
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

/**
 * Visits and visitors today, this week and this month, alert phones, and
 * who's on the site and the admin pages right now.
 */
export async function visitCounts(env: Env, now: Date): Promise<VisitCounts> {
  const today = trackDate(now)
  const since = (days: number) =>
    env.DB.prepare(
      `SELECT COALESCE(SUM(visits), 0) AS visits, COUNT(*) AS visitors
       FROM visitor_day WHERE visit_date BETWEEN ? AND ?`,
    )
      .bind(addDays(today, -(days - 1)), today)
      .first<VisitCount>()
  const [day, week, month, alerts, here] = await Promise.all([
    since(1),
    since(7),
    since(30),
    env.DB.prepare('SELECT COUNT(*) AS n FROM push_subscription').first<{
      n: number
    }>(),
    env.DB.prepare(
      'SELECT site, COUNT(*) AS n FROM visitor_now WHERE seen_at >= ? GROUP BY site',
    )
      .bind(now.getTime() - HERE_MS)
      .all<{ site: HereSite; n: number }>(),
  ])
  const hereOn = (site: HereSite) =>
    here.results.find((row) => row.site === site)?.n ?? 0
  const count = (row: VisitCount | null): VisitCount => ({
    visits: row?.visits ?? 0,
    visitors: row?.visitors ?? 0,
  })
  return {
    today: count(day),
    week: count(week),
    month: count(month),
    alerts: alerts?.n ?? 0,
    now: { site: hereOn(HereSite.SITE), admin: hereOn(HereSite.ADMIN) },
  }
}

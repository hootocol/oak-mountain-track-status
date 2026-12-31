import { Header, Method } from '../../shared/http'
import { addDays, trackDate } from '../../shared/trackTime'
import {
  HERE_MS,
  HereSite,
  STILL_HERE_PARAM,
  VISIT_PATH,
  isBot,
  isVisitorId,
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
 * from today's random key and the phone's own random number, or, without
 * one, its address and browser; none of them is stored. An earlier day's
 * key is deleted by the first visit of a later day.
 */
async function countVisit(
  request: Request,
  env: Env,
  now: Date,
  loaded: boolean,
) {
  if (isBot(request.headers.get(Header.USER_AGENT) ?? '')) return
  const today = trackDate(now)
  const visitor = await visitorOf(request, env, today, await phoneOf(request))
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

/**
 * An admin page still open, counted as on the admin pages right now (D26),
 * by who's signed in: reopening the admin page from a new address counted
 * one person up to four times (user, 2026-12-22).
 */
export async function adminHere(
  request: Request,
  env: Env,
  now: Date,
  email: string,
) {
  const visitor = await visitorOf(request, env, trackDate(now), {
    admin: email.toLowerCase(),
  })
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

/** Longer than any phone's own number: not read. */
const MAX_PHONE_BODY = 100

/** A phone's own number, if that's what was sent (D26). */
const phoneIn = (sent: string | null) => {
  const phone = sent?.trim().toLowerCase() ?? ''
  return isVisitorId(phone) ? { phone } : null
}

/**
 * The phone's own number a visit came with: a beacon can't add a header,
 * so it's the visit's body. A body said to be long isn't read; one that
 * doesn't say is read only as far as a number could go (review,
 * 2026-12-22: nothing shows every phone's beacon says). A body that can't
 * be read is no number.
 */
async function phoneOf(request: Request): Promise<{ phone: string } | null> {
  const said = request.headers.get(Header.CONTENT_LENGTH)
  if (request.body === null || Number(said) > MAX_PHONE_BODY) return null
  const reader = request.body.getReader()
  const bytes: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_PHONE_BODY) return null
      bytes.push(value)
    }
  } catch {
    return null
  } finally {
    // What's left of a long body is never read.
    void reader.cancel().catch(() => {})
  }
  const all = new Uint8Array(size)
  let at = 0
  for (const part of bytes) {
    all.set(part, at)
    at += part.byteLength
  }
  return phoneIn(new TextDecoder().decode(all))
}

/** The phone's own number the site's other requests carry (D26). */
export const phoneSent = (request: Request) =>
  phoneIn(request.headers.get(Header.VISITOR_ID))

/**
 * Today's one-way code for a visitor (D26): from who they are, when that's
 * known (an admin's sign-in, or the phone's own number), or else from
 * their address and browser.
 */
export async function visitorOf(
  request: Request,
  env: Env,
  today: string,
  who: { phone: string } | { admin: string } | null = null,
): Promise<string> {
  const agent = request.headers.get(Header.USER_AGENT) ?? ''
  const salt = await todaysKey(env, today)
  if (who !== null && 'phone' in who)
    return hexDigest(`${salt}|phone|${who.phone}`, VISITOR_BYTES)
  if (who !== null)
    return hexDigest(`${salt}|admin|${who.admin}`, VISITOR_BYTES)
  const address = request.headers.get(Header.CONNECTING_IP) ?? ''
  return hexDigest(`${salt}|${address}|${agent}`, VISITOR_BYTES)
}

/**
 * Today's secret key for one-way codes, made the first time it's asked
 * for and thrown away the next day, so a code can't be traced back to
 * anyone after the day it was made.
 */
export async function todaysKey(env: Env, today: string): Promise<string> {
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
  return salt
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

import { adminRoute } from '../shared/apiPaths'
import { Method } from '../shared/http'
import { scrubPersonal } from '../shared/questionLog'
import {
  ERROR_KEEP_DAYS,
  ERRORS_SHOWN,
  ERRORS_NOT_CLEARED,
  ErrorsQuery,
  SITE_ERRORS_PATH,
  type SiteError,
  type SiteErrors,
} from '../shared/siteErrors'
import type { Env } from './api'
import { Problem, allow, reason, reply } from './routes/http'
import { UTC_MINUTE, utcMinute } from '../shared/trackTime'

const ERRORS_ROUTE = adminRoute(SITE_ERRORS_PATH)

/** The longest reason kept: an error's message, not a page of it. */
const REASON_MAX = 500

/**
 * Logs an error as before, and keeps it for the admin page (user,
 * 2026-12-16): one row for each kind, counted. Never throws, so noting an
 * error can't make one.
 */
export async function noteError(
  env: Env,
  what: string,
  error: unknown,
  at = new Date(),
): Promise<void> {
  try {
    const why = scrubPersonal(String(reason(error))).slice(0, REASON_MAX)
    console.error(what, why)
    await env.DB.prepare(
      `INSERT INTO site_error (what, reason, first_at, last_at, times)
       VALUES (?1, ?2, ?3, ?3, 1)
       ON CONFLICT (what) DO UPDATE
         SET reason = excluded.reason, last_at = excluded.last_at,
             times = times + 1`,
    )
      .bind(what, why, utcMinute(at))
      .run()
  } catch (failed) {
    console.error("The error wasn't kept:", reason(failed))
  }
}

/** Errors that last happened more than ERROR_KEEP_DAYS ago are deleted. */
export async function forgetOldErrors(env: Env, now: Date) {
  const cutoff = new Date(now.getTime() - ERROR_KEEP_DAYS * 86_400_000)
  await env.DB.prepare('DELETE FROM site_error WHERE last_at < ?')
    .bind(utcMinute(cutoff))
    .run()
}

async function siteErrors(env: Env): Promise<SiteErrors> {
  const { results } = await env.DB.prepare(
    `SELECT what, reason, first_at AS firstAt, last_at AS lastAt, times
     FROM site_error ORDER BY last_at DESC, what LIMIT ?`,
  )
    .bind(ERRORS_SHOWN)
    .all<SiteError>()
  return { errors: results }
}

/** The errors for the operator, or cleared once seen; null for other routes. */
export async function errorsAdmin(
  request: Request,
  env: Env,
  route: string,
): Promise<Response | null> {
  if (route !== ERRORS_ROUTE) return null
  allow(request, Method.GET, Method.DELETE)
  if (request.method === Method.DELETE) {
    // Only what the operator saw: one that happened since stays.
    const through = new URL(request.url).searchParams.get(ErrorsQuery.THROUGH)
    if (!through || !UTC_MINUTE.test(through))
      throw new Problem(400, ERRORS_NOT_CLEARED)
    await env.DB.prepare('DELETE FROM site_error WHERE last_at <= ?')
      .bind(through)
      .run()
  }
  return reply(await siteErrors(env))
}

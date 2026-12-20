import {
  MOTO_LIMIT_TIMES,
  MotoLimitProblem,
  type MotoLimits,
} from '../shared/motoUse'
import { trackDate } from '../shared/trackTime'
import type { Env } from './api'
import { Problem, body } from './routes/http'

/** Questions a day (D31), each visitor's and the whole site's, to keep the bill small. */
export const ASK_LIMITS: MotoLimits = { visitor: 20, site: 300 }

/** Today's limits: raised by the operator for today (user, 2026-12-20), or the usual. */
export async function askLimits(env: Env, today: string): Promise<MotoLimits> {
  const raised = await env.DB.prepare(
    'SELECT visitor_limit AS visitor, site_limit AS site FROM moto_limit_day WHERE limit_date = ?',
  )
    .bind(today)
    .first<MotoLimits>()
  return raised ?? { ...ASK_LIMITS }
}

/** A limit the operator may set: a whole number from the usual up to five times it. */
const allowed = (limit: unknown, usual: number): limit is number =>
  Number.isInteger(limit) &&
  (limit as number) >= usual &&
  (limit as number) <= usual * MOTO_LIMIT_TIMES

/**
 * Sets today's limits, back to the usual at midnight: set to the usual, the
 * day is ordinary again. Other days' rows go, as they no longer count.
 */
export async function raiseAskLimits(
  request: Request,
  env: Env,
  now: Date,
): Promise<MotoLimits> {
  const { visitor, site } = await body(request)
  if (!allowed(visitor, ASK_LIMITS.visitor) || !allowed(site, ASK_LIMITS.site))
    throw new Problem(400, MotoLimitProblem.LIMIT)
  const today = trackDate(now)
  const usual = visitor === ASK_LIMITS.visitor && site === ASK_LIMITS.site
  await env.DB.batch([
    env.DB.prepare('DELETE FROM moto_limit_day WHERE limit_date <> ?').bind(
      today,
    ),
    usual
      ? env.DB.prepare('DELETE FROM moto_limit_day WHERE limit_date = ?').bind(
          today,
        )
      : env.DB.prepare(
          `INSERT INTO moto_limit_day (limit_date, visitor_limit, site_limit)
           VALUES (?, ?, ?)
           ON CONFLICT (limit_date) DO UPDATE SET
             visitor_limit = excluded.visitor_limit,
             site_limit = excluded.site_limit`,
        ).bind(today, visitor, site),
  ])
  return { visitor, site }
}

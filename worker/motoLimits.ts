import { motoPersonAlert, motoSiteAlert } from '../shared/adminAlerts'
import { AdminAlertTopic, AlertTag } from '../shared/alerts'
import {
  MOTO_LIMIT_TIMES,
  MOTO_USE_PAGE,
  MotoLimitProblem,
  type MotoLimits,
} from '../shared/motoUse'
import { trackDate } from '../shared/trackTime'
import { adminAlert } from './alerts'
import type { Env } from './api'
import { countUse, type DailyUse } from './routes/dailyUse'
import { Problem, body } from './routes/http'

/**
 * The site's own limits on questions a day (D31), each visitor's and the
 * whole site's, to keep the bill small: the usual until the operator sets
 * others from now on.
 */
export const ASK_LIMITS: MotoLimits = { visitor: 20, site: 300 }

/** The highest either limit can be set. */
export const MOST_LIMITS: MotoLimits = {
  visitor: ASK_LIMITS.visitor * MOTO_LIMIT_TIMES,
  site: ASK_LIMITS.site * MOTO_LIMIT_TIMES,
}

/** The share of a limit that alerts the admins (user, 2026-12-15). */
const NEAR_LIMIT = 0.9

/** The two alerts near the limits, one of each a day. */
const NearKind = { SITE: 'site', PERSON: 'person' } as const
type NearKind = (typeof NearKind)[keyof typeof NearKind]

const LIMITS_SQL = 'visitor_limit AS visitor, site_limit AS site'

/** The usual limits: the operator's from now on, or the site's own. */
async function usualLimits(env: Env): Promise<MotoLimits> {
  const set = await env.DB.prepare(
    `SELECT ${LIMITS_SQL} FROM moto_limit_setting WHERE id = 1`,
  ).first<MotoLimits>()
  return set ?? { ...ASK_LIMITS }
}

/** Today's limits, and the usual: raised for today (user, 2026-12-20), or the usual. */
export async function askLimits(
  env: Env,
  today: string,
): Promise<{ limits: MotoLimits; usual: MotoLimits }> {
  const [usual, raised] = await Promise.all([
    usualLimits(env),
    env.DB.prepare(
      `SELECT ${LIMITS_SQL} FROM moto_limit_day WHERE limit_date = ?`,
    )
      .bind(today)
      .first<MotoLimits>(),
  ])
  return { limits: raised ?? usual, usual }
}

/** A limit the operator may set: a whole number from `least` up to `most`. */
const allowed = (limit: unknown, least: number, most: number) =>
  Number.isInteger(limit) &&
  (limit as number) >= least &&
  (limit as number) <= most

const same = (a: MotoLimits, b: MotoLimits) =>
  a.visitor === b.visitor && a.site === b.site

/**
 * Sets the limits (user, 2026-12-15): for today only, back to the usual at
 * midnight, from the usual up; or from now on, from the site's own up, which
 * replaces any raise today. Set to the usual, or the site's own, nothing is
 * kept. Other days' raises go, as they no longer count.
 */
export async function setAskLimits(
  request: Request,
  env: Env,
  now: Date,
): Promise<{ limits: MotoLimits; usual: MotoLimits }> {
  const { visitor, site, fromNowOn } = await body(request)
  const today = trackDate(now)
  const least = fromNowOn === true ? ASK_LIMITS : await usualLimits(env)
  if (
    !allowed(visitor, least.visitor, MOST_LIMITS.visitor) ||
    !allowed(site, least.site, MOST_LIMITS.site)
  )
    throw new Problem(400, MotoLimitProblem.LIMIT)
  const limits = { visitor, site } as MotoLimits
  const clearToday = env.DB.prepare(
    'DELETE FROM moto_limit_day WHERE limit_date = ?',
  ).bind(today)
  const statements = [
    env.DB.prepare('DELETE FROM moto_limit_day WHERE limit_date <> ?').bind(
      today,
    ),
    clearToday,
  ]
  if (fromNowOn === true)
    statements.push(
      same(limits, ASK_LIMITS)
        ? env.DB.prepare('DELETE FROM moto_limit_setting')
        : env.DB.prepare(
            `INSERT INTO moto_limit_setting (id, visitor_limit, site_limit)
             VALUES (1, ?1, ?2)
             ON CONFLICT (id) DO UPDATE SET visitor_limit = ?1, site_limit = ?2`,
          ).bind(visitor, site),
    )
  else if (!same(limits, least))
    statements.push(
      env.DB.prepare(
        `INSERT INTO moto_limit_day (limit_date, visitor_limit, site_limit)
         VALUES (?, ?, ?)`,
      ).bind(today, visitor, site),
    )
  await env.DB.batch(statements)
  return askLimits(env, today)
}

/**
 * Counts a question against today's limits, or turns it away (`countUse`),
 * then alerts the admins if the site, or this person, has reached 90% of
 * theirs: at most one of each a day. Gives the visitor's code for today.
 */
export async function countQuestion(
  use: DailyUse,
  request: Request,
  env: Env,
  now: Date,
): Promise<string> {
  const today = trackDate(now)
  const { limits } = await askLimits(env, today)
  const visitor = await countUse(use, request, env, today, limits)
  const counts = await env.DB.prepare(
    `SELECT COALESCE(SUM(${use.count}), 0) AS site,
            COALESCE(SUM(CASE WHEN visitor = ?2 THEN ${use.count} END), 0) AS mine
     FROM ${use.table} WHERE ${use.date} = ?1`,
  )
    .bind(today, visitor)
    .first<{ site: number; mine: number }>()
  const near = (asks: number, limit: number) => asks >= limit * NEAR_LIMIT
  if (counts && near(counts.mine, limits.visitor))
    await alertOnce(
      env,
      now,
      NearKind.PERSON,
      AlertTag.motoPerson(),
      motoPersonAlert(counts.mine, limits.visitor).title,
      motoPersonAlert(counts.mine, limits.visitor).body,
    )
  if (counts && near(counts.site, limits.site))
    await alertOnce(
      env,
      now,
      NearKind.SITE,
      AlertTag.motoSite(),
      motoSiteAlert(counts.site, limits.site).title,
      motoSiteAlert(counts.site, limits.site).body,
    )
  return visitor
}

/** Queues the alert unless one of its kind went today; earlier days' are forgotten. */
async function alertOnce(
  env: Env,
  now: Date,
  kind: NearKind,
  tag: string,
  title: string,
  text: string,
) {
  const today = trackDate(now)
  const alert = adminAlert(
    env,
    now,
    AdminAlertTopic.MOTO_LIMITS,
    tag,
    title,
    text,
    {
      url: MOTO_USE_PAGE,
    },
  )
  if (alert.length === 0) return
  const [, first] = await env.DB.batch([
    env.DB.prepare('DELETE FROM moto_limit_alert WHERE alert_date <> ?').bind(
      today,
    ),
    env.DB.prepare(
      `INSERT INTO moto_limit_alert (alert_date, kind) VALUES (?, ?)
       ON CONFLICT DO NOTHING RETURNING kind`,
    ).bind(today, kind),
  ])
  if (first.results.length > 0) await env.DB.batch(alert)
}

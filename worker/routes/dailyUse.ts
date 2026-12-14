import type { Env } from '../api'
import { Problem } from './http'
import { visitorOf } from './visits'

/** Something with a daily limit, counted in its own table. */
export interface DailyUse {
  table: string
  date: string
  count: string
  limits: { visitor: number; site: number }
  visitorLimit: string
  siteLimit: string
}

/**
 * Counts a question or a read against today's limits, or turns it away. The
 * check and the count are one statement, so ones sent all at once can't each
 * slip in under the limit. Only ones let through count, so one visitor going
 * past their limit doesn't use up everyone else's.
 */
export async function countUse(
  use: DailyUse,
  request: Request,
  env: Env,
  today: string,
) {
  const { table, date, count, limits } = use
  const visitor = await visitorOf(request, env, today)
  const [, counted] = await env.DB.batch<{ n: number }>([
    env.DB.prepare(`DELETE FROM ${table} WHERE ${date} <> ?`).bind(today),
    env.DB.prepare(
      `INSERT INTO ${table} (${date}, visitor, ${count})
       SELECT ?1, ?2, 1
       WHERE ${roomLeft(use)}
       ON CONFLICT (${date}, visitor) DO UPDATE SET ${count} = ${count} + 1
       RETURNING ${count} AS n`,
    ).bind(today, visitor, limits.site, limits.visitor),
  ])
  if (counted.results.length > 0) return
  const mine = await env.DB.prepare(
    `SELECT ${count} AS n FROM ${table} WHERE ${date} = ? AND visitor = ?`,
  )
    .bind(today, visitor)
    .first<{ n: number }>()
  throw new Problem(
    429,
    (mine?.n ?? 0) >= limits.visitor ? use.visitorLimit : use.siteLimit,
  )
}

/** Whether today's limits leave room for one more, for this visitor. */
export async function hasRoom(
  use: DailyUse,
  env: Env,
  today: string,
  visitor: string,
): Promise<boolean> {
  const room = await env.DB.prepare(`SELECT ${roomLeft(use)} AS room`)
    .bind(today, visitor, use.limits.site, use.limits.visitor)
    .first<{ room: number }>()
  return room?.room === 1
}

/**
 * Whether today's limits leave room for one more (SQL), the one rule both
 * counting and asking use: ?1 today, ?2 the visitor, ?3 and ?4 the site's and
 * a visitor's limits.
 */
const roomLeft = ({ table, date, count }: DailyUse) =>
  `((SELECT COALESCE(SUM(${count}), 0) FROM ${table} WHERE ${date} = ?1) < ?3
     AND COALESCE(
       (SELECT ${count} FROM ${table} WHERE ${date} = ?1 AND visitor = ?2), 0
     ) < ?4)`

import {
  ACCURACY_DAYS,
  happenings,
  type GradedDay,
  type Happened,
  type StatusChange,
} from '../shared/forecastAccuracy'
import { FROM_CHANCE, type OutlookKind } from '../shared/outlook'
import type { OpenChance } from '../shared/trackDrying'
import { addDays } from '../shared/trackTime'
import type { Env } from './api'

/**
 * What happened each day from `from` to `until` (D36), from the status
 * changes since the one in force when `from` began.
 */
export async function statusHappenings(
  env: Env,
  from: string,
  until: string,
): Promise<Map<string, Happened>> {
  // A day before `from` in UTC is before the track's midnight on it too.
  const before = `${addDays(from, -1)}T00:00:00.000Z`
  const changes = await env.DB.prepare(
    `SELECT status, changed_at FROM status_change
     WHERE changed_at >= COALESCE(
       (SELECT MAX(changed_at) FROM status_change WHERE changed_at < ?1), ?1)
     ORDER BY changed_at, id`,
  )
    .bind(before)
    .all<{ status: StatusChange['status']; changed_at: string }>()
  return happenings(
    from,
    until,
    changes.results.map((c) => ({ status: c.status, changedAt: c.changed_at })),
  )
}

/**
 * Each past day with a forecast, a year back to yesterday (D36): what
 * riders saw the day before, the 6 AM estimate, and what happened. Two
 * queries: the days, and the status changes.
 */
export async function readAccuracy(
  env: Env,
  today: string,
): Promise<GradedDay[]> {
  const from = addDays(today, -ACCURACY_DAYS)
  const until = addDays(today, -1)
  const [rows, happened] = await Promise.all([
    env.DB.prepare(
      `SELECT day_date, ahead_forecast, chance FROM track_day
       WHERE day_date BETWEEN ? AND ?
         AND (ahead_forecast IS NOT NULL OR chance IS NOT NULL)
       ORDER BY day_date`,
    )
      .bind(from, until)
      .all<{
        day_date: string
        ahead_forecast: OutlookKind | null
        chance: OpenChance | null
      }>(),
    statusHappenings(env, from, until),
  ])
  return rows.results.map((row) => ({
    date: row.day_date,
    dayBefore: row.ahead_forecast,
    morning: row.chance ? FROM_CHANCE[row.chance] : null,
    happened: happened.get(row.day_date) ?? null,
  }))
}

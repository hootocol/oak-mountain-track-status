import { noteError } from './siteErrors'
import {
  REMEMBER_EVERY_MINUTES,
  REMEMBER_HOURS,
  mostOf,
  readRemembered,
  runToRemember,
  type RememberedRun,
} from '../shared/rainMemory'
import type { Env } from './api'

const minutesBefore = (now: Date, minutes: number) =>
  new Date(now.getTime() - minutes * 60_000).toISOString()

/**
 * The every-minute job's part (user, 2026-12-13): keeps the newest forecast
 * run every 15 minutes, so a newer run can't make the site forget rain an
 * earlier one saw, and deletes runs past 12 hours. When the forecast can't be
 * had, nothing is kept and it's tried again the next minute.
 */
export async function rememberForecast(
  env: Env,
  now: Date,
  weatherReply: () => Promise<unknown>,
): Promise<void> {
  const recent = await env.DB.prepare(
    'SELECT 1 FROM forecast_run WHERE fetched_at > ? LIMIT 1',
  )
    // Half a minute's slack: the every-minute job doesn't start on the second.
    .bind(minutesBefore(now, REMEMBER_EVERY_MINUTES - 0.5))
    .first()
  if (recent) return
  const run = runToRemember(await weatherReply())
  if (run === null) return
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO forecast_run (fetched_at, run) VALUES (?, ?)',
    ).bind(now.toISOString(), JSON.stringify(run)),
    env.DB.prepare('DELETE FROM forecast_run WHERE fetched_at < ?').bind(
      minutesBefore(now, REMEMBER_HOURS * 60),
    ),
  ])
}

/** Each hour's most rain and highest chance in the last 12 hours' runs; null with none. */
export async function readMemory(
  env: Env,
  now: Date,
): Promise<RememberedRun | null> {
  const { results } = await env.DB.prepare(
    'SELECT run FROM forecast_run WHERE fetched_at >= ?',
  )
    .bind(minutesBefore(now, REMEMBER_HOURS * 60))
    .all<{ run: string }>()
  let unread: unknown = null
  const runs = results.flatMap(({ run }) => {
    // One run that can't be read is skipped, not the rest with it.
    let read: RememberedRun | null = null
    try {
      read = readRemembered(JSON.parse(run))
    } catch (error) {
      unread = error
    }
    return read ? [read] : []
  })
  if (unread !== null)
    await noteError(env, "A remembered forecast run couldn't be read:", unread)
  return mostOf(runs)
}

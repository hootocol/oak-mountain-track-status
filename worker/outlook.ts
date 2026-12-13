import {
  OUTLOOK_DAYS,
  OutlookProblem,
  isPlannedForecast,
  outlookDates,
  type PlannedDay,
  type PlannedForecast,
} from '../shared/outlook'
import { addDays } from '../shared/trackTime'
import type { Env } from './api'

/**
 * The days the operator set, oldest first: `days` days from `first`. Riders
 * see tomorrow on; Moto is told from today, so a work day isn't forgotten on
 * the day itself.
 */
export async function readPlanned(
  env: Env,
  first: string,
  days: number = OUTLOOK_DAYS,
): Promise<PlannedDay[]> {
  const { results } = await env.DB.prepare(
    `SELECT forecast_date, forecast FROM track_forecast
     WHERE forecast_date BETWEEN ? AND ? ORDER BY forecast_date`,
  )
    .bind(first, addDays(first, days - 1))
    .all<{ forecast_date: string; forecast: PlannedForecast }>()
  return results.map((r) => ({ date: r.forecast_date, forecast: r.forecast }))
}

/**
 * Sets one of the next 7 days, or (a null forecast) puts it back to the
 * weather's guess. A problem's words when the change can't be made.
 */
export async function setPlanned(
  env: Env,
  today: string,
  email: string,
  now: Date,
  { date, forecast }: Record<string, unknown>,
): Promise<string | null> {
  if (typeof date !== 'string' || !outlookDates(today).includes(date))
    return OutlookProblem.DATE
  if (forecast === null) {
    await env.DB.prepare('DELETE FROM track_forecast WHERE forecast_date = ?')
      .bind(date)
      .run()
    return null
  }
  if (!isPlannedForecast(forecast)) return OutlookProblem.FORECAST
  await env.DB.prepare(
    `INSERT INTO track_forecast (forecast_date, forecast, set_at, set_by)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (forecast_date) DO UPDATE SET
       forecast = excluded.forecast,
       set_at = excluded.set_at,
       set_by = excluded.set_by`,
  )
    .bind(date, forecast, now.toISOString(), email)
    .run()
  return null
}

import { useId } from 'react'
import {
  OUTLOOK_WORDS,
  PlannedForecast,
  isPlannedForecast,
  outlookDays,
  type PlannedDay,
} from '../../../shared/outlook'
import type { DayChance } from '../../../shared/trackDrying'
import { formatTrackDate } from '../../../shared/trackTime'
import { api } from '../../api'
import { AdminOutlookWords } from '../../components/outlookWords'
import type { AdminTools } from './tools'

/** The choice that puts a day back to the weather's guess. */
const WEATHER = 'weather'
const SETTINGS = Object.values(PlannedForecast)

/** The set days with `date` set to `forecast`, or (null) not set. */
function withDay(
  planned: readonly PlannedDay[],
  date: string,
  forecast: PlannedForecast | null,
): PlannedDay[] {
  const others = planned.filter((p) => p.date !== date)
  return forecast === null
    ? others
    : [...others, { date, forecast }].sort((a, b) =>
        a.date.localeCompare(b.date),
      )
}

/**
 * The 7-day track forecast in the admin (user, 2026-12-13): each of the
 * next 7 days as riders see it, set to any forecast or back to the
 * weather's guess. It never changes the track's status. The set days come
 * with the track status; a choice shows at once and is put back if it
 * can't be saved.
 */
export function ForecastDays({
  tools,
  chances,
}: {
  tools: AdminTools
  /** The weather's chances; null while they can't be had. */
  chances: readonly DayChance[] | null
}) {
  const { reply, today, busy, update, change } = tools
  const headingId = useId()
  const weatherOnly = outlookDays(today, chances ?? [], [])
  const shown = outlookDays(today, chances ?? [], reply.planned)

  const choose = (date: string, value: string) => {
    const forecast = isPlannedForecast(value) ? value : null
    const was = reply.planned.find((p) => p.date === date)?.forecast ?? null
    const name = formatTrackDate(date)
    update((r) => ({ ...r, planned: withDay(r.planned, date, forecast) }))
    void change(async () => {
      try {
        await api.setPlanned(date, forecast)
      } catch (error) {
        // Only this day goes back: others may have changed since.
        update((r) => ({ ...r, planned: withDay(r.planned, date, was) }))
        throw error
      }
      return { text: AdminOutlookWords.SAVED(name) }
    })
  }

  return (
    <div className="forecast-days">
      <h3 id={headingId} className="forecast-days__title">
        {AdminOutlookWords.HEADING}
      </h3>
      <p className="admin-card__note forecast-days__lead">
        {AdminOutlookWords.LEAD}
      </p>
      <ul className="forecast-days__list" aria-labelledby={headingId}>
        {shown.map((day, i) => {
          const name = formatTrackDate(day.date)
          const id = `${headingId}-${day.date}`
          return (
            <li key={day.date} className="forecast-days__day">
              <label htmlFor={id}>
                <span className="sr-only">{AdminOutlookWords.FOR}</span> {name}
              </label>
              <select
                id={id}
                value={day.isSet ? day.kind : WEATHER}
                disabled={busy}
                onChange={(e) => choose(day.date, e.target.value)}
              >
                <option value={WEATHER}>
                  {chances === null
                    ? AdminOutlookWords.WEATHER
                    : AdminOutlookWords.WEATHER_GUESS(
                        OUTLOOK_WORDS[weatherOnly[i].kind],
                      )}
                </option>
                {SETTINGS.map((setting) => (
                  <option key={setting} value={setting}>
                    {OUTLOOK_WORDS[setting]}
                  </option>
                ))}
              </select>
            </li>
          )
        })}
      </ul>
      <p className="admin-card__note">{AdminOutlookWords.NOTE}</p>
    </div>
  )
}

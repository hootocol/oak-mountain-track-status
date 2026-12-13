import { useId, type ReactNode } from 'react'
import {
  OutlookKind,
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
 * next 7 days a row of choices, the one picked being what riders see:
 * Weather (naming its guess, so a day left to it isn't taken for unset),
 * Open, Wet or Work. It never changes the track's status. The set days come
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

  // The server couldn't read the weather: say so, not "no guess yet".
  const notRead = chances === null || chances.length === 0

  return (
    <div className="forecast-days">
      <h3 id={headingId} className="forecast-days__title">
        {AdminOutlookWords.HEADING}
      </h3>
      <p className="admin-card__note forecast-days__lead">
        {AdminOutlookWords.LEAD}
      </p>
      {notRead && (
        <p className="admin-card__note forecast-days__not-read">
          {AdminOutlookWords.NOT_READ_NOTE}
        </p>
      )}
      <ul className="forecast-days__list" aria-labelledby={headingId}>
        {shown.map((day, i) => {
          const name = formatTrackDate(day.date)
          const picked = day.isSet ? day.kind : WEATHER
          const guess = weatherOnly[i].kind
          const options: { value: string; kind: string; label: ReactNode }[] = [
            {
              value: WEATHER,
              kind: notRead ? OutlookKind.UNKNOWN : guess,
              label: (
                <>
                  {AdminOutlookWords.CHOICE.WEATHER}{' '}
                  <span className="forecast-day__says">
                    {notRead
                      ? AdminOutlookWords.NOT_READ
                      : AdminOutlookWords.WEATHER_SAYS[guess]}
                  </span>
                </>
              ),
            },
            ...SETTINGS.map((setting) => ({
              value: setting,
              kind: setting,
              label: AdminOutlookWords.CHOICE[setting],
            })),
          ]
          return (
            <li key={day.date}>
              <fieldset className="forecast-day" disabled={busy}>
                <legend className="forecast-day__name">{name}</legend>
                <div className="forecast-day__choices">
                  {options.map((option) => (
                    <label
                      key={option.value}
                      className={`forecast-day__choice forecast-day__choice--${option.kind}`}
                    >
                      <input
                        type="radio"
                        className="sr-only"
                        name={`${headingId}-${day.date}`}
                        value={option.value}
                        checked={picked === option.value}
                        onChange={() => choose(day.date, option.value)}
                      />
                      <span>{option.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </li>
          )
        })}
      </ul>
      <p className="admin-card__note">{AdminOutlookWords.NOTE}</p>
    </div>
  )
}

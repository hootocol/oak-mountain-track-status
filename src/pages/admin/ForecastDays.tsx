import { useId, useState } from 'react'
import {
  OutlookKind,
  PlannedForecast,
  isPlannedForecast,
  outlookDays,
  type PlannedDay,
} from '../../../shared/outlook'
import type { DayChance } from '../../../shared/trackDrying'
import type { RainDay } from '../../../shared/weather'
import { formatTrackDate } from '../../../shared/trackTime'
import { api } from '../../api'
import { AdminOutlookWords } from '../../components/outlookWords'
import { DayWhy, OutlookRow } from '../../components/TrackOutlook'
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
 * The 7-day track forecast in the admin, laid out as riders see it (user,
 * 2026-12-20): a row of day tiles, a day the operator set marked. A tile
 * opens the day's why, as on the rider page, with its choices at the
 * bottom, the one picked being what riders see: Weather (naming its guess,
 * so a day left to it isn't taken for unset), Open, Wet or Work. It never
 * changes the track's status. The set days come with the track status; a
 * choice shows at once and is put back if it can't be saved.
 */
export function ForecastDays({
  tools,
  chances,
  rainDays,
}: {
  tools: AdminTools
  /** The weather's chances; null while they can't be had. */
  chances: readonly DayChance[] | null
  /** Each day's weather, as the chances were worked out from. */
  rainDays: readonly RainDay[]
}) {
  const { reply, today, busy, update, change } = tools
  const headingId = useId()
  const paneId = useId()
  const [open, setOpen] = useState<string | null>(null)
  const days = outlookDays(today, chances ?? [], reply.planned)
  const weatherOnly = outlookDays(today, chances ?? [], [])
  const shown = days.find((day) => day.date === open)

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
      <OutlookRow
        days={days}
        label={AdminOutlookWords.HEADING}
        open={open}
        paneId={paneId}
        onToggle={(date) => setOpen(open === date ? null : date)}
        forStaff
      />
      {shown && (
        <DayWhy
          id={paneId}
          day={shown}
          rain={rainDays.find((d) => d.date === shown.date)}
          chance={chances?.find((c) => c.date === shown.date)}
          onClose={() => setOpen(null)}
          forStaff
        >
          <DayChoices
            date={shown.date}
            picked={shown.isSet ? shown.kind : WEATHER}
            guess={
              notRead
                ? null
                : (weatherOnly.find((d) => d.date === shown.date)?.kind ??
                  OutlookKind.UNKNOWN)
            }
            busy={busy}
            onChoose={(value) => choose(shown.date, value)}
          />
        </DayWhy>
      )}
      <p className="admin-card__note forecast-days__note">
        {AdminOutlookWords.TAP} {AdminOutlookWords.NOTE}
      </p>
    </div>
  )
}

/**
 * A day's choices, at the bottom of its pane: the one picked is what riders
 * see. The weather's says its guess, or (null) that it wasn't read.
 */
function DayChoices({
  date,
  picked,
  guess,
  busy,
  onChoose,
}: {
  date: string
  picked: string
  guess: OutlookKind | null
  busy: boolean
  onChoose: (value: string) => void
}) {
  const name = useId()
  const options = [
    {
      value: WEATHER,
      kind: guess ?? OutlookKind.UNKNOWN,
      label: (
        <>
          {AdminOutlookWords.CHOICE.WEATHER}{' '}
          <span className="forecast-day__says">
            {guess === null
              ? AdminOutlookWords.NOT_READ
              : AdminOutlookWords.WEATHER_SAYS[guess]}
          </span>
        </>
      ),
    },
    ...SETTINGS.map((setting) => ({
      value: setting,
      kind: setting,
      label: <>{AdminOutlookWords.CHOICE[setting]}</>,
    })),
  ]
  return (
    <fieldset className="forecast-day" disabled={busy}>
      <legend className="forecast-day__name">
        {AdminOutlookWords.CHOICES}
      </legend>
      <div className="forecast-day__choices">
        {options.map((option) => (
          <label
            key={option.value}
            className={`forecast-day__choice forecast-day__choice--${option.kind}`}
          >
            <input
              type="radio"
              className="sr-only"
              name={`${name}-${date}`}
              value={option.value}
              checked={picked === option.value}
              onChange={() => onChoose(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

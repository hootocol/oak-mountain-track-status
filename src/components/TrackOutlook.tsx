import { useId, useState } from 'react'
import {
  FROM_CHANCE,
  OUTLOOK_WORDS,
  OutlookKind,
  outlookDays,
  type OutlookDay,
  type PlannedDay,
} from '../../shared/outlook'
import { openChances, type DayChance } from '../../shared/trackDrying'
import type { RainDay } from '../../shared/weather'
import { datePlate, formatTrackDate } from '../../shared/trackTime'
import type { WeatherState } from '../useWeather'
import { CloseIcon } from './icons'
import { MotoBot } from './MotoBot'
import { OutlookWords } from './outlookWords'

/**
 * Each kind in a word, to fit a day's tile, and why when it's closed; the
 * full words are read out.
 */
const SHORT: Record<OutlookKind, readonly [string, string?]> = {
  [OutlookKind.OPEN]: ['Open'],
  [OutlookKind.UNSURE]: ['Maybe'],
  [OutlookKind.WET]: ['Closed', 'wet'],
  [OutlookKind.WORK]: ['Closed', 'work'],
  [OutlookKind.UNKNOWN]: ['?'],
}

const inches = (n: number) => Math.round(n * 100) / 100

/** What's behind one day's forecast (user, 2026-12-13): the weather, and
 * whether the track set it. */
function DayWhy({
  id,
  day,
  rain,
  chance,
  onClose,
}: {
  id: string
  day: OutlookDay
  rain: RainDay | undefined
  chance: DayChance | undefined
  onClose: () => void
}) {
  const name = OutlookWords.DAY(
    formatTrackDate(day.date),
    OUTLOOK_WORDS[day.kind],
  )
  const facts = rain
    ? [
        rain.chance !== null && OutlookWords.CHANCE(rain.chance),
        rain.rain !== null && OutlookWords.RAIN(inches(rain.rain)),
        rain.nightRain !== null &&
          inches(rain.nightRain) > 0 &&
          OutlookWords.NIGHT(inches(rain.nightRain)),
        rain.high !== null && OutlookWords.HIGH(Math.round(rain.high)),
      ].filter((fact): fact is string => Boolean(fact))
    : []
  return (
    <div id={id} className="outlook__why-pane" role="region" aria-label={name}>
      <div className="outlook__why-top">
        <div className="outlook__by">
          <span className="moto-badge" aria-hidden="true">
            <MotoBot />
          </span>
          <div>
            <p className="outlook__by-words">
              {day.kind === OutlookKind.UNKNOWN
                ? OutlookWords.BY_TOO_FAR
                : OutlookWords.BY}
            </p>
            <h3>{name}</h3>
          </div>
        </div>
        <button
          type="button"
          className="outlook__close"
          aria-label={OutlookWords.CLOSE}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </div>
      {day.isSet && <p>{OutlookWords.SET(OUTLOOK_WORDS[day.kind])}</p>}
      {day.isSet && chance && (
        <p>
          {OutlookWords.WEATHER_SAYS(OUTLOOK_WORDS[FROM_CHANCE[chance.chance]])}
        </p>
      )}
      {facts.length > 0 && (
        <ul className="outlook__facts">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
        </ul>
      )}
      {chance ? (
        <p>
          <strong>{OutlookWords.WHY}</strong> {chance.why}
        </p>
      ) : (
        <p>{OutlookWords.NO_WEATHER}</p>
      )}
    </div>
  )
}

/**
 * The 7-day track forecast (user, 2026-12-13): the next 7 days, each from
 * the rain rules unless the operator set it. Only a forecast.
 */
export function TrackOutlook({
  weather,
  today,
  planned,
}: {
  weather: WeatherState
  today: string
  /** The days the operator set: they come with the track status. */
  planned: readonly PlannedDay[]
}) {
  const [open, setOpen] = useState<string | null>(null)
  const paneId = useId()
  const rainDays = typeof weather === 'object' ? weather.rainDays : []
  const chances = openChances(rainDays, today)
  const days = outlookDays(today, chances, planned)
  const shown = days.find((day) => day.date === open)

  return (
    <section className="panel outlook" aria-labelledby="outlook-heading">
      <h2 id="outlook-heading">{OutlookWords.HEADING}</h2>
      <ol className="outlook__days" aria-label={OutlookWords.LIST}>
        {days.map(({ date, kind }) => {
          const plate = datePlate(date)
          return (
            <li key={date}>
              <button
                type="button"
                className={`outlook__day outlook__day--${kind}`}
                aria-expanded={open === date}
                aria-controls={open === date ? paneId : undefined}
                onClick={() => setOpen(open === date ? null : date)}
              >
                <span className="outlook__name" aria-hidden="true">
                  {plate.weekday}
                </span>
                <span className="outlook__date" aria-hidden="true">
                  {plate.day}
                </span>
                <span className="outlook__word" aria-hidden="true">
                  {SHORT[kind][0]}
                </span>
                {SHORT[kind][1] && (
                  <span className="outlook__why" aria-hidden="true">
                    {SHORT[kind][1]}
                  </span>
                )}
                <span className="sr-only">
                  {`${formatTrackDate(date)}: ${OUTLOOK_WORDS[kind]}`}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {shown && (
        <DayWhy
          id={paneId}
          day={shown}
          rain={rainDays.find((d) => d.date === shown.date)}
          chance={chances.find((c) => c.date === shown.date)}
          onClose={() => setOpen(null)}
        />
      )}
      <p className="muted outlook__note">{OutlookWords.NOTE}</p>
    </section>
  )
}

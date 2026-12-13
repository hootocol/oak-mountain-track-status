import {
  OUTLOOK_WORDS,
  OutlookKind,
  outlookDays,
  type PlannedDay,
} from '../../shared/outlook'
import { openChances } from '../../shared/trackDrying'
import { datePlate, formatTrackDate } from '../../shared/trackTime'
import type { WeatherState } from '../useWeather'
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
  const chances =
    typeof weather === 'object' ? openChances(weather.rainDays, today) : []
  const days = outlookDays(today, chances, planned)

  return (
    <section className="panel outlook" aria-labelledby="outlook-heading">
      <h2 id="outlook-heading">{OutlookWords.HEADING}</h2>
      <ol className="outlook__days" aria-label={OutlookWords.LIST}>
        {days.map(({ date, kind }) => {
          const plate = datePlate(date)
          return (
            <li key={date} className={`outlook__day outlook__day--${kind}`}>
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
            </li>
          )
        })}
      </ol>
      <p className="muted outlook__note">{OutlookWords.NOTE}</p>
    </section>
  )
}

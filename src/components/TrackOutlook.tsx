import { useId, useState, type ReactNode } from 'react'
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
import { CloseIcon, PencilIcon } from './icons'
import { MotoBot } from './MotoBot'
import { AdminOutlookWords, OutlookWords } from './outlookWords'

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

/**
 * What's behind one day's forecast (user, 2026-12-13): the weather, and
 * whether the track set it. The admin's (user, 2026-12-20) also gives the
 * sun and wind, which change how much rain closes the track, and its
 * choices at the bottom.
 */
export function DayWhy({
  id,
  day,
  rain,
  chance,
  onClose,
  forStaff = false,
  children,
}: {
  id: string
  day: OutlookDay
  rain: RainDay | undefined
  chance: DayChance | undefined
  onClose: () => void
  forStaff?: boolean
  children?: ReactNode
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
        forStaff &&
          rain.sunHours !== null &&
          AdminOutlookWords.SUN(Math.round(rain.sunHours)),
        forStaff &&
          rain.windMph !== null &&
          AdminOutlookWords.WIND(Math.round(rain.windMph)),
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
      {day.isSet && (
        <p>
          {(forStaff ? AdminOutlookWords.YOU_SET : OutlookWords.SET)(
            OUTLOOK_WORDS[day.kind],
          )}
        </p>
      )}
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
      {children}
    </div>
  )
}

/**
 * The row of day tiles (user, 2026-12-13), one opened at a time. On the
 * admin page a day the operator set is marked, so it's never taken for the
 * weather's guess (user, 2026-12-20).
 */
export function OutlookRow({
  days,
  label,
  open,
  paneId,
  onToggle,
  forStaff = false,
}: {
  days: readonly OutlookDay[]
  label: string
  open: string | null
  paneId: string
  onToggle: (date: string) => void
  forStaff?: boolean
}) {
  return (
    <ol className="outlook__days" aria-label={label}>
      {days.map(({ date, kind, isSet }) => {
        const plate = datePlate(date)
        const marked = forStaff && isSet
        return (
          <li key={date}>
            <button
              type="button"
              className={`outlook__day outlook__day--${kind}${marked ? ' outlook__day--set' : ''}`}
              aria-expanded={open === date}
              aria-controls={open === date ? paneId : undefined}
              onClick={() => onToggle(date)}
            >
              {marked && (
                <span className="outlook__set" aria-hidden="true">
                  <PencilIcon />
                </span>
              )}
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
                {`${formatTrackDate(date)}: ${OUTLOOK_WORDS[kind]}${marked ? `, ${AdminOutlookWords.SET_BY_YOU}` : ''}`}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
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
      <p className="outlook__lede">{OutlookWords.LEDE}</p>
      <OutlookRow
        days={days}
        label={OutlookWords.LIST}
        open={open}
        paneId={paneId}
        onToggle={(date) => setOpen(open === date ? null : date)}
      />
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

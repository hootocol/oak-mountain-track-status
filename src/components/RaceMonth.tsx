import { clinicsPhrase, hasClinics } from '../../shared/clinics'
import { MakeupWords, isMakeup, raceName, raceOff } from '../../shared/races'
import { isRaceOn, type Race } from '../../shared/track'
import { formatTrackDate } from '../../shared/trackTime'
import { WEEKDAYS, type Month } from '../useMonth'
import { MonthHead } from './MonthHead'

/** `'Saturday, December 19, race: Gold Cup with a free clinic'`, and `' (cancelled)'` when it's off. */
function raceDayLabel(race: Race): string {
  const off = raceOff(race)
  // "…, makeup race", not "…, race: Makeup race" (review, 2026-12-15).
  const what =
    race.name === null
      ? isMakeup(race)
        ? MakeupWords.RACE.toLowerCase()
        : 'race'
      : `race: ${raceName(race)}`
  const clinics = hasClinics(race)
    ? ` with a ${clinicsPhrase(race.clinics).toLowerCase()}`
    : ''
  return `${formatTrackDate(race.date)}, ${what}${clinics}${off ? ` (${off[0].toLowerCase()}${off.slice(1)})` : ''}`
}

/**
 * A month of race days; a race day opens its details. Given `onAdd`, each day
 * from today without a race is a button too, to add one.
 */
export function RaceMonth({
  month,
  races,
  today,
  onOpen,
  onAdd,
  busy = false,
  Heading = 'h2',
}: {
  month: Month
  races: Race[]
  today: string
  onOpen: (race: Race) => void
  onAdd?: (date: string) => void
  busy?: boolean
  Heading?: 'h2' | 'h3'
}) {
  const { title, isThisMonth, cells, step } = month
  const byDate = new Map(races.map((race) => [race.date, race]))
  return (
    <div className="month">
      <MonthHead
        title={title}
        isThisMonth={isThisMonth}
        step={step}
        Heading={Heading}
      />
      <div className="month__grid">
        {WEEKDAYS.map((d) => (
          <span key={d} className="month__weekday" aria-hidden="true">
            {d.slice(0, 1)}
          </span>
        ))}
        {cells.map((date, i) => {
          if (date === null) return <span key={`blank-${i}`} />
          const race = byDate.get(date)
          const day = Number(date.slice(8))
          const past = date < today
          const isToday = date === today ? ' month__day--today' : ''
          if (race) {
            return (
              <button
                key={date}
                type="button"
                className={`month__day month__day--race${isRaceOn(race) ? '' : ' month__day--off'}${hasClinics(race) ? ' month__day--clinic' : ''}${isToday}`}
                aria-label={raceDayLabel(race)}
                disabled={busy}
                onClick={() => onOpen(race)}
              >
                {day}
                <span
                  className={`month__race${isMakeup(race) ? ' month__race--makeup' : ''}`}
                  aria-hidden="true"
                >
                  {isMakeup(race) ? MakeupWords.DAY : 'Race'}
                </span>
              </button>
            )
          }
          if (onAdd && !past) {
            return (
              <button
                key={date}
                type="button"
                className={`month__day month__day--open${isToday}`}
                aria-label={`${formatTrackDate(date)}: add a race`}
                disabled={busy}
                onClick={() => onAdd(date)}
              >
                {day}
              </button>
            )
          }
          return (
            <span
              key={date}
              className={`month__day${past ? ' month__day--past' : ''}${isToday}`}
            >
              {day}
            </span>
          )
        })}
      </div>
      <p className="month__key" aria-hidden="true">
        <span className="month__key-race">Race</span>
        <span className="month__key-clinic">Free clinics first</span>
      </p>
    </div>
  )
}

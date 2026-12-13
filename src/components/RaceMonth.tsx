import { raceOff } from '../../shared/races'
import { isRaceOn, type Race } from '../../shared/track'
import { formatTrackDate } from '../../shared/trackTime'
import { WEEKDAYS, type Month } from '../useMonth'
import { MonthHead } from './MonthHead'

/** `'Saturday, December 19, race: Gold Cup with a free clinic'`, and `' (cancelled)'` when it's off. */
function raceDayLabel(race: Race): string {
  const off = raceOff(race)
  return `${formatTrackDate(race.date)}, race${race.name ? `: ${race.name}` : ''}${race.clinic ? ' with a free clinic' : ''}${off ? ` (${off[0].toLowerCase()}${off.slice(1)})` : ''}`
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
  markNamed = false,
  Heading = 'h2',
}: {
  month: Month
  races: Race[]
  today: string
  onOpen: (race: Race) => void
  onAdd?: (date: string) => void
  busy?: boolean
  /** Mark named races (Gold Cup, ...) apart from local ones. */
  markNamed?: boolean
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
                className={`month__day month__day--race${isRaceOn(race) ? '' : ' month__day--off'}${race.clinic ? ' month__day--clinic' : ''}${markNamed && race.name ? ' month__day--named' : ''}${isToday}`}
                aria-label={raceDayLabel(race)}
                disabled={busy}
                onClick={() => onOpen(race)}
              >
                {day}
                <span className="month__race" aria-hidden="true">
                  Race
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
        {markNamed && <span className="month__key-named">Named race</span>}
        <span className="month__key-clinic">Free clinic first</span>
      </p>
    </div>
  )
}

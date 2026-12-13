import type { Race } from '../../shared/track'
import { formatTrackDate, saturdaysIn } from '../../shared/trackTime'
import { WEEKDAYS, useMonth } from '../useMonth'
import { MonthHead } from './MonthHead'

interface Props {
  races: Race[]
  today: string
  busy: boolean
  onToggle: (date: string) => void
  onAddDates: (dates: string[], monthLabel: string) => void
}

/** A month at a time: tap a date to add or remove its race (D6). */
export function RaceCalendar({
  races,
  today,
  busy,
  onToggle,
  onAddDates,
}: Props) {
  const { year, month, title, isThisMonth, cells, step } = useMonth(today)
  const raceDates = new Set(races.map((r) => r.date))
  const name = title.split(' ')[0]

  return (
    <div className="calendar">
      <MonthHead
        title={title}
        isThisMonth={isThisMonth}
        step={step}
        Heading="h3"
      />
      <div className="calendar__grid">
        {WEEKDAYS.map((d) => (
          <span key={d} className="calendar__weekday" aria-hidden="true">
            {d}
          </span>
        ))}
        {cells.map((date, i) =>
          date === null ? (
            <span key={`blank-${i}`} />
          ) : (
            <button
              key={date}
              type="button"
              className={`calendar__day${i % 7 === 6 ? ' calendar__day--saturday' : ''}`}
              aria-pressed={raceDates.has(date)}
              aria-label={`${formatTrackDate(date)}${raceDates.has(date) ? ', race' : ''}`}
              disabled={busy || date < today}
              onClick={() => onToggle(date)}
            >
              {Number(date.slice(8))}
            </button>
          ),
        )}
      </div>
      <button
        type="button"
        className="button button--quiet"
        disabled={busy}
        onClick={() =>
          onAddDates(
            saturdaysIn(year, month).filter(
              (d) => d >= today && !raceDates.has(d),
            ),
            name,
          )
        }
      >
        Add a race every Saturday in {name}
      </button>
    </div>
  )
}

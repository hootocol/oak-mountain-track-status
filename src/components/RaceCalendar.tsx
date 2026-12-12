import { useState } from 'react'
import type { Race } from '../../shared/track'
import { formatTrackDate, saturdaysIn } from '../../shared/trackTime'

const monthName = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  month: 'long',
  year: 'numeric',
})
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

interface Props {
  races: Race[]
  today: string
  busy: boolean
  onToggle: (date: string) => void
  onAddDates: (dates: string[], monthLabel: string) => void
}

const pad = (n: number) => String(n).padStart(2, '0')

/** A month at a time: tap a date to add or remove its race (D6). */
export function RaceCalendar({
  races,
  today,
  busy,
  onToggle,
  onAddDates,
}: Props) {
  const [year, setYear] = useState(Number(today.slice(0, 4)))
  const [month, setMonth] = useState(Number(today.slice(5, 7)))
  const raceDates = new Set(races.map((r) => r.date))
  const first = new Date(Date.UTC(year, month - 1, 1))
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const isThisMonth = `${year}-${pad(month)}` === today.slice(0, 7)
  const name = monthName.format(first).split(' ')[0]

  const step = (by: number) => {
    const next = new Date(Date.UTC(year, month - 1 + by, 1))
    setYear(next.getUTCFullYear())
    setMonth(next.getUTCMonth() + 1)
  }

  const cells: (string | null)[] = [
    ...Array<null>(first.getUTCDay()).fill(null),
    ...Array.from(
      { length: days },
      (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`,
    ),
  ]

  return (
    <div className="calendar">
      <div className="calendar__head">
        <button
          type="button"
          className="calendar__step"
          onClick={() => step(-1)}
          disabled={isThisMonth}
          aria-label="Previous month"
        >
          ‹
        </button>
        <h3 className="calendar__month">{monthName.format(first)}</h3>
        <button
          type="button"
          className="calendar__step"
          onClick={() => step(1)}
          aria-label="Next month"
        >
          ›
        </button>
      </div>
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

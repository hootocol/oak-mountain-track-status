import { useState, type TouchEvent } from 'react'
import {
  calendarMonths,
  dayNote,
  monthDays,
  monthSummary,
  type Closure,
} from '../../shared/closures'
import { formatMonth, trackDate } from '../../shared/trackTime'
import { OWN_SWIPE } from '../swipeTabs'

/** The days of the week, Sunday first, over the calendar's columns. */
const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** How far a finger has to move sideways for a swipe to change the month. */
const SWIPE_PX = 50

const monthName = (month: string) => formatMonth(`${month}-01`)

/** `'Nov'`, for an arrow. */
const shortMonth = (month: string) => monthName(month).slice(0, 3)

const LEGEND: { className: string; words: string }[] = [
  {
    className: 'cal__day--all cal__day--closed_wet',
    words: 'Wet track, all day',
  },
  {
    className: 'cal__day--part cal__day--closed_wet',
    words: 'Wet track, part of the day',
  },
  {
    className: 'cal__day--all cal__day--closed_track_work',
    words: 'Track work, all day',
  },
  {
    className: 'cal__day--part cal__day--closed_track_work',
    words: 'Track work, part of the day',
  },
  { className: 'cal__day--open', words: 'Open' },
  { className: 'cal__day--none', words: 'No record yet' },
]

/**
 * The closures a month at a time (user, 2026-12-30): each day closed all of
 * the riding day, part of it, or open, back through the last 12 months by
 * arrow or swipe. A tap on a day says what happened.
 */
export function ClosureCalendar({
  log,
  since,
}: {
  log: readonly Closure[]
  since: string | null
}) {
  // Read once, when the calendar opens: rendering again (a tap, a swipe)
  // keeps the same today.
  const [now] = useState(() => new Date())
  const today = trackDate(now)
  const months = calendarMonths(since, today)
  const [shown, setShown] = useState(months.length - 1)
  const [picked, setPicked] = useState<string | null>(null)
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null)
  const month = months[shown]
  const days = monthDays(log, month, since, now)
  const pickedDay = days.find((d) => d.date === picked) ?? null
  // Sunday is 0: the blank squares before the 1st.
  const blanks = new Date(`${month}-01T12:00:00Z`).getUTCDay()

  const go = (step: number) => {
    const to = shown + step
    if (to < 0 || to >= months.length) return
    setShown(to)
    setPicked(null)
  }

  const swiped = (event: TouchEvent) => {
    const end = event.changedTouches[0]
    if (!touch || !end) return
    const dx = end.clientX - touch.x
    const dy = end.clientY - touch.y
    setTouch(null)
    // A scroll down the page isn't a swipe.
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 2 * Math.abs(dy)) return
    go(dx < 0 ? 1 : -1)
  }

  const before = months[shown - 1]
  const after = months[shown + 1]
  return (
    <section className="cal-wrap" aria-labelledby="by-month">
      <h2 id="by-month">Month by month</h2>
      {/* Its swipes, from the header to the summary, change the month. */}
      <div
        className="cal"
        {...OWN_SWIPE}
        onTouchStart={(e) => {
          const start = e.changedTouches[0]
          if (start) setTouch({ x: start.clientX, y: start.clientY })
        }}
        onTouchEnd={swiped}
      >
        <div className="cal__top">
          <button
            type="button"
            className="cal__go"
            aria-label={monthName(before ?? previousMonth(month))}
            disabled={!before}
            onClick={() => go(-1)}
          >
            ‹ {shortMonth(before ?? previousMonth(month))}
          </button>
          <b className="cal__name">{monthName(month)}</b>
          <button
            type="button"
            className="cal__go"
            aria-label={monthName(after ?? nextMonth(month))}
            disabled={!after}
            onClick={() => go(1)}
          >
            {shortMonth(after ?? nextMonth(month))} ›
          </button>
        </div>
        <div className="cal__grid" role="group" aria-label={monthName(month)}>
          {WEEKDAYS.map((day, i) => (
            <span key={i} className="cal__weekday" aria-hidden="true">
              {day}
            </span>
          ))}
          {Array.from({ length: blanks }, (_, i) => (
            <span key={`blank-${i}`} />
          ))}
          {days.map((day) => (
            <button
              key={day.date}
              type="button"
              className={[
                'cal__day',
                `cal__day--${day.kind}`,
                day.reason && `cal__day--${day.reason}`,
                day.date === today && 'cal__day--today',
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={dayNote(day).slice(0, -1)}
              aria-pressed={day.date === picked}
              onClick={() => setPicked(day.date === picked ? null : day.date)}
            >
              {Number(day.date.slice(8))}
            </button>
          ))}
        </div>
        <p className="cal__sum">{monthSummary(days)}</p>
      </div>
      {pickedDay ? (
        <p className="cal__note" aria-live="polite">
          {dayNote(pickedDay)}
        </p>
      ) : (
        <p className="cal__note cal__note--hint" aria-live="polite">
          Tap a day to see what happened.
        </p>
      )}
      <ul className="cal__legend" aria-label="What the colors mean">
        {LEGEND.map(({ className, words }) => (
          <li key={words}>
            <span className={`cal__key ${className}`} aria-hidden="true" />
            {words}
          </li>
        ))}
      </ul>
      <p className="muted">
        Swipe or use the arrows to go back through the last 12 months. A day
        runs 8 am to 7 pm; a closure only overnight leaves the day open.
      </p>
    </section>
  )
}

/** The month before, `YYYY-MM`, for an arrow with nowhere to go. */
function previousMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

function nextMonth(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}

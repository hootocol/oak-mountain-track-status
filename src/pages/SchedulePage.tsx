import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CALENDAR_PATH, raceCalendarPath } from '../../shared/calendarFeed'
import { NEW_RIDERS_INVITE, entryPhrase } from '../../shared/races'
import type { Race } from '../../shared/track'
import { formatMonth, formatTrackDate, trackDate } from '../../shared/trackTime'
import { CalendarIcon } from '../components/icons'
import { TimeSlots } from '../components/TimeSlots'
import { raceSlots } from '../raceSlots'
import { MonthHead } from '../components/MonthHead'
import {
  ClinicTag,
  DatePlate,
  NoRacesYet,
  PracticeNote,
  RaceAbout,
} from '../components/UpcomingRaces'
import { DIRECTIONS } from '../directions'
import { useNow } from '../useNow'
import { WEEKDAYS, useMonth } from '../useMonth'
import { useTrack } from '../useTrack'

const View = { LIST: 'list', CALENDAR: 'calendar' } as const
type View = (typeof View)[keyof typeof View]

/** Each race under its month, in date order. */
function RaceList({ races }: { races: Race[] }) {
  const months = new Map<string, Race[]>()
  for (const race of races) {
    const name = formatMonth(race.date)
    months.set(name, [...(months.get(name) ?? []), race])
  }
  return (
    <>
      {[...months].map(([name, inMonth]) => (
        <section key={name}>
          <h2 className="race-schedule__month">{name}</h2>
          <ol className="race-schedule__races" aria-label={`Races in ${name}`}>
            {inMonth.map((race) => (
              <li key={race.date} className="race-schedule__race race-card">
                <DatePlate date={race.date} />
                <div>
                  <h3>
                    {formatTrackDate(race.date)}
                    {race.clinic && <ClinicTag />}
                  </h3>
                  <RaceAbout race={race} />
                </div>
                <TimeSlots slots={raceSlots(race)} label="Times" />
              </li>
            ))}
          </ol>
        </section>
      ))}
    </>
  )
}

/** A month at a time; a race day opens its details. */
function RaceMonth({
  races,
  today,
  onOpen,
}: {
  races: Race[]
  today: string
  onOpen: (race: Race) => void
}) {
  const { title, isThisMonth, cells, step } = useMonth(today)
  const byDate = new Map(races.map((race) => [race.date, race]))
  return (
    <div className="month">
      <MonthHead
        title={title}
        isThisMonth={isThisMonth}
        step={step}
        Heading="h2"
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
          const past = date < today ? ' month__day--past' : ''
          const isToday = date === today ? ' month__day--today' : ''
          if (!race) {
            return (
              <span key={date} className={`month__day${past}${isToday}`}>
                {day}
              </span>
            )
          }
          return (
            <button
              key={date}
              type="button"
              className={`month__day month__day--race${race.clinic ? ' month__day--clinic' : ''}${isToday}`}
              aria-label={`${formatTrackDate(date)}, race${race.name ? `: ${race.name}` : ''}${race.clinic ? ' with a free clinic' : ''}`}
              onClick={() => onOpen(race)}
            >
              {day}
              <span className="month__race" aria-hidden="true">
                Race
              </span>
            </button>
          )
        })}
      </div>
      <p className="month__key" aria-hidden="true">
        <span className="month__key-race">Race</span>
        <span className="month__key-clinic">Free clinic first</span>
      </p>
    </div>
  )
}

/**
 * A race day's details, over the calendar. The sheet sits outside the page, and
 * everything else on the screen is inert while it's open, so neither Tab nor a
 * screen reader can wander behind it.
 */
function RaceDetails({ race, onClose }: { race: Race; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    const behind = [...document.body.children].filter(
      (el): el is HTMLElement =>
        el instanceof HTMLElement &&
        el !== sheet.current &&
        !el.hasAttribute('inert'),
    )
    for (const el of behind) el.setAttribute('inert', '')
    close.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      for (const el of behind) el.removeAttribute('inert')
      opener?.focus()
    }
  }, [onClose])

  return createPortal(
    <div className="sheet" ref={sheet}>
      <div className="sheet__scrim" onClick={onClose} aria-hidden="true" />
      <div
        className="sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-heading"
      >
        <div className="sheet__head">
          <div>
            <h2 id="sheet-heading">{race.name ?? 'Race day'}</h2>
            <p className="sheet__date">{formatTrackDate(race.date)}</p>
          </div>
          <button
            ref={close}
            type="button"
            className="sheet__close"
            onClick={onClose}
          >
            Close
          </button>
        </div>
        <TimeSlots slots={raceSlots(race)} label="Times" />
        {race.fee !== null && (
          <p className="sheet__entry">{entryPhrase(race.fee)}</p>
        )}
        {race.clinic && <p className="sheet__invite">{NEW_RIDERS_INVITE}</p>}
        <a className="button button--plate" href={raceCalendarPath(race.date)}>
          Add to my calendar
        </a>
        <a className="button" href={DIRECTIONS}>
          Directions to the track
        </a>
      </div>
    </div>,
    document.body,
  )
}

/** Subscribe once; the phone keeps up as races change (D21). */
function Subscribe() {
  const feed = `webcal://${window.location.host}${CALENDAR_PATH}`
  return (
    <section className="subscribe" aria-labelledby="subscribe-heading">
      <CalendarIcon />
      <div>
        <h2 id="subscribe-heading">Add races to your calendar</h2>
        <p>
          Subscribe once, and your phone keeps the races up to date when they
          change.
        </p>
        <div className="subscribe__links">
          <a className="button button--plate" href={feed}>
            iPhone or Mac
          </a>
          <a
            className="button button--ghost"
            href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(feed)}`}
          >
            Google Calendar
          </a>
        </div>
      </div>
    </section>
  )
}

/** Every race ahead, as a list or a month calendar. */
export function SchedulePage() {
  const { reply, error } = useTrack()
  const today = trackDate(useNow())
  const [view, setView] = useState<View>(View.LIST)
  const [open, setOpen] = useState<Race | null>(null)
  // Stable, so the details don't take the focus again on every render.
  const closeDetails = useCallback(() => setOpen(null), [])
  const races = reply?.races ?? null

  return (
    <div className="race-schedule">
      <div className="page-top">
        <h1>Race schedule</h1>
        <p>Practice & registration first, racing right after.</p>
        <div className="toggle" role="group" aria-label="Show the races as">
          <button
            type="button"
            aria-pressed={view === View.LIST}
            onClick={() => setView(View.LIST)}
          >
            List
          </button>
          <button
            type="button"
            aria-pressed={view === View.CALENDAR}
            onClick={() => setView(View.CALENDAR)}
          >
            Calendar
          </button>
        </div>
      </div>
      <div className="page">
        {error && races === null ? (
          <p role="alert">{error}</p>
        ) : (
          <NoRacesYet races={races} />
        )}
        {races &&
          races.length > 0 &&
          (view === View.LIST ? (
            <RaceList races={races} />
          ) : (
            <RaceMonth races={races} today={today} onOpen={setOpen} />
          ))}
        <Subscribe />
        <PracticeNote />
      </div>
      {open && <RaceDetails race={open} onClose={closeDetails} />}
    </div>
  )
}

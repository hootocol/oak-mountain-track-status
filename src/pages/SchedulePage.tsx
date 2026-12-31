import { useState } from 'react'
import { CALENDAR_PATH, raceCalendarPath } from '../../shared/calendarFeed'
import { clinicsPhrase, hasClinics } from '../../shared/clinics'
import {
  NEW_RIDERS_INVITE,
  isMakeup,
  makeupNote,
  pointsPhrase,
  raceName,
} from '../../shared/races'
import { RaceState, isRaceOn, type Race } from '../../shared/track'
import { formatMonth, formatTrackDate, trackDate } from '../../shared/trackTime'
import { BikeIcon, CalendarIcon } from '../components/icons'
import { TimeSlots } from '../components/TimeSlots'
import { raceSlots } from '../raceSlots'
import { RaceMonth } from '../components/RaceMonth'
import { Sheet } from '../components/Sheet'
import {
  DatePlate,
  EntryFee,
  MembershipNote,
  NoRacesYet,
  PracticeNote,
  RaceAbout,
  RaceOffNote,
} from '../components/UpcomingRaces'
import { DIRECTIONS } from '../directions'
import {
  CLINIC_DATES,
  Path,
  ScheduleQuery,
  replacePath,
  useSearch,
} from '../navigation'
import { ScheduleWords } from './scheduleWords'
import { useNow } from '../useNow'
import { CantReach } from '../components/CantReach'
import { useMonth } from '../useMonth'
import { useTrack } from '../useTrack'

/** Across the top of a race with clinics first (D19, D54). */
const clinicDay = (race: Race) =>
  `${clinicsPhrase(race.clinics)}, all riders welcome`

/**
 * Clinic days only, from the address: "See the clinic dates" opens it so,
 * and the tab or a swipe, to the bare schedule, shows every race. Read from
 * the address rather than once, as a swipe keeps this page open beside the
 * one shown.
 */
function useClinicsOnly() {
  const on =
    new URLSearchParams(useSearch()).get(ScheduleQuery.SHOW) ===
    ScheduleQuery.CLINICS
  // In place, so Back still leaves the page and a reload shows the same.
  const toggle = () => replacePath(on ? Path.SCHEDULE : CLINIC_DATES)
  return [on, toggle] as const
}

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
            {inMonth.map((race) => {
              const isClinicDay = hasClinics(race) && isRaceOn(race)
              return (
                <li
                  key={race.date}
                  className={`race-schedule__race race-card${isClinicDay ? ' race-card--clinic' : ''}`}
                >
                  {isClinicDay && (
                    <p className="race-card__clinic">
                      <BikeIcon />
                      {clinicDay(race)}
                    </p>
                  )}
                  <DatePlate
                    date={race.date}
                    postponed={race.state === RaceState.POSTPONED}
                  />
                  <div>
                    <h3>{formatTrackDate(race.date)}</h3>
                    <RaceAbout race={race} />
                  </div>
                  {isRaceOn(race) ? (
                    <TimeSlots slots={raceSlots(race)} label="Times" />
                  ) : (
                    <RaceOffNote race={race} />
                  )}
                </li>
              )
            })}
          </ol>
        </section>
      ))}
    </>
  )
}

/** A race day's details, over the calendar. */
function RaceDetails({ race, onClose }: { race: Race; onClose: () => void }) {
  return (
    <Sheet
      heading={raceName(race) ?? 'Race day'}
      subheading={formatTrackDate(race.date)}
      onClose={onClose}
    >
      {isMakeup(race) && <p className="sheet__entry">{makeupNote(race)}</p>}
      {isRaceOn(race) ? (
        <>
          <TimeSlots slots={raceSlots(race)} label="Times" />
          <p className="sheet__entry">{pointsPhrase(race.points)}</p>
          {race.fee !== null && (
            <>
              <p className="sheet__entry">
                <EntryFee fee={race.fee} />
              </p>
              <MembershipNote />
            </>
          )}
          {hasClinics(race) && (
            <p className="sheet__invite">{NEW_RIDERS_INVITE}</p>
          )}
          <a
            className="button button--plate"
            href={raceCalendarPath(race.date)}
          >
            Add to my calendar
          </a>
        </>
      ) : (
        <RaceOffNote race={race} />
      )}
      <a className="button" href={DIRECTIONS}>
        Directions to the track
      </a>
    </Sheet>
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
  const { reply, error, checkedAt, retry } = useTrack({ remember: true })
  const now = useNow()
  const today = trackDate(now)
  const [view, setView] = useState<View>(View.LIST)
  const [open, setOpen] = useState<Race | null>(null)
  const month = useMonth(today)
  const [clinicsOnly, toggleClinics] = useClinicsOnly()
  const all = reply?.races ?? null
  const races = all && clinicsOnly ? all.filter(hasClinics) : all

  return (
    <div className="race-schedule">
      <div className="page-top">
        <h1>Race schedule</h1>
        <p>Practice & registration first, racing right after.</p>
        {/* Beside the view toggle, so it adds no height (user, 2026-12-16). */}
        <div className="race-schedule__controls">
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
          <button
            type="button"
            className="clinics-only"
            aria-pressed={clinicsOnly}
            onClick={toggleClinics}
          >
            <BikeIcon />
            {ScheduleWords.CLINICS}
          </button>
        </div>
      </div>
      <div className="page">
        <CantReach
          error={error}
          checkedAt={reply ? checkedAt : null}
          now={now}
          onRetry={retry}
        />
        {clinicsOnly && races !== null && races.length === 0 ? (
          <p className="muted">{ScheduleWords.NO_CLINICS}</p>
        ) : (
          !(error && races === null) && <NoRacesYet races={races} />
        )}
        {races &&
          races.length > 0 &&
          (view === View.LIST ? (
            <>
              <RaceList races={races} />
              <MembershipNote />
            </>
          ) : (
            <RaceMonth
              month={month}
              races={races}
              today={today}
              onOpen={setOpen}
            />
          ))}
        <Subscribe />
        <PracticeNote />
      </div>
      {open && <RaceDetails race={open} onClose={() => setOpen(null)} />}
    </div>
  )
}

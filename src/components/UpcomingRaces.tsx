import { USUAL_PRACTICE } from '../../shared/practice'
import { entryPhrase } from '../../shared/races'
import type { Race } from '../../shared/track'
import {
  clockWindow,
  datePlate,
  formatShortDate,
  formatTrackDate,
  practiceWindow,
} from '../../shared/trackTime'
import { Path } from '../navigation'
import { Link } from '../router'
import { raceSlots } from '../raceSlots'
import { TimeSlots } from './TimeSlots'

/** The next race in full, then a couple more; the rest are on the schedule. */
const SHOWN = 3

/** A race date as a BMX number plate. */
export function DatePlate({
  date,
  big,
  month: withMonth,
}: {
  date: string
  big?: boolean
  /** Show the month on a small plate too; a big plate always has it. */
  month?: boolean
}) {
  const { weekday, day, month } = datePlate(date)
  return (
    <p className={big ? 'plate plate--big' : 'plate'} aria-hidden="true">
      <span className="plate__weekday">{weekday}</span>
      <span className="plate__day">{day}</span>
      {(big || withMonth) && <span className="plate__month">{month}</span>}
    </p>
  )
}

/** Marks a race with a clinic before it; the space keeps it apart when read aloud. */
export function ClinicTag() {
  return (
    <>
      {' '}
      <span className="tag">Free clinic</span>{' '}
    </>
  )
}

/** A race's name and what entry costs, when they're set. */
export function RaceAbout({ race }: { race: Race }) {
  if (race.name === null && race.fee === null) return null
  return (
    <p className="race-card__about">
      {race.name && <strong>{race.name}</strong>}
      {race.name && race.fee !== null && ' '}
      {race.fee !== null && <span>{entryPhrase(race.fee)}</span>}
    </p>
  )
}

/** While the races load, or when there are none. */
export function NoRacesYet({ races }: { races: Race[] | null }) {
  if (races === null) return <p className="muted">Loading the schedule…</p>
  return races.length === 0 ? (
    <p className="muted">No races on the schedule yet.</p>
  ) : null
}

export function UpcomingRaces({
  races,
  today,
}: {
  races: Race[] | null
  today: string
}) {
  const [next, ...later] = races?.slice(0, SHOWN) ?? []
  return (
    <section className="next-race" aria-labelledby="races-heading">
      <h2 id="races-heading">Next race</h2>
      {!next ? (
        <NoRacesYet races={races} />
      ) : (
        <>
          <ol className="next-race__list" aria-label="Races coming up">
            <li className="next-race__first race-card">
              <DatePlate date={next.date} big />
              <div>
                <h3>
                  {next.date === today ? 'Today' : formatTrackDate(next.date)}
                </h3>
                <RaceAbout race={next} />
              </div>
              <TimeSlots slots={raceSlots(next)} label="Times" />
            </li>
            {later.map((race) => (
              <li key={race.date} className="next-race__later">
                <span className="next-race__date">
                  {formatShortDate(race.date)}
                  {race.name && (
                    <span className="next-race__name"> {race.name}</span>
                  )}
                </span>
                <span className="next-race__times">
                  {race.clinic && <ClinicTag />}
                  Practice {practiceWindow(race)}
                </span>
              </li>
            ))}
          </ol>
        </>
      )}
      <Link to={Path.SCHEDULE} className="button">
        See the full schedule
      </Link>
    </section>
  )
}

export function PracticeNote() {
  return (
    <section className="panel" aria-labelledby="practice-heading">
      <h2 id="practice-heading">Practice</h2>
      <p>
        Practice is most {USUAL_PRACTICE.day}s,{' '}
        {clockWindow(USUAL_PRACTICE.start, USUAL_PRACTICE.end)}, announced here
        on the day.
      </p>
    </section>
  )
}

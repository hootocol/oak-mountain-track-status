import { Fragment } from 'react'
import { clinicKinds, clinicTag } from '../../shared/clinics'
import { USUAL_PRACTICE } from '../../shared/practice'
import {
  LOANERS,
  MEMBERSHIP_NOTE,
  NOTE_MARK,
  RIDER_GEAR,
  entryPhrase,
  makeupNote,
  pointsPhrase,
  PRACTICE_SHORT,
  RaceWords,
  raceName,
  raceOff,
} from '../../shared/races'
import { RaceState, isRaceOn, type Race } from '../../shared/track'
import {
  clockWindow,
  datePlate,
  formatClock,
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
  postponed,
}: {
  date: string
  big?: boolean
  /** Show the month on a small plate too; a big plate always has it. */
  month?: boolean
  /** Shaded, so a postponed race stands out (user, 2026-12-15). */
  postponed?: boolean
}) {
  const { weekday, day, month } = datePlate(date)
  const className = `plate${big ? ' plate--big' : ''}${postponed ? ' plate--postponed' : ''}`
  return (
    <p className={className} aria-hidden="true">
      <span className="plate__weekday">{weekday}</span>
      <span className="plate__day">{day}</span>
      {(big || withMonth) && <span className="plate__month">{month}</span>}
    </p>
  )
}

/** A tag for each kind of clinic a race has (D54); the spaces keep them apart when read aloud. */
export function ClinicTags({ race }: { race: Race }) {
  return clinicKinds(race.clinics).map((kind) => (
    <Fragment key={kind}>
      {' '}
      <span className="tag">{clinicTag(kind)}</span>{' '}
    </Fragment>
  ))
}

/** Why a race is off, in place of its times (D27). */
export function RaceOffNote({ race }: { race: Race }) {
  const off = raceOff(race)
  return off && <p className="race-off">{off}</p>
}

/**
 * Under a race's date: its name ("Local race" when it has none), then its
 * points and what entry costs, each on its own line (user, 2026-12-15);
 * neither points nor fee for a race that's off, which says why instead.
 */
export function RaceAbout({ race }: { race: Race }) {
  const on = isRaceOn(race)
  const fee = on ? race.fee : null
  // Empty from a server rolled back to before points.
  const points = pointsPhrase(race.points)
  // A makeup says so, and which race it makes up (D42).
  const name = raceName(race)
  const note = makeupNote(race)
  return (
    <>
      <p className="race-card__name">{name ?? RaceWords.LOCAL}</p>
      {on && (points || fee !== null) && (
        <p className="race-card__about">
          {/* Each part keeps to one line, the dot with the fee after it. */}
          <span className="race-card__terms">
            {points && <span className="race-card__terms-part">{points}</span>}
            {points && fee !== null && ' '}
            {fee !== null && (
              <span className="race-card__terms-part">
                {points && '· '}
                <EntryFee fee={fee} />
              </span>
            )}
          </span>
        </p>
      )}
      {note && <p className="race-card__makeup">{note}</p>}
    </>
  )
}

/** `Entry $35*`, the mark pointing to the membership note. */
export function EntryFee({ fee }: { fee: number }) {
  return (
    <span>
      {entryPhrase(fee)}
      <span className="note-mark">{NOTE_MARK}</span>
    </span>
  )
}

/** What the mark on an entry fee means, under the races. */
export function MembershipNote() {
  return (
    <p className="membership-note">
      <span className="note-mark">{NOTE_MARK}</span> {MEMBERSHIP_NOTE}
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

/**
 * A race after the next one: its date and points, its name, then practice &
 * registration (P/R), then when racing starts, each on its own line, the
 * labels bold (user, 2026-12-14; 2026-12-15); or why it's off.
 */
function LaterRace({ race }: { race: Race }) {
  const off = raceOff(race)
  const points = pointsPhrase(race.points)
  const name = raceName(race)
  return (
    <li className="next-race__later">
      {/* The date and points on top, then the name (user, 2026-12-15). */}
      <span className="next-race__date">
        {formatShortDate(race.date)}
        {!off && points && ` · ${points}`}
      </span>
      {/* Its clinics by its name, not among the times (user, 2026-12-31). */}
      <span className="next-race__name">
        {name ?? RaceWords.LOCAL}
        {!off && <ClinicTags race={race} />}
      </span>
      {off ? (
        <span className="next-race__times race-off">{off}</span>
      ) : (
        <>
          <span className="next-race__times">
            <b>
              <abbr title={RaceWords.PRACTICE} aria-hidden="true">
                {PRACTICE_SHORT}
              </abbr>
              <span className="sr-only">{RaceWords.PRACTICE}</span>
            </b>{' '}
            {practiceWindow(race)}
          </span>
          <span className="next-race__times">
            <b>{RaceWords.RACING}</b> {formatClock(race.practiceEnd)}
          </span>
        </>
      )}
    </li>
  )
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
              <DatePlate
                date={next.date}
                big
                postponed={next.state === RaceState.POSTPONED}
              />
              <div>
                <h3>
                  {next.date === today ? 'Today' : formatTrackDate(next.date)}
                </h3>
                <RaceAbout race={next} />
              </div>
              {isRaceOn(next) ? (
                <TimeSlots slots={raceSlots(next)} label="Times" />
              ) : (
                <RaceOffNote race={next} />
              )}
            </li>
            {later.map((race) => (
              <LaterRace key={race.date} race={race} />
            ))}
          </ol>
          <MembershipNote />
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
      <p>{RIDER_GEAR}</p>
      <p>{LOANERS}.</p>
    </section>
  )
}

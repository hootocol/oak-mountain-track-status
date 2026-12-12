import { USUAL_PRACTICE } from '../../shared/practice'
import { CLINIC_COACH } from '../../shared/races'
import type { Race } from '../../shared/track'
import {
  clockWindow,
  formatTrackDate,
  practiceWindow,
} from '../../shared/trackTime'

const SHOWN = 8

export function UpcomingRaces({
  races,
  today,
}: {
  races: Race[] | null
  today: string
}) {
  const shown = races?.slice(0, SHOWN) ?? []
  return (
    <section className="panel" aria-labelledby="races-heading">
      <h2 id="races-heading">Coming up</h2>
      <p>
        Practice is most {USUAL_PRACTICE.day}s,{' '}
        {clockWindow(USUAL_PRACTICE.start, USUAL_PRACTICE.end)}, announced here
        on the day.
      </p>
      {races === null ? (
        <p className="muted">Loading the schedule…</p>
      ) : races.length === 0 ? (
        <p className="muted">No races on the schedule yet.</p>
      ) : (
        <>
          {shown.some((race) => race.clinic) && (
            <p>
              New to BMX? Come to a free clinic with {CLINIC_COACH}, then race
              the same day. Your first race is free, and we have loaner bikes
              and helmets.
            </p>
          )}
          <ol className="races" aria-label="Races coming up">
            {shown.map((race) => (
              <li
                key={race.date}
                className={race.date === today ? 'race race--today' : 'race'}
              >
                <p className="race__date">
                  {race.date === today ? 'Today' : formatTrackDate(race.date)}
                </p>
                <p className="race__times">
                  {race.clinic
                    ? `Free clinic with ${CLINIC_COACH} ${clockWindow(race.clinic.start, race.clinic.end)}, then practice & registration`
                    : 'Practice & registration'}{' '}
                  {practiceWindow(race)}, racing right after
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  )
}

import type { Race } from '../../shared/track'
import { formatTrackDate, practiceWindow } from '../../shared/trackTime'

const SHOWN = 8

export function UpcomingRaces({
  races,
  today,
}: {
  races: Race[] | null
  today: string
}) {
  return (
    <section className="panel" aria-labelledby="races-heading">
      <h2 id="races-heading">Coming up</h2>
      {races === null ? (
        <p className="muted">Loading the schedule…</p>
      ) : races.length === 0 ? (
        <p className="muted">No races on the schedule yet.</p>
      ) : (
        <ol className="races" aria-label="Races coming up">
          {races.slice(0, SHOWN).map((race) => (
            <li
              key={race.date}
              className={race.date === today ? 'race race--today' : 'race'}
            >
              <p className="race__date">
                {race.date === today ? 'Today' : formatTrackDate(race.date)}
              </p>
              <p className="race__times">
                Practice & registration {practiceWindow(race)}, racing right
                after
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

import type { StatusChange, TrackViewState } from '../../shared/track'
import { practiceWhen } from '../../shared/practice'
import { CLINIC_COACH } from '../../shared/races'
import { CLOSURE_REASON, TrackView } from '../../shared/track'
import {
  clockWindow,
  formatUpdated,
  practiceWindow,
} from '../../shared/trackTime'

interface Props {
  /** Null until the status has loaded. */
  view: TrackViewState | null
  status: StatusChange | null
  error: string | null
  now: Date
}

/** The answer to "can I ride today?", big enough to read from the parking lot. */
export function StatusHero({ view, status, error, now }: Props) {
  const updated = status && (
    <p className="status__updated">
      Updated {formatUpdated(status.changedAt, now)}
    </p>
  )

  if (view === null) {
    return (
      <section className="status status--waiting" aria-labelledby="status-word">
        <div className="status__inner">
          <h1 id="status-word" className="status__word status__word--small">
            <span className="sr-only">Track status: </span>
            {error
              ? "Can't load the track status right now"
              : 'Checking the track…'}
          </h1>
          {error && <p className="status__line">Try again in a minute.</p>}
        </div>
      </section>
    )
  }

  if (view.kind === TrackView.RACE_DAY) {
    const { race } = view
    return (
      <section className="status status--race" aria-labelledby="status-word">
        <div className="status__inner">
          <h1 id="status-word" className="status__word status__word--race">
            <span className="sr-only">Track status: </span>Race day!
          </h1>
          {race.clinic && (
            <p className="status__line status__line--race">
              Free clinic with {CLINIC_COACH}{' '}
              {clockWindow(race.clinic.start, race.clinic.end)}
            </p>
          )}
          <div className="race-times">
            <p className="race-times__label">Practice & registration</p>
            <p className="race-times__clock">{practiceWindow(race)}</p>
          </div>
          <p className="status__line status__line--race">
            Racing starts right after!
          </p>
        </div>
      </section>
    )
  }

  if (view.kind === TrackView.PRACTICE) {
    const { practice } = view
    return (
      <section className="status status--race" aria-labelledby="status-word">
        <div className="status__inner">
          <h1 id="status-word" className="status__word status__word--race">
            <span className="sr-only">Track status: </span>Practice{' '}
            {practiceWhen(practice)}!
          </h1>
          <div className="race-times">
            <p className="race-times__clock">
              {clockWindow(practice.start, practice.end)}
            </p>
          </div>
        </div>
      </section>
    )
  }

  if (view.kind === TrackView.CLOSED) {
    return (
      <section
        className={`status status--${view.reason}`}
        aria-labelledby="status-word"
      >
        <div className="status__inner">
          <h1 id="status-word" className="status__word">
            <span className="sr-only">Track status: </span>Closed
          </h1>
          <p className="status__line">
            <strong>{CLOSURE_REASON[view.reason]}.</strong> Check back later.
          </p>
          {updated}
        </div>
      </section>
    )
  }

  return (
    <section className="status status--open" aria-labelledby="status-word">
      <div className="status__inner">
        <h1 id="status-word" className="status__word">
          <span className="sr-only">Track status: </span>Open
        </h1>
        {view.kind === TrackView.NO_PRACTICE ? (
          <p className="status__line">
            <strong>No practice {practiceWhen(view.practice)}.</strong> The
            track is still open for riding whenever Oak Mountain State Park is.
          </p>
        ) : (
          <p className="status__line">
            Come ride! The track is open whenever Oak Mountain State Park is.
          </p>
        )}
        {updated}
      </div>
    </section>
  )
}

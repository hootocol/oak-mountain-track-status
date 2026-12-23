import { NO_PRACTICE_NOTE, practiceWhen } from '../../shared/practice'
import { MakeupWords, makeupNote } from '../../shared/races'
import type { StatusChange, TrackViewState } from '../../shared/track'
import { CLOSURE_REASON, TrackView } from '../../shared/track'
import { formatUpdated } from '../../shared/trackTime'
import { raceSlots } from '../raceSlots'
import { TimeSlots } from './TimeSlots'

interface Props {
  /** Null until the status has loaded. */
  view: TrackViewState | null
  status: StatusChange | null
  error: string | null
  now: Date
}

function Chip({ children }: { children: string }) {
  return (
    <p className="chip">
      <span className="chip__dot" aria-hidden="true" />
      {children}
    </p>
  )
}

function Word({ children }: { children: string }) {
  return (
    <h1 id="status-word" className="hero__word">
      <span className="sr-only">Track status: </span>
      {children}
    </h1>
  )
}

/** The answer to "can I ride today?", big enough to read from the parking lot. */
export function StatusHero({ view, status, error, now }: Props) {
  const updated = status && `Updated ${formatUpdated(status.changedAt, now)}`

  if (view === null) {
    return (
      <section className="hero" aria-labelledby="status-word">
        <h1 id="status-word" className="hero__word hero__word--small">
          <span className="sr-only">Track status: </span>
          {error
            ? "Can't load the track status right now"
            : 'Checking the track…'}
        </h1>
      </section>
    )
  }

  if (view.kind === TrackView.RACE_DAY) {
    // A makeup says so, and which race it makes up (D42).
    const note = makeupNote(view.race)
    return (
      <section className="hero" aria-labelledby="status-word">
        <Chip>Today at the track</Chip>
        <Word>{note ? MakeupWords.RACE_DAY : 'Race day!'}</Word>
        {note && <p className="hero__why">{note}</p>}
        <TimeSlots slots={raceSlots(view.race)} label="Today's times" tiles />
      </section>
    )
  }

  if (view.kind === TrackView.PRACTICE) {
    const { practice } = view
    return (
      <section className="hero" aria-labelledby="status-word">
        <Chip>Today at the track</Chip>
        <Word>{`Practice ${practiceWhen(practice)}!`}</Word>
        <TimeSlots
          slots={[
            { time: practice.start, what: 'Practice starts', note: '' },
            { time: practice.end, what: 'Practice ends', note: '' },
          ]}
          label="Today's times"
          tiles
        />
      </section>
    )
  }

  if (view.kind === TrackView.CLOSED) {
    return (
      <section className="hero" aria-labelledby="status-word">
        {updated && <Chip>{updated}</Chip>}
        <Word>Closed</Word>
        <p className="hero__why">{CLOSURE_REASON[view.reason]}.</p>
        {view.noPractice && (
          <p className="hero__why hero__why--no-practice">
            No practice {practiceWhen(view.noPractice)}.
          </p>
        )}
        <p className="hero__sub">Check back later.</p>
      </section>
    )
  }

  return (
    <section className="hero" aria-labelledby="status-word">
      {updated && <Chip>{updated}</Chip>}
      <Word>Open</Word>
      {view.kind === TrackView.NO_PRACTICE ? (
        <>
          <p className="hero__why hero__why--no-practice">
            No practice {practiceWhen(view.practice)}.
          </p>
          <p className="hero__sub">{NO_PRACTICE_NOTE}</p>
        </>
      ) : (
        <>
          <p className="hero__why">Come ride!</p>
          <p className="hero__sub">It's a great day to spend at the track.</p>
        </>
      )}
    </section>
  )
}

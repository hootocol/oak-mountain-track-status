import type { ReactNode } from 'react'
import { NO_PRACTICE_NOTE, practiceWhen } from '../../shared/practice'
import { MakeupWords, makeupNote } from '../../shared/races'
import type { StatusChange, TrackViewState } from '../../shared/track'
import { CLOSURE_REASON, TrackView } from '../../shared/track'
import {
  formatTodayDate,
  formatUpdated,
  trackDate,
} from '../../shared/trackTime'
import { WetNoticeWords, type WetNotice } from '../../shared/wetNotice'
import { raceSlots } from '../raceSlots'
import { TimeSlots } from './TimeSlots'

interface Props {
  /** Null until the status has loaded. */
  view: TrackViewState | null
  status: StatusChange | null
  error: string | null
  now: Date
  /** When the status shown was loaded; null until it has. */
  checkedAt: string | null
  /** What floats beside the word once the status is in: the volunteer star. */
  beside?: ReactNode
  /** Rain measured since the track was set open that may have wet it. */
  wet?: WetNotice | null
}

/**
 * The status is today's, said on it (user, 2026-12-30): riders took the dated
 * forecast row for the status and looked there for today. When it was set
 * reads "Status since", so a status set days ago still reads as today's
 * (user, 2026-12-30).
 */
const StatusWords = {
  TODAY: (date: string) => `Today \u00b7 ${formatTodayDate(date)}`,
  SINCE: (when: string) => `Status since ${when}`,
} as const

function Today({ date }: { date: string }) {
  return <p className="hero__today">{StatusWords.TODAY(date)}</p>
}

function Chip({ children }: { children: string }) {
  return (
    <p className="chip">
      <span className="chip__dot" aria-hidden="true" />
      {children}
    </p>
  )
}

/** The foot of the status: when it was set. */
function Foot({ chip }: { chip?: string | null }) {
  if (!chip) return null
  return (
    <div className="hero__foot">
      <Chip>{chip}</Chip>
    </div>
  )
}

/**
 * The status word, with what floats beside it (user, 2027-01-01: the star
 * takes no room of its own). After the word, so the status is heard first.
 */
function Word({
  children,
  beside,
  className = '',
}: {
  children: string
  beside: ReactNode
  className?: string
}) {
  return (
    <div className="hero__head">
      <h1 id="status-word" className={`hero__word ${className}`.trim()}>
        <span className="sr-only">Track status: </span>
        {children}
      </h1>
      {beside}
    </div>
  )
}

/**
 * "May be wet" in place of the open word (user, 2027-01-02), then what the
 * track is set to and the rain that fell.
 */
function WetWord({
  wet,
  label,
  beside,
}: {
  wet: WetNotice
  label: string
  beside: ReactNode
}) {
  return (
    <>
      <Word beside={beside} className="hero__word--wet">
        {WetNoticeWords.WORD}
      </Word>
      <p className="hero__why">{WetNoticeWords.why(wet, label)}</p>
      <p className="hero__sub">{WetNoticeWords.sub(wet)}</p>
    </>
  )
}

/** The answer to "can I ride today?", big enough to read from the parking lot. */
export function StatusHero({
  view,
  status,
  error,
  now,
  checkedAt,
  beside,
  wet = null,
}: Props) {
  const today = trackDate(now)
  // Only a status loaded today is today's: a page left open past midnight
  // with no signal still shows yesterday's (review, 2026-12-30).
  const day = checkedAt !== null &&
    trackDate(new Date(checkedAt)) === today && <Today date={today} />
  const updated =
    status && StatusWords.SINCE(formatUpdated(status.changedAt, now))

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
        {day}
        <Word beside={beside}>{note ? MakeupWords.RACE_DAY : 'Race day!'}</Word>
        {note && <p className="hero__why">{note}</p>}
        <TimeSlots slots={raceSlots(view.race)} label="Today's times" tiles />
      </section>
    )
  }

  if (view.kind === TrackView.PRACTICE) {
    const { practice } = view
    const word = `Practice ${practiceWhen(practice)}`
    return (
      <section className="hero" aria-labelledby="status-word">
        {day}
        {wet ? (
          <WetWord wet={wet} label={word} beside={beside} />
        ) : (
          <Word beside={beside}>{`${word}!`}</Word>
        )}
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
        {day}
        <Word beside={beside}>Closed</Word>
        <p className="hero__why">{CLOSURE_REASON[view.reason]}.</p>
        {view.noPractice && (
          <p className="hero__why hero__why--no-practice">
            No practice {practiceWhen(view.noPractice)}.
          </p>
        )}
        <p className="hero__sub">Check back later.</p>
        <Foot chip={updated} />
      </section>
    )
  }

  return (
    <section className="hero" aria-labelledby="status-word">
      {day}
      {wet ? (
        <WetWord wet={wet} label="Open" beside={beside} />
      ) : (
        <Word beside={beside}>Open</Word>
      )}
      {view.kind === TrackView.NO_PRACTICE ? (
        <>
          <p className="hero__why hero__why--no-practice">
            No practice {practiceWhen(view.practice)}.
          </p>
          <p className="hero__sub">{NO_PRACTICE_NOTE}</p>
        </>
      ) : wet ? null : (
        <>
          <p className="hero__why">Come ride!</p>
          <p className="hero__sub">It's a great day to spend at the track.</p>
        </>
      )}
      <Foot chip={updated} />
    </section>
  )
}

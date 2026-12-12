import { useEffect, useState } from 'react'
import { nextRacePost, statusPost } from '../../shared/facebook'
import { raceTimesProblem } from '../../shared/races'
import type { Race } from '../../shared/track'
import { TrackStatus, trackView } from '../../shared/track'
import {
  formatTrackDate,
  formatUpdated,
  trackDate,
} from '../../shared/trackTime'
import { api, messageOf } from '../api'
import { FacebookPost } from '../components/FacebookPost'
import { RaceCalendar } from '../components/RaceCalendar'
import { useNow } from '../useNow'
import { useTrack } from '../useTrack'

const STATUS_CHOICES = [
  { status: TrackStatus.OPEN, label: 'Open' },
  { status: TrackStatus.CLOSED_WET, label: 'Closed – wet track' },
  { status: TrackStatus.CLOSED_TRACK_WORK, label: 'Closed – track work' },
] as const

/** What the last change did, with a way to take it back when there is one. */
interface Notice {
  text: string
  undo?: () => void
}

/** What went wrong. Reloading signs in again if the Access session ran out. */
interface Problem {
  text: string
  reload: boolean
}

function Trouble({ problem }: { problem: Problem }) {
  return (
    <div role="alert" className="message message--problem">
      <p>{problem.text}</p>
      {problem.reload && (
        <button
          type="button"
          className="button"
          onClick={() => location.reload()}
        >
          Reload the page
        </button>
      )}
    </div>
  )
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function AdminPage() {
  const [email, setEmail] = useState<string | null>(null)
  const [signIn, setSignIn] = useState<string | null>(null)
  const { reply, error, update } = useTrack()
  const now = useNow()
  const [notice, setNotice] = useState<Notice | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null)
  const [busy, setBusy] = useState(false)
  // Until edited, the times follow the next race already on the schedule.
  const [start, setStart] = useState<string | null>(null)
  const [end, setEnd] = useState<string | null>(null)

  useEffect(() => {
    api.me().then(
      (me) => setEmail(me.email),
      (e) => setSignIn(messageOf(e)),
    )
  }, [])

  if (signIn) {
    return (
      <div className="page admin">
        <h1>Track admin</h1>
        <Trouble problem={{ text: signIn, reload: true }} />
      </div>
    )
  }
  if (email === null || reply === null) {
    return (
      <div className="page admin">
        <h1>Track admin</h1>
        <p className="muted">{error ?? 'Loading…'}</p>
      </div>
    )
  }

  const today = trackDate(now)
  const races = reply.races
  const practiceStart = start ?? races[0]?.practiceStart ?? ''
  const practiceEnd = end ?? races[0]?.practiceEnd ?? ''
  const view = trackView(reply.status?.status ?? null, races, today)
  const nextRace = races.find((r) => r.date > today)

  /** Runs one change, showing what it did or what went wrong. */
  async function change(work: () => Promise<Notice>) {
    setBusy(true)
    setProblem(null)
    setNotice(null)
    try {
      setNotice(await work())
    } catch (e) {
      setProblem({ text: messageOf(e), reload: true })
    } finally {
      setBusy(false)
    }
  }

  const setRaces = (next: Race[]) => update((r) => ({ ...r, races: next }))

  const setStatus = (status: TrackStatus, label: string) =>
    change(async () => {
      const changed = await api.setStatus(status)
      update((r) => ({ ...r, status: changed }))
      return {
        text: `Saved: ${label}, ${formatUpdated(changed.changedAt, new Date())}.`,
      }
    })

  const schedule = (
    dates: string[],
    done: string,
    from = practiceStart,
    to = practiceEnd,
  ) => {
    const timesProblem = raceTimesProblem(from, to)
    if (timesProblem) {
      setNotice(null)
      setProblem({ text: timesProblem, reload: false })
      return
    }
    void change(async () => {
      setRaces((await api.scheduleRaces(dates, from, to)).races)
      return { text: done }
    })
  }

  const remove = (race: Race) =>
    change(async () => {
      setRaces((await api.removeRace(race.date)).races)
      const day = formatTrackDate(race.date)
      return {
        text: `Removed the race on ${day}.`,
        undo: () =>
          schedule(
            [race.date],
            `Put back the race on ${day}.`,
            race.practiceStart,
            race.practiceEnd,
          ),
      }
    })

  const toggle = (date: string) => {
    const race = races.find((r) => r.date === date)
    if (race) void remove(race)
    else schedule([date], `Added a race on ${formatTrackDate(date)}.`)
  }

  const addDates = (dates: string[], month: string) => {
    if (dates.length === 0) {
      setProblem(null)
      setNotice({ text: `Every Saturday left in ${month} already has a race.` })
      return
    }
    schedule(dates, `Added ${plural(dates.length, 'race')} in ${month}.`)
  }

  return (
    <div className="page admin">
      <h1>Track admin</h1>
      <p className="muted">Signed in as {email}</p>

      {/* Pinned to the top of the screen, so a tap far down still shows. */}
      <div className="admin__messages">
        {problem && <Trouble problem={problem} />}
        <div role="status" className="message">
          {notice && (
            <p>
              {notice.text}{' '}
              {notice.undo && (
                <button
                  type="button"
                  className="button button--quiet"
                  disabled={busy}
                  onClick={notice.undo}
                >
                  Undo
                </button>
              )}
            </p>
          )}
        </div>
      </div>

      <section className="panel" aria-labelledby="set-status">
        <h2 id="set-status">Track status</h2>
        <div className="choices">
          {STATUS_CHOICES.map(({ status, label }) => {
            const current = reply.status?.status === status
            return (
              <button
                key={status}
                type="button"
                className={`choice choice--${status}`}
                aria-pressed={current}
                disabled={busy}
                onClick={() => void setStatus(status, label)}
              >
                <span className="choice__label">{label}</span>
                {current && reply.status && (
                  <span className="choice__note">
                    Set {formatUpdated(reply.status.changedAt, now)}. Tap to say
                    it still is.
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>

      <section className="panel" aria-labelledby="facebook">
        <h2 id="facebook">Posts for Facebook</h2>
        <FacebookPost
          label="Post about the track status"
          copyLabel="Copy the status post"
          text={statusPost(view, window.location.origin)}
        />
        {nextRace && (
          <FacebookPost
            label="Post about the next race"
            copyLabel="Copy the race post"
            text={nextRacePost(nextRace, window.location.origin)}
          />
        )}
      </section>

      <section className="panel" aria-labelledby="schedule">
        <h2 id="schedule">Races</h2>
        <p className="muted">
          Set the times, then tap dates to add races. Tap a race's date again to
          remove it.
        </p>
        <fieldset className="times">
          <legend className="times__heading">Practice & registration</legend>
          <label>
            Starts
            <input
              type="time"
              value={practiceStart}
              onChange={(e) => setStart(e.target.value)}
            />
          </label>
          <label>
            Ends
            <input
              type="time"
              value={practiceEnd}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </fieldset>
        <RaceCalendar
          races={races}
          today={today}
          busy={busy}
          onToggle={toggle}
          onAddDates={addDates}
        />
        <h3>On the schedule</h3>
        {races.length === 0 ? (
          <p className="muted">No races yet.</p>
        ) : (
          <ul className="schedule">
            {races.map((race) => (
              <RaceRow
                key={`${race.date} ${race.practiceStart} ${race.practiceEnd}`}
                race={race}
                busy={busy}
                onSave={(from, to) =>
                  schedule(
                    [race.date],
                    `Saved the times for ${formatTrackDate(race.date)}.`,
                    from,
                    to,
                  )
                }
                onRemove={() => void remove(race)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function RaceRow({
  race,
  busy,
  onSave,
  onRemove,
}: {
  race: Race
  busy: boolean
  onSave: (start: string, end: string) => void
  onRemove: () => void
}) {
  const [start, setStart] = useState(race.practiceStart)
  const [end, setEnd] = useState(race.practiceEnd)
  const name = formatTrackDate(race.date)
  return (
    <li className="schedule__race" aria-label={name}>
      <p className="schedule__date">{name}</p>
      <label>
        Starts
        <input
          type="time"
          value={start}
          onChange={(e) => setStart(e.target.value)}
        />
      </label>
      <label>
        Ends
        <input
          type="time"
          value={end}
          onChange={(e) => setEnd(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="button"
        disabled={busy}
        onClick={() => onSave(start, end)}
      >
        Save times
      </button>
      <button
        type="button"
        className="button button--quiet"
        disabled={busy}
        onClick={onRemove}
      >
        Remove
      </button>
    </li>
  )
}

import { useEffect, useState } from 'react'
import { nextRacePost, statusPost } from '../../shared/facebook'
import {
  USUAL_PRACTICE,
  practiceTimesProblem,
  practiceWhen,
} from '../../shared/practice'
import {
  MAX_NAME,
  raceDetailsProblem,
  raceTimesProblem,
} from '../../shared/races'
import type { Practice, Race, RaceSetup } from '../../shared/track'
import { TrackStatus, raceSetup, trackView } from '../../shared/track'
import {
  clockWindow,
  formatTrackDate,
  formatUpdated,
  trackTimeOfDay,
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
  // Until edited, today's practice times, or the usual ones.
  const [practiceFrom, setPracticeFrom] = useState<string | null>(null)
  const [practiceTo, setPracticeTo] = useState<string | null>(null)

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
  const practice = reply.practice?.date === today ? reply.practice : null
  const practiceStartsAt =
    practiceFrom ?? practice?.start ?? USUAL_PRACTICE.start
  const practiceEndsAt = practiceTo ?? practice?.end ?? USUAL_PRACTICE.end
  const status = reply.status?.status ?? null
  const view = trackView(status, races, today, practice, trackTimeOfDay(now))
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

  /** Shows a mistake the operator can fix on the page, sending nothing. */
  const refuse = (text: string) => {
    setNotice(null)
    setProblem({ text, reload: false })
  }

  const announce = (isOn: boolean) => {
    const timesProblem = practiceTimesProblem(practiceStartsAt, practiceEndsAt)
    if (timesProblem) return refuse(timesProblem)
    void change(async () => {
      const announced = await api.announcePractice(
        isOn,
        practiceStartsAt,
        practiceEndsAt,
      )
      update((r) => ({ ...r, practice: announced.practice }))
      // The inputs follow what was saved again.
      setPracticeFrom(null)
      setPracticeTo(null)
      const closed = status !== null && status !== TrackStatus.OPEN
      return {
        text:
          `Saved. ${practiceSummary(announced.practice)}` +
          (closed
            ? ' The track is set to closed, so the front page shows that: set it to Open to show practice.'
            : ''),
      }
    })
  }

  const clearPractice = () =>
    void change(async () => {
      await api.clearPractice()
      update((r) => ({ ...r, practice: null }))
      setPracticeFrom(null)
      setPracticeTo(null)
      return {
        text: "Cleared. The front page doesn't mention practice today.",
      }
    })

  const schedule = (
    dates: string[],
    done: string,
    setup: RaceSetup = {
      practiceStart,
      practiceEnd,
      clinic: null,
      name: null,
      fee: null,
    },
  ) => {
    const problem =
      raceTimesProblem(setup.practiceStart, setup.practiceEnd, setup.clinic) ??
      raceDetailsProblem(setup.name, setup.fee)
    if (problem) return refuse(problem)
    void change(async () => {
      setRaces((await api.scheduleRaces(dates, setup)).races)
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
            raceSetup(race),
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

      <section className="panel" aria-labelledby="practice">
        <h2 id="practice">Practice</h2>
        <p>
          {practice ? practiceSummary(practice) : 'Not announced yet today.'}
        </p>
        <fieldset className="times">
          <legend className="times__heading">Practice times</legend>
          <label>
            Starts
            <input
              type="time"
              value={practiceStartsAt}
              onChange={(e) => setPracticeFrom(e.target.value)}
            />
          </label>
          <label>
            Ends
            <input
              type="time"
              value={practiceEndsAt}
              onChange={(e) => setPracticeTo(e.target.value)}
            />
          </label>
        </fieldset>
        <div className="choices">
          <button
            type="button"
            className="choice choice--open"
            aria-pressed={practice?.isOn === true}
            disabled={busy}
            onClick={() => announce(true)}
          >
            <span className="choice__label">Practice is on</span>
          </button>
          <button
            type="button"
            className="choice choice--closed_wet"
            aria-pressed={practice?.isOn === false}
            disabled={busy}
            onClick={() => announce(false)}
          >
            <span className="choice__label">No practice</span>
          </button>
        </div>
        {practice && (
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={clearPractice}
          >
            Say nothing today
          </button>
        )}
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
          remove it. To add a free clinic before a race, give it clinic times
          below; leave them empty for none.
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
                key={JSON.stringify(race)}
                race={race}
                busy={busy}
                onSave={(setup) =>
                  schedule(
                    [race.date],
                    `Saved the race on ${formatTrackDate(race.date)}.`,
                    setup,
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

/** `'Practice is on tonight, 5:00 pm to 7:00 pm.'`, or `'No practice tonight.'` */
function practiceSummary(practice: Practice): string {
  const when = practiceWhen(practice)
  return practice.isOn
    ? `Practice is on ${when}, ${clockWindow(practice.start, practice.end)}.`
    : `No practice ${when}.`
}

function RaceRow({
  race,
  busy,
  onSave,
  onRemove,
}: {
  race: Race
  busy: boolean
  onSave: (setup: RaceSetup) => void
  onRemove: () => void
}) {
  const [start, setStart] = useState(race.practiceStart)
  const [end, setEnd] = useState(race.practiceEnd)
  const [clinicStart, setClinicStart] = useState(race.clinic?.start ?? '')
  const [clinicEnd, setClinicEnd] = useState(race.clinic?.end ?? '')
  const [raceName, setRaceName] = useState(race.name ?? '')
  const [fee, setFee] = useState(race.fee === null ? '' : String(race.fee))
  // Both empty: no clinic.
  const clinic =
    clinicStart === '' && clinicEnd === ''
      ? null
      : { start: clinicStart, end: clinicEnd }
  const name = formatTrackDate(race.date)
  // Empty: a regular local race, or no fee set. The check before saving
  // refuses a fee that isn't whole dollars.
  const setup: RaceSetup = {
    practiceStart: start,
    practiceEnd: end,
    clinic,
    name: raceName.trim() === '' ? null : raceName.trim(),
    fee: fee.trim() === '' ? null : Number(fee.trim()),
  }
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
      <div className="schedule__field schedule__wide">
        <label>
          Race name
          <input
            type="text"
            value={raceName}
            maxLength={MAX_NAME}
            aria-describedby={`${race.date}-name-hint`}
            onChange={(e) => setRaceName(e.target.value)}
          />
        </label>
        <small id={`${race.date}-name-hint`} className="muted">
          Such as Gold Cup. Leave empty for a local race.
        </small>
      </div>
      <div className="schedule__field schedule__wide">
        <label>
          Entry fee ($)
          {/* Text, not a number field: a typo there would read as empty and
              quietly clear the fee; here the check refuses it. */}
          <input
            type="text"
            inputMode="numeric"
            value={fee}
            aria-describedby={`${race.date}-fee-hint`}
            onChange={(e) => setFee(e.target.value)}
          />
        </label>
        <small id={`${race.date}-fee-hint`} className="muted">
          Whole dollars; 0 for free entry. Leave empty if not set.
        </small>
      </div>
      <label>
        Clinic starts
        <input
          type="time"
          value={clinicStart}
          onChange={(e) => setClinicStart(e.target.value)}
        />
      </label>
      <label>
        Clinic ends
        <input
          type="time"
          value={clinicEnd}
          onChange={(e) => setClinicEnd(e.target.value)}
        />
      </label>
      <button
        type="button"
        className="button"
        disabled={busy}
        onClick={() => onSave(setup)}
      >
        Save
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

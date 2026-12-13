import { useState } from 'react'
import {
  USUAL_PRACTICE,
  practiceTimesProblem,
  practiceWhen,
} from '../../../shared/practice'
import { entryPhrase } from '../../../shared/races'
import type { Practice } from '../../../shared/track'
import { TrackStatus } from '../../../shared/track'
import {
  clockWindow,
  formatTrackDate,
  formatUpdated,
} from '../../../shared/trackTime'
import { api } from '../../api'
import { Path } from '../../navigation'
import { Link } from '../../router'
import type { AdminTools } from './tools'

const STATUS_CHOICES = [
  { status: TrackStatus.OPEN, label: 'Open' },
  { status: TrackStatus.CLOSED_WET, label: 'Closed – wet track' },
  { status: TrackStatus.CLOSED_TRACK_WORK, label: 'Closed – track work' },
] as const

/** `'Practice is on tonight, 5:00 pm to 7:00 pm.'`, or `'No practice tonight.'` */
function practiceSummary(practice: Practice): string {
  const when = practiceWhen(practice)
  return practice.isOn
    ? `Practice is on ${when}, ${clockWindow(practice.start, practice.end)}.`
    : `No practice ${when}.`
}

/** What riders hear today: the track status, practice, and the next race. */
export function TodayTab({ tools }: { tools: AdminTools }) {
  const { reply, now, today, busy, update, change, refuse } = tools
  // Until edited, today's practice times, or the usual ones.
  const [practiceFrom, setPracticeFrom] = useState<string | null>(null)
  const [practiceTo, setPracticeTo] = useState<string | null>(null)
  const [showTimes, setShowTimes] = useState(false)

  const practice = reply.practice?.date === today ? reply.practice : null
  const practiceStartsAt =
    practiceFrom ?? practice?.start ?? USUAL_PRACTICE.start
  const practiceEndsAt = practiceTo ?? practice?.end ?? USUAL_PRACTICE.end
  const status = reply.status?.status ?? null
  const nextRace = reply.races.find((r) => r.date >= today)

  const setStatus = (status: TrackStatus, label: string) =>
    change(async () => {
      const changed = await api.setStatus(status)
      update((r) => ({ ...r, status: changed }))
      return {
        text: `Saved: ${label}, ${formatUpdated(changed.changedAt, new Date())}.`,
      }
    })

  /** The inputs follow what was saved again. */
  const resetTimes = () => {
    setPracticeFrom(null)
    setPracticeTo(null)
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
      resetTimes()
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
      resetTimes()
      return {
        text: "Cleared. The front page doesn't mention practice today.",
      }
    })

  return (
    <>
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
        <div className="choices choices--pair">
          <button
            type="button"
            className="choice choice--open"
            aria-pressed={practice?.isOn === true}
            disabled={busy}
            onClick={() => announce(true)}
          >
            <span className="choice__label">Practice is on</span>
            <span className="choice__note">
              {clockWindow(practiceStartsAt, practiceEndsAt)}
            </span>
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
        <div className="practice__more">
          {showTimes ? (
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
          ) : (
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setShowTimes(true)}
            >
              Change times
            </button>
          )}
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
        </div>
      </section>

      {nextRace && (
        <Link to={Path.ADMIN_RACES} className="next-up">
          <span className="next-up__label">
            {nextRace.date === today ? 'Race today' : 'Next race'}
          </span>
          <span className="next-up__date">
            {formatTrackDate(nextRace.date)}
          </span>
          {nextRace.name && (
            <span className="next-up__name">{nextRace.name}</span>
          )}
          {nextRace.fee !== null && (
            <span className="next-up__entry">{entryPhrase(nextRace.fee)}</span>
          )}
        </Link>
      )}
    </>
  )
}

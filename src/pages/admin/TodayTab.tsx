import { useState, type ReactNode } from 'react'
import {
  USUAL_PRACTICE,
  practiceTimesProblem,
  practiceWhen,
} from '../../../shared/practice'
import type { Practice } from '../../../shared/track'
import { TrackStatus, nextRace } from '../../../shared/track'
import {
  clockWindow,
  formatTrackDate,
  formatUpdated,
} from '../../../shared/trackTime'
import { api } from '../../api'
import {
  CheckIcon,
  DropIcon,
  PostIcon,
  WrenchIcon,
} from '../../components/icons'
import { DatePlate } from '../../components/UpcomingRaces'
import { Path } from '../../navigation'
import { Link } from '../../router'
import { AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'
import { nextRaceWhen, raceLine } from './raceLine'
import { SiteErrorsFold } from './SiteErrorsFold'
import type { AdminTools } from './tools'
import { TrackCameras } from './TrackCameras'
import { FenceAlerts } from './FenceAlerts'
import { FenceWords } from './fenceWords'
import { refreshFence, setFence, useFence } from './useFence'
import { VisitorsCard } from './VisitorsCard'
import { ActivityChart } from './ActivityChart'
import { TodayWeather } from './TodayWeather'
import { useWeatherCheck } from './useWeatherCheck'
import { WeatherCheck } from './WeatherCheck'

/** Each status: its button, the word on the card, and how the Saved message names it. */
const STATUS_CHOICES: {
  status: TrackStatus
  short: string
  word: string
  detail?: string
  label: string
  icon: ReactNode
}[] = [
  {
    status: TrackStatus.OPEN,
    short: 'Open',
    word: 'Open',
    label: 'Open',
    icon: <CheckIcon />,
  },
  {
    status: TrackStatus.CLOSED_WET,
    short: 'Closed: wet',
    word: 'Closed',
    detail: 'Wet track',
    label: 'Closed – wet track',
    icon: <DropIcon />,
  },
  {
    status: TrackStatus.CLOSED_TRACK_WORK,
    short: 'Closed: work',
    word: 'Closed',
    detail: 'Track work',
    label: 'Closed – track work',
    icon: <WrenchIcon />,
  },
]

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
  // After a change riders should hear about, a nudge to post it.
  const [tellRiders, setTellRiders] = useState(false)

  const practice = reply.practice?.date === today ? reply.practice : null
  const practiceStartsAt =
    practiceFrom ?? practice?.start ?? USUAL_PRACTICE.start
  const practiceEndsAt = practiceTo ?? practice?.end ?? USUAL_PRACTICE.end
  const practiceQuestion = `Practice ${practiceWhen({ start: practiceStartsAt })}?`
  const status = reply.status?.status ?? null
  const shown = STATUS_CHOICES.find((c) => c.status === status)
  const coming = nextRace(reply.races, today)
  // Asked again whenever the status changes: it may answer the question.
  const weather = useWeatherCheck(reply.status?.changedAt)
  // The fence alerts box (D47): ticked for the next closing unless unticked;
  // while closed, it's what this closure was set with.
  const fence = useFence()
  const [closeWithFence, setCloseWithFence] = useState(true)
  const isClosed = status !== null && status !== TrackStatus.OPEN
  const fenceBox = isClosed
    ? (fence?.settings.isOnWhenClosed ?? true)
    : closeWithFence

  const setStatus = async (choice: (typeof STATUS_CHOICES)[number]) => {
    const closing = choice.status !== TrackStatus.OPEN
    const done = await change(async () => {
      const changed = await api.setStatus(
        choice.status,
        fence && closing ? fenceBox : undefined,
      )
      update((r) => ({ ...r, status: changed }))
      if (fence) void refreshFence()
      return {
        text: `Saved: ${choice.label}, ${formatUpdated(changed.changedAt, new Date())}.`,
      }
    })
    // A failed save leaves any earlier change still to tell riders about.
    if (done) setTellRiders(true)
    // Ticked again for the next closing: unticking is for this one only.
    if (done && closing) setCloseWithFence(true)
  }

  /** While closed, saved at once; while open, kept for the next closing. */
  const tickFence = async () => {
    const isOnWhenClosed = !fenceBox
    if (!isClosed || !fence) return setCloseWithFence(isOnWhenClosed)
    await change(async () => {
      setFence(await api.saveFence({ isOnWhenClosed }))
      return { text: FenceWords.closingSaved(isOnWhenClosed) }
    })
  }

  /** The inputs follow what was saved again. */
  const resetTimes = () => {
    setPracticeFrom(null)
    setPracticeTo(null)
  }

  const announce = async (isOn: boolean) => {
    const timesProblem = practiceTimesProblem(practiceStartsAt, practiceEndsAt)
    if (timesProblem) return refuse(timesProblem)
    const done = await change(async () => {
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
    if (done) setTellRiders(true)
  }

  /** Takes back today's announcement, as if nothing was said. */
  const sayNothing = async () => {
    if (!practice) return
    await change(async () => {
      await api.clearPractice()
      update((r) => ({ ...r, practice: null }))
      resetTimes()
      return {
        text: "Cleared. The front page doesn't mention practice today.",
      }
    })
  }

  const practiceNote = practice
    ? practiceSummary(practice)
    : 'Not announced yet today.'

  return (
    <>
      <h1 className="sr-only">Today</h1>
      {/* Here alone, not over every tab (user, 2026-12-17). */}
      <SiteErrorsFold tools={tools} />
      <section
        className={`now now--${status ?? 'unset'}`}
        aria-labelledby="track-status"
      >
        <h2 id="track-status" className="sr-only">
          Track status
        </h2>
        <p className="now__since">
          {reply.status
            ? `Set ${formatUpdated(reply.status.changedAt, now)}`
            : 'Not set yet'}
        </p>
        <p className="now__word">{shown?.word ?? 'Not set'}</p>
        {shown?.detail && <p className="now__detail">{shown.detail}</p>}
        <div className="now__choices">
          {STATUS_CHOICES.map((choice) => (
            <button
              key={choice.status}
              type="button"
              className={`now__choice now__choice--${choice.status}`}
              aria-pressed={status === choice.status}
              disabled={busy}
              onClick={() => void setStatus(choice)}
            >
              {choice.icon}
              {choice.short}
            </button>
          ))}
        </div>
        {fence && (
          <label className="now__fence">
            <input
              type="checkbox"
              checked={fenceBox}
              disabled={busy}
              onChange={() => void tickFence()}
            />
            {FenceWords.CLOSING_BOX}
          </label>
        )}
        <TodayWeather tools={tools} weather={weather} />
      </section>

      <WeatherCheck tools={tools} weather={weather} />

      <AdminSection
        id={AdminSectionId.PRACTICE}
        title={
          <>
            {practiceQuestion}{' '}
            <span className="admin-card__aside">
              {clockWindow(practiceStartsAt, practiceEndsAt)}
            </span>
          </>
        }
        summary={practiceNote}
      >
        <div className="pills" role="group" aria-label={practiceQuestion}>
          <button
            type="button"
            className="pill"
            aria-pressed={practice?.isOn === true}
            disabled={busy}
            onClick={() => void announce(true)}
          >
            On
          </button>
          <button
            type="button"
            className="pill"
            aria-pressed={practice?.isOn === false}
            disabled={busy}
            onClick={() => void announce(false)}
          >
            Off
          </button>
          <button
            type="button"
            className="pill pill--quiet"
            aria-pressed={practice === null}
            disabled={busy}
            onClick={() => void sayNothing()}
          >
            Say nothing
          </button>
        </div>
        <p className="admin-card__note">{practiceNote}</p>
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
            className="text-button"
            onClick={() => setShowTimes(true)}
          >
            Change times
          </button>
        )}
      </AdminSection>

      {tellRiders && (
        <div className="nudge">
          <PostIcon />
          <div>
            <p className="nudge__title">Tell riders?</p>
            <p className="nudge__text">A post about it is ready to share.</p>
            <Link to={Path.ADMIN_POSTS} className="button button--plate">
              See the post
            </Link>
          </div>
        </div>
      )}

      {coming && (
        <Link to={Path.ADMIN_RACES} className="admin-card next-card">
          <DatePlate date={coming.date} month />
          <span className="next-card__what">
            <span className="next-card__when">
              {nextRaceWhen(today, coming.date)}
            </span>
            <span className="sr-only">{formatTrackDate(coming.date)}</span>
            {coming.name && (
              <span className="next-card__name">{coming.name}</span>
            )}
            <span className="next-card__line">{raceLine(coming)}</span>
          </span>
        </Link>
      )}

      {/* The track photos (D45). */}
      <TrackCameras />
      <FenceAlerts />
      <VisitorsCard />
      <ActivityChart />
    </>
  )
}

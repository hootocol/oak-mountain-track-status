import { useEffect, useId, useState } from 'react'
import {
  JOB_NAMES,
  formatPhone,
  isJob,
  type Crews as CrewsReply,
  type Job,
  type LeadCrew,
} from '../../../shared/crew'
import { CrewAnswer } from '../../../shared/crewReminders'
import { RaceWords } from '../../../shared/races'
import { formatTrackDate } from '../../../shared/trackTime'
import { api, messageOf } from '../../api'
import { DatePlate } from '../../components/DatePlate'
import { leadWords, levelWords } from '../volunteerWords'
import { RaceLeads } from './RaceLeads'
import { CrewsWords as W } from './crewsWords'

/** Races shown before "Show every race". */
const FIRST_RACES = 3
const JOBS = Object.keys(JOB_NAMES) as Job[]

/** Race leads, then the crews, which follow a change of lead at once. */
export function RaceStaffing() {
  const [changed, setChanged] = useState(0)
  return (
    <>
      <RaceLeads onChange={() => setChanged((n) => n + 1)} />
      <Crews changed={changed} />
    </>
  )
}

/**
 * A race lead's crews (PLAN item 19): full names, numbers and jobs for the
 * races they lead; admins and the operator see every race's.
 */
export function Crews({ changed = 0 }: { changed?: number }) {
  const id = useId()
  const [crews, setCrews] = useState<CrewsReply | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let live = true
    api.crews().then(
      (got) => {
        if (!live) return
        setCrews(got)
        setError(null)
      },
      () => {
        if (!live) return
        // Not a crew they may no longer run.
        setCrews(null)
        setError(W.LOAD_FAILED)
      },
    )
    return () => {
      live = false
    }
  }, [changed])

  const give = async (race: LeadCrew, volunteer: number, value: string) => {
    const job = isJob(value) ? value : null
    const who = race.crew.find((member) => member.id === volunteer)
    setBusy(true)
    setError(null)
    setSaid(null)
    try {
      setCrews(await api.setCrewJob(race.date, volunteer, job))
      if (who) {
        setSaid(
          W.saved(
            `${who.firstName} ${who.lastName}`,
            job === null ? W.WHEREVER : JOB_NAMES[job],
          ),
        )
      }
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setBusy(false)
    }
  }

  const every = crews?.everyRace ?? false
  const races = crews?.races ?? []
  const shown = showAll ? races : races.slice(0, FIRST_RACES)

  return (
    <section className="admin-card crews" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="admin-card__title">
        {every ? W.EVERY : W.YOURS}
      </h2>
      {crews && (
        <p className="muted">{every ? W.INTRO_EVERY : W.INTRO_YOURS}</p>
      )}
      {said && (
        <p className="crews__said" role="status">
          {said}
        </p>
      )}
      {error && (
        <p className="crews__error" role="alert">
          {error}
        </p>
      )}
      {crews === null ? (
        !error && <p className="muted">{W.LOADING}</p>
      ) : races.length === 0 ? (
        <p className="muted">{every ? W.NONE_EVERY : W.NONE_YOURS}</p>
      ) : (
        shown.map((race) => (
          <section
            key={race.date}
            className="crews__race"
            aria-label={formatTrackDate(race.date)}
          >
            <div className="crews__race-head">
              <DatePlate date={race.date} />
              <div>
                <p className="crews__race-name">
                  {race.name ?? RaceWords.LOCAL}
                </p>
                <p className="crews__level">{levelWords(race)}</p>
                <AnswersLine race={race} />
                {every && <p className="muted">{leadWords(race.lead)}</p>}
              </div>
            </div>
            {race.open.length > 0 && (
              <p className="crews__open">
                {W.open(race.open.map((job) => JOB_NAMES[job]))}
              </p>
            )}
            {race.crew.length === 0 ? (
              <p className="muted">{W.NOBODY}</p>
            ) : (
              <ul className="crews__list">
                {race.crew.map((member) => {
                  const name = `${member.firstName} ${member.lastName}`
                  const phone = formatPhone(member.phone)
                  return (
                    <li key={member.id} aria-label={name}>
                      <div className="crews__head">
                        <p className="crews__name">
                          {name}
                          {member.isNew && (
                            <span className="crews__new">{W.NEW}</span>
                          )}
                          <AnswerBadge
                            answer={member.answer}
                            asked={race.asked}
                          />
                        </p>
                        <a
                          className="button button--quiet crews__call"
                          href={`tel:+1${member.phone}`}
                          aria-label={W.callLabel(name, phone)}
                        >
                          {W.CALL}
                        </a>
                      </div>
                      <p className="muted">{phone}</p>
                      {member.answer === CrewAnswer.NO && (
                        <p className="crews__not-counted">{W.NOT_COUNTED}</p>
                      )}
                      {!member.reminders && (
                        <p className="crews__no-reminders">{W.NO_REMINDERS}</p>
                      )}
                      {member.likes.length > 0 && (
                        <p className="muted">
                          {W.likes(member.likes.map((job) => JOB_NAMES[job]))}
                        </p>
                      )}
                      <select
                        aria-label={W.jobLabel(name)}
                        value={member.job ?? ''}
                        disabled={busy}
                        onChange={(event) =>
                          void give(race, member.id, event.target.value)
                        }
                      >
                        <option value="">{W.WHEREVER}</option>
                        {JOBS.map((job) => (
                          <option key={job} value={job}>
                            {JOB_NAMES[job]}
                          </option>
                        ))}
                      </select>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        ))
      )}
      {!showAll && races.length > FIRST_RACES && (
        <button
          type="button"
          className="button button--quiet crews__more"
          onClick={() => setShowAll(true)}
        >
          {W.SHOW_ALL}
        </button>
      )}
    </section>
  )
}

/**
 * "3 coming, 1 can't make it, 1 hasn't answered" (user, 2026-12-31). Before
 * the evening question, one not yet answered isn't counted as not answering;
 * and with no answers at all yet there is nothing to say.
 */
function AnswersLine({ race }: { race: LeadCrew }) {
  const of = (answer: CrewAnswer | null) =>
    race.crew.filter((member) => member.answer === answer).length
  const coming = of(CrewAnswer.YES)
  const cant = of(CrewAnswer.NO)
  const notYet = race.asked ? of(null) : 0
  if (coming + cant + notYet === 0) return null
  return <p className="crews__answers">{W.answers(coming, cant, notYet)}</p>
}

/** A volunteer's answer, as a badge by their name. */
function AnswerBadge({
  answer,
  asked,
}: {
  answer: CrewAnswer | null
  asked: boolean
}) {
  if (answer === CrewAnswer.YES)
    return <span className="crews__answer crews__answer--yes">{W.COMING}</span>
  if (answer === CrewAnswer.NO)
    return <span className="crews__answer crews__answer--no">{W.CANT}</span>
  if (asked)
    return (
      <span className="crews__answer crews__answer--none">
        {W.NOT_ANSWERED}
      </span>
    )
  return null
}

import { useState } from 'react'
import type { CrewRace, CrewSeason } from '../../shared/crew'
import { CrewAnswer, isAsking } from '../../shared/crewReminders'
import { RaceWords } from '../../shared/races'
import { addDays, formatClock, trackDate } from '../../shared/trackTime'
import { api, messageOf } from '../api'
import { DatePlate } from '../components/DatePlate'
import { VolunteerWords as W, leadWords } from './volunteerWords'

const weekday = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
})

/** A race's day as "Still coming …?" says it: today, tomorrow, or its weekday. */
function whenOf(date: string, today: string): string {
  if (date === today) return 'today'
  if (date === addDays(today, 1)) return 'tomorrow'
  return weekday.format(new Date(`${date}T12:00:00Z`))
}

/**
 * "Still coming?" for each race a volunteer is helping at (user,
 * 2026-12-31), from its first reminder, 3 days before, until race day ends:
 * Yes or Can't make it, changed any time. Their race lead sees the answer.
 */
export function StillComing({
  season,
  onSeason,
}: {
  season: CrewSeason
  onSeason: (season: CrewSeason) => void
}) {
  const now = new Date()
  const mine = season.mine?.races ?? []
  const asking = season.races.filter(
    (race) => mine.includes(race.date) && isAsking(race.date, now),
  )
  const today = trackDate(now)
  return asking.map((race) => (
    <Question
      key={race.date}
      race={race}
      when={whenOf(race.date, today)}
      answer={season.answers[race.date] ?? null}
      onSeason={onSeason}
    />
  ))
}

function Question({
  race,
  when,
  answer,
  onSeason,
}: {
  race: CrewRace
  when: string
  answer: CrewAnswer | null
  onSeason: (season: CrewSeason) => void
}) {
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const title = W.stillComing(when)

  const say = async (said: CrewAnswer) => {
    setBusy(true)
    setProblem(null)
    try {
      onSeason(await api.answerCrew(race.date, said))
      setChanging(false)
    } catch (error) {
      setProblem(messageOf(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="volunteer__card volunteer__still" aria-label={title}>
      <h2 className="volunteer__month">{title}</h2>
      <div className="volunteer__still-race">
        <DatePlate date={race.date} />
        <span>
          <span className="volunteer__name">
            {race.name ?? RaceWords.LOCAL}
          </span>
          <span className="volunteer__lead">
            {W.registration(formatClock(race.registration))}
          </span>
          <span className="volunteer__lead">{leadWords(race.lead)}</span>
        </span>
      </div>
      {answer === null || changing ? (
        <div className="volunteer__answers">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => say(CrewAnswer.YES)}
          >
            {W.YES}
          </button>
          <button
            type="button"
            className="button button--quiet"
            disabled={busy}
            onClick={() => say(CrewAnswer.NO)}
          >
            {W.NO}
          </button>
        </div>
      ) : (
        <>
          <div role="status">
            {answer === CrewAnswer.YES ? (
              <>
                <p className="volunteer__said">{W.coming(when)}</p>
                <p className="volunteer__hint">{W.LEAD_SEES}</p>
              </>
            ) : (
              <>
                <p className="volunteer__said">{W.NOT_COMING}</p>
                <p className="volunteer__hint">{W.NOT_COMING_MORE}</p>
              </>
            )}
          </div>
          <button
            type="button"
            className="button button--quiet"
            onClick={() => setChanging(true)}
          >
            {W.CHANGE_ANSWER}
          </button>
        </>
      )}
      {problem && (
        <p className="volunteer__error" role="alert">
          {problem}
        </p>
      )}
    </section>
  )
}

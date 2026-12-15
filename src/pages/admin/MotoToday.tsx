import { useEffect, useId, useState } from 'react'
import {
  FAST_MINUTES,
  MOTO_SIGN_WORDS,
  busiest,
  signsOf,
  type MotoPerson,
  type MotoUse,
} from '../../../shared/motoUse'
import { formatClock, trackTimeOfDay } from '../../../shared/trackTime'
import { api } from '../../api'

const MotoTodayWords = {
  HEADING: 'Moto today',
  FAILED: "Couldn't load who used Moto today.",
  NOBODY: 'Nobody has asked Moto today.',
  RIDER: 'Looks like a rider',
  NO_VISITS: 'No site visits today from that phone and network',
  LOADING: 'Loading…',
  NOT_KEPT: "Their questions weren't kept.",
  ALL_FROM_SITE: 'All sent by a browser on the site',
  site: (asks: number, limit: number) => `${asks} of ${limit} answers today`,
  each: (limit: number) => `Each person can ask ${limit} a day.`,
  person: (asks: number, limit: number) => `${asks} of ${limit}`,
  pace: (most: number) => `At most ${most} in any ${FAST_MINUTES} minutes`,
  visits: (n: number) => `Opened the site ${n} ${n === 1 ? 'time' : 'times'}`,
  outside: (n: number) => `${n} sent without the site header a browser adds`,
} as const

/** A UTC instant to the minute, as a track clock time: `9:00 am`. */
const clockAt = (at: string) => formatClock(trackTimeOfDay(new Date(at)))

/**
 * Who used Moto today, so the operator can tell misuse from someone getting
 * a lot out of it (user, 2026-12-15): the site's answers against its daily
 * limit, then each person's pace, whether they also opened the site, and
 * whether their questions came from its own page, with what they asked.
 */
export function MotoToday() {
  const [use, setUse] = useState<MotoUse | null>(null)
  const [failed, setFailed] = useState(false)
  const headingId = useId()

  useEffect(() => {
    let current = true
    api.motoUse().then(
      (loaded) => current && setUse(loaded),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [])

  return (
    <section className="moto-today" aria-labelledby={headingId}>
      <h3 id={headingId}>{MotoTodayWords.HEADING}</h3>
      {failed ? (
        <p className="admin-card__note">{MotoTodayWords.FAILED}</p>
      ) : use === null ? (
        <p className="admin-card__note">{MotoTodayWords.LOADING}</p>
      ) : (
        <>
          <p className="moto-today__site">
            {MotoTodayWords.site(use.siteAsks, use.limits.site)}
          </p>
          <meter
            className="moto-today__meter"
            min={0}
            max={use.limits.site}
            high={use.limits.site * 0.9}
            value={use.siteAsks}
            aria-hidden="true"
          />
          <p className="admin-card__note">
            {MotoTodayWords.each(use.limits.visitor)}
          </p>
          {use.people.length === 0 ? (
            <p className="admin-card__note">{MotoTodayWords.NOBODY}</p>
          ) : (
            use.people.map((person) => (
              <Person
                key={person.label}
                person={person}
                limit={use.limits.visitor}
              />
            ))
          )}
        </>
      )}
    </section>
  )
}

/** One person's day with Moto, opened to see what they asked. */
function Person({ person, limit }: { person: MotoPerson; limit: number }) {
  const signs = signsOf(person)
  const { questions } = person
  return (
    <details className="moto-today__person">
      <summary>
        <span className="moto-today__who">{person.label}</span>{' '}
        <span className="moto-today__asks">
          {MotoTodayWords.person(person.asks, limit)}
        </span>
        {signs.length === 0 ? (
          <span className="moto-today__ok">{MotoTodayWords.RIDER}</span>
        ) : (
          signs.map((sign) => (
            <span key={sign} className="moto-today__sign">
              {MOTO_SIGN_WORDS[sign]}
            </span>
          ))
        )}
      </summary>
      <ul className="moto-today__day">
        {questions.length === 0 ? (
          // Counted, but not kept: the pace can't be told.
          <li>{MotoTodayWords.NOT_KEPT}</li>
        ) : (
          <>
            <li>
              {clockAt(questions[0].askedAt)} to{' '}
              {clockAt(questions[questions.length - 1].askedAt)}
            </li>
            <li>
              {MotoTodayWords.pace(busiest(questions.map((q) => q.askedAt)))}
            </li>
          </>
        )}
        <li>
          {person.visits === 0
            ? MotoTodayWords.NO_VISITS
            : MotoTodayWords.visits(person.visits)}
        </li>
        <li>
          {person.notFromSite === 0
            ? MotoTodayWords.ALL_FROM_SITE
            : MotoTodayWords.outside(person.notFromSite)}
        </li>
      </ul>
      <ol className="moto-today__asked">
        {questions.map((asked, i) => (
          <li key={i}>
            <span className="moto-today__when">{clockAt(asked.askedAt)}</span>{' '}
            {asked.question}
          </li>
        ))}
      </ol>
    </details>
  )
}

import { useEffect, useId, useState, type FormEvent } from 'react'
import {
  MOTO_SIGN_WORDS,
  busiest,
  signsOf,
  type MotoLimits,
  type MotoPerson,
  type MotoUse,
} from '../../../shared/motoUse'
import { formatClock, trackTimeOfDay } from '../../../shared/trackTime'
import { api, messageOf } from '../../api'
import { MotoTodayWords } from './motoTodayWords'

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
          <RaiseLimits
            use={use}
            onRaised={(limits) => setUse({ ...use, limits })}
          />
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

const sameLimits = (a: MotoLimits, b: MotoLimits) =>
  a.visitor === b.visitor && a.site === b.site

/**
 * Raises today's limits, the whole site's and each person's, back to the
 * usual at midnight (user, 2026-12-20); or puts them back now.
 */
function RaiseLimits({
  use,
  onRaised,
}: {
  use: MotoUse
  onRaised: (limits: MotoLimits) => void
}) {
  const id = useId()
  const [open, setOpen] = useState(false)
  const [site, setSite] = useState('')
  const [each, setEach] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const raised = !sameLimits(use.limits, use.usual)

  const save = async (limits: MotoLimits) => {
    setBusy(true)
    setProblem(null)
    try {
      onRaised(await api.raiseMotoLimits(limits))
      setOpen(false)
    } catch (e) {
      setProblem(messageOf(e))
    } finally {
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    // Checked by the site: anything not a whole number is refused there.
    void save({ visitor: Number(each), site: Number(site) })
  }

  return (
    <div className="moto-limits">
      {raised && (
        <p className="admin-card__note">
          {MotoTodayWords.raised(use.usual)}{' '}
          <button
            type="button"
            className="text-button"
            disabled={busy}
            onClick={() => void save(use.usual)}
          >
            {MotoTodayWords.BACK}
          </button>
        </p>
      )}
      {open ? (
        <form className="moto-limits__form" onSubmit={submit}>
          <label htmlFor={`${id}-site`}>{MotoTodayWords.SITE_LIMIT}</label>
          <input
            id={`${id}-site`}
            className="moto-limits__field"
            type="text"
            inputMode="numeric"
            value={site}
            onChange={(e) => setSite(e.target.value)}
          />
          <label htmlFor={`${id}-each`}>{MotoTodayWords.EACH_LIMIT}</label>
          <input
            id={`${id}-each`}
            className="moto-limits__field"
            type="text"
            inputMode="numeric"
            value={each}
            onChange={(e) => setEach(e.target.value)}
          />
          <p className="admin-card__note">{MotoTodayWords.range(use.usual)}</p>
          <div className="moto-limits__actions">
            <button
              type="submit"
              className="button button--plate"
              disabled={busy}
            >
              {MotoTodayWords.SAVE_RAISE}
            </button>
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => setOpen(false)}
            >
              {MotoTodayWords.CANCEL}
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          className="text-button"
          onClick={() => {
            setSite(String(use.limits.site))
            setEach(String(use.limits.visitor))
            setProblem(null)
            setOpen(true)
          }}
        >
          {MotoTodayWords.RAISE}
        </button>
      )}
      {problem && (
        <p role="alert" className="message message--problem">
          {problem}
        </p>
      )}
    </div>
  )
}

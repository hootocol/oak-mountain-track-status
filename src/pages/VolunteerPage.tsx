import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  JOB_NAMES,
  formatPhone,
  shownName,
  type CrewRace,
  type CrewSeason,
  type Job,
} from '../../shared/crew'
import { RaceWords } from '../../shared/races'
import { byMonth, formatTrackDate } from '../../shared/trackTime'
import { api, messageOf } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DatePlate } from '../components/DatePlate'
import { useHumanCheck } from '../humanCheck'
import { volunteerKey } from '../volunteerKey'
import { VolunteerReminders } from './VolunteerReminders'
import {
  LEVEL_BARS,
  VolunteerWords as W,
  leadWords,
  levelWords,
} from './volunteerWords'

/** Months shown before "Show the rest of the season". */
const FIRST_MONTHS = 2
const JOBS = Object.keys(JOB_NAMES) as Job[]

/**
 * The season sign-up (PLAN item 19): tap each race you'll be at, say who
 * you are once, and you count at once. Coming back shows your races, to
 * change. Families see a first name and last initial, never more.
 */
export function VolunteerPage() {
  const [season, setSeason] = useState<CrewSeason | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [showName, setShowName] = useState(true)
  const [likes, setLikes] = useState<Set<Job>>(new Set())
  const [showAll, setShowAll] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const leaveButton = useRef<HTMLButtonElement>(null)
  const canSignUp = useMemo(() => volunteerKey() !== undefined, [])

  const fill = (got: CrewSeason) => {
    setSeason(got)
    const { mine } = got
    if (mine === null) {
      setPicked(new Set())
      return
    }
    setPicked(new Set(mine.races))
    setFirstName(mine.firstName)
    setLastName(mine.lastName)
    setPhone(formatPhone(mine.phone))
    setShowName(mine.showName)
    setLikes(new Set(mine.likes))
  }

  useEffect(() => {
    let gone = false
    api
      .crew()
      .then((got) => !gone && fill(got))
      .catch((caught) => !gone && setError(messageOf(caught)))
    return () => {
      gone = true
    }
  }, [])

  const isNew = season !== null && season.mine === null
  const check = useHumanCheck(isNew ? season.check : null)

  if (season === null) {
    return (
      <div className="volunteer">
        <Hero />
        <div className="page">
          <p className="volunteer__note" role={error ? 'alert' : 'status'}>
            {error ?? W.LOADING}
          </p>
        </div>
      </div>
    )
  }

  const months = byMonth(season.races)
  const shown = showAll ? months : months.slice(0, FIRST_MONTHS)
  const count = season.races.filter((race) => picked.has(race.date)).length
  const first = firstName.trim()
  const shownAs =
    (first && shownName(first, lastName.trim(), showName)) || W.ANONYMOUS
  const waiting = isNew && check.needed && check.token === null
  const button = saving
    ? W.SAVING
    : isNew && count === 0
      ? W.PICK_FIRST
      : waiting
        ? check.failed
          ? W.CHECK_WAITING
          : W.CHECKING
        : isNew
          ? W.helpAt(count)
          : W.SAVE

  const toggle = <T,>(set: Set<T>, value: T) => {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    return next
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    setSaved(null)
    try {
      const races = season.races
        .map((race) => race.date)
        .filter((date) => picked.has(date))
      const got = await api.signUp({
        firstName,
        lastName,
        phone,
        showName,
        likes: JOBS.filter((job) => likes.has(job)),
        races,
        ...(check.token === null ? {} : { check: check.token }),
      })
      fill(got)
      setSaved(W.saved(got.mine?.races.length ?? 0))
    } catch (caught) {
      setError(messageOf(caught))
      check.reset()
    } finally {
      setSaving(false)
    }
  }

  const leave = async () => {
    setLeaving(false)
    setSaving(true)
    setError(null)
    setSaved(null)
    try {
      fill(await api.leaveCrew())
      setFirstName('')
      setLastName('')
      setPhone('')
      setShowName(true)
      setLikes(new Set())
      setSaved(W.LEFT)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="volunteer">
      <Hero />
      <div className="page">
        {/* On an iPhone, sign up from the Home Screen, where reminders work. */}
        {season.mine === null && (
          <VolunteerReminders season={season} onSeason={setSeason} />
        )}
        {season.races.length === 0 ? (
          <p className="volunteer__note">{W.NO_RACES}</p>
        ) : (
          <div className="volunteer__races">
            {shown.map(({ month, items: races }) => (
              <section key={month} aria-label={month}>
                <h2 className="volunteer__month">{month}</h2>
                <ul className="volunteer__list">
                  {races.map((race) => (
                    <li key={race.date}>
                      <RaceRow
                        race={race}
                        picked={picked.has(race.date)}
                        onToggle={() =>
                          setPicked((now) => toggle(now, race.date))
                        }
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {!showAll && months.length > FIRST_MONTHS && (
              <button
                type="button"
                className="button button--quiet volunteer__more"
                onClick={() => setShowAll(true)}
              >
                {W.SHOW_ALL}
              </button>
            )}
          </div>
        )}

        {season.races.length > 0 && (
          <form className="volunteer__form" onSubmit={submit}>
            <h2 className="volunteer__month">{W.WHO}</h2>
            <div className="volunteer__names">
              <label>
                {W.FIRST_NAME}
                <input
                  value={firstName}
                  onChange={(event) => setFirstName(event.target.value)}
                  autoComplete="given-name"
                  required
                />
              </label>
              <label>
                {W.LAST_NAME}
                <input
                  value={lastName}
                  onChange={(event) => setLastName(event.target.value)}
                  autoComplete="family-name"
                  required
                />
              </label>
            </div>
            <div>
              <label className="volunteer__check">
                <input
                  type="checkbox"
                  checked={showName}
                  onChange={() => setShowName((now) => !now)}
                />
                {W.SHOW_NAME}
              </label>
              <p className="volunteer__hint">
                {W.familiesSee} <strong>{shownAs}</strong>
                {/* "Sarah M." ends a sentence by itself. */}
                {shownAs.endsWith('.') ? ' ' : '. '}
                {W.STAFF_SEE}
              </p>
            </div>
            <fieldset className="volunteer__jobs">
              <legend>
                {W.JOBS} <span>{W.JOBS_OPTIONAL}</span>
              </legend>
              <div>
                {JOBS.map((job) => (
                  <button
                    key={job}
                    type="button"
                    aria-pressed={likes.has(job)}
                    onClick={() => setLikes((now) => toggle(now, job))}
                  >
                    {JOB_NAMES[job]}
                  </button>
                ))}
              </div>
            </fieldset>
            <label className="volunteer__phone">
              {W.PHONE}
              <span className="volunteer__hint">{W.PHONE_WHY}</span>
              <input
                type="tel"
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel-national"
                required
              />
            </label>
            {isNew && check.needed && <div ref={check.box} />}
            {isNew && check.failed && (
              <div className="volunteer__check-failed">
                <p className="volunteer__error" role="alert">
                  {W.CHECK_FAILED}
                </p>
                <button
                  type="button"
                  className="button button--quiet"
                  onClick={check.reset}
                >
                  {W.CHECK_AGAIN}
                </button>
              </div>
            )}
            {error && (
              <p className="volunteer__error" role="alert">
                {error}
              </p>
            )}
            {saved && (
              <p className="volunteer__saved" role="status">
                {saved}
              </p>
            )}
            {canSignUp ? (
              <button
                type="submit"
                className="button"
                disabled={saving || waiting || (isNew && count === 0)}
              >
                {button}
              </button>
            ) : (
              <p className="volunteer__error">{W.NO_KEY}</p>
            )}
            <p className="volunteer__hint">{W.AGE}</p>
            {season.mine !== null && (
              // Only the season's reminders flag changes: unsaved edits stay.
              <VolunteerReminders season={season} onSeason={setSeason} />
            )}
            {season.mine !== null && (
              <button
                ref={leaveButton}
                type="button"
                className="button button--quiet volunteer__leave"
                disabled={saving}
                onClick={() => setLeaving(true)}
              >
                {W.LEAVE}
              </button>
            )}
          </form>
        )}
        {leaving && (
          <ConfirmDialog
            title={W.ASK_LEAVE}
            body={W.ASK_LEAVE_BODY}
            yes={W.YES_LEAVE}
            no={W.KEEP}
            onYes={leave}
            onNo={() => setLeaving(false)}
            returnFocus={leaveButton}
          />
        )}
      </div>
    </div>
  )
}

function Hero() {
  return (
    <div className="page-top">
      <h1>{W.TITLE}</h1>
      <p>{W.INTRO}</p>
      <p className="volunteer__levels">{W.LEVELS}</p>
    </div>
  )
}

function RaceRow({
  race,
  picked,
  onToggle,
}: {
  race: CrewRace
  picked: boolean
  onToggle: () => void
}) {
  const level = levelWords(race)
  const name = race.name ?? RaceWords.LOCAL
  const bars = race.lead === null ? 0 : LEVEL_BARS[race.level]
  return (
    <button
      type="button"
      className="volunteer__race"
      aria-pressed={picked}
      aria-label={`${formatTrackDate(race.date)}, ${name}, ${level}, ${leadWords(race.lead)}`}
      onClick={onToggle}
    >
      <DatePlate date={race.date} />
      <span className="volunteer__about" aria-hidden="true">
        <span className="volunteer__name">{name}</span>
        <span className="volunteer__level" data-bars={bars}>
          <span className="volunteer__bars">
            {[1, 2, 3].map((n) => (
              <span key={n} data-on={bars >= n} />
            ))}
          </span>
          {level}
        </span>
        <span className="volunteer__lead">{leadWords(race.lead)}</span>
      </span>
      <span className="volunteer__ring" aria-hidden="true" data-on={picked}>
        {picked && (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
            <path
              d="M5 12.5l4.5 4.5L19 7.5"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
      </span>
    </button>
  )
}

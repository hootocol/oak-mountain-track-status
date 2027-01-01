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
import { rememberSignedUp, volunteerKey } from '../volunteerKey'
import { StillComing } from './StillComing'
import { VolunteerReminders } from './VolunteerReminders'
import {
  LEVEL_BARS,
  VolunteerWords as W,
  leadWords,
  levelWords,
} from './volunteerWords'

const JOBS = Object.keys(JOB_NAMES) as Job[]

/** Which screen the volunteer page shows (user, 2026-12-31). */
const Screen = {
  /** Who you are: joining the list, or changing your details. */
  DETAILS: 'details',
  /** The races you can help at, a month at a time. */
  PICK: 'pick',
  /** Signed up: your details, your races, reminders. */
  HOME: 'home',
} as const
type Screen = (typeof Screen)[keyof typeof Screen]

/**
 * The volunteer page (PLAN item 19). "It really needs to focus on the
 * form. Once the form is completed, go to a second screen to pick races"
 * (user, 2026-12-31): who you are first, which joins the volunteer list;
 * then the races, a month at a time, "not a big long list". Coming back,
 * a volunteer checks their details, changes them if need be, then picks.
 * A volunteer is a phone: it keeps a secret that says who you are. Families
 * see a first name and last initial, never more.
 */
export function VolunteerPage() {
  const [season, setSeason] = useState<CrewSeason | null>(null)
  const [screen, setScreen] = useState<Screen>(Screen.DETAILS)
  /** Joined just now: the races are step 2 of 2. */
  const [joined, setJoined] = useState(false)
  /** Sent to add an email on the way to picking races: go on to them. */
  const [thenPick, setThenPick] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [monthAt, setMonthAt] = useState(0)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [showName, setShowName] = useState(true)
  const [likes, setLikes] = useState<Set<Job>>(new Set())
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const leaveButton = useRef<HTMLButtonElement>(null)
  const canSignUp = useMemo(() => volunteerKey() !== undefined, [])

  const fill = (got: CrewSeason) => {
    setSeason(got)
    const { mine } = got
    rememberSignedUp(mine !== null)
    if (mine === null) {
      setPicked(new Set())
      return
    }
    setPicked(new Set(mine.races))
    setFirstName(mine.firstName)
    setLastName(mine.lastName)
    setPhone(formatPhone(mine.phone))
    setEmail(mine.email ?? '')
    setShowName(mine.showName)
    setLikes(new Set(mine.likes))
  }

  useEffect(() => {
    let gone = false
    api
      .crew()
      .then((got) => {
        if (gone) return
        fill(got)
        setScreen(got.mine === null ? Screen.DETAILS : Screen.HOME)
      })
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
        <Hero title={W.TITLE} text={W.INTRO} />
        <div className="page">
          <p className="volunteer__note" role={error ? 'alert' : 'status'}>
            {error ?? W.LOADING}
          </p>
        </div>
      </div>
    )
  }

  const { mine } = season
  const go = (to: Screen) => {
    setError(null)
    setSaved(null)
    setScreen(to)
  }
  const first = firstName.trim()
  const shownAs =
    (first && shownName(first, lastName.trim(), showName)) || W.ANONYMOUS
  const waiting = isNew && check.needed && check.token === null

  const toggle = <T,>(set: Set<T>, value: T) => {
    const next = new Set(set)
    if (next.has(value)) next.delete(value)
    else next.add(value)
    return next
  }

  /** Sends who you are with these races; gives what the site saved. */
  const save = async (races: string[]) => {
    setSaving(true)
    setError(null)
    setSaved(null)
    try {
      const got = await api.signUp({
        firstName,
        lastName,
        phone,
        email,
        showName,
        likes: JOBS.filter((job) => likes.has(job)),
        races: season.races
          .map((race) => race.date)
          .filter((date) => races.includes(date)),
        ...(check.token === null ? {} : { check: check.token }),
      })
      fill(got)
      return got
    } catch (caught) {
      setError(messageOf(caught))
      check.reset()
      return null
    } finally {
      setSaving(false)
    }
  }

  const sendDetails = async (event: FormEvent) => {
    event.preventDefault()
    const got = await save(mine?.races ?? [])
    if (got === null) return
    if (isNew) {
      setJoined(true)
      setMonthAt(0)
      setScreen(Screen.PICK)
    } else if (thenPick) {
      // Reset by the next "Change my details" or "Pick races".
      setMonthAt(0)
      setScreen(Screen.PICK)
      setSaved(W.DETAILS_SAVED)
    } else {
      setScreen(Screen.HOME)
      setSaved(W.DETAILS_SAVED)
    }
  }

  const sendPicks = async () => {
    const got = await save([...picked])
    if (got === null) return
    setScreen(Screen.HOME)
    setSaved(W.saved(got.mine?.races.length ?? 0))
  }

  /** Back to your page, the races as they were. */
  const skipPicks = () => {
    setPicked(new Set(mine?.races ?? []))
    go(Screen.HOME)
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
      setEmail('')
      setShowName(true)
      setLikes(new Set())
      setJoined(false)
      setScreen(Screen.DETAILS)
      setSaved(W.LEFT)
    } catch (caught) {
      setError(messageOf(caught))
    } finally {
      setSaving(false)
    }
  }

  const notes = (
    <>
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
    </>
  )

  if (screen === Screen.PICK) {
    const months = byMonth(season.races)
    const at = Math.min(monthAt, Math.max(months.length - 1, 0))
    const month = months[at]
    const inMonth =
      month?.items.filter((race) => picked.has(race.date)).length ?? 0
    const all = season.races.filter((race) => picked.has(race.date)).length
    return (
      <div className="volunteer">
        <Hero
          step={joined ? W.STEP_TWO : undefined}
          title={joined ? W.onList(first) : W.PICK_TITLE}
          text={W.PICK_INTRO}
        />
        <div className="page">
          {month === undefined ? (
            <p className="volunteer__note">{W.NO_RACES}</p>
          ) : (
            <section className="volunteer__month-pick" aria-label={month.month}>
              <div className="volunteer__month-bar">
                <button
                  type="button"
                  className="volunteer__arrow"
                  aria-label={W.PREV_MONTH}
                  disabled={at === 0}
                  onClick={() => setMonthAt(at - 1)}
                >
                  <Arrow d="M15 5l-7 7 7 7" />
                </button>
                <h2 className="volunteer__month">{month.month}</h2>
                <button
                  type="button"
                  className="volunteer__arrow"
                  aria-label={W.NEXT_MONTH}
                  disabled={at === months.length - 1}
                  onClick={() => setMonthAt(at + 1)}
                >
                  <Arrow d="M9 5l7 7-7 7" />
                </button>
              </div>
              <p className="volunteer__levels">{W.LEVELS}</p>
              <ul className="volunteer__list">
                {month.items.map((race) => (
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
          )}
          <div className="volunteer__card volunteer__picks">
            {notes}
            {month !== undefined && (
              <>
                <p className="volunteer__count">
                  {W.pickedCount(inMonth, month.month, all)}
                </p>
                <button
                  type="button"
                  className="button"
                  disabled={saving}
                  onClick={() => void sendPicks()}
                >
                  {saving ? W.SAVING : W.SAVE_PICKS}
                </button>
              </>
            )}
            <button
              type="button"
              className="button button--quiet"
              disabled={saving}
              onClick={skipPicks}
            >
              {joined ? W.SKIP : W.BACK}
            </button>
            {month !== undefined && (
              <p className="volunteer__hint">{W.PLANS_CHANGE}</p>
            )}
          </div>
        </div>
      </div>
    )
  }

  if (screen === Screen.HOME && mine !== null) {
    const helping = season.races.filter((race) =>
      mine.races.includes(race.date),
    )
    // No email yet (signed up before it was asked): get it before races,
    // since every save needs it.
    const toPick = mine.email === null ? Screen.DETAILS : Screen.PICK
    return (
      <div className="volunteer">
        <Hero title={W.welcome(mine.firstName)} text={W.HOME_INTRO} />
        <div className="page">
          {notes}
          <StillComing season={season} onSeason={setSeason} />
          <section className="volunteer__card" aria-label={W.DETAILS}>
            <h2 className="volunteer__month">{W.DETAILS}</h2>
            <dl className="volunteer__details">
              <dt>{W.NAME}</dt>
              <dd>{`${mine.firstName} ${mine.lastName}`}</dd>
              <dt>{W.PHONE}</dt>
              <dd>{formatPhone(mine.phone)}</dd>
              <dt>{W.EMAIL}</dt>
              <dd>
                {mine.email === null ? (
                  W.NO_EMAIL
                ) : (
                  <EmailWords email={mine.email} />
                )}
              </dd>
              <dt>{W.FAMILIES_SEE}</dt>
              <dd>
                {shownName(mine.firstName, mine.lastName, mine.showName) ||
                  W.A_VOLUNTEER}
              </dd>
            </dl>
            {mine.email === null && (
              <p className="volunteer__error">{W.ADD_EMAIL}</p>
            )}
            <button
              type="button"
              className="button button--quiet"
              onClick={() => {
                setThenPick(false)
                go(Screen.DETAILS)
              }}
            >
              {mine.email === null ? W.ADD_MY_EMAIL : W.CHANGE_DETAILS}
            </button>
          </section>
          <section className="volunteer__card" aria-label={W.HELPING}>
            <h2 className="volunteer__month">{W.HELPING}</h2>
            {helping.length === 0 ? (
              <p className="volunteer__hint">{W.NO_PICKS}</p>
            ) : (
              <ul className="volunteer__helping">
                {helping.map((race) => (
                  <li key={race.date}>
                    <DatePlate date={race.date} />
                    <span>
                      <span className="volunteer__name">
                        {race.name ?? RaceWords.LOCAL}
                      </span>
                      <span className="volunteer__lead">
                        {leadWords(race.lead)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <button
              type="button"
              className="button"
              onClick={() => {
                setJoined(false)
                setMonthAt(0)
                setThenPick(toPick === Screen.DETAILS)
                go(toPick)
              }}
            >
              {W.PICK_RACES}
            </button>
          </section>
          <VolunteerReminders season={season} onSeason={setSeason} />
          <button
            ref={leaveButton}
            type="button"
            className="button button--quiet volunteer__leave"
            disabled={saving}
            onClick={() => setLeaving(true)}
          >
            {W.LEAVE}
          </button>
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

  const button = saving
    ? W.SAVING
    : waiting
      ? check.failed
        ? W.CHECK_WAITING
        : W.CHECKING
      : isNew
        ? W.JOIN
        : W.SAVE_DETAILS
  return (
    <div className="volunteer">
      <Hero
        step={isNew ? W.STEP_ONE : undefined}
        title={isNew ? W.TITLE : W.DETAILS}
        text={isNew ? W.INTRO : W.DETAILS_INTRO}
      />
      <div className="page">
        {/* On an iPhone, sign up from the Home Screen, where reminders work. */}
        {isNew && <VolunteerReminders season={season} onSeason={setSeason} />}
        <form className="volunteer__form" onSubmit={sendDetails}>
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
          <label className="volunteer__phone">
            {W.EMAIL}
            <span className="volunteer__hint">{W.EMAIL_WHY}</span>
            {/* Text, not type="email": the site's check decides, where the
                browser's refuses "josé@…". Phones still show the email
                keyboard. */}
            <input
              type="text"
              inputMode="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
            />
          </label>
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
          {notes}
          {canSignUp ? (
            <button
              type="submit"
              className="button"
              disabled={saving || waiting}
            >
              {button}
            </button>
          ) : (
            <p className="volunteer__error">{W.NO_KEY}</p>
          )}
          {!isNew && (
            <button
              type="button"
              className="button button--quiet"
              disabled={saving}
              onClick={() => {
                if (mine !== null) fill(season)
                go(Screen.HOME)
              }}
            >
              {W.BACK}
            </button>
          )}
          <p className="volunteer__hint">{W.AGE}</p>
        </form>
      </div>
    </div>
  )
}

function Hero({
  step,
  title,
  text,
}: {
  step?: string
  title: string
  text: string
}) {
  return (
    <div className="page-top">
      {step && <p className="volunteer__step">{step}</p>}
      <h1>{title}</h1>
      <p>{text}</p>
    </div>
  )
}

/** An email that wraps after its @, not partway through a word. */
function EmailWords({ email }: { email: string }) {
  const at = email.indexOf('@') + 1
  return (
    <>
      {email.slice(0, at)}
      <wbr />
      {email.slice(at)}
    </>
  )
}

function Arrow({ d }: { d: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d={d}
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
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

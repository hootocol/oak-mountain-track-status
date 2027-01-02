import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  JOB_NAMES,
  formatPhone,
  type CrewRace,
  type CrewSeason,
  type Job,
} from '../../shared/crew'
import { HOME_TRACKS, homeTrackName, isHomeTrack } from '../../shared/homeTrack'
import { RaceWords } from '../../shared/races'
import { byMonth, formatTrackDate } from '../../shared/trackTime'
import { api, messageOf } from '../api'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { DatePlate } from '../components/DatePlate'
import { useHumanCheck } from '../humanCheck'
import { installApp, useCanInstall } from '../installApp'
import { AlertsMode } from '../pushAlerts'
import { rememberSignedUp, volunteerKey } from '../volunteerKey'
import { StillComing } from './StillComing'
import { useRemindersMode } from './useRemindersMode'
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
  /**
   * The app and reminders: step 3 once on the list, and from the box at the
   * top of their page until they have them (user, 2027-01-01: "I really want
   * the user to be prompted to install the app").
   */
  APP: 'app',
} as const
type Screen = (typeof Screen)[keyof typeof Screen]

/**
 * The volunteer page (PLAN item 19). "It really needs to focus on the
 * form. Once the form is completed, go to a second screen to pick races"
 * (user, 2026-12-31): who you are first, which joins the volunteer list;
 * then the races, a month at a time, "not a big long list". Coming back,
 * a volunteer checks their details, changes them if need be, then picks.
 * A volunteer is a phone: it keeps a secret that says who you are. Only
 * staff see a volunteer's name and number (PLAN D58).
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
  const [likes, setLikes] = useState<Set<Job>>(new Set())
  // '' until picked: the select's "Pick one".
  const [homeTrack, setHomeTrack] = useState('')
  const [zip, setZip] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  /** Step 3's words above the app: what they just saved. */
  const [thanks, setThanks] = useState<string | null>(null)
  const [added, setAdded] = useState(false)
  /** Step 3 as it opened, kept while they're on it. */
  const [offerApp, setOfferApp] = useState(false)
  const leaveButton = useRef<HTMLButtonElement>(null)
  const canSignUp = useMemo(() => volunteerKey() !== undefined, [])
  const [mode, setMode] = useRemindersMode(season?.reminders ?? null)
  const canInstall = useCanInstall()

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
    setLikes(new Set(mine.likes))
    setHomeTrack(mine.homeTrack ?? '')
    setZip(mine.zip ?? '')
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
  const remindersOff = season !== null && !season.reminders
  /** An iPhone in Safari: the app is where reminders come. */
  const appForReminders = remindersOff && mode === AlertsMode.INSTALL
  /** Reminders this browser can turn on itself, as Chrome on Android can. */
  const canRemind = remindersOff && mode === AlertsMode.OFF
  /** The app to add: for reminders, or handy where Chrome offers it. */
  const appToAdd = appForReminders || (canRemind && canInstall)
  /** Step 3 is there when the phone has something to turn on or add. */
  const stepThree = appForReminders || canRemind
  const notYet = appForReminders ? W.NOT_YET_APP : W.NOT_YET_BOTH
  /**
   * Their page's box or reminders card, chosen as the page opens and the
   * phone is known, so a tap there (Stop, or Chrome offering the app late)
   * changes the card but never swaps it for the box (review, 2027-01-01).
   */
  const arrived = screen === Screen.HOME && mode !== null
  const [chosen, setChosen] = useState({ arrived: false, nudge: false })
  if (chosen.arrived !== arrived) setChosen({ arrived, nudge: appToAdd })
  const nudge = chosen.nudge
  // Taken as three until the phone is known: it nearly always is.
  const steps = mode === null || stepThree ? 3 : 2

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
        likes: JOBS.filter((job) => likes.has(job)),
        // None from one who signed up before they were asked, picking
        // races: the site keeps what's saved.
        homeTrack: isHomeTrack(homeTrack) ? homeTrack : null,
        zip: zip.trim() === '' ? null : zip,
        races: season.races
          .map((race) => race.date)
          .filter((date) => races.includes(date)),
        // What this page had, so a change staff made since stays.
        ...(mine ? { had: mine.races } : {}),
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

  /** Once on the list and past the races: step 3, if there is one. */
  const done = (said: string) => {
    if (joined && stepThree) {
      setThanks(said)
      setOfferApp(appToAdd)
      setScreen(Screen.APP)
    } else {
      setJoined(false)
      setScreen(Screen.HOME)
      setSaved(said)
    }
  }

  const sendPicks = async () => {
    const got = await save([...picked])
    if (got === null) return
    done(W.saved(got.mine?.races.length ?? 0))
  }

  /** Back to your page, the races as they were. */
  const skipPicks = () => {
    setPicked(new Set(mine?.races ?? []))
    setError(null)
    if (joined) done(W.saved(mine?.races.length ?? 0))
    else go(Screen.HOME)
  }

  const addApp = async () => {
    setAdded(await installApp())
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
      setLikes(new Set())
      setHomeTrack('')
      setZip('')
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
          step={joined ? W.step(2, steps) : undefined}
          title={W.PICK_TITLE}
          text={
            joined
              ? `${W.onList(firstName.trim())} ${W.PICK_INTRO}`
              : W.PICK_INTRO
          }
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
          {month !== undefined && (
            // Kept in reach above the tab bar while the races scroll: only
            // the count and Save, so it covers little of them.
            <div className="volunteer__card volunteer__picks">
              {notes}
              <p className="volunteer__count">
                {W.pickedCount(inMonth, month.month, all)}
              </p>
              <button
                type="button"
                className="button button--plate"
                disabled={saving}
                onClick={() => void sendPicks()}
              >
                {saving ? W.SAVING : W.savePicks(all)}
              </button>
            </div>
          )}
          <div className="volunteer__after">
            {month === undefined && notes}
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

  const reminders = (
    <VolunteerReminders
      season={season}
      onSeason={setSeason}
      mode={mode}
      onMode={setMode}
    />
  )

  if (screen === Screen.APP && mine !== null) {
    const leaveApp = () => {
      setJoined(false)
      setAdded(false)
      go(Screen.HOME)
    }
    return (
      <div className="volunteer">
        <Hero
          step={joined ? W.step(3, 3) : undefined}
          title={offerApp ? W.APP_TITLE : W.REMIND_TITLE}
          // Only while the page can still do what it asks (review,
          // 2027-01-01): not once reminders are on or blocked, or Chrome's
          // prompt has been turned down.
          text={joined ? (thanks ?? '') : appToAdd ? notYet : undefined}
        />
        <div className="page volunteer__app">
          {offerApp && (
            <ul className="volunteer__perks">
              {W.PERKS.map((perk) => (
                <li key={perk}>{perk}</li>
              ))}
            </ul>
          )}
          {offerApp && canInstall && (
            <div className="volunteer__add">
              <button
                type="button"
                className="button button--plate"
                onClick={() => void addApp()}
              >
                {W.ADD_APP}
              </button>
              <p className="volunteer__hint">{W.ADD_APP_HOW}</p>
            </div>
          )}
          {added && (
            <p className="volunteer__saved" role="status">
              {W.APP_ADDED}
            </p>
          )}
          {reminders}
          <button
            type="button"
            className="button button--quiet volunteer__later"
            onClick={leaveApp}
          >
            {!joined ? W.BACK : season.reminders ? W.DONE : W.NOT_NOW}
          </button>
          {joined && !season.reminders && (
            <p className="volunteer__hint">{W.NOT_NOW_NOTE}</p>
          )}
        </div>
      </div>
    )
  }

  if (screen === Screen.HOME && mine !== null) {
    const helping = season.races.filter((race) =>
      mine.races.includes(race.date),
    )
    // No email, or no home track (signed up before they were asked): get
    // them before races, as a sign-up now needs them.
    const missing = mine.email === null || mine.homeTrack === null
    const toPick = missing ? Screen.DETAILS : Screen.PICK
    return (
      <div className="volunteer">
        <Hero title={W.welcome(mine.firstName)} text={W.HOME_INTRO} />
        <div className="page">
          {notes}
          <StillComing season={season} onSeason={setSeason} />
          {nudge ? (
            // At the top until they have it (user, 2027-01-01).
            <section className="volunteer__nudge" aria-label={W.NOT_YET}>
              <h2>{W.NOT_YET}</h2>
              <p>{notYet}</p>
              <button
                type="button"
                className="button button--plate"
                onClick={() => {
                  setJoined(false)
                  setOfferApp(true)
                  go(Screen.APP)
                }}
              >
                {W.SHOW_ME}
              </button>
            </section>
          ) : (
            // At the top, on or off, so it stays put when they tap it.
            reminders
          )}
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
                  W.NONE_YET
                ) : (
                  <EmailWords email={mine.email} />
                )}
              </dd>
              <dt>{W.HOME_TRACK}</dt>
              <dd>
                {mine.homeTrack === null || mine.zip === null
                  ? W.NONE_YET
                  : W.home(homeTrackName(mine.homeTrack), mine.zip)}
              </dd>
            </dl>
            {mine.email === null && (
              <p className="volunteer__error">{W.ADD_EMAIL}</p>
            )}
            {mine.homeTrack === null && (
              <p className="volunteer__error">{W.ADD_HOME}</p>
            )}
            <button
              type="button"
              className="button button--quiet"
              onClick={() => {
                setThenPick(false)
                go(Screen.DETAILS)
              }}
            >
              {mine.email === null
                ? W.ADD_MY_EMAIL
                : mine.homeTrack === null
                  ? W.ADD_MY_HOME
                  : W.CHANGE_DETAILS}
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
        step={isNew ? W.step(1, steps) : undefined}
        title={isNew ? W.TITLE : W.DETAILS}
        text={isNew ? W.INTRO : W.DETAILS_INTRO}
      />
      <div className="page">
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
          {/* Each note short, on its label's line, so the boxes sit close
              (user, 2027-01-01: "the fields are too far apart"; 2027-01-02:
              "They need to be stacked closely"). */}
          <label className="volunteer__phone">
            <span>
              {W.PHONE} <span className="volunteer__hint">{W.PHONE_WHY}</span>
            </span>
            <input
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              autoComplete="tel-national"
              required
            />
          </label>
          <label className="volunteer__phone">
            <span>
              {W.EMAIL} <span className="volunteer__hint">{W.EMAIL_WHY}</span>
            </span>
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
          <div className="volunteer__names">
            <label>
              <span>
                {W.HOME_TRACK}{' '}
                <span className="volunteer__hint">{W.HOME_TRACK_WHY}</span>
              </span>
              <select
                value={homeTrack}
                onChange={(event) => setHomeTrack(event.target.value)}
                required
              >
                <option value="" disabled>
                  {W.PICK_HOME_TRACK}
                </option>
                {HOME_TRACKS.map((home) => (
                  <option key={home.value} value={home.value}>
                    {home.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="volunteer__zip">
              {W.ZIP}
              <input
                inputMode="numeric"
                value={zip}
                onChange={(event) => setZip(event.target.value)}
                autoComplete="postal-code"
                maxLength={10}
                required
              />
            </label>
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
          <p className="volunteer__hint volunteer__who">{W.WHO_SEES}</p>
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
  text?: string
}) {
  return (
    <div className="page-top">
      {step && <p className="volunteer__step">{step}</p>}
      <h1>{title}</h1>
      {text && <p>{text}</p>}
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
        <span className="volunteer__tap" data-on={picked}>
          {picked ? W.YOU_HELP : W.TAP_TO_HELP}
        </span>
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

import { useId, useRef, useState, type FormEvent } from 'react'
import {
  JOB_NAMES,
  formatPhone,
  nationalDigits,
  type Job,
  type LeadCrew,
  type ListedVolunteer,
} from '../../../shared/crew'
import { CrewAnswer } from '../../../shared/crewReminders'
import { HomeTrack } from '../../../shared/homeTrack'
import {
  formatDayMonth,
  formatShortDate,
  trackDate,
} from '../../../shared/trackTime'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { Sheet } from '../../components/Sheet'
import {
  GroupEmail,
  Home,
  Miles,
  NameLine,
  Part,
  Reach,
  Said,
} from './StaffingParts'
import { StaffingWords as W } from './staffingWords'
import {
  aboutAll,
  aboutDetails,
  aboutRemoving,
  aboutVolunteer,
  type Staffing,
} from './useStaffing'

const JOBS = Object.keys(JOB_NAMES) as Job[]

/**
 * The list's views, each a chip with its count (user, 2027-01-02: "sort/
 * filter by volunteer stats, distance, etc").
 */
const Show = {
  EVERYONE: 'everyone',
  OAK_MOUNTAIN: 'oak-mountain',
  NOT_APPROVED: 'not-approved',
  NO_RACES: 'no-races',
  NEVER_HELPED: 'never-helped',
} as const
type Show = (typeof Show)[keyof typeof Show]

const SHOWS: readonly {
  show: Show
  label: (n: number) => string
  has: (volunteer: ListedVolunteer) => boolean
}[] = [
  { show: Show.EVERYONE, label: W.everyone, has: () => true },
  {
    show: Show.OAK_MOUNTAIN,
    label: W.oakMountain,
    has: (v) => v.homeTrack === HomeTrack.OAK_MOUNTAIN,
  },
  { show: Show.NOT_APPROVED, label: W.notApproved, has: (v) => v.isNew },
  {
    show: Show.NO_RACES,
    label: W.noRacesYet,
    has: (v) => v.races.length === 0,
  },
  { show: Show.NEVER_HELPED, label: W.neverHelped, has: (v) => v.helped === 0 },
]

/**
 * The list's orders; ties keep the site's, by name. Those with no miles
 * known come last when closest is first.
 */
type Sort = keyof typeof W.SORTS
const SORTS: Record<Sort, (a: ListedVolunteer, b: ListedVolunteer) => number> =
  {
    CLOSEST: (a, b) => (a.miles ?? Infinity) - (b.miles ?? Infinity),
    MOST_HELPED: (a, b) => b.helped - a.helped,
    // Full UTC instants, so in order as text.
    NEWEST: (a, b) => b.signedUp.localeCompare(a.signedUp),
    NAME: () => 0,
  }

/** How far, in miles, to show within; null for any distance. */
const DISTANCES = [10, 25, 50] as const

/** A volunteer found by `query`: part of their name, or of their number. */
function matches(volunteer: ListedVolunteer, query: string) {
  const words = query.trim().toLowerCase()
  // As the site keeps numbers: without the country's code, typed or not.
  const digits = nationalDigits(
    query.replace(/^\s*\+\s*1/, '').replace(/\D/g, ''),
  )
  return (
    words === '' ||
    volunteer.name.toLowerCase().includes(words) ||
    (digits !== '' && volunteer.phone.includes(digits))
  )
}

/** "Joined Dec 30, in the app", in the track's time. */
const joinedLine = (volunteer: ListedVolunteer) =>
  W.joined(
    formatDayMonth(trackDate(new Date(volunteer.signedUp))),
    volunteer.signedUpIn,
  )

/**
 * Everyone on the volunteer list, to find, call or email, and to change
 * (user, 2027-01-01: race leads "have the authority to make changes to
 * volunteers on all races and manage all volunteers"; mockup "The
 * volunteer list"). It shows in the off-season too, with no race on.
 */
export function VolunteerList({ staffing }: { staffing: Staffing }) {
  const id = useId()
  const card = useRef<HTMLElement>(null)
  const [query, setQuery] = useState('')
  const [show, setShow] = useState<Show>(Show.EVERYONE)
  const [sort, setSort] = useState<Sort>('CLOSEST')
  const [within, setWithin] = useState<number | null>(null)
  const [openId, setOpenId] = useState<number | null>(null)
  const { loaded, error } = staffing
  const everyone = loaded?.volunteers ?? []
  const has = SHOWS.find((view) => view.show === show)!.has
  const shown = everyone
    .filter(
      (v) =>
        has(v) &&
        (within === null || (v.miles !== null && v.miles <= within)) &&
        matches(v, query),
    )
    .sort(SORTS[sort])
  // Gone from the list, as when taken off it, their sheet closes.
  const open = everyone.find((v) => v.id === openId)
  return (
    <section className="admin-card" aria-labelledby={id} ref={card}>
      <h2 id={id} className="admin-card__title">
        {W.VOLUNTEERS}
      </h2>
      <div className="staffing">
        {/* Said of one whose sheet closed as they left the list. */}
        {openId !== null &&
          open === undefined &&
          aboutAll(openId).map((about) => (
            <Said key={about} staffing={staffing} about={about} />
          ))}
        {error ? (
          <p className="staffing__error" role="alert">
            {error}
          </p>
        ) : loaded === null ? (
          <p className="muted">{W.LOADING}</p>
        ) : everyone.length === 0 ? (
          <p className="muted">{W.NO_LIST}</p>
        ) : (
          <>
            <p className="muted">{W.listIntro(everyone.length)}</p>
            <label className="staffing__field">
              {W.FIND}
              <input
                type="search"
                placeholder={W.FIND_HINT}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <div className="staffing__order">
              <label className="staffing__field">
                {W.SORT_BY}
                <select
                  value={sort}
                  onChange={(event) => setSort(event.target.value as Sort)}
                >
                  {(Object.keys(W.SORTS) as Sort[]).map((key) => (
                    <option key={key} value={key}>
                      {W.SORTS[key]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="staffing__field">
                {W.HOW_FAR}
                <select
                  value={within ?? ''}
                  onChange={(event) =>
                    setWithin(
                      event.target.value === ''
                        ? null
                        : Number(event.target.value),
                    )
                  }
                >
                  <option value="">{W.ANY_DISTANCE}</option>
                  {DISTANCES.map((miles) => (
                    <option key={miles} value={miles}>
                      {W.within(miles)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="staffing__chips">
              {SHOWS.map((view) => (
                <button
                  key={view.show}
                  type="button"
                  aria-pressed={show === view.show}
                  onClick={() => setShow(view.show)}
                >
                  {view.label(everyone.filter(view.has).length)}
                </button>
              ))}
            </p>
            {shown.length === 0 ? (
              <p className="muted">{W.NONE_FOUND}</p>
            ) : (
              <>
                <GroupEmail emails={shown.map((v) => v.email)} />
                <ul className="staffing__list">
                  {shown.map((v) => (
                    <li key={v.id} aria-label={v.name}>
                      <div className="staffing__top">
                        <NameLine name={v.name} isNew={v.isNew} />
                        <Miles volunteer={v} />
                      </div>
                      <Home volunteer={v} isNew={v.isNew} />
                      <p className="muted">{W.helped(v.helped)}</p>
                      {v.likes.length > 0 && (
                        <p className="muted">
                          {W.likes(v.likes.map((job) => JOB_NAMES[job]))}
                        </p>
                      )}
                      <p className="muted">
                        {v.races.length === 0
                          ? W.NO_RACES
                          : W.helpingAt(v.races.map(formatDayMonth))}
                      </p>
                      <p className="muted">{joinedLine(v)}</p>
                      <Reach name={v.name} phone={v.phone} email={v.email}>
                        <button
                          type="button"
                          className="button button--plate"
                          aria-label={W.changeLabel(v.name)}
                          onClick={() => {
                            staffing.refresh()
                            setOpenId(v.id)
                          }}
                        >
                          {W.CHANGE}
                        </button>
                      </Reach>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
      {open && (
        <Sheet
          heading={open.name}
          subheading={joinedLine(open)}
          returnFocus={card}
          onClose={() => setOpenId(null)}
        >
          <VolunteerSheet
            // A fresh sheet for each volunteer.
            key={open.id}
            volunteer={open}
            staffing={staffing}
          />
        </Sheet>
      )}
    </section>
  )
}

/**
 * One volunteer, to change (mockup "One volunteer"): their details, the
 * races they're on, and taking them off the list.
 */
function VolunteerSheet({
  volunteer,
  staffing,
}: {
  volunteer: ListedVolunteer
  staffing: Staffing
}) {
  const { busy } = staffing
  const races = [...(staffing.loaded?.crews.values() ?? [])]
  const on = races.filter((race) => memberOf(race, volunteer.id))
  const off = races.filter((race) => !memberOf(race, volunteer.id))
  const place = (date: string, isOn: boolean) =>
    void staffing.placeOnRace(
      aboutVolunteer(volunteer.id),
      date,
      volunteer.id,
      isOn,
      (isOn ? W.onRace : W.offRace)(volunteer.name, formatShortDate(date)),
    )
  const [picked, setPicked] = useState<string | null>(null)
  const putOn = off.find((race) => race.date === picked) ?? off[0]
  const [asking, setAsking] = useState(false)
  const offButton = useRef<HTMLButtonElement>(null)
  return (
    <div className="staffing">
      <Details volunteer={volunteer} staffing={staffing} />
      <Part title={W.THEIR_RACES}>
        {on.length === 0 ? (
          <p className="muted">{W.NO_RACES}</p>
        ) : (
          <ul className="staffing__list">
            {on.map((race) => {
              const member = memberOf(race, volunteer.id)!
              const when = formatShortDate(race.date)
              return (
                <li key={race.date} aria-label={when}>
                  <p className="staffing__name">{when}</p>
                  <p className="muted">
                    {[
                      member.job === null
                        ? W.NO_POSITION
                        : JOB_NAMES[member.job],
                      member.answer === CrewAnswer.YES && W.COMING,
                      member.answer === CrewAnswer.NO && W.CANT,
                    ]
                      .filter(Boolean)
                      .join(', ')}
                  </p>
                  <button
                    type="button"
                    className="button button--quiet"
                    disabled={busy}
                    aria-label={W.takeOffOn(when)}
                    onClick={() => place(race.date, false)}
                  >
                    {W.TAKE_OFF}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        {races.length === 0 ? (
          <p className="muted">{W.NO_RACES_ON}</p>
        ) : putOn === undefined ? (
          <p className="muted">{W.ON_EVERY_RACE}</p>
        ) : (
          <>
            <label className="staffing__field">
              {W.PUT_ON_A_RACE}
              <select
                value={putOn.date}
                disabled={busy}
                onChange={(event) => setPicked(event.target.value)}
              >
                {off.map((race) => (
                  <option key={race.date} value={race.date}>
                    {formatShortDate(race.date)}
                    {race.name === null ? '' : `: ${race.name}`}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="button button--plate"
              disabled={busy}
              onClick={() => place(putOn.date, true)}
            >
              {W.putOnDate(formatDayMonth(putOn.date))}
            </button>
            <p className="muted">{W.PUT_ON_NOTE}</p>
          </>
        )}
        <Said staffing={staffing} about={aboutVolunteer(volunteer.id)} />
      </Part>
      <Part title={W.OFF_LIST}>
        <p className="muted">{W.OFF_LIST_NOTE}</p>
        <button
          ref={offButton}
          type="button"
          className="button button--danger"
          disabled={busy}
          onClick={() => setAsking(true)}
        >
          {W.takeOffList(volunteer.firstName)}
        </button>
        <Said staffing={staffing} about={aboutRemoving(volunteer.id)} />
      </Part>
      {asking && (
        <ConfirmDialog
          title={W.askOffList(volunteer.name)}
          body={W.OFF_LIST_NOTE}
          yes={W.YES_OFF_LIST}
          no={W.KEEP}
          onYes={() => {
            setAsking(false)
            void staffing.removeVolunteer(
              volunteer.id,
              W.offList(volunteer.name),
            )
          }}
          onNo={() => setAsking(false)}
          returnFocus={offButton}
        />
      )}
    </div>
  )
}

const memberOf = (race: LeadCrew, id: number) =>
  race.crew.find((member) => member.id === id)

/** A volunteer's details, to fix as they'd fill in the sign-up. */
function Details({
  volunteer,
  staffing,
}: {
  volunteer: ListedVolunteer
  staffing: Staffing
}) {
  const [firstName, setFirstName] = useState(volunteer.firstName)
  const [lastName, setLastName] = useState(volunteer.lastName)
  const [phone, setPhone] = useState(formatPhone(volunteer.phone))
  const [email, setEmail] = useState(volunteer.email ?? '')
  const [likes, setLikes] = useState<Job[]>(volunteer.likes)
  // Details changed elsewhere, or tidied by the site on Save, show here as
  // they come, keeping the form (and the focus) as it is.
  const shown = JSON.stringify([
    volunteer.firstName,
    volunteer.lastName,
    volunteer.phone,
    volunteer.email,
    volunteer.likes,
  ])
  const [seen, setSeen] = useState(shown)
  if (seen !== shown) {
    setSeen(shown)
    setFirstName(volunteer.firstName)
    setLastName(volunteer.lastName)
    setPhone(formatPhone(volunteer.phone))
    setEmail(volunteer.email ?? '')
    setLikes(volunteer.likes)
  }
  const save = (event: FormEvent) => {
    event.preventDefault()
    void staffing.saveVolunteer(
      volunteer.id,
      {
        firstName,
        lastName,
        phone,
        // None at all is kept as none: an older sign-up may have none.
        email: email.trim() === '' ? null : email,
        // In the sign-up's order, as the site keeps them.
        likes: JOBS.filter((job) => likes.includes(job)),
      },
      W.detailsSaved(`${firstName.trim()} ${lastName.trim()}`),
    )
  }
  const fields = [
    [W.FIRST_NAME, firstName, setFirstName, 'text'],
    [W.LAST_NAME, lastName, setLastName, 'text'],
    [W.MOBILE, phone, setPhone, 'tel'],
    [W.EMAIL_ADDRESS, email, setEmail, 'email'],
  ] as const
  return (
    <Part title={W.PERSON_DETAILS}>
      <form onSubmit={save}>
        {fields.map(([label, value, set, type]) => (
          <label key={label} className="staffing__field">
            {label}
            <input
              type={type}
              value={value}
              onChange={(event) => set(event.target.value)}
            />
          </label>
        ))}
        <fieldset className="staffing__jobs">
          <legend>{W.LIKED_JOBS}</legend>
          <p className="staffing__chips">
            {JOBS.map((job) => (
              <button
                key={job}
                type="button"
                aria-pressed={likes.includes(job)}
                onClick={() =>
                  setLikes((now) =>
                    now.includes(job)
                      ? now.filter((other) => other !== job)
                      : [...now, job],
                  )
                }
              >
                {JOB_NAMES[job]}
              </button>
            ))}
          </p>
        </fieldset>
        <button
          type="submit"
          className="button button--plate"
          disabled={staffing.busy}
        >
          {W.SAVE}
        </button>
        <Said staffing={staffing} about={aboutDetails(volunteer.id)} />
      </form>
    </Part>
  )
}

import { useId, useRef, useState, type ReactNode } from 'react'
import {
  JOB_NAMES,
  POSITIONS,
  fillPositions,
  type CrewMember,
  type Job,
  type LeadCrew,
  type ListedVolunteer,
} from '../../../shared/crew'
import { CrewAnswer } from '../../../shared/crewReminders'
import { formatTrackDate } from '../../../shared/trackTime'
import { DatePlate } from '../../components/UpcomingRaces'
import { Sheet } from '../../components/Sheet'
import { crewWords, leadWords } from '../volunteerWords'
import { NewVolunteers } from './NewVolunteers'
import { Call, GroupEmail, NameLine, Part, Reach, Said } from './StaffingParts'
import { StaffingWords as W, fullName } from './staffingWords'
import { aboutHelping, useStaffing, type Staffing } from './useStaffing'
import { VolunteerList } from './VolunteerList'

/** People who could help shown before "Show all". */
const FIRST_HELPERS = 5

/**
 * Each position's name: "Corner worker 1" where a crew has more than one.
 */
const POSITION_NAMES = POSITIONS.map((job, i) => {
  const same = POSITIONS.filter((other) => other === job).length
  const nth = POSITIONS.slice(0, i + 1).filter((other) => other === job).length
  return same === 1 ? JOB_NAMES[job] : `${JOB_NAMES[job]} ${nth}`
})

/** A race's crew and lead, on its line of the races list (user, 2026-12-31). */
export function StaffLines({ race }: { race: LeadCrew | undefined }) {
  if (!race) return null
  return (
    <>
      <span className="coming-up__line">{crewWords(race)}</span>
      <span className="coming-up__line">{leadWords(race.lead)}</span>
    </>
  )
}

/**
 * A race's staffing, in its sheet (user, 2026-12-31: "I don't like
 * managing the race in one interface and managing volunteers in another
 * interface and managing race leads in a third"; PLAN D59): its lead, its
 * crew in their positions, and the volunteers who could help.
 */
export function RaceStaffing({
  date,
  staffing,
}: {
  date: string
  staffing: Staffing
}) {
  const { loaded, error, busy } = staffing
  const race = loaded?.crews.get(date)
  return (
    <div className="staffing">
      <Said staffing={staffing} about={date} />
      {error ? (
        <p className="staffing__error" role="alert">
          {error}
        </p>
      ) : loaded === null ? (
        <p className="muted">{W.LOADING}</p>
      ) : race === undefined ? (
        <p className="muted">{W.NOT_ON}</p>
      ) : (
        <>
          <Lead date={date} staffing={staffing} />
          <Crew race={race} busy={busy} staffing={staffing} />
          <CouldHelp
            race={race}
            volunteers={loaded.volunteers}
            busy={busy}
            staffing={staffing}
          />
        </>
      )}
    </div>
  )
}

function Lead({ date, staffing }: { date: string; staffing: Staffing }) {
  const leads = staffing.loaded!.leads
  const leadId = leads.races.find((race) => race.date === date)?.leadId ?? null
  return (
    <Part title={W.LEAD}>
      <select
        aria-label={W.LEAD}
        value={leadId ?? ''}
        data-none={leadId === null}
        disabled={staffing.busy}
        onChange={(event) =>
          void staffing.setLead(
            date,
            event.target.value === '' ? null : Number(event.target.value),
          )
        }
      >
        <option value="">{W.NO_LEAD}</option>
        {leads.leads.map((lead) => (
          <option key={lead.id} value={lead.id}>
            {lead.id === leads.you ? W.you(lead.name) : lead.name}
          </option>
        ))}
      </select>
    </Part>
  )
}

function Crew({
  race,
  busy,
  staffing,
}: {
  race: LeadCrew
  busy: boolean
  staffing: Staffing
}) {
  const { positions, unplaced, extra, cant } = fillPositions(race.crew)
  const coming = race.crew.filter((member) => member.answer !== CrewAnswer.NO)
  const give = (member: CrewMember, job: Job | null, replacing?: CrewMember) =>
    void staffing.giveJob(race.date, member, job, replacing)
  // Off this race, by a race lead as by an admin (user, 2027-01-01).
  const takeOff = (member: CrewMember) => (
    <button
      type="button"
      className="button button--quiet"
      disabled={busy}
      aria-label={W.takeOffLabel(fullName(member))}
      onClick={() =>
        void staffing.placeOnRace(
          race.date,
          race.date,
          member.id,
          false,
          W.takenOff(fullName(member)),
        )
      }
    >
      {W.TAKE_OFF}
    </button>
  )
  // One one-tap offer per person, on the first open position they like.
  const offered = new Set<CrewMember>()

  return (
    <Part title={W.CREW}>
      {race.crew.length === 0 ? (
        <p className="muted">{W.NOBODY}</p>
      ) : (
        <>
          <p className="muted">{W.CREW_INTRO}</p>
          <AnswersLine race={race} />
          <ul className="staffing__positions">
            {positions.map(({ job, member }, i) => {
              const name = POSITION_NAMES[i]
              // Not those with this job already, as on another Corner.
              const choices = coming.filter(
                (m) => m === member || m.job !== job,
              )
              const likers = choices.filter((m) => m.likes.includes(job))
              const others = choices.filter((m) => !m.likes.includes(job))
              const fan =
                member === null
                  ? unplaced.find(
                      (m) => m.likes.includes(job) && !offered.has(m),
                    )
                  : undefined
              if (fan) offered.add(fan)
              return (
                <li
                  key={name}
                  aria-label={name}
                  className="staffing__position"
                  data-open={member === null}
                >
                  <label className="staffing__job">
                    {name}
                    <select
                      aria-label={W.who(name)}
                      value={member?.id ?? ''}
                      disabled={busy}
                      onChange={(event) => {
                        const picked = coming.find(
                          (m) => m.id === Number(event.target.value),
                        )
                        if (!picked) {
                          if (member) give(member, null)
                        } else if (picked.id !== member?.id) {
                          give(picked, job, member ?? undefined)
                        }
                      }}
                    >
                      <option value="">{W.OPEN}</option>
                      {[...likers, ...others].map((m) => (
                        <option key={m.id} value={m.id}>
                          {m === member
                            ? fullName(m)
                            : W.option(fullName(m), [
                                ...(m.likes.includes(job)
                                  ? [W.LIKES_THIS]
                                  : []),
                                ...(m.job === null
                                  ? []
                                  : [W.now(JOB_NAMES[m.job])]),
                              ])}
                        </option>
                      ))}
                    </select>
                  </label>
                  {member && (
                    <Person member={member} asked={race.asked}>
                      {takeOff(member)}
                    </Person>
                  )}
                  {fan && (
                    <p className="staffing__offer">
                      <span>{W.suggest(fullName(fan))}</span>
                      <button
                        type="button"
                        className="button button--quiet"
                        disabled={busy}
                        onClick={() => give(fan, job)}
                      >
                        {W.give(fan.firstName)}
                      </button>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
          {unplaced.length + extra.length > 0 && (
            <People title={W.UNPLACED} note={W.UNPLACED_NOTE}>
              {[...unplaced, ...extra].map((member) => (
                <li key={member.id} aria-label={fullName(member)}>
                  <p className="staffing__name">{fullName(member)}</p>
                  <Person member={member} asked={race.asked} likes>
                    {takeOff(member)}
                  </Person>
                  {member.job !== null && (
                    <p className="muted">
                      {W.alsoGiven(JOB_NAMES[member.job])}
                    </p>
                  )}
                </li>
              ))}
            </People>
          )}
          {cant.length > 0 && (
            <People title={W.CANT_TITLE}>
              {cant.map((member) => (
                <li key={member.id} aria-label={fullName(member)}>
                  <p className="staffing__name">{fullName(member)}</p>
                  {member.job !== null && (
                    <p className="muted">{W.was(JOB_NAMES[member.job])}</p>
                  )}
                  <p className="staffing__reach">
                    <Call name={fullName(member)} phone={member.phone} />
                    {takeOff(member)}
                  </p>
                </li>
              ))}
            </People>
          )}
        </>
      )}
    </Part>
  )
}

/** A list of people under a small heading that names it. */
function People({
  title,
  note,
  children,
}: {
  title: string
  note?: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <>
      <h4 id={id} className="staffing__people">
        {title}
      </h4>
      {note && <p className="muted">{note}</p>}
      <ul className="staffing__list" aria-labelledby={id}>
        {children}
      </ul>
    </>
  )
}

/**
 * Someone on the crew: their badges, what they like, and a Call button,
 * then the buttons given (`children`).
 */
function Person({
  member,
  asked,
  likes = false,
  children,
}: {
  member: CrewMember
  asked: boolean
  likes?: boolean
  children?: ReactNode
}) {
  return (
    <>
      <p className="staffing__badges">
        {member.isNew && <span className="staffing__new">{W.NEW}</span>}
        <AnswerBadge answer={member.answer} asked={asked} />
      </p>
      {likes && member.likes.length > 0 && (
        <p className="muted">
          {W.likes(member.likes.map((job) => JOB_NAMES[job]))}
        </p>
      )}
      {!member.reminders && (
        <p className="staffing__no-reminders">{W.NO_REMINDERS}</p>
      )}
      <p className="staffing__reach">
        <Call name={fullName(member)} phone={member.phone} />
        {children}
      </p>
    </>
  )
}

/**
 * Volunteers not on this race, to ask: those who like a position still
 * open first (user, 2026-12-31: "What access do I have to people who have
 * volunteered but not for a specific race?"), each to put on it (user,
 * 2027-01-01: "Put on or take off a race").
 */
function CouldHelp({
  race,
  volunteers,
  busy,
  staffing,
}: {
  race: LeadCrew
  volunteers: ListedVolunteer[]
  busy: boolean
  staffing: Staffing
}) {
  const [all, setAll] = useState(false)
  const on = new Set(race.crew.map((member) => member.id))
  const open = new Set(
    fillPositions(race.crew)
      .positions.filter((slot) => slot.member === null)
      .map((slot) => slot.job),
  )
  const others = volunteers.filter((v) => !on.has(v.id))
  const helpers = [
    ...others.filter((v) => v.likes.some((job) => open.has(job))),
    ...others.filter((v) => !v.likes.some((job) => open.has(job))),
  ]
  const shown = all ? helpers : helpers.slice(0, FIRST_HELPERS)
  return (
    <Part title={W.COULD_HELP}>
      {volunteers.length === 0 ? (
        <p className="muted">{W.NO_LIST}</p>
      ) : helpers.length === 0 ? (
        <p className="muted">{W.NONE_TO_ASK}</p>
      ) : (
        <>
          <p className="muted">{W.COULD_HELP_INTRO}</p>
          <GroupEmail emails={helpers.map((v) => v.email)} />
          <ul className="staffing__list">
            {shown.map((v) => (
              <li key={v.id} aria-label={v.name}>
                <NameLine name={v.name} isNew={v.isNew} />
                {v.likes.length > 0 && (
                  <p className="muted">
                    {W.likes(v.likes.map((job) => JOB_NAMES[job]))}
                  </p>
                )}
                {v.signedUpIn !== null && (
                  <p className="muted">{W.signedUpIn(v.signedUpIn)}</p>
                )}
                <p className="muted">
                  {v.races.length === 0
                    ? W.NO_RACES
                    : W.otherRaces(v.races.length)}
                </p>
                <Reach name={v.name} phone={v.phone} email={v.email}>
                  <button
                    type="button"
                    className="button button--plate"
                    disabled={busy}
                    aria-label={W.putOnLabel(v.name)}
                    onClick={() =>
                      void staffing.placeOnRace(
                        aboutHelping(race.date),
                        race.date,
                        v.id,
                        true,
                        W.putOn(v.name),
                      )
                    }
                  >
                    {W.PUT_ON}
                  </button>
                </Reach>
              </li>
            ))}
          </ul>
          {!all && helpers.length > FIRST_HELPERS && (
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setAll(true)}
            >
              {W.showAll(helpers.length)}
            </button>
          )}
        </>
      )}
      {/* Here even once the last of them is on the race. */}
      <Said staffing={staffing} about={aboutHelping(race.date)} />
    </Part>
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
  return <p className="staffing__answers">{W.answers(coming, cant, notYet)}</p>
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
    return (
      <span className="staffing__answer staffing__answer--yes">{W.COMING}</span>
    )
  if (answer === CrewAnswer.NO)
    return (
      <span className="staffing__answer staffing__answer--no">{W.CANT}</span>
    )
  if (asked)
    return (
      <span className="staffing__answer staffing__answer--none">
        {W.NOT_ANSWERED}
      </span>
    )
  return null
}

/**
 * A race lead's page (user, 2026-12-31: "Race leads should see all races"):
 * new volunteers, then every race, each opening its sheet to fill its
 * positions and set its lead, though not its times.
 */
export function LeadRaces() {
  const staffing = useStaffing()
  const id = useId()
  const [open, setOpen] = useState<LeadCrew | null>(null)
  const list = useRef<HTMLUListElement>(null)
  const races = staffing.loaded ? [...staffing.loaded.crews.values()] : []
  return (
    <>
      <NewVolunteers onChange={staffing.reload} edits={staffing.edits} />
      <VolunteerList staffing={staffing} />
      <section className="admin-card" aria-labelledby={id}>
        <h2 id={id} className="admin-card__title">
          {W.RACES}
        </h2>
        <p className="muted">{W.LEAD_INTRO}</p>
        {staffing.error ? (
          <p className="staffing__error" role="alert">
            {staffing.error}
          </p>
        ) : staffing.loaded === null ? (
          <p className="muted">{W.LOADING}</p>
        ) : races.length === 0 ? (
          <p className="muted">{W.NO_RACES_ON}</p>
        ) : (
          <ul className="coming-up__races" ref={list}>
            {races.map((race) => (
              <li key={race.date}>
                <button
                  type="button"
                  className="coming-up__race"
                  onClick={() => {
                    staffing.refresh()
                    setOpen(race)
                  }}
                >
                  <DatePlate date={race.date} month />
                  <span className="coming-up__what">
                    <span className="coming-up__title">
                      {race.name ?? formatTrackDate(race.date)}
                    </span>
                    {race.name && (
                      <span className="sr-only">
                        {formatTrackDate(race.date)}
                      </span>
                    )}
                    <StaffLines race={race} />
                    {race.yours && (
                      <span className="coming-up__line staffing__yours">
                        {W.YOURS}
                      </span>
                    )}
                  </span>
                  <span className="coming-up__open" aria-hidden="true">
                    ›
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {open && (
        <Sheet
          heading={open.name ?? formatTrackDate(open.date)}
          subheading={open.name ? formatTrackDate(open.date) : undefined}
          badge={<DatePlate date={open.date} month />}
          returnFocus={list}
          onClose={() => setOpen(null)}
        >
          <RaceStaffing date={open.date} staffing={staffing} />
        </Sheet>
      )}
    </>
  )
}

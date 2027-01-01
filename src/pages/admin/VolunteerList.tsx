import { useEffect, useId, useState } from 'react'
import {
  JOB_NAMES,
  formatPhone,
  type ListedVolunteer,
} from '../../../shared/crew'
import { formatDayMonth, trackDate } from '../../../shared/trackTime'
import { api } from '../../api'
import { CrewsWords } from './crewsWords'
import { NewVolunteers } from './NewVolunteers'
import { NewVolunteerWords } from './newVolunteerWords'
import { VolunteerListWords as W } from './volunteerListWords'

/** New volunteers, then the whole list, which follows an approval or denial. */
export function Volunteers() {
  const [changed, setChanged] = useState(0)
  return (
    <>
      <NewVolunteers onChange={() => setChanged((n) => n + 1)} />
      <VolunteerList changed={changed} />
    </>
  )
}

/**
 * An address for a mailto link, escaped so a `?`, `&` or `#` in it can't
 * end it early. The `@` may stay as it is (RFC 6068), which keeps the
 * links short. Half an emoji, which sign-up now refuses but an older
 * address may hold, becomes "�" rather than breaking the page.
 */
const address = (email: string) =>
  encodeURIComponent(email.replace(/\p{Cs}/gu, '\ufffd')).replace(/%40/g, '@')

const GROUP_START = `mailto:?subject=${encodeURIComponent(W.SUBJECT)}&bcc=`

/**
 * Some mail apps cut off a link past about 2,000 characters. One address
 * always gets a link, even the rare one too long to fit alone.
 */
const LONGEST_LINK = 1900

/**
 * Emails to these people, in Bcc so no one sees the others' addresses,
 * split so each link is short enough for any mail app to open whole.
 */
function groupEmails(emails: string[]) {
  const links: { href: string; from: number; to: number }[] = []
  let href = ''
  let from = 1
  emails.forEach((email, i) => {
    const more = address(email)
    if (href !== '' && href.length + 1 + more.length > LONGEST_LINK) {
      links.push({ href, from, to: i })
      href = ''
      from = i + 1
    }
    href += href === '' ? GROUP_START + more : `,${more}`
  })
  if (href !== '') links.push({ href, from, to: emails.length })
  return links
}

/**
 * Everyone on the volunteer list, to call or email the ones with no races
 * coming up (user, 2026-12-31: "What access do I have to people who have
 * volunteered but not for a specific race?"). Race leads see it too, to
 * fill their races.
 */
export function VolunteerList({ changed = 0 }: { changed?: number }) {
  const id = useId()
  const [list, setList] = useState<ListedVolunteer[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [everyone, setEveryone] = useState(false)

  useEffect(() => {
    let live = true
    api.volunteerList().then(
      (got) => {
        if (!live) return
        setList(got.volunteers)
        setError(null)
      },
      () => {
        if (!live) return
        // Never leave a list up that may still show someone just denied.
        setList(null)
        setError(W.LOAD_FAILED)
      },
    )
    return () => {
      live = false
    }
  }, [changed])

  const unplaced = list?.filter((v) => v.races.length === 0) ?? []
  const shown = everyone ? (list ?? []) : unplaced
  const emails = groupEmails(
    shown.flatMap((v) => (v.email === null ? [] : [v.email])),
  )

  return (
    <section
      className="admin-card new-volunteers volunteer-list"
      aria-labelledby={`${id}-title`}
    >
      <h2 id={`${id}-title`} className="admin-card__title">
        {W.TITLE}
      </h2>
      <p className="muted">{W.INTRO}</p>
      {error && (
        <p className="new-volunteers__error" role="alert">
          {error}
        </p>
      )}
      {list === null ? (
        !error && <p className="muted">{W.LOADING}</p>
      ) : list.length === 0 ? (
        <p className="muted">{W.NONE}</p>
      ) : (
        <>
          <div className="toggle" role="group" aria-label={W.SHOW}>
            <button
              type="button"
              aria-pressed={!everyone}
              onClick={() => setEveryone(false)}
            >
              {W.noRaces(unplaced.length)}
            </button>
            <button
              type="button"
              aria-pressed={everyone}
              onClick={() => setEveryone(true)}
            >
              {W.everyone(list.length)}
            </button>
          </div>
          {emails.length > 0 && (
            <div className="volunteer-list__email">
              {emails.map(({ href, from, to }) => (
                <a key={from} className="button button--plate" href={href}>
                  {emails.length === 1
                    ? W.emailThem(to)
                    : W.emailSome(from, to)}
                </a>
              ))}
              <p className="muted">
                {W.EMAIL_NOTE}
                {emails.length > 1 && ` ${W.SPLIT}`}
              </p>
            </div>
          )}
          {shown.length === 0 ? (
            <p className="muted">{W.ALL_PLACED}</p>
          ) : (
            <ul className="new-volunteers__list">
              {shown.map((volunteer) => (
                <Listed key={volunteer.id} volunteer={volunteer} />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  )
}

function Listed({ volunteer }: { volunteer: ListedVolunteer }) {
  const { name, phone, email, races } = volunteer
  return (
    <li aria-label={name}>
      <div className="new-volunteers__head">
        <p className="new-volunteers__name">
          {name}
          {volunteer.isNew && (
            <span className="crews__new">{CrewsWords.NEW}</span>
          )}
        </p>
        <a href={`tel:+1${phone}`}>{formatPhone(phone)}</a>
      </div>
      {email === null ? (
        <p className="muted">{W.NO_EMAIL}</p>
      ) : (
        <p>
          <a href={`mailto:${address(email)}`}>{email}</a>
        </p>
      )}
      <p className="muted">
        {W.joined(
          formatDayMonth(trackDate(new Date(volunteer.signedUp))),
          volunteer.likes.map((job) => JOB_NAMES[job]),
        )}
        {volunteer.hidden && `. ${NewVolunteerWords.HIDDEN}`}
      </p>
      <p>
        {races.length === 0
          ? W.NO_RACES
          : NewVolunteerWords.races(races.map(formatDayMonth))}
      </p>
    </li>
  )
}

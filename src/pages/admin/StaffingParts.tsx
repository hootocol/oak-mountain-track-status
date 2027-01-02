import { useId, type ReactNode } from 'react'
import { formatPhone, type StaffVolunteer } from '../../../shared/crew'
import { FAR_MILES, HomeTrack, homeTrackName } from '../../../shared/homeTrack'
import { address, groupEmails } from './emailLinks'
import { StaffingWords as W } from './staffingWords'
import type { Staffing } from './useStaffing'

/**
 * The pieces a race's sheet and the volunteer list share (user,
 * 2027-01-01: race leads "manage all volunteers" as well as each race).
 */

/** How far from the track a volunteer lives, by the zip they gave. */
export function Miles({ volunteer }: { volunteer: StaffVolunteer }) {
  return (
    <p className="staffing__miles">
      {volunteer.miles !== null
        ? W.miles(volunteer.miles)
        : volunteer.zip !== null
          ? W.NOT_ON_MAP
          : W.DISTANCE_UNKNOWN}
    </p>
  )
}

/**
 * Where a volunteer rides and lives, and, for one not approved yet who
 * lives far off, to call first (user, 2027-01-02).
 */
export function Home({
  volunteer,
  isNew,
}: {
  volunteer: StaffVolunteer
  isNew: boolean
}) {
  const { homeTrack, zip, miles } = volunteer
  return (
    <>
      {homeTrack === null || zip === null ? (
        <p className="muted">{W.ASKED_BEFORE}</p>
      ) : (
        <p className="staffing__home">
          <span
            className="staffing__track"
            data-home={homeTrack === HomeTrack.OAK_MOUNTAIN}
          >
            {homeTrackName(homeTrack)}
          </span>
          <span className="muted">{W.zip(zip)}</span>
        </p>
      )}
      {isNew && miles !== null && miles > FAR_MILES && (
        <p className="staffing__far">{W.FAR}</p>
      )}
    </>
  )
}

/**
 * What was last done `about` something, or what went wrong, where it was
 * done so it's in view.
 */
export function Said({
  staffing,
  about,
}: {
  staffing: Staffing
  about: string
}) {
  const said = staffing.saidFor(about)
  if (said === null) return null
  return (
    <p
      className={said.failed ? 'staffing__error' : 'staffing__said'}
      role={said.failed ? 'alert' : 'status'}
    >
      {said.text}
    </p>
  )
}

/** A part of a sheet, named by its heading. */
export function Part({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) {
  const id = useId()
  return (
    <section className="staffing__part" aria-labelledby={id}>
      <h3 id={id} className="staffing__title">
        {title}
      </h3>
      {children}
    </section>
  )
}

export function Call({ name, phone }: { name: string; phone: string }) {
  return (
    <a
      className="button button--quiet"
      href={`tel:+1${phone}`}
      aria-label={W.callLabel(name, formatPhone(phone))}
    >
      {formatPhone(phone)}
    </a>
  )
}

/** A volunteer's name, marked New until they're approved. */
export function NameLine({ name, isNew }: { name: string; isNew: boolean }) {
  return (
    <p className="staffing__name">
      {name}
      {isNew && <span className="staffing__new">{W.NEW}</span>}
    </p>
  )
}

/**
 * A volunteer's Call and Email buttons, then any of the list's own, and
 * their address to read out or copy.
 */
export function Reach({
  name,
  phone,
  email,
  children,
}: {
  name: string
  phone: string
  email: string | null
  children?: ReactNode
}) {
  return (
    <>
      <p className="staffing__reach">
        <Call name={name} phone={phone} />
        {email === null ? (
          <span className="muted">{W.NO_EMAIL}</span>
        ) : (
          <a
            className="button button--quiet"
            href={`mailto:${address(email)}`}
            aria-label={W.emailLabel(name)}
          >
            {W.EMAIL}
          </a>
        )}
        {children}
      </p>
      {email !== null && <p className="muted staffing__address">{email}</p>}
    </>
  )
}

/**
 * One email to all of these people, in Bcc, or several for a big group so
 * every mail app opens each whole (user, 2026-12-31: "We need email one at
 * a time or a group"). Nothing for a group with no addresses.
 */
export function GroupEmail({ emails }: { emails: (string | null)[] }) {
  const links = groupEmails(
    emails.filter((email) => email !== null),
    W.SUBJECT,
  )
  if (links.length === 0) return null
  return (
    <div className="staffing__email">
      {links.map(({ href, from, to }) => (
        <a key={from} className="button button--plate" href={href}>
          {links.length === 1 ? W.emailThem(to) : W.emailSome(from, to)}
        </a>
      ))}
      <p className="muted">
        {W.EMAIL_NOTE}
        {links.length > 1 && ` ${W.SPLIT}`}
      </p>
    </div>
  )
}

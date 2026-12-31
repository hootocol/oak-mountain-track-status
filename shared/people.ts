import { ADMIN_API } from './adminApp'

/**
 * Who may sign in to the admin besides the track operators (PLAN item
 * 20): each person's email goes on Cloudflare's sign-in rule once, by
 * hand, and on the People list here, which only an operator changes. The
 * operators are whoever's emails are on ADMIN_EMAILS (one or more, user
 * 2026-12-31), a secret the app can't change, so nobody can be removed or
 * locked out from the app.
 */

export const StaffRole = {
  /** On ADMIN_EMAILS: everything, and the People list. */
  OWNER: 'owner',
  /** All of the admin, but not who signs in. */
  ADMIN: 'admin',
  /** Their races' crews only (PLAN item 19). */
  LEAD: 'lead',
} as const
export type StaffRole = (typeof StaffRole)[keyof typeof StaffRole]

/** The roles the People list gives: never the operator's, which only ADMIN_EMAILS gives. */
export type PersonRole = typeof StaffRole.ADMIN | typeof StaffRole.LEAD
const PERSON_ROLES = new Set<string>([StaffRole.ADMIN, StaffRole.LEAD])

/** The People list's addresses: owner only. */
export const PEOPLE_PATH = `${ADMIN_API}/people`
/** One person, to change or remove. */
export const personPath = (id: number) => `${PEOPLE_PATH}/${id}`
/** The operator's own name, as volunteers see it when they lead a race. */
export const MY_NAME_PATH = `${PEOPLE_PATH}/me`

/** Letters, at most, in a name: "Chris T." fits a phone line many times. */
export const MAX_NAME = 30
/** An email address's longest (RFC 5321). */
const MAX_EMAIL = 254

export const PeopleProblem = {
  NAME: `Give a name of up to ${MAX_NAME} letters, the way volunteers see it, like Chris T.`,
  EMAIL: "That isn't an email address.",
  ROLE: 'Pick Admin or Race lead.',
  TAKEN: 'That email is already on the list.',
  OWNER: "That's your own email: you're always an admin.",
  NO_PERSON: "That person isn't on the list.",
  OWNER_ONLY: 'Only someone who can change this list can do that.',
  /** Another email on ADMIN_EMAILS, by their name or, with none, email. */
  canAlready: (who: string) =>
    `${who} can already change this list: they're always an admin.`,
  LEADS_ONLY: 'Race leads see only their crews.',
} as const

export interface PersonInput {
  name: string
  email: string
  role: PersonRole
}

/**
 * Someone else who can change the list: on ADMIN_EMAILS too, so set up
 * outside the app (user, 2026-12-31). Their name once they give one.
 */
export interface ListChanger {
  email: string
  name: string | null
}

/** Someone on the list, as the operator sees them. */
export interface Person extends PersonInput {
  id: number
  /** Races they lead from today on. */
  races: number
}

/** A line break, a control character, or one that shows nothing. */
const UNSEEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u
const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/

/** A name as shown, or null when it can't be one. */
export function readName(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  const name = trimmed.replace(/\s+/g, ' ')
  return name !== '' && name.length <= MAX_NAME && !UNSEEN.test(trimmed)
    ? name
    : null
}

/** An email in one form (lower case), or null when it isn't one. */
export function readEmail(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= MAX_EMAIL && EMAIL.test(email) ? email : null
}

/** A person sent from the People list, tidied, or what's wrong with it. */
export function readPerson(
  input: Record<string, unknown>,
): { person: PersonInput } | { problem: string } {
  const name = readName(input.name)
  if (name === null) return { problem: PeopleProblem.NAME }
  const email = readEmail(input.email)
  if (email === null) return { problem: PeopleProblem.EMAIL }
  const { role } = input
  if (typeof role !== 'string' || !PERSON_ROLES.has(role)) {
    return { problem: PeopleProblem.ROLE }
  }
  return { person: { name, email, role: role as PersonRole } }
}

/** Only the operator changes who signs in. */
export const canManagePeople = (role: StaffRole) => role === StaffRole.OWNER

/** Everything in the admin, not only a race lead's crews. */
export const seesEverything = (role: StaffRole) => role !== StaffRole.LEAD

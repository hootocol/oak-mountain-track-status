import { ADMIN_API, API } from './adminApp'
import { isTrackDate, type DayWindow } from './trackTime'
import { UNSEEN } from './unseen'
import { isHomeTrack, readZip, type HomeTrack } from './homeTrack'

/**
 * Volunteers running races (PLAN item 19): the jobs at a race, how full its
 * crew is, and what a sign-up holds. A volunteer signs up from their phone,
 * whose browser keeps who they are; staff approve or deny new volunteers
 * after the fact, so nobody waits (user, 2026-12-30).
 */

/** The jobs at a race, each in the part of the day it's done. */
export const Job = {
  REGISTRATION: 'registration',
  CONCESSIONS: 'concessions',
  SETUP: 'setup',
  GREETER: 'greeter',
  CORNER: 'corner',
  ANNOUNCER: 'announcer',
  FINISH: 'finish',
  GATE: 'gate',
  /** Lining riders up for their motos (user, 2026-12-31). */
  STAGING: 'staging',
  GRILL: 'grill',
} as const
export type Job = (typeof Job)[keyof typeof Job]

/** Each job's name, as volunteers and leads read it, in the sign-up's order. */
export const JOB_NAMES: Record<Job, string> = {
  [Job.REGISTRATION]: 'Registration',
  [Job.GREETER]: 'Greeting and loaner bikes',
  [Job.CONCESSIONS]: 'Concessions',
  [Job.GRILL]: 'Grilling',
  [Job.SETUP]: 'Setup',
  [Job.GATE]: 'Gate starter',
  [Job.STAGING]: 'Staging',
  [Job.ANNOUNCER]: 'Announcing',
  [Job.FINISH]: 'Finish line',
  [Job.CORNER]: 'Corner worker',
}
const JOBS = new Set<string>(Object.values(Job))

/** Whether a value sent is one of the jobs. */
export const isJob = (value: unknown): value is Job =>
  typeof value === 'string' && JOBS.has(value)

export const CrewLevel = {
  /** Can't run yet: `short` more needed. */
  SHORT: 'short',
  CAN_RUN: 'can-run',
  RUNS_WELL: 'runs-well',
  FULL: 'full',
} as const
export type CrewLevel = (typeof CrewLevel)[keyof typeof CrewLevel]

/**
 * What each level needs, job by job, never by head count (PLAN item 19):
 * can run with 3, runs well with 7, a full crew with 12. Corner workers
 * are one a corner, up to three. At a smaller race, whoever does setup
 * then starts the gate and stages riders too.
 */
const TIERS: readonly (readonly Job[])[] = [
  [Job.REGISTRATION, Job.CONCESSIONS, Job.SETUP],
  [Job.GREETER, Job.CORNER, Job.ANNOUNCER, Job.FINISH],
  [Job.GATE, Job.STAGING, Job.CORNER, Job.CORNER, Job.GRILL],
]
const LEVELS = [CrewLevel.CAN_RUN, CrewLevel.RUNS_WELL, CrewLevel.FULL]

export interface CrewCount {
  level: CrewLevel
  /** People still needed before the race can run. */
  short: number
  /** The jobs open for the next level, in the order they matter. */
  open: Job[]
}

/**
 * How full a race's crew is, from the job each person coming was given
 * (null: not given one yet, so whatever is open, first things first). A
 * job given sticks: a second announcer adds nothing until given another.
 */
export function crewLevel(jobs: readonly (Job | null)[]): CrewCount {
  const slots = TIERS.map((tier) => tier.map(() => false))
  const fill = (job: Job | null) => {
    for (const [t, tier] of TIERS.entries()) {
      const i = tier.findIndex(
        (slot, n) => !slots[t][n] && (job === null || slot === job),
      )
      if (i !== -1) {
        slots[t][i] = true
        return
      }
    }
  }
  for (const job of jobs) if (job !== null) fill(job)
  for (const job of jobs) if (job === null) fill(null)
  const openIn = (t: number) => TIERS[t].filter((_, n) => !slots[t][n])
  const first = openIn(0)
  if (first.length > 0) {
    return { level: CrewLevel.SHORT, short: first.length, open: first }
  }
  for (let t = 1; t < TIERS.length; t++) {
    const open = openIn(t)
    if (open.length > 0) return { level: LEVELS[t - 1], short: 0, open }
  }
  return { level: CrewLevel.FULL, short: 0, open: [] }
}

/**
 * Every position at a race, a full crew's, most needed first with the
 * corners together: what staff fill one by one (user, 2026-12-31: "Fill
 * positions instead"; PLAN D59).
 */
const FULL_CREW = TIERS.flat()
export const POSITIONS: readonly Job[] = [...new Set(FULL_CREW)].flatMap(
  (job) => FULL_CREW.filter((slot) => slot === job),
)

/**
 * A volunteer's answer to "Still coming?" (here, not with the reminders
 * that ask it, so the positions can read it without an import loop).
 */
export const CrewAnswer = { YES: 'yes', NO: 'no' } as const
export type CrewAnswer = (typeof CrewAnswer)[keyof typeof CrewAnswer]

/** Someone on a race's crew, as far as their position goes. */
interface Placed {
  job: Job | null
  answer: CrewAnswer | null
}

export interface Positions<T extends Placed> {
  /** Each of POSITIONS in order, with who's in it, or null if open. */
  positions: { job: Job; member: T | null }[]
  /** Coming, with no position given: counted wherever they're needed. */
  unplaced: T[]
  /** Given a job whose positions are all filled by others. */
  extra: T[]
  /** Can't make it: their position is open again (user, 2026-12-31). */
  cant: T[]
}

/** A race's crew in its positions, first given first placed. */
export function fillPositions<T extends Placed>(
  crew: readonly T[],
): Positions<T> {
  const filled: Positions<T> = {
    positions: POSITIONS.map((job) => ({ job, member: null })),
    unplaced: [],
    extra: [],
    cant: [],
  }
  for (const member of crew) {
    if (member.answer === CrewAnswer.NO) filled.cant.push(member)
    else if (member.job === null) filled.unplaced.push(member)
    else {
      const open = filled.positions.find(
        (slot) => slot.job === member.job && slot.member === null,
      )
      if (open) open.member = member
      else filled.extra.push(member)
    }
  }
  return filled
}

/** The name track staff see (user, 2026-12-30: "Full name + phone"). */
export const staffName = (firstName: string, lastName: string) =>
  `${firstName} ${lastName}`

/** `'2055550142'` as `'(205) 555-0142'`. */
export const formatPhone = (digits: string) =>
  `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`

/** Where volunteers sign up, and see each race's crew. */
export const CREW_PATH = `${API}/crew`
/** A phone's own sign-ups, sent and changed. */
export const MY_CREW_PATH = `${CREW_PATH}/mine`
/** A volunteer's reminders, turned on or off from their phone. */
export const MY_REMINDERS_PATH = `${MY_CREW_PATH}/reminders`
/** A volunteer's answer to "Still coming?" for one race: `{ date, answer }`. */
export const MY_ANSWER_PATH = `${MY_CREW_PATH}/answer`

/**
 * The alert topic of one volunteer's reminders: an alert to it reaches
 * that volunteer's phone alone. Never one a rider or admin can pick.
 */
export const volunteerTopic = (volunteerId: number) =>
  `${VOLUNTEER_TOPIC}${volunteerId}` as const
export type VolunteerTopic = ReturnType<typeof volunteerTopic>
/** The start of every volunteer's topic, for the database's own joins. */
export const VOLUNTEER_TOPIC = 'volunteer-'
/** Who a volunteer is: a secret their browser makes and keeps. */
export const VOLUNTEER_HEADER = 'X-Volunteer'
/**
 * The same secret in a cookie the site sets once the phone is on the list.
 * An iPhone copies the site's cookies into the Home Screen app when it's
 * added, but none of Safari's storage (the user's test, 2027-01-01), so the
 * app finds a sign-up made in Safari and nobody fills in the form twice.
 * `__Host-`: a browser takes it only from this site over https, for the whole
 * site, so no plain-http answer, other site or subdomain can plant one to be
 * adopted (review, 2027-01-01).
 */
export const VOLUNTEER_COOKIE = '__Host-omx_volunteer'
/** How long it lasts from each visit: the most a browser keeps one. */
export const VOLUNTEER_COOKIE_DAYS = 400

/** Letters, at most, in a first or last name. */
export const MAX_NAME_PART = 30
/** The longest email address there can be. */
export const MAX_EMAIL = 254
/** Races at most in one sign-up: a season has about 40. */
export const MAX_RACES = 60

export const SignUpProblem = {
  FIRST_NAME: `Give your first name, up to ${MAX_NAME_PART} letters.`,
  LAST_NAME: `Give your last name, up to ${MAX_NAME_PART} letters.`,
  PHONE: 'Give a mobile number with its area code, like (205) 555-0142.',
  EMAIL: 'Give your email address, like sarah@example.com.',
  LIKES: "Those aren't jobs at the track.",
  RACES: 'Pick races from the schedule.',
  HOME_TRACK: 'Pick your home track, or "Another track, or none yet".',
  ZIP: 'Give your 5-digit zip code, like 35124.',
} as const

export interface SignUp {
  firstName: string
  lastName: string
  /** Ten digits, a US mobile number. */
  phone: string
  /** Lower case, for workday invites and help-needed emails. */
  email: string
  likes: Job[]
  /** Every race this phone is helping at: those not here are dropped. */
  races: string[]
  /**
   * The races the page showed it helping at, when it says: then only what
   * changed from them changes, so a race staff put it on or took it off
   * since the page loaded stays as staff left it (user, 2027-01-01).
   */
  had?: string[]
  /**
   * Where the family rides and lives (user, 2027-01-02); null when the
   * page didn't send them: a new sign-up must, and otherwise what's saved
   * stays.
   */
  homeTrack: HomeTrack | null
  zip: string | null
}

/**
 * A phone's own sign-up as the site has it: a volunteer who signed up
 * before email was asked has none until they next save.
 */
export type MySignUp = Omit<SignUp, 'email'> & { email: string | null }

function namePart(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const part = value.trim()
  return part !== '' && part.length <= MAX_NAME_PART && !UNSEEN.test(part)
    ? part.replace(/\s+/g, ' ')
    : null
}

/** A US number's ten digits, a leading 1 dropped, or null. */
export function phoneDigits(value: unknown): string | null {
  if (typeof value !== 'string' || /[^\d\s().+-]/.test(value)) return null
  const ten = nationalDigits(value.replace(/\D/g, ''))
  return /^[2-9]\d{9}$/.test(ten) ? ten : null
}

/** A number's digits without the country's code, 1, before ten of them. */
export const nationalDigits = (digits: string) =>
  digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits

/**
 * One address, trimmed and in lower case, or null: a name, an @ and a
 * domain with a dot, nothing that would make it two addresses or more.
 */
/**
 * One plain address: a name part with no spaces, brackets, commas or
 * backslashes and no dot at either end or doubled; then a domain of
 * dot-separated letters, digits and hyphens (a hyphen never at the end of
 * one), ending in letters. Typos like `gmail..com` would only bounce later.
 */
const EMAIL =
  /^(?![.])(?!.*[.][.])[^\s@<>,;"()\\]+(?<![.])@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?[.])+\p{L}{2,}$/u

export function emailAddress(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const email = value.trim().toLowerCase()
  return email.length <= MAX_EMAIL && !UNSEEN.test(email) && EMAIL.test(email)
    ? email
    : null
}

/** What staff may change of a volunteer: all but their races, set on each race. */
export type VolunteerDetails = Omit<
  SignUp,
  'races' | 'email' | 'had' | 'homeTrack' | 'zip'
> & {
  /** Null for none: one who signed up before email was asked may have none. */
  email: string | null
}

/**
 * A volunteer's details as staff send them, tidied as a sign-up is, or
 * what's wrong with them; no email at all is allowed (user, 2027-01-01).
 */
export function readDetails(
  input: Record<string, unknown>,
): { details: VolunteerDetails } | { problem: string } {
  const none = input.email === null || input.email === ''
  const read = readSignUp({
    ...input,
    email: none ? 'none@example.com' : input.email,
    races: [],
  })
  if ('problem' in read) return read
  const { firstName, lastName, phone, email, likes } = read.signUp
  return {
    details: { firstName, lastName, phone, email: none ? null : email, likes },
  }
}

/** A sign-up as sent, tidied, or what's wrong with it. */
export function readSignUp(
  input: Record<string, unknown>,
): { signUp: SignUp } | { problem: string } {
  const firstName = namePart(input.firstName)
  if (firstName === null) return { problem: SignUpProblem.FIRST_NAME }
  const lastName = namePart(input.lastName)
  if (lastName === null) return { problem: SignUpProblem.LAST_NAME }
  const phone = phoneDigits(input.phone)
  if (phone === null) return { problem: SignUpProblem.PHONE }
  const email = emailAddress(input.email)
  if (email === null) return { problem: SignUpProblem.EMAIL }
  // An older page still says whether to show the name; it's ignored, as
  // no page shows volunteers' names (user, 2026-12-31, PLAN D58).
  const { likes, races } = input
  if (!Array.isArray(likes) || !likes.every((j) => JOBS.has(j))) {
    return { problem: SignUpProblem.LIKES }
  }
  if (!Array.isArray(races) || !races.every((d) => isTrackDate(d))) {
    return { problem: SignUpProblem.RACES }
  }
  const days = [...new Set(races as string[])]
  if (days.length > MAX_RACES) return { problem: SignUpProblem.RACES }
  const given = (value: unknown) =>
    value !== undefined && value !== null && value !== ''
  if (given(input.homeTrack) && !isHomeTrack(input.homeTrack)) {
    return { problem: SignUpProblem.HOME_TRACK }
  }
  const zip = given(input.zip) ? readZip(input.zip) : null
  if (given(input.zip) && zip === null) return { problem: SignUpProblem.ZIP }
  // Both or neither: one alone would be kept, and never asked for again.
  if (given(input.homeTrack) !== given(input.zip)) {
    return {
      problem: given(input.zip) ? SignUpProblem.HOME_TRACK : SignUpProblem.ZIP,
    }
  }
  const { had } = input
  if (
    had !== undefined &&
    (!Array.isArray(had) ||
      !had.every((d) => isTrackDate(d)) ||
      had.length > MAX_RACES)
  ) {
    return { problem: SignUpProblem.RACES }
  }
  return {
    signUp: {
      firstName,
      lastName,
      phone,
      email,
      likes: [...new Set(likes as Job[])],
      races: days,
      ...(had === undefined ? {} : { had: [...new Set(had as string[])] }),
      homeTrack: given(input.homeTrack) ? (input.homeTrack as HomeTrack) : null,
      zip,
    },
  }
}

/** A phone's own secret, as its browser makes it: 32 to 64 letters. */
export const isVolunteerToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{32,64}$/.test(value)

/**
 * New volunteers the site takes in a day, all phones together: far more
 * than a busy sign-up night, so a mess stays small (user, 2026-12-30).
 */
export const MAX_NEW_A_DAY = 60
/** New volunteers a day from one internet connection: a family, say. */
export const MAX_NEW_FROM_ONE_PLACE = 3
/** More races than this in one new sign-up is flagged for staff to look at. */
export const MANY_RACES = 10

export const CrewProblem = {
  NO_PHONE:
    "This browser can't sign up: it doesn't keep anything for the site.",
  NOT_HUMAN: "The site couldn't check you're a person. Try again.",
  NOT_SET_UP: "Signing up isn't open yet.",
  BUSY: 'A lot of people signed up today. Try again tomorrow.',
  BUSY_HERE:
    'A lot of people signed up from this internet connection today. Try again tomorrow, or on your phone without Wi-Fi.',
  CLOSED: "This phone can't sign up. Talk to the track staff.",
  NO_VOLUNTEER: "That volunteer isn't on the list.",
  SIGN_UP_FIRST: 'Sign up first, then turn reminders on.',
  NO_ANSWER: "Answer yes, or that you can't make it.",
  NOT_ON_CREW: "You're not helping at that race.",
  NOT_ASKED_YET: 'You can answer from 10 am, 3 days before the race.',
} as const

/** What staff are told to look at in a new volunteer. */
export const VolunteerWarning = {
  /** Another volunteer has the same mobile number. */
  SAME_PHONE: 'same-phone',
  /**
   * Made in the app, with the same number as a sign-up made elsewhere
   * (`takesOver`): approving moves that one's races here and removes it.
   */
  TAKES_OVER: 'takes-over',
  /**
   * Made elsewhere, with the same number as a new sign-up made in the app:
   * approving that one takes this one's races, and denying this one
   * loses them.
   */
  IN_APP_TOO: 'in-app-too',
  /** Signed up the same day from the same internet connection as another. */
  SAME_PLACE: 'same-place',
  /** Signed up for more than MANY_RACES races. */
  MANY_RACES: 'many-races',
} as const
export type VolunteerWarning =
  (typeof VolunteerWarning)[keyof typeof VolunteerWarning]

/** New volunteers, for staff to approve or deny after the fact. */
export const VOLUNTEERS_PATH = `${ADMIN_API}/volunteers`
export const NEW_VOLUNTEERS_PATH = `${VOLUNTEERS_PATH}/new`
/** Everyone on the volunteer list but the denied (user, 2026-12-31). */
export const VOLUNTEER_LIST_PATH = `${VOLUNTEERS_PATH}/list`
/** What staff do with a new volunteer, as the last part of its address. */
export const Review = { APPROVE: 'approve', DENY: 'deny' } as const
export type Review = (typeof Review)[keyof typeof Review]
const reviewPath = (id: number, review: Review) =>
  `${VOLUNTEERS_PATH}/${id}/${review}`
export const approvePath = (id: number) => reviewPath(id, Review.APPROVE)
/**
 * One volunteer, for staff to change (POST their details) or take off the
 * list (DELETE) (user, 2027-01-01).
 */
export const volunteerPath = (id: number) => `${VOLUNTEERS_PATH}/${id}`
export const denyPath = (id: number) => reviewPath(id, Review.DENY)

/**
 * Where a sign-up was made, recorded once (user, 2027-01-01): an iPhone's
 * Safari and its Home Screen app keep separate memories.
 */
export const SignedUpIn = {
  APP: 'app',
  BROWSER: 'browser',
} as const
export type SignedUpIn = (typeof SignedUpIn)[keyof typeof SignedUpIn]

/** Where a page said it signed up from; null from a page that didn't say. */
export const signedUpInOf = (inApp: unknown): SignedUpIn | null =>
  inApp === true ? SignedUpIn.APP : inApp === false ? SignedUpIn.BROWSER : null

/** A volunteer, as staff see them. */
export interface StaffVolunteer {
  id: number
  name: string
  /** Ten digits. */
  phone: string
  signedUp: string
  /** Null for a sign-up made before this was asked. */
  signedUpIn: SignedUpIn | null
  /** Their races from today on (on the list, not ones they can't make). */
  races: string[]
  /**
   * Where they ride and live, where staff decide and on the list (user,
   * 2027-01-02); null for one who signed up before it was asked.
   */
  homeTrack: HomeTrack | null
  zip: string | null
  /** From the track to the zip's centre; null with no zip, or one not on the map. */
  miles: number | null
}

/** A new volunteer, for staff to approve or deny. */
export interface NewVolunteer extends StaffVolunteer {
  warnings: VolunteerWarning[]
  /**
   * The sign-ups "Approve and move" takes over: their races move here and
   * they go. "Approve only" keeps them.
   */
  takesOver: { id: number; name: string }[]
}

/** Someone on the volunteer list, for staff to call or email. */
export interface ListedVolunteer extends StaffVolunteer {
  /** Their name in its parts, for staff to change. */
  firstName: string
  lastName: string
  /** Null for one who signed up before email was asked. */
  email: string | null
  likes: Job[]
  /** Not approved yet. */
  isNew: boolean
  /** Past races held that they were on and didn't say they couldn't make. */
  helped: number
}

/** A race's crew, as anyone sees it. */
export interface CrewRace extends CrewCount {
  date: string
  /** As the schedule shows it (a makeup says so); null for a local race. */
  name: string | null
  /** When practice & registration starts. */
  registration: string
  /** The race lead's name, the way volunteers see it. */
  lead: string | null
}

/** The season's crews, and this phone's own sign-up. */
export interface CrewSeason {
  /** Cloudflare's bot check's site key, or null where it isn't set up. */
  check: string | null
  races: CrewRace[]
  mine: MySignUp | null
  /** Whether this phone's volunteer gets reminders, on any phone. */
  reminders: boolean
  /** This phone's answers to "Still coming?", by race date: none, none yet. */
  answers: Record<string, CrewAnswer>
}

/** What a phone sends to sign up, or to change its sign-up. */
export interface SignUpSent extends SignUp {
  /** The bot check's answer, for a new volunteer. */
  check?: string
  /** Whether it's sent from the Home Screen app; kept for a new sign-up. */
  inApp?: boolean
}

/** Race leads for every race (PLAN item 19): any lead sets any race's. */
export const RACE_LEADS_PATH = `${ADMIN_API}/race-leads`

/**
 * When admins hear a race has no race lead (user, 2026-12-31): at 10 am 4
 * days before, and at once when a race that close loses its lead.
 */
export const NO_LEAD_ALERT: DayWindow = {
  daysBefore: 4,
  from: '10:00',
  until: '20:00',
}

/**
 * How near a race someone dropping out tells its race lead (user,
 * 2026-12-31): "in the last week", race day included.
 */
export const DROP_OUT_DAYS = 7

/** Where a race's lead is set: `{ leadId }`, or `null` for none. */
export const raceLeadPath = (date: string) => `${RACE_LEADS_PATH}/${date}`

export const RaceLeadProblem = {
  NO_RACE: "That race isn't on the schedule.",
  NO_LEAD: 'Pick someone on the People list who can lead races.',
} as const

/** Someone who can lead a race: a race lead, an admin or the operator. */
export interface LeadChoice {
  id: number
  name: string
}

export interface LeadRace {
  date: string
  /** The race's own name; null for a local race. */
  name: string | null
  leadId: number | null
}

export interface RaceLeads {
  /** Who's signed in, if they can lead races. */
  you: number | null
  leads: LeadChoice[]
  races: LeadRace[]
}

/** Every race's crew from today, for the admin and race leads alike (PLAN D59). */
export const CREWS_PATH = `${ADMIN_API}/crews`
/**
 * One volunteer on one race's crew: POST gives them a job, PUT puts them on
 * the crew and DELETE takes them off (user, 2027-01-01).
 */
export const crewJobPath = (date: string, volunteerId: number) =>
  `${CREWS_PATH}/${date}/${volunteerId}`

export const CrewJobProblem = {
  NO_CREW: "That volunteer isn't on that race's crew.",
  NO_RACE:
    "That volunteer can't be put on that race: it isn't on from today, or they're not on the list.",
  NO_JOB: 'Pick a job from the list.',
} as const

/** A volunteer on a race's crew, as the race's lead sees them. */
export interface CrewMember {
  id: number
  firstName: string
  lastName: string
  phone: string
  likes: Job[]
  /** The job the lead gave them, or null for wherever needed. */
  job: Job | null
  /** Not yet approved by staff: a first time helping, most likely. */
  isNew: boolean
  /** Whether they get the site's reminders; if not, the lead calls. */
  reminders: boolean
  /** Their answer to "Still coming?"; null before they answer. */
  answer: CrewAnswer | null
}

/** A race's crew, for its lead. */
export interface LeadCrew extends CrewCount {
  date: string
  /** As the schedule shows it (a makeup says so); null for a local race. */
  name: string | null
  /** When practice & registration starts. */
  registration: string
  /** The race lead's name, or null. */
  lead: string | null
  /** Whether the person signed in leads it. */
  yours: boolean
  /**
   * Whether "Still coming?" has been asked of all (from 5 pm the evening
   * before), so one who hasn't answered shows so.
   */
  asked: boolean
  /** Everyone on it; one who can't make it isn't counted, but is listed. */
  crew: CrewMember[]
}

export interface Crews {
  races: LeadCrew[]
}

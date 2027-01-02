/**
 * A race's staffing words, all in the race's sheet: its lead, its crew's
 * positions and who could help (user, 2026-12-31: "I don't like managing
 * the race in one interface and managing volunteers in another interface
 * and managing race leads in a third"; mockup "A race, all in one place";
 * PLAN D59).
 */
import { SignedUpIn } from '../../../shared/crew'

export const StaffingWords = {
  /** Where a volunteer signed up, recorded once (user, 2027-01-01). */
  signedUpIn: (where: SignedUpIn) =>
    where === SignedUpIn.APP
      ? 'Signed up in the app'
      : 'Signed up in the browser',
  LEAD: 'Race lead',
  NO_LEAD: 'No race lead yet',
  you: (name: string) => `You (${name})`,
  leadSaved: (when: string, lead: string | null) =>
    lead === null ? `${when} has no race lead now.` : `${lead} leads ${when}.`,

  CREW: 'Crew',
  CREW_INTRO:
    'Give each position to someone coming. People who like a job are listed first.',
  OPEN: 'Open',
  /** A position's picker, as a screen reader names it. */
  who: (position: string) => `Who's on ${position}`,
  LIKES_THIS: 'likes this',
  now: (job: string) => `now ${job}`,
  /** Someone in a position's picker: "Kim Lee (likes this, now Setup)". */
  option: (name: string, notes: string[]) =>
    notes.length === 0 ? name : `${name} (${notes.join(', ')})`,
  suggest: (name: string) => `${name} likes this and isn't placed yet.`,
  give: (firstName: string) => `Give to ${firstName}`,
  saved: (name: string, job: string | null) =>
    job === null ? `${name}: no position now.` : `${name}: ${job}.`,
  replaced: (name: string, job: string, was: string) =>
    `${name}: ${job}, in place of ${was}.`,
  /** Moved one out, then couldn't give the position to the one picked. */
  notReplaced: (was: string, job: string, name: string, why: string) =>
    `${was} is off ${job}, but ${name} couldn't be given it: ${why}`,

  UNPLACED: 'Coming, not placed yet',
  UNPLACED_NOTE:
    "Counted wherever they're needed until you give them a position.",
  alsoGiven: (job: string) => `Given ${job}, which someone else has.`,
  CANT_TITLE: "Can't make it",
  was: (job: string) => `Was ${job}, so it's open again.`,
  NOBODY: "Nobody's signed up yet.",

  COULD_HELP: 'Could help',
  COULD_HELP_INTRO:
    "Volunteers who haven't picked this race, with what they like.",
  NONE_TO_ASK: 'Everyone on the volunteer list is on this race.',
  NO_LIST: 'Nobody has joined the volunteer list yet.',
  likes: (jobs: string[]) => `Likes: ${jobs.join(', ')}.`,
  NO_RACES: 'No races yet.',
  otherRaces: (n: number) =>
    `Helping at ${n} other ${n === 1 ? 'race' : 'races'}.`,
  NO_EMAIL: 'No email: call them',
  /** Putting a volunteer on a race, or taking one off (user, 2027-01-01). */
  PUT_ON: 'Put on this race',
  putOnLabel: (name: string) => `Put ${name} on this race`,
  putOn: (name: string) =>
    `${name} is on this race. Give them a position above.`,
  TAKE_OFF: 'Take off this race',
  takeOffLabel: (name: string) => `Take ${name} off this race`,
  takenOff: (name: string) => `${name} is off this race.`,
  showAll: (n: number) => `Show all ${n}`,
  /** The group email's button, for the people who could help. */
  emailThem: (n: number) => (n === 1 ? 'Email this one' : `Email these ${n}`),
  /** One of a big group's emails, split so mail apps open each whole. */
  emailSome: (from: number, to: number) => `Email ${from} to ${to}`,
  SPLIT: 'A big group comes in parts, so your email app gets every address.',
  EMAIL_NOTE:
    "Opens your email with them in Bcc, so no one sees the others' addresses.",
  SUBJECT: 'Oak Mountain BMX volunteers',

  EMAIL: 'Email',
  callLabel: (name: string, phone: string) => `Call ${name}, ${phone}`,
  emailLabel: (name: string) => `Email ${name}`,
  NEW: 'New',
  NO_REMINDERS: 'No reminders: call them before the race',
  /** Answers to "Still coming?" (user, 2026-12-31). */
  answers: (coming: number, cant: number, notYet: number) =>
    [
      `${coming} coming`,
      cant > 0 ? `${cant} can't make it` : '',
      notYet > 0
        ? `${notYet} ${notYet === 1 ? "hasn't" : "haven't"} answered`
        : '',
    ]
      .filter(Boolean)
      .join(', '),
  COMING: 'Coming',
  CANT: "Can't make it",
  NOT_ANSWERED: "Hasn't answered",

  LOADING: 'Loading…',
  LOAD_FAILED: "Couldn't load the crews. Reload to try again.",
  /** The race sheet's own part, under its staffing: Save is for these. */
  DETAILS: 'Race details',
  /** A postponed or cancelled race, or one gone by, has no crew to fill. */
  NOT_ON: 'Crews are for races that are on, from today.',

  /** A race lead's page: every race, to open like the Races tab's. */
  RACES: 'Races',
  LEAD_INTRO:
    "Every race's crew, with full names and numbers. Tap a race to give out its positions.",
  YOURS: 'You lead this race',
  NO_RACES_ON: 'No races on the schedule from today.',

  /**
   * Everyone on the volunteer list, for race leads and admins alike (user,
   * 2027-01-01: "manage all volunteers"; mockup "The volunteer list").
   */
  VOLUNTEERS: 'Volunteers',
  listIntro: (n: number) =>
    `Everyone on the volunteer list: ${n} ${n === 1 ? 'person' : 'people'}. Tap Change to fix their details or the races they help at.`,
  FIND: 'Find',
  FIND_HINT: 'Name or number',
  everyone: (n: number) => `Everyone (${n})`,
  noRacesYet: (n: number) => `No races yet (${n})`,
  NONE_FOUND: 'Nobody on the list matches.',
  helpingAt: (dates: string[]) => `Helping at ${dates.join(', ')}`,
  /**
   * Where they ride and live, and how much they've helped, to sort and
   * pick by (user, 2027-01-02: "Show distance on volunteer list. Need to be
   * able to sort/filter by volunteer stats, distance, etc").
   */
  SORT_BY: 'Sort by',
  SORTS: {
    CLOSEST: 'Closest first',
    MOST_HELPED: 'Most races helped',
    NEWEST: 'Newest sign-ups',
    NAME: 'Name',
  },
  HOW_FAR: 'How far',
  ANY_DISTANCE: 'Any distance',
  within: (miles: number) => `Within ${miles} miles`,
  oakMountain: (n: number) => `Oak Mountain families (${n})`,
  notApproved: (n: number) => `Not approved yet (${n})`,
  neverHelped: (n: number) => `Never helped (${n})`,
  miles: (miles: number) => `${miles.toLocaleString('en-US')} mi`,
  DISTANCE_UNKNOWN: 'Distance not known',
  /** A zip that isn't on the Census list: made up, or a PO box. */
  NOT_ON_MAP: 'Zip not on the map',
  zip: (zip: string) => `Zip ${zip}`,
  ASKED_BEFORE: 'Signed up before home track and zip were asked.',
  helped: (n: number) =>
    n === 0
      ? "Hasn't helped yet."
      : `Helped at ${n} race${n === 1 ? '' : 's'}.`,
  FAR: 'Lives far from the track: worth a call before you approve.',
  joined: (when: string, where: SignedUpIn | null) =>
    where === null
      ? `Joined ${when}`
      : `Joined ${when}, ${where === SignedUpIn.APP ? 'in the app' : 'in the browser'}`,
  CHANGE: 'Change',
  changeLabel: (name: string) => `Change ${name}`,

  /** One volunteer's sheet (mockup "One volunteer"). */
  PERSON_DETAILS: 'Details',
  FIRST_NAME: 'First name',
  LAST_NAME: 'Last name',
  MOBILE: 'Mobile number',
  EMAIL_ADDRESS: 'Email',
  LIKED_JOBS: 'Jobs they like',
  SAVE: 'Save changes',
  detailsSaved: (name: string) => `${name}: details saved.`,
  THEIR_RACES: 'Races',
  NO_POSITION: 'No position yet',
  PUT_ON_A_RACE: 'Put on a race',
  putOnDate: (when: string) => `Put on ${when}`,
  PUT_ON_NOTE:
    'They see it under My races and get its reminders, and are asked "Still coming?" the evening before, as everyone is.',
  ON_EVERY_RACE: "They're on every race on the schedule from today.",
  takeOffOn: (when: string) => `Take off ${when}`,
  onRace: (name: string, when: string) => `${name} is on ${when}.`,
  offRace: (name: string, when: string) => `${name} is off ${when}.`,
  OFF_LIST: 'Off the list',
  OFF_LIST_NOTE:
    'Deletes their name, number and email, and takes them off every race. They can sign up again.',
  takeOffList: (first: string) => `Take ${first} off the volunteer list`,
  askOffList: (name: string) => `Take ${name} off the volunteer list?`,
  YES_OFF_LIST: 'Take them off',
  KEEP: 'Keep them',
  offList: (name: string) => `${name} is off the volunteer list.`,
} as const

/** A crew member's full name, as staff see it. */
export const fullName = (member: { firstName: string; lastName: string }) =>
  `${member.firstName} ${member.lastName}`

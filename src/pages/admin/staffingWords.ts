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
} as const

/** A crew member's full name, as staff see it. */
export const fullName = (member: { firstName: string; lastName: string }) =>
  `${member.firstName} ${member.lastName}`

import { CrewLevel, type CrewRace } from '../../shared/crew'

/** The volunteer sign-up's words (PLAN item 19; mockup agreed 2026-12-30). */
export const VolunteerWords = {
  TITLE: 'Help run a race',
  INTRO:
    "There's a race nearly every weekend, March to December. Tap each one you'll be at. You don't have to pick a job: the race lead puts you where you're needed.",
  LEVELS: 'Every race shows how much help it has.',
  LOADING: 'Getting the races…',
  REMIND_ME: 'Remind me before my races',
  REMIND_WHY:
    "A reminder a few days before each race you're helping at, and on the evening before, to say you're still coming.",
  REMINDERS_ON: 'Reminders are on for this phone.',
  STOP_REMINDERS: 'Stop reminders',
  REMINDERS_OFF: 'Reminders are off. Your race lead will call you instead.',
  NO_REMINDERS_HERE:
    "This browser can't get reminders, so your race lead will call you instead.",
  REMINDERS_BLOCKED:
    "Alerts are blocked for this site. To get reminders, allow notifications for this site in your browser's settings.",
  INSTALL_FIRST:
    'On an iPhone or iPad, reminders only work from the Home Screen. Add this site to your Home Screen first, then sign up from there:',
  INSTALL_FIRST_THERE:
    'tap Volunteer at a race at the bottom of the page to sign up',
  INSTALL_SIGNED_UP:
    'On an iPhone or iPad, reminders only work from the Home Screen. Add this site to your Home Screen:',
  INSTALL_SIGNED_UP_THERE:
    "tap Volunteer at a race at the bottom of the page, then Remind me. If your races aren't there, sign up there again, then take this sign-up off the list here",
  REMINDERS_FAILED: "Reminders didn't turn on. Try again in a minute.",
  NO_RACES: 'No races are on the schedule yet. Check back soon.',
  SHOW_ALL: 'Show the rest of the season',
  WHO: "Who's helping",
  FIRST_NAME: 'First name',
  LAST_NAME: 'Last name',
  SHOW_NAME: 'Show my name on the race page',
  STAFF_SEE: 'Track staff see your full name, never families.',
  JOBS: 'Jobs you like',
  JOBS_OPTIONAL: "(you don't have to pick)",
  PHONE: 'Mobile number',
  PHONE_WHY:
    'Only track staff see it, so your race lead can reach you on race day.',
  PICK_FIRST: 'Tap a race first',
  CHECKING: 'One moment…',
  CHECK_FAILED:
    "The check that you're a person didn't load. Check your connection, or turn off a blocker for this site, then try again.",
  CHECK_AGAIN: 'Try the check again',
  CHECK_WAITING: 'Waiting for the check',
  SAVING: 'Saving…',
  SAVE: 'Save my races',
  AGE: 'You need to be 18 or older; a parent signs up a teenager. Plans change? Come back and untick a race.',
  /** A hidden name, in "Families see you as a volunteer." */
  ANONYMOUS: 'a volunteer',
  NO_KEY:
    "This browser doesn't keep anything for the site, so it can't sign you up. Try another browser, or turn off private browsing.",
  LEAVE: 'Take me off the volunteer list',
  ASK_LEAVE: 'Take you off the list?',
  ASK_LEAVE_BODY:
    'This takes you off every race and deletes your name and number from the site.',
  YES_LEAVE: 'Take me off',
  KEEP: 'Keep me on',
  LEFT: "You're off the list, and your name and number are deleted.",
  helpAt: (n: number) => `Help at ${n} ${n === 1 ? 'race' : 'races'}`,
  familiesSee: 'Families see you as',
  saved: (n: number) =>
    n === 0
      ? "You're off every race. Thanks for letting us know."
      : `You're helping at ${n} ${n === 1 ? 'race' : 'races'}. Thank you!`,
} as const

/** How much help a race has, in a few words. */
export function levelWords(race: Pick<CrewRace, 'lead' | 'level' | 'short'>) {
  if (race.lead === null) return 'Needs a race lead'
  switch (race.level) {
    case CrewLevel.SHORT:
      return `Needs ${race.short} more to run`
    case CrewLevel.CAN_RUN:
      return 'Can run'
    case CrewLevel.RUNS_WELL:
      return 'Runs well'
    case CrewLevel.FULL:
      return 'Full crew'
  }
}

/** How many of the three bars a race's level fills. */
export const LEVEL_BARS: Record<CrewLevel, number> = {
  [CrewLevel.SHORT]: 0,
  [CrewLevel.CAN_RUN]: 1,
  [CrewLevel.RUNS_WELL]: 2,
  [CrewLevel.FULL]: 3,
}

/** Who leads a race, or that it has no one yet. */
export const leadWords = (lead: string | null) =>
  lead === null ? 'No race lead yet' : `Race lead: ${lead}`

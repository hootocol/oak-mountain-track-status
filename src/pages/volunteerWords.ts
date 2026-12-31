import { CrewLevel, type CrewRace } from '../../shared/crew'

/**
 * The volunteer page's words (PLAN item 19; mockups agreed 2026-12-30 and
 * 2026-12-31: the form first, then the races a month at a time).
 */
export const VolunteerWords = {
  TITLE: 'Volunteer at Oak Mountain BMX',
  INTRO:
    'Races run on volunteers, nearly every weekend from March to December. Tell us who you are, then pick the races you can help at, now or later.',
  STEP_ONE: 'Step 1 of 2: About you',
  STEP_TWO: 'Step 2 of 2: When you can help',
  onList: (first: string) => `You're on the list, ${first}`,
  PICK_TITLE: 'Pick your races',
  PICK_INTRO:
    "Tap each race you can help at, a month at a time. You don't have to pick a job: the race lead puts you where you're needed.",
  PREV_MONTH: 'Previous month',
  NEXT_MONTH: 'Next month',
  pickedCount: (inMonth: number, month: string, all: number) =>
    `${inMonth} picked in ${month}, ${all} in all`,
  SAVE_PICKS: 'Save my picks',
  SKIP: 'Skip for now',
  BACK: 'Back',
  PLANS_CHANGE: 'Plans change? Come back and untick a race.',
  welcome: (first: string) => `Welcome back, ${first}`,
  /** "Still coming?" (user, 2026-12-31): when is "today", "tomorrow" or a weekday. */
  stillComing: (when: string) => `Still coming ${when}?`,
  registration: (time: string) => `Registration ${time}.`,
  YES: "Yes, I'll be there",
  NO: "I can't make it",
  coming: (when: string) => `You're coming ${when}. Thanks!`,
  LEAD_SEES: 'Your race lead can see it.',
  NOT_COMING: 'Thanks for telling us.',
  NOT_COMING_MORE:
    "Your race lead knows you can't make it, so they can find someone else. You're still on the list for your other races.",
  CHANGE_ANSWER: 'Change my answer',
  HOME_INTRO:
    'Check your details are still right, then pick the races you can help at.',
  DETAILS: 'Your details',
  DETAILS_INTRO: 'Change anything that has changed, then save.',
  NAME: 'Name',
  EMAIL: 'Email',
  EMAIL_WHY:
    'For workday invites and when we need help. Every email has a link to stop them.',
  NO_EMAIL: 'None yet',
  ADD_EMAIL:
    'Add your email, so we can tell you about workdays and when we need help.',
  ADD_MY_EMAIL: 'Add my email',
  FAMILIES_SEE: 'Families see',
  A_VOLUNTEER: 'A volunteer',
  CHANGE_DETAILS: 'Change my details',
  HELPING: "You're helping at",
  NO_PICKS: "You haven't picked any races yet.",
  PICK_RACES: 'Pick races',
  JOIN: 'Join the volunteer list',
  SAVE_DETAILS: 'Save my details',
  DETAILS_SAVED: 'Your details are saved.',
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
  FIRST_NAME: 'First name',
  LAST_NAME: 'Last name',
  /** Only about families: leads always see the name (user, 2026-12-31). */
  SHOW_NAME: 'Show my name to families on the race page',
  STAFF_SEE:
    'Your race lead and track staff always see your full name, whatever you pick here.',
  JOBS: 'Jobs you like',
  JOBS_OPTIONAL: "(you don't have to pick)",
  PHONE: 'Mobile number',
  PHONE_WHY:
    'Only track staff see it, so your race lead can reach you on race day.',
  CHECKING: 'One moment…',
  CHECK_FAILED:
    "The check that you're a person didn't load. Check your connection, or turn off a blocker for this site, then try again.",
  CHECK_AGAIN: 'Try the check again',
  CHECK_WAITING: 'Waiting for the check',
  SAVING: 'Saving…',
  AGE: 'You need to be 18 or older; a parent signs up a teenager.',
  /** A hidden name, in "Families see you as a volunteer." */
  ANONYMOUS: 'a volunteer',
  NO_KEY:
    "This browser doesn't keep anything for the site, so it can't sign you up. Try another browser, or turn off private browsing.",
  LEAVE: 'Take me off the volunteer list',
  ASK_LEAVE: 'Take you off the list?',
  ASK_LEAVE_BODY:
    'This takes you off every race and deletes your name, number and email from the site.',
  YES_LEAVE: 'Take me off',
  KEEP: 'Keep me on',
  LEFT: "You're off the list, and your name, number and email are deleted.",
  familiesSee: 'Families see you as',
  saved: (n: number) =>
    n === 0
      ? "You're on the volunteer list, with no races picked."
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

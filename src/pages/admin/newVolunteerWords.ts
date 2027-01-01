import {
  VolunteerWarning,
  type NewVolunteer,
  type SignedUpIn,
} from '../../../shared/crew'
import { StaffingWords } from './staffingWords'

type TakenOver = NewVolunteer['takesOver']

/** The names of the sign-ups approving one takes over, as one phrase. */
const whose = (names: readonly string[]) =>
  names.map((name) => `${name}'s`).join(' and ')
const namesOf = (others: TakenOver) => others.map((other) => other.name)
const one = (others: TakenOver) => others.length === 1
const thatSignUp = (others: TakenOver) =>
  one(others) ? 'that sign-up' : 'those sign-ups'

/**
 * The New volunteers screen's words (PLAN item 19; mockup board 6): short,
 * each said where it matters, as what denying does in its question (user,
 * 2026-12-31: "Make this more concise and find a way to make it less
 * intrusive").
 */
export const NewVolunteerWords = {
  TITLE: 'New volunteers',
  INTRO:
    'Already counted on their races. Approve the ones you know; deny a fake or a duplicate, but where one was made in the app, approve that one.',
  LOAD_FAILED: "Couldn't load the new volunteers. Reload to try again.",
  APPROVE: 'Approve',
  /** Approving one that takes over another sign-up asks first. */
  APPROVE_SURE: 'Approve and move',
  /** For two people sharing a number: both stay, and stay apart. */
  APPROVE_ONLY: 'Approve only',
  askApprove: (others: TakenOver) =>
    `Move ${whose(namesOf(others))} races here and remove ${thatSignUp(others)}? Approve only keeps ${one(others) ? 'both' : 'them all'} for good.`,
  /** Said with the names of the sign-ups the site did take over. */
  approvedWith: (name: string, moved: readonly string[]) =>
    `Approved ${name}, with ${whose(moved)} races.`,
  DENY: 'Deny',
  DENY_SURE: 'Deny and remove',
  KEEP: 'Keep',
  ASK_DENY:
    "Take them off every race? They can't sign up again from this phone.",
  approved: (name: string) => `Approved ${name}.`,
  denied: (name: string) => `Denied ${name}: off every race.`,
  signedUp: (when: string, where: SignedUpIn | null) =>
    where === null
      ? `Signed up ${when}`
      : `${StaffingWords.signedUpIn(where)} ${when}`,
  races: (dates: string[]) =>
    dates.length === 0
      ? 'No races now'
      : `${dates.length} ${dates.length === 1 ? 'race' : 'races'}: ${dates.join(', ')}`,
  warning: (warning: VolunteerWarning, volunteer: NewVolunteer) => {
    return {
      [VolunteerWarning.SAME_PHONE]:
        'Same mobile number as another volunteer. Likely the same person on a second phone.',
      [VolunteerWarning.TAKES_OVER]: `Same mobile number as ${whose(namesOf(volunteer.takesOver))} ${one(volunteer.takesOver) ? 'sign-up' : 'sign-ups'}, not made in the app. Approving this one can move their races here and remove ${thatSignUp(volunteer.takesOver)}. Denying it means they can't sign up in the app again.`,
      [VolunteerWarning.IN_APP_TOO]:
        'The same number signed up in the app too. Approve that one instead: it takes these races.',
      [VolunteerWarning.SAME_PLACE]:
        'Signed up from the same internet connection as another new volunteer today.',
      [VolunteerWarning.MANY_RACES]: `Signed up for ${volunteer.races.length} races at once.`,
    }[warning]
  },
} as const

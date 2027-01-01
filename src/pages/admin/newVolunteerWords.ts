import { VolunteerWarning } from '../../../shared/crew'

/**
 * The New volunteers screen's words (PLAN item 19; mockup board 6): short,
 * each said where it matters, as what denying does in its question (user,
 * 2026-12-31: "Make this more concise and find a way to make it less
 * intrusive").
 */
export const NewVolunteerWords = {
  TITLE: 'New volunteers',
  INTRO:
    'Already counted on their races. Approve the ones you know; deny a fake or a duplicate.',
  LOAD_FAILED: "Couldn't load the new volunteers. Reload to try again.",
  APPROVE: 'Approve',
  DENY: 'Deny',
  DENY_SURE: 'Deny and remove',
  KEEP: 'Keep',
  ASK_DENY:
    "Take them off every race? They can't sign up again from this phone.",
  approved: (name: string) => `Approved ${name}.`,
  denied: (name: string) => `Denied ${name}: off every race.`,
  signedUp: (when: string) => `Signed up ${when}`,
  races: (dates: string[]) =>
    dates.length === 0
      ? 'No races now'
      : `${dates.length} ${dates.length === 1 ? 'race' : 'races'}: ${dates.join(', ')}`,
  warning: (warning: VolunteerWarning, races: number) =>
    warning === VolunteerWarning.SAME_PHONE
      ? 'Same mobile number as another volunteer. Likely the same person on a second phone.'
      : warning === VolunteerWarning.SAME_PLACE
        ? 'Signed up from the same internet connection as another new volunteer today.'
        : `Signed up for ${races} races at once.`,
} as const

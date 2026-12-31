import { VolunteerWarning } from '../../../shared/crew'

/** The New volunteers screen's words (PLAN item 19; mockup board 6). */
export const NewVolunteerWords = {
  TITLE: 'New volunteers',
  INTRO:
    "They're already on their races and counted, so nobody waits on you. Approve the ones you know. Deny a fake or a duplicate, and everything it signed up for comes off.",
  LOADING: 'Loading…',
  NONE: 'No new volunteers. New sign-ups show here, already counted on their races.',
  LOAD_FAILED: "Couldn't load the new volunteers. Reload to try again.",
  HIDDEN: 'Name hidden from families',
  APPROVE: 'Approve',
  DENY: 'Deny',
  DENY_SURE: 'Deny and remove',
  KEEP: 'Keep',
  ASK_DENY:
    'Take them off every race and stop this phone and number signing up again?',
  NOTE: "You, admins and race leads can all approve or deny. A denied phone can't sign up again, and nor can its number unless an approved volunteer has it; the site doesn't say why. A mobile number already on the list is flagged, so you can spot one person signed up twice.",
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

import { StaffRole, type PersonRole } from '../../../shared/people'

/** The People list's words (PLAN item 20), as the mockup has them. */
export const PeopleWords = {
  TITLE: 'People',
  /** With `others`: the others who can change the list too, by name or email. */
  intro: (others: string[]) => {
    const all = ['you', ...others]
    const who =
      all.length === 1
        ? 'you'
        : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`
    return `Who can sign in to the admin, and what they see. Only ${who} can change this list. Race leads pick their own races.`
  },
  YOU: 'You',
  YOU_NOTE:
    "Admin, always. You can't be removed here, so you can't be locked out.",
  /** Another email on ADMIN_EMAILS (user, 2026-12-31). */
  OTHER_NOTE:
    "Admin, always, and can change this list. Set up outside the app, so they can't be removed here.",
  YOUR_NAME: 'Your name, as volunteers see it when you lead a race',
  SAVE: 'Save name',
  NAME_SAVED: 'Your name is saved.',
  CAN_SEE: 'Can see',
  ROLES: {
    [StaffRole.LEAD]: 'Race lead: their crews',
    [StaffRole.ADMIN]: 'Admin: everything',
  } satisfies Record<PersonRole, string>,
  REMOVE: 'Remove',
  races: (n: number) =>
    n === 0
      ? 'No races picked yet'
      : `Leads ${n} race${n === 1 ? '' : 's'} from today on`,
  ADD_TITLE: 'Add someone',
  NAME: 'Name',
  NAME_HINT: 'Like Chris T.',
  EMAIL: 'Email',
  ADD: 'Add',
  CLOUDFLARE:
    "Once per person: add their email to the track's sign-in list in Cloudflare too, or no sign-in code reaches them. Zero Trust, Access, Applications, the admin, its policy.",
  REMOVING:
    "Removing someone stops them at once, on their next tap. Their email can stay on Cloudflare's list; it lets no one in by itself.",
  askRemove: (name: string) => `Remove ${name}?`,
  ASK_REMOVE_BODY:
    "They can't sign in to the admin from their next tap, and the races they lead have no lead until someone picks them.",
  KEEP: 'Keep them',
  added: (name: string) => `${name} is on the list.`,
  removed: (name: string) => `${name} is off the list.`,
  changed: (name: string) => `${name} can see: changed.`,
  LOAD_FAILED: "The People list didn't load. Reload to try again.",
  roleOf: (name: string) => `What ${name} can see`,
  removeOf: (name: string) => `Remove ${name}`,
} as const

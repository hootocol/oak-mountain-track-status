/** The volunteer list's words (user, 2026-12-31; mockup "Volunteer list"). */
export const VolunteerListWords = {
  TITLE: 'Volunteer list',
  INTRO:
    'Everyone on the volunteer list, with or without races. Call or email the ones with no races coming up, to ask them to pick one.',
  SHOW: 'Show',
  /** Short, so both fit on a phone; each person's line says the rest. */
  noRaces: (n: number) => `No races (${n})`,
  everyone: (n: number) => `Everyone (${n})`,
  /** The group email's button, for the people shown who have an email. */
  emailThem: (n: number) => (n === 1 ? 'Email this one' : `Email these ${n}`),
  /** One of a big group's emails, split so mail apps open each whole. */
  emailSome: (from: number, to: number) => `Email ${from} to ${to}`,
  SPLIT: 'A big group comes in parts, so your email app gets every address.',
  EMAIL_NOTE:
    "Opens your email with them in Bcc, so no one sees the others' addresses.",
  SUBJECT: 'Oak Mountain BMX volunteers',
  NO_EMAIL: 'No email: call them',
  NO_RACES: 'No races coming up',
  joined: (day: string, likes: string[]) =>
    likes.length === 0
      ? `Joined ${day}`
      : `Joined ${day}. Likes: ${likes.join(', ')}`,
  LOADING: 'Loading…',
  LOAD_FAILED: "Couldn't load the volunteer list. Reload to try again.",
  NONE: 'Nobody has joined the volunteer list yet.',
  ALL_PLACED: 'Everyone on the list has a race coming up.',
} as const

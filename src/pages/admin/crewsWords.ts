/** A race lead's crews' words (PLAN item 19; mockup "The race lead's view"). */
export const CrewsWords = {
  YOURS: 'Your crews',
  EVERY: 'Crews',
  INTRO_YOURS:
    'Full names and numbers for the races you lead. Give each volunteer a job, or leave them wherever needed.',
  INTRO_EVERY:
    "Every race's crew, with full names and numbers. Race leads see only the races they lead.",
  NONE_YOURS: "You don't lead any races yet. Pick yours under Race leads.",
  NONE_EVERY: 'No races on the schedule from today.',
  NOBODY: "Nobody's signed up yet.",
  LOADING: 'Loading…',
  LOAD_FAILED: "Couldn't load the crews. Reload to try again.",
  NEW: 'New',
  NO_REMINDERS: 'No reminders: call them before the race',
  WHEREVER: 'Wherever needed',
  CALL: 'Call',
  SHOW_ALL: 'Show every race',
  likes: (jobs: string[]) => `Likes: ${jobs.join(', ')}`,
  open: (jobs: string[]) => `Open now: ${jobs.join(', ')}.`,
  jobLabel: (name: string) => `Job for ${name}`,
  callLabel: (name: string, phone: string) => `Call ${name}, ${phone}`,
  saved: (name: string, job: string) => `${name}: ${job}.`,
} as const

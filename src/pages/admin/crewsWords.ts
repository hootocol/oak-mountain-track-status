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
  /** Answers to "Still coming?" (user, 2026-12-31; mockup LeadAnswers). */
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
  NOT_COUNTED: 'Not counted: their job is open again.',
  NOT_ANSWERED: "Hasn't answered",
  SHOW_ALL: 'Show every race',
  likes: (jobs: string[]) => `Likes: ${jobs.join(', ')}`,
  open: (jobs: string[]) => `Open now: ${jobs.join(', ')}.`,
  jobLabel: (name: string) => `Job for ${name}`,
  callLabel: (name: string, phone: string) => `Call ${name}, ${phone}`,
  saved: (name: string, job: string) => `${name}: ${job}.`,
} as const

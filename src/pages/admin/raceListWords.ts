/** The Races tab's two lists (user, 2026-12-15). */
export const RaceListWords = {
  COMING_UP: 'Coming up',
  /** Postponed races with no makeup yet, or one still ahead, past ones too. */
  TO_MAKE_UP: 'Not made up yet',
  toMakeUp: (count: number) => `Not made up yet (${count})`,
  SHOW: 'Show the races',
} as const

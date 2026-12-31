/** The Race leads screen's words (PLAN item 19; mockup "Race leads"). */
export const RaceLeadWords = {
  TITLE: 'Race leads',
  INTRO:
    'Pick who leads each race, yourself or another lead, even if it already has one. Volunteers see who leads each race.',
  NO_LEAD: 'No race lead yet',
  NONE: 'No races on the schedule from today.',
  LOADING: 'Loading…',
  LOAD_FAILED: "Couldn't load the race leads. Reload to try again.",
  SHOW_ALL: 'Show the rest of the season',
  NOTE: 'A race with no lead shows "Needs a race lead" to volunteers.',
  you: (name: string) => `You (${name})`,
  yours: (n: number) =>
    n === 0
      ? "You don't lead any races yet."
      : `You lead ${n} ${n === 1 ? 'race' : 'races'}.`,
  label: (when: string) => `Race lead for ${when}`,
  saved: (when: string, lead: string | null) =>
    lead === null ? `${when} has no race lead now.` : `${lead} leads ${when}.`,
} as const

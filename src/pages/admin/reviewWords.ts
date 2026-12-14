import { REVIEW_DAYS } from '../../../shared/forecastReview'

/** The note on today, and the suggestions for the forecast (user, 2026-12-14). */
export const ReviewWords = {
  NOTE_TITLE: 'Tell the forecast about today',
  NOTE_LABEL: "What's the track really like?",
  NOTE_HINT:
    "Rain enough to close, but the sun's out and it's dry. Your notes are what the forecast's suggestions learn from.",
  SAVE: 'Save note',
  NOTE_FAILED: "Couldn't load today's note. Reload the page to try again.",
  SAVED: 'Note saved.',
  CLEARED: 'Note taken away.',
  REVIEW_TITLE: 'Improve the forecast',
  REVIEW_INTRO: `Claude reads the last ${REVIEW_DAYS} days, what the forecast said, what happened and your notes, then suggests changes to the forecast's rules. Nothing changes until you approve one.`,
  APPROVE:
    'Like a suggestion? Ask Claude Code to make it, and it goes out in the next release.',
  SUGGEST: 'Suggest changes',
  THINKING: 'Thinking… this can take a minute.',
  CLAUDE: 'Claude',
  YOU: 'You',
  REPLY: 'Reply',
  SEND: 'Send',
  START_AGAIN: 'Start again',
  TOO_LONG: "That's as long as a conversation goes. Start again to keep going.",
} as const

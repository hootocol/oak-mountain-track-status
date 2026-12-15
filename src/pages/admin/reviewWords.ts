import { ChangeStage, REVIEW_DAYS } from '../../../shared/forecastReview'

/** The note on today, and the suggestions for the forecast (user, 2026-12-14). */
export const ReviewWords = {
  /** Moto asking, Moto's picture before it (user, 2026-12-15). */
  NOTE_TITLE: 'Moto wants to know',
  NOTE_LABEL: "What's the track really like?",
  NOTE_HINT:
    "Rain enough to close, but the sun's out and it's dry. Your notes are what the forecast's suggestions learn from.",
  SAVE: 'Save note',
  NOTE_FAILED: "Couldn't load today's note. Reload the page to try again.",
  SAVED: 'Note saved.',
  CLEARED: 'Note taken away.',
  REVIEW_TITLE: 'Improve the forecast',
  REVIEW_INTRO: `Claude reads the last ${REVIEW_DAYS} days, what the forecast said, what happened and your notes, then suggests changes to the forecast's rules. You decide what changes, and nothing changes until you approve it.`,
  CHANGES_TITLE: 'What will change',
  NO_CHANGES_YET:
    'Nothing yet. Tell Claude what you want changed and it goes on this list, even if Claude advises against it.',
  DEPLOY_HINT:
    'This list is exactly what gets changed. Reply to Claude to change it. When it looks right, deploy: Claude Code makes these changes and shows you what it did before anything goes live. This conversation goes on GitHub, where anyone can read it.',
  DEPLOY: 'Deploy these changes',
  SENDING: 'Sending the changes to GitHub…',
  SENT: 'Sent. Follow it under Changes below.',
  SEE: 'See it on GitHub',
  SUGGEST: 'Suggest changes',
  THINKING: 'Thinking… this can take a minute.',
  CLAUDE: 'Claude',
  YOU: 'You',
  REPLY: 'Reply',
  SEND: 'Send',
  START_AGAIN: 'Start again',
  TOO_LONG: "That's as long as a conversation goes. Start again to keep going.",
} as const

/** Each stage of a change, as the page shows it (user, 2026-12-14). */
export const STAGE_WORDS: Record<ChangeStage, string> = {
  [ChangeStage.PLANNING]: 'Planning',
  [ChangeStage.DEVELOPING]: 'Developing',
  [ChangeStage.TESTING]: 'Testing',
  [ChangeStage.APPROVING]: 'Your approval',
  [ChangeStage.DEPLOYING]: 'Deploying',
  [ChangeStage.DONE]: 'Done',
  [ChangeStage.STOPPED]: 'Stopped',
}

/** The changes sent, followed as they go. */
export const ChangeWords = {
  TITLE: 'Changes',
  READY: 'Ready for your approval. What Claude Code says it changed:',
  NO_SUMMARY: 'Ready for your approval. See what it changes on GitHub.',
  SEE_CHANGE: 'See every line it changes on GitHub',
  APPROVE: 'Approve and go live',
  /** Named as the user asked (user, 2026-12-14). */
  TURN_DOWN: 'Abandon change',
  DECIDING: 'Telling GitHub…',
  DECIDE_HELP:
    'Approving puts it on the site in a few minutes. Abandoning it leaves the site as it is.',
  STOPPED: 'Stopped: see why on GitHub',
  ASKED: 'You asked for:',
  /** A change sent before it had a list, by its number. */
  NUMBERED: (number: number) => `Forecast change #${number}`,
  MORE: (more: number) => ` (+${more} more)`,
  SENT_AT: 'Sent',
  DONE: 'Live on the site.',
  /** Said after a stage done, to screen readers: the bar shows it. */
  STAGE_DONE: ', done',
} as const

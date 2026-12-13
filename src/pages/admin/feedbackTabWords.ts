import { FEEDBACK_KEEP_DAYS, FEEDBACK_SHOWN } from '../../../shared/feedback'

const number = new Intl.NumberFormat('en-US')

export const FeedbackTabWords = {
  HEADING: 'Feedback',
  FAILED: "Couldn't load the feedback.",
  NONE: 'No feedback yet. Riders can send it from the Send feedback button at the bottom of every page.',
  LOADING: 'Loading…',
  COUNT: (total: number) =>
    `${number.format(total)} ${total === 1 ? 'note' : 'notes'} in the last year`,
  NEWEST: `Showing the newest ${FEEDBACK_SHOWN}.`,
  FROM: (page: string) => `from ${page}`,
  KEPT: `Kept ${FEEDBACK_KEEP_DAYS} days, with phone numbers and emails taken out, and nothing about who sent it.`,
} as const

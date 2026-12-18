import { CONTACT } from '../../shared/contact'

/** What the feedback form and the ask say (user, 2026-12-13). */
export const FeedbackWords = {
  BUTTON: 'Send feedback',
  /** The footer's link to the same form (user, 2026-12-18). */
  FOOTER: 'Let us know what you think',
  HEADING: 'Tell us what you think',
  INTRO:
    "What should we add? What's not working, or what don't you like? What do you like? Anything helps.",
  KIND: 'What kind?',
  LABEL: 'Your feedback',
  PRIVATE: `Please leave out names, phone numbers and emails. We can't write back: if you need an answer, call ${CONTACT.name} at ${CONTACT.phone}.`,
  SEND: 'Send feedback',
  SENDING: 'Sending…',
  THANKS: 'Thank you! It goes straight to the track.',
  DONE: 'Done',
  ASK_HEADING: 'Feedback',
  ASK: 'How can we make this site better for you?',
  TELL_US: 'Tell us',
  NOT_NOW: 'Not now',
} as const

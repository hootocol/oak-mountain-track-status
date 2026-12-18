import { formatUpdated } from '../../../shared/trackTime'

export const TrackCamerasWords = {
  HEADING: 'Track cameras',
  ABOUT:
    'The newest photo from the Blink cameras you pick, read once an hour. Riders see the ones On the site, from See the track on the home page.',
  FACES:
    'Keep a camera that shows faces, like the gate, on Admin only: riders can be recognized there.',
  LOADING: 'Loading…',
  SIGN_IN_ABOUT:
    'Sign in with the Blink account. Your password goes to Blink only; the site never keeps it.',
  REFUSED:
    'Blink stopped taking the sign-in, so the photos stopped. Sign in again.',
  EMAIL: 'Blink email',
  PASSWORD: 'Blink password',
  SIGN_IN: 'Sign in to Blink',
  SIGNING_IN: 'Signing in…',
  CODE_ABOUT: 'Blink sent you a code by text or email. Enter it here.',
  CODE: 'Code from Blink',
  FINISH: 'Finish signing in',
  START_OVER: 'Start over',
  read: (at: string | null, now: Date) =>
    at
      ? `Signed in to Blink. Read ${formatUpdated(at, now)}.`
      : 'Signed in to Blink.',
  READ_NOW: 'Read now',
  READING: 'Reading…',
  SIGN_OUT: 'Sign out of Blink',
  NONE: 'Blink lists no cameras on this account.',
  SHOWN: 'Shows',
  taken: (at: string, now: Date) => `Taken ${formatUpdated(at, now)}`,
  NO_PHOTO: 'No photo yet: it comes at the next read.',
  NO_TIME:
    "Blink didn't say when this was taken, so riders won't see it until the camera takes a new one.",
} as const

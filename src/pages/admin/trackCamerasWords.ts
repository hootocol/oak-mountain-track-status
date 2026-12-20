import {
  CameraShown,
  CheckResult,
  type ClipCheck,
} from '../../../shared/cameras'
import { formatUpdated } from '../../../shared/trackTime'

/** How a part of the sign-in check went, said plainly. */
const RESULT_WORDS: Record<CheckResult, string> = {
  [CheckResult.WORKED]: 'worked',
  [CheckResult.BLOCKED]: 'Blink blocked it',
  [CheckResult.REFUSED]: 'Blink refused it',
  [CheckResult.FAILED]: "didn't work (noted in the site's errors)",
}

export const TrackCamerasWords = {
  HEADING: 'Track cameras',
  ABOUT:
    'The newest photo from the Blink cameras you pick, read once an hour. Riders see the ones On the site, from Track photos on the home page.',
  FACES:
    'Keep a camera that shows faces, like the gate, on Admin only: riders can be recognized there.',
  LOADING: 'Loading…',
  SIGNED_OUT: 'Signed out of Blink: no photos are read.',
  SIGN_IN_ABOUT:
    'Sign in with the Blink account. Your password goes to Blink only; the site never keeps it.',
  REFUSED:
    'Blink stopped taking the sign-in, so the photos stopped. Sign in again.',
  BROWSER_HEADING: 'Sign in with your browser',
  BROWSER_ABOUT:
    "Blink blocks the site's own sign-in, but not your browser. Do this on a computer.",
  GET_LINK: 'Get a sign-in link',
  NEW_LINK: 'Get a new link',
  BROWSER_STEPS: [
    "Open Blink's sign-in below. In that new tab, press F12 before you sign in.",
    "Sign in and enter the code Blink sends you. The page then stops at Verifying code: that's expected.",
    'In the F12 panel, open Console and copy the red line with the address that starts immedia-blink://.',
    'Paste it here and press Finish.',
  ],
  LINK: "Blink's sign-in",
  ADDRESS: 'Line from the console',
  BROWSER_FINISH: 'Finish',
  renewal: (result: CheckResult) =>
    `Keeping the sign-in going: ${RESULT_WORDS[result]}.`,
  cameraList: (result: CheckResult, cameras: number) =>
    result === CheckResult.WORKED
      ? `Reading the camera list: worked, ${cameras} ${cameras === 1 ? 'camera' : 'cameras'}.`
      : `Reading the camera list: ${RESULT_WORDS[result]}.`,
  PASSWORD_HEADING: 'Or sign in here',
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
  /** Asks Blink for each camera's newest photo now, not at the next hourly read. */
  READ_NOW: 'Check for new photos',
  READING: 'Checking…',
  /**
   * Checks Blink lets the site read and save the Motion Clip alert setting
   * and get clips, before fence alerts are built (D47). The settings are
   * sent back exactly as read.
   */
  CHECK_CLIPS: 'Check motion clips',
  CHECKING_CLIPS: 'Checking clips…',
  CLIP_CHECK: 'How the motion clip check went',
  clipSettings: (result: CheckResult, names: readonly string[]) =>
    `Reading the alert settings: ${RESULT_WORDS[result]}${result === CheckResult.WORKED && names.length ? ` (${names.join(', ')})` : ''}.`,
  clipChange: (result: CheckResult | null) =>
    `Saving them back unchanged: ${result === null ? 'skipped' : RESULT_WORDS[result]}.`,
  clipList: (result: CheckResult, count: number) =>
    result === CheckResult.WORKED
      ? `Listing the last week's clips: worked, ${count} ${count === 1 ? 'clip' : 'clips'}.`
      : `Listing the last week's clips: ${RESULT_WORDS[result]}.`,
  clipAbout: (clip: ClipCheck['newest'][number], now: Date) =>
    `${clip.camera || 'A camera'}: ${formatUpdated(clip.createdAt, now)}, made by ${clip.source ?? 'not said'}${clip.deleted ? ', deleted' : ''}.`,
  clipDownload: (result: CheckResult | null, bytes: number) =>
    result === null
      ? 'Downloading the newest: no clip to download.'
      : result === CheckResult.WORKED
        ? `Downloading the newest: worked, ${(bytes / 1_000_000).toFixed(1)} MB.`
        : `Downloading the newest: ${RESULT_WORDS[result]}.`,
  SIGN_OUT: 'Sign out of Blink',
  NONE: 'Blink lists no cameras on this account.',
  /** Where a camera's photo shows, on its three buttons (user, 2026-12-18). */
  SHOWN_WORDS: {
    [CameraShown.OFF]: 'Off',
    [CameraShown.ADMIN]: 'Admin',
    [CameraShown.SITE]: 'Site',
  } satisfies Record<CameraShown, string>,
  shownFor: (camera: string) => `Where ${camera} shows`,
  bigger: (camera: string) => `See the ${camera} photo bigger`,
  taken: (at: string, now: Date) => `Taken ${formatUpdated(at, now)}`,
  NO_PHOTO: 'No photo yet: it comes at the next read.',
  NO_TIME:
    "Blink didn't say when this was taken, so riders won't see it until the camera takes a new one.",
} as const

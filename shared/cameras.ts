import { ADMIN_API, API } from './adminApp'
import { addDays, shiftClock, trackDate, trackTimeOfDay } from './trackTime'

/**
 * Track photos from the track's Blink cameras (user, 2026-12-17; PLAN D45).
 * The cameras already take a photo every hour; the site reads the newest of
 * the ones the operator picks, once an hour. Each camera is off, on the
 * admin page only (the gate, where faces can be recognized), or on the
 * site, too.
 */

/** Riders' list of the cameras on the site, with when each photo was taken. */
export const CAMERAS_PATH = `${API}/cameras`
/** A camera's latest photo; `?at=` its time, so a newer one is a new address. */
export const cameraPhotoPath = (id: number, takenAt: string) =>
  `${CAMERAS_PATH}/${id}/photo?${PHOTO_AT}=${encodeURIComponent(takenAt)}`

/** The admin's: the Blink sign-in, and each camera's setting. */
export const ADMIN_CAMERAS_PATH = `${ADMIN_API}/cameras`
export const CameraAdminPath = {
  SIGN_IN: `${ADMIN_CAMERAS_PATH}/sign-in`,
  /** The code Blink sends, to finish signing in. */
  CODE: `${ADMIN_CAMERAS_PATH}/code`,
  SIGN_OUT: `${ADMIN_CAMERAS_PATH}/sign-out`,
  /** Reads the cameras now, instead of at the next hour's read. */
  READ: `${ADMIN_CAMERAS_PATH}/read`,
  /** A sign-in link for the operator's own browser (user, 2026-12-18). */
  BROWSER_SIGN_IN: `${ADMIN_CAMERAS_PATH}/browser-sign-in`,
  /** The address that browser sign-in ended at, to finish it. */
  BROWSER_ADDRESS: `${ADMIN_CAMERAS_PATH}/browser-address`,
  /** Checks Blink lets the site read motion clips and their alert setting (D47). */
  CHECK_CLIPS: `${ADMIN_CAMERAS_PATH}/check-clips`,
} as const
export const adminCameraPath = (id: number) => `${ADMIN_CAMERAS_PATH}/${id}`
/** A camera's fence alert choice (D47), kept apart from where it shows. */
export const adminCameraFencePath = (id: number) =>
  `${adminCameraPath(id)}/fence`
export const adminCameraPhotoPath = (id: number, takenAt: string | null) =>
  `${adminCameraPath(id)}/photo?${PHOTO_AT}=${encodeURIComponent(takenAt ?? '')}`
/** The time asked for in a photo's address. */
export const PHOTO_AT = 'at'

/** Where a camera's photo shows. */
export const CameraShown = {
  OFF: 'off',
  /** The admin page only. */
  ADMIN: 'admin',
  /** The site, and the admin page. */
  SITE: 'site',
} as const
export type CameraShown = (typeof CameraShown)[keyof typeof CameraShown]
export const isCameraShown = (value: unknown): value is CameraShown =>
  (Object.values(CameraShown) as unknown[]).includes(value)

/**
 * A photo older than this isn't shown to riders: it could show a track
 * that has changed since.
 */
export const FRESH_PHOTO_HOURS = 3

/**
 * Cameras are asked for photos only in these hours, track time (user,
 * 2026-12-18): a night photo is mostly dark, and each one takes battery.
 */
export const PHOTO_ASK_FROM = '06:00'
export const PHOTO_ASK_UNTIL = '20:00'

/** Whether the cameras are resting for the night at `now`: none are asked. */
export function isCameraNight(now: Date): boolean {
  const time = trackTimeOfDay(now)
  return time < PHOTO_ASK_FROM || time >= PHOTO_ASK_UNTIL
}

/**
 * Whether a photo taken `takenAt` (ISO) is new enough to show riders at
 * `now`: up to FRESH_PHOTO_HOURS old by day. At night the clock stops at
 * 8 pm, so the evening's last photos stay up while the cameras rest, each
 * saying when it was taken (user, 2026-12-18).
 */
export function isFreshPhoto(takenAt: string, now: Date): boolean {
  if (now.getTime() - Date.parse(takenAt) <= FRESH_PHOTO_HOURS * 3_600_000)
    return true
  if (!isCameraNight(now)) return false
  // In track time, from FRESH_PHOTO_HOURS before this night began.
  const today = trackDate(now)
  const nightBegan =
    trackTimeOfDay(now) >= PHOTO_ASK_UNTIL ? today : addDays(today, -1)
  const taken = new Date(takenAt)
  const from = `${nightBegan} ${shiftClock(PHOTO_ASK_UNTIL, -FRESH_PHOTO_HOURS * 60)}`
  return `${trackDate(taken)} ${trackTimeOfDay(taken)}` >= from
}

/** One camera's photo on the site. */
export interface TrackPhoto {
  id: number
  name: string
  takenAt: string
}

export interface TrackPhotos {
  photos: TrackPhoto[]
}

/** One camera, on the admin page. */
export interface AdminCamera {
  id: number
  name: string
  shown: CameraShown
  /** Its motion clips send fence alerts (D47). */
  isFenceAlert: boolean
  /** A photo of it is kept. */
  hasPhoto: boolean
  /**
   * When that photo was taken; null with none, or when Blink didn't say and
   * it was the first seen (then it may be old, so riders don't see it).
   */
  takenAt: string | null
}

export interface CameraAccount {
  /** Signed in to Blink, and Blink still takes it. */
  signedIn: boolean
  /** Waiting for the code Blink sent. */
  needsCode: boolean
  /** Blink stopped taking the sign-in: sign in again. */
  refused: boolean
  /** When the cameras were last read; null before the first read. */
  readAt: string | null
  cameras: AdminCamera[]
}

/** A browser sign-in link: Blink's sign-in, for this site. */
export interface BrowserSignIn {
  address: string
}

/** How one part of the sign-in check went. */
export const CheckResult = {
  WORKED: 'worked',
  /** Blink's bot protection turned the site away. */
  BLOCKED: 'blocked',
  /** Blink said the sign-in is over. */
  REFUSED: 'refused',
  /** Anything else: noted in the site's errors. */
  FAILED: 'failed',
} as const
export type CheckResult = (typeof CheckResult)[keyof typeof CheckResult]

/**
 * Right after a browser sign-in, the two things the photos need from Blink
 * (user, 2026-12-18): new tokens when the old run out, and the camera list.
 */
export interface SignInCheck {
  renewal: CheckResult
  cameras: CheckResult
  /** How many cameras Blink listed. */
  cameraCount: number
}

/**
 * Whether Blink lets the site do what fence alerts need (D47), before they
 * are built: read the account's alert settings and save them (sent back
 * exactly as read), list the last week's clips, and download the
 * newest. Null steps didn't run.
 */
export interface ClipCheck {
  /** Renewing the sign-in first; null when it didn't need it. */
  renewal: CheckResult | null
  /** Null when the renewal didn't work, so nothing else ran. */
  settings: CheckResult | null
  /** Each setting as Blink names it, with its value: `motion: off`. */
  settingNames: string[]
  /** Null when the settings couldn't be read, so nothing was sent back. */
  change: CheckResult | null
  clips: CheckResult | null
  clipCount: number
  /** The newest few clips, as Blink describes them. */
  newest: {
    camera: string
    createdAt: string
    source: string | null
    deleted: boolean
  }[]
  /** Null when there was no clip to download. */
  download: CheckResult | null
  clipBytes: number
}

export interface BrowserSignInDone {
  account: CameraAccount
  check: SignInCheck
}

export const CameraProblem = {
  SIGN_IN: 'Give the email and password of the Blink account.',
  CODE: 'Give the code Blink sent.',
  NO_SIGN_IN: 'Sign in to Blink first.',
  CODE_LATE: 'That sign-in timed out. Sign in again.',
  REFUSED: 'Blink turned down that email and password.',
  CODE_REFUSED: 'Blink turned down that code. Check it and try again.',
  ENDED: 'Blink no longer takes the sign-in. Sign in again.',
  BLINK: "Blink didn't answer as expected. Try again later.",
  BLOCKED:
    "Blink isn't letting the site sign in, so it never checked your password. Don't change your password over this.",
  ADDRESS:
    'Paste the address that starts with immedia-blink://, or the whole console line with it.',
  NO_BROWSER: 'Get a sign-in link first.',
  BROWSER_LATE: 'That sign-in link is too old. Get a new one.',
  BROWSER_REFUSED:
    'Blink turned down that sign-in: its code is used or too old. Get a new link and sign in again.',
  SHOWN: `Pick where it shows: ${Object.values(CameraShown).join(', ')}.`,
  NOT_FOUND: "There's no such camera, or no photo of it yet.",
} as const

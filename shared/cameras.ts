import { ADMIN_API, API } from './adminApp'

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
} as const
export const adminCameraPath = (id: number) => `${ADMIN_CAMERAS_PATH}/${id}`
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
 * that has changed since (and at night, the cameras may take none).
 */
export const FRESH_PHOTO_HOURS = 3

/** Whether a photo taken `takenAt` (ISO) is new enough to show riders at `now`. */
export const isFreshPhoto = (takenAt: string, now: Date) =>
  now.getTime() - Date.parse(takenAt) <= FRESH_PHOTO_HOURS * 3_600_000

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
  SHOWN: `Pick where it shows: ${Object.values(CameraShown).join(', ')}.`,
  NOT_FOUND: "There's no such camera, or no photo of it yet.",
} as const

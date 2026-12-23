/**
 * Fence alerts (D47): a motion clip from a camera the admin picked, recorded
 * while the alerts are on, goes to riders who ticked the alert, with the clip.
 * Whether they're on is worked out here, once, for the alerts and for the
 * admin page's indicator alike, so the indicator says what really happens.
 */
import { ADMIN_API, API } from './adminApp'
import { isClockTime, trackTimeOfDay } from './trackTime'
import { TrackStatus, type ClosedStatus } from './track'

/** Riders' list of the clips that alerted, the last 7 days. */
export const FENCE_CLIPS_PATH = `${API}/fence-clips`
/** One of those clips' video. */
export const fenceClipVideoPath = (id: string) =>
  `${FENCE_CLIPS_PATH}/${id}/video`
/** The largest number the database keeps as a whole number. */
const MOST_CLIP_ID = 9223372036854775807n
/**
 * Whether something is Blink's number for a clip, as its digits: too long
 * for a JavaScript number, which would come out wrong (user, 2026-12-18:
 * every clip was left out). Written as the database gives it back (no
 * leading 0), and one it can keep: a larger one couldn't be stored, and
 * would hold up every other clip found with it.
 */
export const isClipId = (id: string) =>
  /^(0|[1-9][0-9]{0,18})$/.test(id) && BigInt(id) <= MOST_CLIP_ID
/** Whether one clip's number is after another's, however long they are. */
export const isLaterClip = (a: string, b: string) => BigInt(a) > BigInt(b)
/** The admin's fence alerts: whether on now, and the settings. */
export const ADMIN_FENCE_PATH = `${ADMIN_API}/fence`
/** Pauses them for some hours from now. */
export const FENCE_PAUSE_PATH = `${ADMIN_FENCE_PATH}/pause`
/** Sends the admin's own phone a test fence alert (D49). */
export const FENCE_TEST_PATH = `${ADMIN_FENCE_PATH}/test`
/**
 * How far back a test looks in Blink for a Live View save; motion clips
 * come only from those kept while fence alerts were on (FENCE_CLIP_DAYS).
 */
export const FENCE_TEST_DAYS = 30

/** How long a clip that alerted is kept, and shown (user, 2026-12-18). */
export const FENCE_CLIP_DAYS = 7

/** What a test fence alert sent: the clip it carries. */
export interface FenceTestSent {
  camera: string
  recordedAt: string
  /** How many phones have fence alerts ticked, so get it. */
  phones: number
}

/** A clip that alerted, as riders see it. */
export interface FenceClip {
  id: string
  camera: string
  recordedAt: string
  /** The last test alert's clip (D49), listed too (user, 2026-12-19). */
  isTest: boolean
}

/** The admin's view: the settings, whether on now and why, and what it needs. */
export interface AdminFence {
  settings: FenceSettings
  state: FenceState
  /** How many cameras alert: with none, nothing can. */
  pickedCameras: number
  /** Signed in to Blink: without it, nothing can. */
  signedIn: boolean
  /**
   * When the next alert may go, while one went in the last 12 hours (user,
   * 2026-12-18); clips until then are kept without one. Null otherwise.
   */
  alertsHeldUntil: string | null
}

/** What the admin sets; one row. Times are the track's `HH:MM`. */
export interface FenceSettings {
  /** The box shown when closing the track: on with the closure. */
  isOnWhenClosed: boolean
  /** On every night in the span, whatever the status. */
  isNightly: boolean
  nightlyStart: string
  nightlyEnd: string
  /** Off until this instant (ISO), over everything else but Turn off. */
  pausedUntil: string | null
  /** Off until turned on, over everything (user, 2026-12-18). */
  isTurnedOff: boolean
}

/** The settings until the admin changes them (user, 2026-12-18). */
export const DEFAULT_FENCE_SETTINGS: FenceSettings = {
  isOnWhenClosed: true,
  isNightly: false,
  nightlyStart: '22:00',
  nightlyEnd: '04:00',
  pausedUntil: null,
  isTurnedOff: false,
}

/** Why fence alerts are on or off right now. */
export const FenceReason = {
  /** On: the track is closed, with the box ticked. */
  CLOSED: 'closed',
  /** On: the nightly span, switched on. */
  NIGHTLY: 'nightly',
  /** Off: the track is open (and it's not the nightly span). */
  OPEN: 'open',
  /** Off: closed, with the box unticked. */
  UNTICKED: 'unticked',
  PAUSED: 'paused',
  TURNED_OFF: 'turned-off',
} as const
export type FenceReason = (typeof FenceReason)[keyof typeof FenceReason]

export interface FenceState {
  isOn: boolean
  reason: FenceReason
  /** The track's closed status, when it's closed. */
  status: ClosedStatus | null
  /** When a pause ends (ISO), while paused. */
  pausedUntil: string | null
  /** When the nightly span ends (`HH:MM`), while it's what turns them on. */
  nightlyEnd: string | null
}

/** Whether the track's time of day is in a span, which may cross midnight. */
function inSpan(start: string, end: string, now: Date): boolean {
  const time = trackTimeOfDay(now)
  return start < end ? time >= start && time < end : time >= start || time < end
}

/** Whether fence alerts are on at `now`, and why. */
export function fenceState(
  settings: FenceSettings,
  status: TrackStatus | null,
  now: Date,
): FenceState {
  const closed = status !== null && status !== TrackStatus.OPEN ? status : null
  const state = (
    isOn: boolean,
    reason: FenceReason,
    more: Partial<FenceState> = {},
  ): FenceState => ({
    isOn,
    reason,
    status: closed,
    pausedUntil: null,
    nightlyEnd: null,
    ...more,
  })
  if (settings.isTurnedOff) return state(false, FenceReason.TURNED_OFF)
  if (
    settings.pausedUntil !== null &&
    Date.parse(settings.pausedUntil) > now.getTime()
  )
    return state(false, FenceReason.PAUSED, {
      pausedUntil: settings.pausedUntil,
    })
  if (
    settings.isNightly &&
    inSpan(settings.nightlyStart, settings.nightlyEnd, now)
  )
    return state(true, FenceReason.NIGHTLY, {
      nightlyEnd: settings.nightlyEnd,
    })
  if (closed === null) return state(false, FenceReason.OPEN)
  return settings.isOnWhenClosed
    ? state(true, FenceReason.CLOSED)
    : state(false, FenceReason.UNTICKED)
}

/** Why settings sent by the admin page can't be kept; null when they can. */
export function fenceSettingsProblem(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return FenceProblem.SETTINGS
  const sent = value as Record<string, unknown>
  const flags = ['isOnWhenClosed', 'isNightly', 'isTurnedOff'] as const
  if (flags.some((flag) => typeof sent[flag] !== 'boolean'))
    return FenceProblem.SETTINGS
  if (!isClockTime(sent.nightlyStart) || !isClockTime(sent.nightlyEnd))
    return FenceProblem.TIMES
  if (sent.nightlyStart === sent.nightlyEnd) return FenceProblem.TIMES
  if (
    sent.pausedUntil !== null &&
    (typeof sent.pausedUntil !== 'string' ||
      Number.isNaN(Date.parse(sent.pausedUntil)))
  )
    return FenceProblem.SETTINGS
  return null
}

/**
 * The settings with only the fields sent changed, so a page a minute
 * behind can't undo a change made since (a pause, say). Null when what was
 * sent changes nothing, names a field there isn't, or sets a pause (only
 * the pause address does, for 1 to 8 hours; this only ends one, with null).
 * Check the result with fenceSettingsProblem.
 */
export function changedFenceSettings(
  settings: FenceSettings,
  value: unknown,
): FenceSettings | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return null
  const sent = value as Record<string, unknown>
  const fields = Object.keys(sent)
  const known = new Set(Object.keys(DEFAULT_FENCE_SETTINGS))
  if (fields.length === 0 || fields.some((field) => !known.has(field)))
    return null
  if ('pausedUntil' in sent && sent.pausedUntil !== null) return null
  return { ...settings, ...sent } as FenceSettings
}

/**
 * A pause is 1 to 8 whole hours, picked on a slider (user, 2026-12-20; it
 * was 1 to 4, as buttons).
 */
export const PAUSE_MIN_HOURS = 1
export const PAUSE_MAX_HOURS = 8

/** Whether what was sent is a pause the slider offers. */
export const isPauseHours = (hours: unknown): hours is number =>
  Number.isInteger(hours) &&
  (hours as number) >= PAUSE_MIN_HOURS &&
  (hours as number) <= PAUSE_MAX_HOURS

export const FenceProblem = {
  SETTINGS: "Those fence alert settings weren't right.",
  TIMES: 'Pick a start and an end time for the nightly span, not the same.',
  PAUSE: `Pause for 1 to ${PAUSE_MAX_HOURS} hours.`,
  CAMERA: 'Turn the fence alert on or off.',
  CLOSING: 'Tick or untick the fence alerts box.',
  CLIP: "That clip couldn't be read from Blink. Try again later.",
  TEST_NO_PHONES:
    'No phone has fence alerts ticked. On your phone, open the site, tap the bell and tick fence alerts, then try again.',
  TEST_CAMERAS: 'Tick a camera that alerts first.',
  TEST_NO_CLIPS: `No clips the site could read came from Blink for the last ${FENCE_TEST_DAYS} days. Save a Live View from a ticked camera in the Blink app, then try again. If it says this again, the site can't read Blink's clips.`,
  TEST_CLIP: `No clip can go out as a test. A test sends a Live View saved in the Blink app from a ticked camera in the last ${FENCE_TEST_DAYS} days, or motion a ticked camera recorded while fence alerts were on in the last ${FENCE_CLIP_DAYS} days, never other motion. Save a Live View from a ticked camera, then try again.`,
  TEST_SIGNED_OUT:
    'Blink is signed out, so no clip can be read. Sign in under Track cameras, then try again.',
  TEST_BLINK: "Blink's clips couldn't be read. Try again in a few minutes.",
} as const

/** What Blink says of a clip: what made it, and its address. */
export interface ClipKindOf {
  source: string | null
  address: string
}

/** Blink's words for motion (`pir`, `cv_motion`). */
const MOTION_KIND = /^pir$|motion/i
/** A Live View someone saved by watching in the Blink app. */
const LIVE_KIND = /live/i
/** A montage of Blink's photos (user, 2026-12-22): not motion. */
const STILL_KIND = /snapshot/i

/**
 * Blink's words for what made a clip: its `source`, and the word its
 * address carries (`…-613666-pir-7722…/video/contents`, seen 2026-12-22).
 */
function clipKinds({ source, address }: ClipKindOf): string[] {
  const named = /-([a-z_]+)-\d+\/video\/contents$/i.exec(address)?.[1]
  return [source, named].filter(
    (kind): kind is string => typeof kind === 'string' && kind !== '',
  )
}

/**
 * Whether a clip is one motion made (D47): only one Blink calls motion, and
 * never one either word calls a montage of its photos or a Live View save
 * (user, 2026-12-22: "it's any clip that captured motion"). A word the site
 * doesn't know beside a motion word doesn't veto it; it's noted instead.
 */
export function isMotionClip(clip: ClipKindOf): boolean {
  const kinds = clipKinds(clip)
  return (
    kinds.some((kind) => MOTION_KIND.test(kind)) &&
    !kinds.some((kind) => LIVE_KIND.test(kind) || STILL_KIND.test(kind))
  )
}

/** Whether a clip is a Live View someone saved in the Blink app. */
export function isLiveView(clip: ClipKindOf): boolean {
  return clipKinds(clip).some((kind) => LIVE_KIND.test(kind))
}

/**
 * The word for a kind of clip the site doesn't know, to be noted, so a new
 * word Blink uses for motion is seen rather than missed; null when known.
 */
export function unknownClipKind(clip: ClipKindOf): string | null {
  const kinds = clipKinds(clip)
  if (kinds.length === 0) return 'none given'
  const odd = kinds.find(
    (kind) =>
      !MOTION_KIND.test(kind) &&
      !LIVE_KIND.test(kind) &&
      !STILL_KIND.test(kind),
  )
  return odd ?? null
}

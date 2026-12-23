/**
 * Fence alerts (D47): while they're on, Blink's clips are read each minute;
 * a motion clip from a camera the admin picked, recorded since they came on,
 * is kept (Blink's address only) and alerts riders who ticked it.
 */
import { AlertTag, AlertTopic, fenceAlert } from '../shared/alerts'
import {
  DEFAULT_FENCE_SETTINGS,
  FENCE_CLIP_DAYS,
  FenceReason,
  fenceState,
  isMotionClip,
  unknownClipKind,
  type FenceSettings,
  type FenceState,
} from '../shared/fence'
import { adminAlert, siteKey } from './alerts'
import type { Env } from './api'
import { SignInRefused, type Blink, type BlinkClip } from './blink'
import { withBlink } from './cameras'
import { noteError } from './siteErrors'
import { latestStatus } from './trackDays'

export const DAY_MS = 24 * 3_600_000
/**
 * Each read goes back this far before the last one: Blink may list a clip
 * a little after it was recorded. Clips already kept are skipped.
 */
const OVERLAP_MS = 30 * 60_000
/** At most one fence alert in this long (user, 2026-12-18). */
const ALERT_EVERY_MS = 12 * 3_600_000
/**
 * A clip Blink is still uploading waits, so the alert's clip plays whole
 * (user, 2026-12-19); one still not whole this long after it was recorded
 * alerts anyway, so someone at the track is never missed.
 */
const PARTIAL_WAIT_MS = 3 * 60_000

/** A camera as the site keeps it. */
export interface KnownCamera {
  id: number
  name: string
}

/**
 * Which of all the site's cameras a clip is from: by Blink's number for its
 * camera, else, when that number is no camera's, by its camera's name, as
 * blinkpy matches them (user, 2026-12-18: clips the cameras recorded
 * weren't found), and only when one camera has that name. Null otherwise.
 */
export function cameraOf<T extends KnownCamera>(
  clip: BlinkClip,
  cameras: readonly T[],
): T | null {
  const numbered = cameras.find((camera) => camera.id === clip.cameraId)
  if (numbered) return numbered
  if (clip.camera === '') return null
  const named = cameras.filter((camera) => camera.name === clip.camera)
  return named.length === 1 ? named[0] : null
}

/** The oldest a kept clip can be: older ones are deleted, and not shown. */
export const clipCutoff = (now: Date) =>
  new Date(now.getTime() - FENCE_CLIP_DAYS * DAY_MS).toISOString()

interface SettingRow {
  is_on_when_closed: number
  is_nightly: number
  nightly_start: string
  nightly_end: string
  paused_until: string | null
  is_turned_off: number
  on_since: string | null
  checked_at: string | null
  alerted_at: string | null
}

const settingRow = (env: Env) =>
  env.DB.prepare('SELECT * FROM fence_setting WHERE id = 1').first<SettingRow>()

function settingsOf(row: SettingRow | null): FenceSettings {
  if (row === null) return DEFAULT_FENCE_SETTINGS
  return {
    isOnWhenClosed: row.is_on_when_closed === 1,
    isNightly: row.is_nightly === 1,
    nightlyStart: row.nightly_start,
    nightlyEnd: row.nightly_end,
    pausedUntil: row.paused_until,
    isTurnedOff: row.is_turned_off === 1,
  }
}

/** The settings, and whether fence alerts are on now and why. */
export async function readFence(
  env: Env,
  now: Date,
): Promise<{
  settings: FenceSettings
  state: FenceState
  alertsHeldUntil: string | null
}> {
  const [row, status] = await Promise.all([settingRow(env), latestStatus(env)])
  const settings = settingsOf(row)
  return {
    settings,
    state: fenceState(settings, status, now),
    alertsHeldUntil: heldUntil(row?.alerted_at ?? null, now),
  }
}

/** When the next alert may go, while one went in the last 12 hours. */
function heldUntil(alertedAt: string | null, now: Date): string | null {
  if (alertedAt === null) return null
  const until = Date.parse(alertedAt) + ALERT_EVERY_MS
  return until > now.getTime() ? new Date(until).toISOString() : null
}

/** How often the sign-in is checked for renewal with nothing else to read. */
const RENEW_EVERY_MINUTES = 5

/**
 * Renews the Blink sign-in when it's about to run out, with nothing else
 * to read: riders' clip plays never renew it (D47 review), so this does,
 * every 5 minutes (one try lands in the 5 minutes before it runs out, and
 * a failing renewal isn't sent to Blink every minute), whether or not
 * fence alerts are on. A refused one has already ended the sign-in, and
 * alerted the admin.
 */
async function keepSignedIn(env: Env, blink: Blink, now: Date) {
  if (now.getUTCMinutes() % RENEW_EVERY_MINUTES !== 0) return
  try {
    await withBlink(env, blink, now, async () => null)
  } catch (error) {
    if (!(error instanceof SignInRefused)) throw error
  }
}

/** Keeps the admin's settings. */
export async function saveFenceSettings(env: Env, settings: FenceSettings) {
  await env.DB.prepare(
    `UPDATE fence_setting SET is_on_when_closed = ?, is_nightly = ?,
       nightly_start = ?, nightly_end = ?, paused_until = ?, is_turned_off = ?
     WHERE id = 1`,
  )
    .bind(
      settings.isOnWhenClosed ? 1 : 0,
      settings.isNightly ? 1 : 0,
      settings.nightlyStart,
      settings.nightlyEnd,
      settings.pausedUntil,
      settings.isTurnedOff ? 1 : 0,
    )
    .run()
}

/**
 * The every-minute part: clips older than FENCE_CLIP_DAYS go; then, while
 * fence alerts are on and a camera is picked, Blink's newest clips are read
 * and each new motion clip from a picked camera is kept, with one alert for
 * the newest. Off, it reads nothing and forgets when they came on.
 */
export async function runFenceWatch(
  env: Env,
  { blink, now }: { blink: Blink; now: Date },
): Promise<void> {
  const cutoff = clipCutoff(now)
  await env.DB.prepare('DELETE FROM fence_clip WHERE recorded_at < ?')
    .bind(cutoff)
    .run()
  const [row, status] = await Promise.all([settingRow(env), latestStatus(env)])
  const state = fenceState(settingsOf(row), status, now)
  if (!state.isOn) {
    if (row?.on_since)
      await env.DB.prepare(
        'UPDATE fence_setting SET on_since = NULL WHERE id = 1',
      ).run()
    await keepSignedIn(env, blink, now)
    return
  }
  const onSince = row?.on_since ?? now.toISOString()
  if (!row?.on_since)
    await env.DB.prepare('UPDATE fence_setting SET on_since = ? WHERE id = 1')
      .bind(onSince)
      .run()
  // Every camera, so a clip is matched to the right one before its pick is
  // checked.
  const { results: cameras } = await env.DB.prepare(
    'SELECT id, name, is_fence_alert, fence_since FROM camera',
  ).all<KnownCamera & { is_fence_alert: number; fence_since: string | null }>()
  const picked = cameras.filter((camera) => camera.is_fence_alert === 1)
  const checked = env.DB.prepare(
    'UPDATE fence_setting SET checked_at = ? WHERE id = 1',
  ).bind(now.toISOString())
  if (picked.length === 0) {
    await checked.run()
    await keepSignedIn(env, blink, now)
    return
  }
  // Each camera counts from when it was picked: the admin's own walk-up
  // clip, picking it at the gate, never alerts.
  const pickedSince = new Map(
    picked.map((camera) => [camera.id, camera.fence_since ?? ''] as const),
  )
  const lastRead = row?.checked_at
    ? new Date(Date.parse(row.checked_at) - OVERLAP_MS).toISOString()
    : onSince
  // From the latest of: when they came on, a little before the last read,
  // and the oldest clip kept (so a deleted one can't come back).
  const since = [onSince, lastRead, cutoff].reduce((a, b) => (a > b ? a : b))
  const clips = await withBlink(env, blink, now, (tokens) =>
    blink.clips(tokens, since),
  )
  if (clips === null) return
  // Every clip kept, whenever recorded: Blink lists a clip again when it
  // changes (watched, say), and that must never alert twice.
  // As digits: Blink's numbers are too long for a JavaScript number.
  const { results: seen } = await env.DB.prepare(
    'SELECT CAST(id AS TEXT) AS id FROM fence_clip',
  ).all<{ id: string }>()
  const seenIds = new Set(seen.map((clip) => clip.id))
  // From picked cameras, recorded since alerts came on and the camera was
  // picked, not deleted, whole (or waited for), and not kept already.
  const candidates = clips
    .flatMap((clip) => {
      const camera = cameraOf(clip, cameras)
      return camera?.is_fence_alert === 1
        ? [{ ...clip, cameraId: camera.id, camera: camera.name }]
        : []
    })
    .filter(
      (clip) =>
        !clip.deleted &&
        (!clip.partial ||
          now.getTime() - Date.parse(clip.createdAt) >= PARTIAL_WAIT_MS) &&
        clip.createdAt >= (pickedSince.get(clip.cameraId) ?? '') &&
        clip.createdAt >= since &&
        !seenIds.has(clip.id),
    )
  // A kind of clip the site doesn't know is noted, so a new word Blink uses
  // for motion is seen (user, 2026-12-22): once, by the clips recorded since
  // the last read (Blink lists one again for half an hour), and once a word.
  const noteFrom = row?.checked_at ?? onSince
  const odd = new Set(
    candidates
      .filter((clip) => clip.createdAt >= noteFrom)
      .map(unknownClipKind)
      .filter((kind): kind is string => kind !== null),
  )
  for (const kind of odd)
    await noteError(
      env,
      "A Blink clip of a kind the site doesn't know wasn't taken as motion:",
      kind,
      now,
    )
  const found = candidates
    .filter(isMotionClip)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  // The newest alerts, unless one went in the last 12 hours. Claimed
  // first, so two reads that overlap can't both send one.
  // Only where alerts can be sent: otherwise no hold, and the admin line
  // doesn't say one went.
  const claimed =
    found.length > 0 &&
    siteKey(env) !== null &&
    (
      await env.DB.prepare(
        `UPDATE fence_setting SET alerted_at = ?
         WHERE id = 1 AND (alerted_at IS NULL OR alerted_at <= ?)`,
      )
        .bind(
          now.toISOString(),
          new Date(now.getTime() - ALERT_EVERY_MS).toISOString(),
        )
        .run()
    ).meta.changes > 0
  const newest = claimed ? found.at(-1) : undefined
  try {
    await env.DB.batch([
      ...found.map((clip) =>
        env.DB.prepare(
          `INSERT OR IGNORE INTO fence_clip
             (id, camera_id, camera_name, address, recorded_at, found_at, is_partial)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).bind(
          clip.id,
          clip.cameraId,
          clip.camera,
          clip.address,
          clip.createdAt,
          now.toISOString(),
          clip.partial ? 1 : 0,
        ),
      ),
      ...(newest
        ? (() => {
            const alert = fenceAlert({
              id: newest.id,
              camera: newest.camera,
              recordedAt: newest.createdAt,
              isNightly: state.reason === FenceReason.NIGHTLY,
            })
            return [
              ...adminAlert(
                env,
                now,
                AlertTopic.FENCE,
                AlertTag.fence(),
                alert.title,
                alert.body,
                { url: alert.url },
              ),
            ]
          })()
        : []),
      checked,
    ])
  } catch (error) {
    // Nothing kept or sent: the claim goes back, so the next minute alerts.
    if (claimed)
      await env.DB.prepare(
        'UPDATE fence_setting SET alerted_at = ? WHERE id = 1 AND alerted_at = ?',
      )
        .bind(row?.alerted_at ?? null, now.toISOString())
        .run()
    throw error
  }
}

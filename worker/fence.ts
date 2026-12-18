/**
 * Fence alerts (D47): while they're on, Blink's clips are read each minute;
 * a motion clip from a camera the admin picked, recorded since they came on,
 * is kept (Blink's address only) and alerts riders who ticked it.
 */
import { AlertTag, AlertTopic, fenceAlert } from '../shared/alerts'
import {
  DEFAULT_FENCE_SETTINGS,
  FenceReason,
  fenceState,
  isMotionClip,
  type FenceSettings,
  type FenceState,
} from '../shared/fence'
import type { TrackStatus } from '../shared/track'
import { adminAlert } from './alerts'
import type { Env } from './api'
import type { Blink } from './blink'
import { withBlink } from './cameras'

/** How long a clip that alerted is kept, and shown (user, 2026-12-18). */
export const FENCE_CLIP_DAYS = 7
const DAY_MS = 24 * 3_600_000
/**
 * Each read goes back this far before the last one: Blink may list a clip
 * a little after it was recorded. Clips already kept are skipped.
 */
const OVERLAP_MS = 10 * 60_000

interface SettingRow {
  is_on_when_closed: number
  is_nightly: number
  nightly_start: string
  nightly_end: string
  paused_until: string | null
  is_turned_off: number
  on_since: string | null
  checked_at: string | null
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

const latestStatus = async (env: Env) =>
  (
    await env.DB.prepare(
      'SELECT status FROM status_change ORDER BY id DESC LIMIT 1',
    ).first<{ status: TrackStatus }>()
  )?.status ?? null

/** The settings, and whether fence alerts are on now and why. */
export async function readFence(
  env: Env,
  now: Date,
): Promise<{ settings: FenceSettings; state: FenceState }> {
  const [row, status] = await Promise.all([settingRow(env), latestStatus(env)])
  const settings = settingsOf(row)
  return { settings, state: fenceState(settings, status, now) }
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
  await env.DB.prepare('DELETE FROM fence_clip WHERE recorded_at < ?')
    .bind(new Date(now.getTime() - FENCE_CLIP_DAYS * DAY_MS).toISOString())
    .run()
  const [row, status] = await Promise.all([settingRow(env), latestStatus(env)])
  const state = fenceState(settingsOf(row), status, now)
  if (!state.isOn) {
    if (row?.on_since)
      await env.DB.prepare(
        'UPDATE fence_setting SET on_since = NULL WHERE id = 1',
      ).run()
    return
  }
  const onSince = row?.on_since ?? now.toISOString()
  if (!row?.on_since)
    await env.DB.prepare('UPDATE fence_setting SET on_since = ? WHERE id = 1')
      .bind(onSince)
      .run()
  const { results: picked } = await env.DB.prepare(
    'SELECT id FROM camera WHERE is_fence_alert = 1',
  ).all<{ id: number }>()
  if (picked.length === 0) return
  const pickedIds = new Set(picked.map((camera) => camera.id))
  const lastRead = row?.checked_at
    ? new Date(Date.parse(row.checked_at) - OVERLAP_MS).toISOString()
    : onSince
  const since = lastRead > onSince ? lastRead : onSince
  const clips = await withBlink(env, blink, now, (tokens) =>
    blink.clips(tokens, since),
  )
  if (clips === null) return
  const { results: seen } = await env.DB.prepare(
    'SELECT id FROM fence_clip WHERE recorded_at >= ?',
  )
    .bind(since)
    .all<{ id: number }>()
  const seenIds = new Set(seen.map((clip) => clip.id))
  const found = clips
    .filter(
      (clip) =>
        !clip.deleted &&
        isMotionClip(clip.source) &&
        clip.cameraId !== null &&
        pickedIds.has(clip.cameraId) &&
        clip.createdAt >= onSince &&
        !seenIds.has(clip.id),
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const newest = found.at(-1)
  await env.DB.batch([
    ...found.map((clip) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO fence_clip
           (id, camera_id, camera_name, address, recorded_at, found_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).bind(
        clip.id,
        clip.cameraId,
        clip.camera,
        clip.address,
        clip.createdAt,
        now.toISOString(),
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
          return adminAlert(
            env,
            now,
            AlertTopic.FENCE,
            AlertTag.fence(),
            alert.title,
            alert.body,
            { url: alert.url },
          )
        })()
      : []),
    env.DB.prepare('UPDATE fence_setting SET checked_at = ? WHERE id = 1').bind(
      now.toISOString(),
    ),
  ])
}

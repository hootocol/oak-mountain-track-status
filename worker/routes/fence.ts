import { PushProblem, fenceTestAlert } from '../../shared/alerts'
import { adminRoute } from '../../shared/apiPaths'
import { ADMIN_CAMERAS_PATH } from '../../shared/cameras'
import {
  ADMIN_FENCE_PATH,
  FENCE_CLIPS_PATH,
  FENCE_PAUSE_PATH,
  FENCE_TEST_DAYS,
  FENCE_TEST_PATH,
  FenceProblem,
  PAUSE_HOURS,
  changedFenceSettings,
  fenceSettingsProblem,
  type AdminFence,
  type FenceClip,
  type FenceTestSent,
} from '../../shared/fence'
import { ContentType, Header, Method, NO_STORE } from '../../shared/http'
import type { Push } from '../alerts'
import type { Env } from '../api'
import type { Blink, BlinkClip, BlinkPhoto } from '../blink'
import type { PushTarget } from '../webPush'
import { blinkSignedIn, withCurrentBlink } from '../cameras'
import {
  DAY_MS,
  cameraOf,
  clipCutoff,
  readFence,
  saveFenceSettings,
  type KnownCamera,
} from '../fence'
import { noteError } from '../siteErrors'
import { ApiProblem, Problem, allow, body, reply } from './http'

const FENCE_ROUTE = adminRoute(ADMIN_FENCE_PATH)
const PAUSE_ROUTE = adminRoute(FENCE_PAUSE_PATH)
const TEST_ROUTE = adminRoute(FENCE_TEST_PATH)
const CAMERA_FENCE = new RegExp(
  `^${adminRoute(ADMIN_CAMERAS_PATH)}/([0-9]{1,15})/fence$`,
)
const CLIP_VIDEO = new RegExp(`^${FENCE_CLIPS_PATH}/([0-9]{1,19})/video$`)
const HOUR_MS = 3_600_000
/** Riders' list, always the latest: a phone mustn't miss the clip it was alerted to. */
const LIST_CACHE = NO_STORE
/** A clip never changes; kept at the edge so Blink is read about once. */
const VIDEO_CACHE = 'public, max-age=3600'

/** The admin's view of fence alerts now. */
async function adminFence(env: Env, now: Date): Promise<AdminFence> {
  const [{ settings, state, alertsHeldUntil }, picked, signedIn] =
    await Promise.all([
      readFence(env, now),
      env.DB.prepare(
        'SELECT COUNT(*) AS count FROM camera WHERE is_fence_alert = 1',
      ).first<{ count: number }>(),
      // As the watch reads it, so the line never says ON when it can't read.
      blinkSignedIn(env),
    ])
  return {
    settings,
    state,
    pickedCameras: picked?.count ?? 0,
    signedIn,
    alertsHeldUntil,
  }
}

/**
 * A test fence alert (D49; user, 2026-12-18: "I just want to experience
 * that"): the newest clip in Blink from a camera that alerts, whatever its
 * age or kind, goes to the phone that asked, and no other. Its clip plays
 * from the alert; it's never listed for riders, and the 12-hour hold and
 * the clips real alerts skip are left as they were.
 */
async function sendTest(
  env: Env,
  now: Date,
  endpoint: unknown,
  { blink, push }: { blink: Blink; push: Push | null },
): Promise<FenceTestSent> {
  if (push === null) throw new Problem(503, PushProblem.NOT_SET_UP)
  const target =
    typeof endpoint === 'string'
      ? await env.DB.prepare(
          'SELECT endpoint, p256dh, auth FROM push_subscription WHERE endpoint = ?',
        )
          .bind(endpoint)
          .first<PushTarget>()
      : null
  if (target === null) throw new Problem(400, FenceProblem.TEST_PHONE)
  // Every camera, so a clip is matched to the right one before its pick is
  // checked.
  const { results: cameras } = await env.DB.prepare(
    'SELECT id, name, is_fence_alert FROM camera',
  ).all<KnownCamera & { is_fence_alert: number }>()
  if (!cameras.some((camera) => camera.is_fence_alert === 1))
    throw new Problem(400, FenceProblem.TEST_CAMERAS)
  const since = new Date(now.getTime() - FENCE_TEST_DAYS * DAY_MS)
  let clips
  try {
    // The sign-in as it is: the every-minute job alone renews or ends it.
    clips = await withCurrentBlink(env, now, (tokens) =>
      blink.clips(tokens, since.toISOString()),
    )
  } catch (error) {
    await noteError(env, "A test fence alert's clips weren't read:", error)
    throw new Problem(502, FenceProblem.TEST_BLINK)
  }
  // Not read: signed out, or a sign-in the every-minute job renews soon.
  if (clips === null)
    throw new Problem(
      503,
      (await blinkSignedIn(env))
        ? FenceProblem.TEST_BLINK
        : FenceProblem.TEST_SIGNED_OUT,
    )
  const kept = clips.filter((clip) => !clip.deleted)
  if (kept.length === 0) {
    // What Blink sent, by its fields' kinds alone, kept for working out why
    // (user, 2026-12-18: clips the cameras recorded weren't found).
    const listing = await withCurrentBlink(env, now, (tokens) =>
      blink.clipListing(tokens, since.toISOString()),
    ).catch((error: unknown) => error)
    await noteError(
      env,
      "A test fence alert found no clips. Blink's list:",
      listing ?? 'Signed out before it could be read again.',
    )
    throw new Problem(404, FenceProblem.TEST_NO_CLIPS)
  }
  // Named as the site names it: Blink may leave a clip's camera name out.
  const newest = kept
    .flatMap((clip) => {
      const camera = cameraOf(clip, cameras)
      return camera?.is_fence_alert === 1
        ? [{ ...clip, camera: camera.name }]
        : []
    })
    .reduce<(BlinkClip & { camera: string }) | null>(
      (best, clip) =>
        best === null || clip.createdAt > best.createdAt ? clip : best,
      null,
    )
  if (newest === null) throw new Problem(404, FenceProblem.TEST_CLIP)
  // Kept before it goes, so the clip plays as soon as the alert is tapped.
  await env.DB.prepare(
    `UPDATE fence_setting
     SET test_clip_id = ?, test_clip_address = ?, test_sent_at = ? WHERE id = 1`,
  )
    .bind(newest.id, newest.address, now.toISOString())
    .run()
  const alert = fenceTestAlert({
    id: newest.id,
    camera: newest.camera,
    recordedAt: newest.createdAt,
  })
  let answer: number
  try {
    answer = await push(target, JSON.stringify(alert))
  } catch (error) {
    await noteError(env, "A test fence alert wasn't sent:", error)
    throw new Problem(502, FenceProblem.TEST_NOT_SENT)
  }
  if (answer < 200 || answer >= 300)
    throw new Problem(502, FenceProblem.TEST_NOT_SENT)
  return { camera: newest.camera, recordedAt: newest.createdAt }
}

/**
 * The admin's fence alerts (D47): whether on now, the settings, a pause,
 * each camera's choice, and a test alert (D49). Null for any other address.
 */
export async function fenceAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
  helpers: { blink: Blink; push: Push | null },
): Promise<Response | null> {
  if (route === TEST_ROUTE) {
    allow(request, Method.POST)
    const { endpoint } = await body(request)
    return reply(await sendTest(env, now, endpoint, helpers))
  }
  if (route === FENCE_ROUTE) {
    allow(request, Method.GET, Method.PUT)
    if (request.method === Method.PUT) {
      const { settings } = await readFence(env, now)
      const changed = changedFenceSettings(settings, await body(request))
      const problem = changed
        ? fenceSettingsProblem(changed)
        : FenceProblem.SETTINGS
      if (problem !== null || changed === null)
        throw new Problem(400, problem ?? FenceProblem.SETTINGS)
      await saveFenceSettings(env, changed)
    }
    return reply(await adminFence(env, now))
  }
  if (route === PAUSE_ROUTE) {
    allow(request, Method.POST)
    const { hours } = await body(request)
    if (!PAUSE_HOURS.some((offered) => offered === hours))
      throw new Problem(400, FenceProblem.PAUSE)
    const { settings } = await readFence(env, now)
    await saveFenceSettings(env, {
      ...settings,
      pausedUntil: new Date(
        now.getTime() + (hours as number) * HOUR_MS,
      ).toISOString(),
    })
    return reply(await adminFence(env, now))
  }
  const camera = CAMERA_FENCE.exec(route)
  if (!camera) return null
  allow(request, Method.PUT)
  const { isFenceAlert } = await body(request)
  if (typeof isFenceAlert !== 'boolean')
    throw new Problem(400, FenceProblem.CAMERA)
  const { meta } = await env.DB.prepare(
    // From when it's picked: its clips from before never alert.
    // Picked again (a second tab, say), it keeps when it was first picked.
    `UPDATE camera SET is_fence_alert = ?1,
       fence_since = CASE
         WHEN ?1 = 0 THEN NULL
         WHEN is_fence_alert = 1 THEN fence_since
         ELSE ?2 END
     WHERE id = ?3`,
  )
    .bind(isFenceAlert ? 1 : 0, now.toISOString(), Number(camera[1]))
    .run()
  if (meta.changes === 0) throw new Problem(404, ApiProblem.NOT_FOUND)
  return reply(await adminFence(env, now))
}

/** The clips that alerted, the last FENCE_CLIP_DAYS, newest first. */
async function fenceClips(env: Env, now: Date): Promise<FenceClip[]> {
  const { results } = await env.DB.prepare(
    // As digits: Blink's numbers are too long for a JavaScript number.
    `SELECT CAST(id AS TEXT) AS id, camera_name AS camera, recorded_at AS recordedAt
     FROM fence_clip WHERE recorded_at >= ? ORDER BY recorded_at DESC`,
  )
    .bind(clipCutoff(now))
    .all<FenceClip>()
  return results
}

/** A byte range a player asked for, within `size`; null for the whole. */
function rangeOf(
  header: string | null,
  size: number,
): { start: number; end: number } | 'unsatisfiable' | null {
  const asked = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!asked || (asked[1] === '' && asked[2] === '')) return null
  let start: number
  let end: number
  // Backwards, it's ignored, as the standard says: the whole clip.
  if (asked[1] !== '' && asked[2] !== '' && Number(asked[1]) > Number(asked[2]))
    return null
  if (asked[1] === '') {
    // The last so many bytes.
    start = Math.max(size - Number(asked[2]), 0)
    end = size - 1
  } else {
    start = Number(asked[1])
    end = asked[2] === '' ? size - 1 : Math.min(Number(asked[2]), size - 1)
  }
  if (start >= size) return 'unsatisfiable'
  return { start, end }
}

/** A clip as a phone's player reads it: whole, or the part it asks for. */
function videoReply(video: BlinkPhoto, range: string | null): Response {
  const size = video.bytes.length
  const headers = {
    [Header.CONTENT_TYPE]: video.contentType,
    [Header.CACHE_CONTROL]: VIDEO_CACHE,
    [Header.ACCEPT_RANGES]: 'bytes',
    [Header.CONTENT_TYPE_OPTIONS]: 'nosniff',
  }
  const part = rangeOf(range, size)
  if (part === 'unsatisfiable')
    return new Response(null, {
      status: 416,
      headers: { [Header.CONTENT_RANGE]: `bytes */${size}` },
    })
  if (part === null) return new Response(video.bytes, { headers })
  return new Response(video.bytes.slice(part.start, part.end + 1), {
    status: 206,
    headers: {
      ...headers,
      [Header.CONTENT_RANGE]: `bytes ${part.start}-${part.end}/${size}`,
    },
  })
}

/** Cloudflare's cache in this data center; none outside Workers (tests). */
const edgeCache = (): Cache | null =>
  typeof caches === 'undefined'
    ? null
    : ((caches as unknown as { default?: Cache }).default ?? null)

/**
 * Riders' fence clips (D47): the list, and each kept clip's video, read
 * from Blink with the site's sign-in (kept at the edge after). The last
 * test alert's clip (D49) plays too, but is never listed. Null for any
 * other address.
 */
export async function fenceRoute(
  request: Request,
  env: Env,
  pathname: string,
  now: Date,
  blink: Blink,
): Promise<Response | null> {
  if (pathname === FENCE_CLIPS_PATH) {
    allow(request, Method.GET)
    return Response.json(
      { clips: await fenceClips(env, now) },
      { headers: { [Header.CACHE_CONTROL]: LIST_CACHE } },
    )
  }
  const asked = CLIP_VIDEO.exec(pathname)
  if (!asked) return null
  allow(request, Method.GET)
  const range = request.headers.get(Header.RANGE)
  // Cached whole, by its address alone, and cut to each range asked.
  const cache = edgeCache()
  const whole = new Request(new URL(pathname, request.url))
  const cached = await cache?.match(whole)
  if (cached)
    return videoReply(
      {
        bytes: new Uint8Array(await cached.arrayBuffer()),
        contentType: cached.headers.get(Header.CONTENT_TYPE) ?? ContentType.MP4,
      },
      range,
    )
  // A kept clip, or the last test's (D49), each within its 7 days.
  const kept = await env.DB.prepare(
    `SELECT address FROM fence_clip WHERE id = ?1 AND recorded_at >= ?2
     UNION ALL
     SELECT test_clip_address FROM fence_setting
     WHERE id = 1 AND test_clip_id = ?1 AND test_sent_at >= ?2
     LIMIT 1`,
  )
    .bind(asked[1], clipCutoff(now))
    .first<{ address: string }>()
  if (kept === null) throw new Problem(404, ApiProblem.NOT_FOUND)
  let video: BlinkPhoto | null
  try {
    video = await withCurrentBlink(env, now, (tokens) =>
      blink.clip(tokens, kept.address),
    )
  } catch (error) {
    await noteError(env, "A fence clip wasn't read from Blink:", error)
    throw new Problem(502, FenceProblem.CLIP)
  }
  // Signed out, run out or refused: later, once the sign-in is renewed.
  if (video === null) throw new Problem(503, FenceProblem.CLIP)
  await cache?.put(whole, videoReply(video, null))
  return videoReply(video, range)
}

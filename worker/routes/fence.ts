import { adminRoute } from '../../shared/apiPaths'
import { ADMIN_CAMERAS_PATH } from '../../shared/cameras'
import {
  ADMIN_FENCE_PATH,
  FENCE_CLIPS_PATH,
  FENCE_PAUSE_PATH,
  FenceProblem,
  PAUSE_HOURS,
  fenceSettingsProblem,
  type AdminFence,
  type FenceClip,
  type FenceSettings,
} from '../../shared/fence'
import { Header, Method } from '../../shared/http'
import type { Env } from '../api'
import type { Blink, BlinkPhoto } from '../blink'
import { withBlink } from '../cameras'
import { FENCE_CLIP_DAYS, readFence, saveFenceSettings } from '../fence'
import { noteError } from '../siteErrors'
import { ApiProblem, Problem, allow, body, reply } from './http'

const FENCE_ROUTE = adminRoute(ADMIN_FENCE_PATH)
const PAUSE_ROUTE = adminRoute(FENCE_PAUSE_PATH)
const CAMERA_FENCE = new RegExp(
  `^${adminRoute(ADMIN_CAMERAS_PATH)}/([0-9]{1,15})/fence$`,
)
const CLIP_VIDEO = new RegExp(`^${FENCE_CLIPS_PATH}/([0-9]{1,15})/video$`)
const HOUR_MS = 3_600_000
const DAY_MS = 24 * HOUR_MS
/** Riders' list changes as clips come: a minute is fresh enough. */
const LIST_CACHE = 'public, max-age=60'
/** A clip never changes; kept at the edge so Blink is read about once. */
const VIDEO_CACHE = 'public, max-age=3600'

/** The admin's view of fence alerts now. */
async function adminFence(env: Env, now: Date): Promise<AdminFence> {
  const [{ settings, state }, picked, account] = await Promise.all([
    readFence(env, now),
    env.DB.prepare(
      'SELECT COUNT(*) AS count FROM camera WHERE is_fence_alert = 1',
    ).first<{ count: number }>(),
    env.DB.prepare(
      'SELECT access_token, is_refused FROM blink_account WHERE id = 1',
    ).first<{ access_token: string | null; is_refused: number }>(),
  ])
  return {
    settings,
    state,
    pickedCameras: picked?.count ?? 0,
    signedIn: Boolean(account?.access_token) && account?.is_refused === 0,
  }
}

/**
 * The admin's fence alerts (D47): whether on now, the settings, a pause,
 * and each camera's choice. Null for any other address.
 */
export async function fenceAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (route === FENCE_ROUTE) {
    allow(request, Method.GET, Method.PUT)
    if (request.method === Method.PUT) {
      const sent = await body(request)
      const problem = fenceSettingsProblem(sent)
      if (problem) throw new Problem(400, problem)
      await saveFenceSettings(env, sent as unknown as FenceSettings)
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
    'UPDATE camera SET is_fence_alert = ? WHERE id = ?',
  )
    .bind(isFenceAlert ? 1 : 0, Number(camera[1]))
    .run()
  if (meta.changes === 0) throw new Problem(404, ApiProblem.NOT_FOUND)
  return reply(await adminFence(env, now))
}

/** The clips that alerted, the last FENCE_CLIP_DAYS, newest first. */
async function fenceClips(env: Env, now: Date): Promise<FenceClip[]> {
  const { results } = await env.DB.prepare(
    `SELECT id, camera_name AS camera, recorded_at AS recordedAt
     FROM fence_clip WHERE recorded_at >= ? ORDER BY recorded_at DESC`,
  )
    .bind(new Date(now.getTime() - FENCE_CLIP_DAYS * DAY_MS).toISOString())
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
  if (asked[1] === '') {
    // The last so many bytes.
    start = Math.max(size - Number(asked[2]), 0)
    end = size - 1
  } else {
    start = Number(asked[1])
    end = asked[2] === '' ? size - 1 : Math.min(Number(asked[2]), size - 1)
  }
  if (start >= size || start > end) return 'unsatisfiable'
  return { start, end }
}

/** A clip as a phone's player reads it: whole, or the part it asks for. */
function videoReply(video: BlinkPhoto, range: string | null): Response {
  const size = video.bytes.length
  const headers = {
    [Header.CONTENT_TYPE]: video.contentType,
    [Header.CACHE_CONTROL]: VIDEO_CACHE,
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  }
  const part = rangeOf(range, size)
  if (part === 'unsatisfiable')
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${size}` },
    })
  if (part === null) return new Response(video.bytes, { headers })
  return new Response(video.bytes.slice(part.start, part.end + 1), {
    status: 206,
    headers: {
      ...headers,
      'Content-Range': `bytes ${part.start}-${part.end}/${size}`,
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
 * from Blink with the site's sign-in (kept at the edge after). Null for
 * any other address.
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
  const range = request.headers.get('Range')
  // Cached whole, by its address alone, and cut to each range asked.
  const cache = edgeCache()
  const whole = new Request(new URL(pathname, request.url))
  const cached = await cache?.match(whole)
  if (cached)
    return videoReply(
      {
        bytes: new Uint8Array(await cached.arrayBuffer()),
        contentType: cached.headers.get(Header.CONTENT_TYPE) ?? 'video/mp4',
      },
      range,
    )
  const kept = await env.DB.prepare(
    'SELECT address FROM fence_clip WHERE id = ? AND recorded_at >= ?',
  )
    .bind(
      Number(asked[1]),
      new Date(now.getTime() - FENCE_CLIP_DAYS * DAY_MS).toISOString(),
    )
    .first<{ address: string }>()
  if (kept === null) throw new Problem(404, ApiProblem.NOT_FOUND)
  let video: BlinkPhoto | null
  try {
    video = await withBlink(env, blink, now, (tokens) =>
      blink.clip(tokens, kept.address),
    )
  } catch (error) {
    await noteError(env, "A fence clip wasn't read from Blink:", error)
    throw new Problem(502, FenceProblem.CLIP)
  }
  if (video === null) throw new Problem(404, ApiProblem.NOT_FOUND)
  await cache?.put(whole, videoReply(video, null))
  return videoReply(video, range)
}

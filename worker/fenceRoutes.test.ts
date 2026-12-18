import { beforeEach, describe, expect, it } from 'vitest'
import { AdminPath } from '../shared/apiPaths'
import { ADMIN_CAMERAS_PATH, adminCameraFencePath } from '../shared/cameras'
import {
  ADMIN_FENCE_PATH,
  DEFAULT_FENCE_SETTINGS,
  FENCE_CLIPS_PATH,
  FENCE_PAUSE_PATH,
  FenceProblem,
  FenceReason,
  fenceClipVideoPath,
} from '../shared/fence'
import { TrackStatus } from '../shared/track'
import { handle, type Env } from './api'
import { SignInRefused, type Blink } from './blink'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// 3:10 PM track time.
const NOW = new Date('2026-12-18T21:10:00Z')
const HOUR = 3_600_000
const VIDEO = new Uint8Array(Array.from({ length: 100 }, (_, i) => i))

let env: Env
let now: Date
let fetched: string[]
let refuse: boolean

const unused = async (): Promise<never> => {
  throw new Error('not used')
}
const blink = (): Blink => ({
  signIn: unused,
  finishSignIn: unused,
  browserSignIn: unused,
  finishBrowserSignIn: unused,
  refresh: unused,
  cameras: unused,
  photo: unused,
  notifications: unused,
  askForPhoto: unused,
  setNotifications: unused,
  clips: unused,
  async clip(_tokens, address) {
    fetched.push(address)
    if (refuse) throw new SignInRefused('no')
    return { bytes: VIDEO, contentType: 'video/mp4' }
  },
})

const call = (path: string, init: RequestInit = {}) =>
  handle(new Request(SITE + path, init), env, {
    now: () => now,
    weather: async () => null,
    blink: blink(),
  })
const send = (path: string, body: unknown, method = 'PUT') =>
  call(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
// oxlint-disable-next-line typescript/no-explicit-any
const json = async (response: Response): Promise<any> => response.json()
const fence = async () => json(await call(ADMIN_FENCE_PATH))

beforeEach(async () => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  now = NOW
  fetched = []
  refuse = false
  await env.DB.prepare(
    `INSERT INTO blink_account (id, hardware_id, access_token, refresh_token,
       expires_at, account_id, region)
     VALUES (1, 'hw', 'access-1', 'refresh-1', ?, 99, 'u011')`,
  )
    .bind(new Date(NOW.getTime() + 4 * HOUR).toISOString())
    .run()
  await env.DB.prepare(
    `INSERT INTO camera (id, network_id, name, seen_at) VALUES (11, 5, 'Gate', ?)`,
  )
    .bind(NOW.toISOString())
    .run()
})

describe("The admin's fence alerts (D47)", () => {
  it('says whether they are on now and why, with the settings', async () => {
    expect(await fence()).toEqual({
      settings: DEFAULT_FENCE_SETTINGS,
      state: {
        isOn: false,
        reason: FenceReason.OPEN,
        status: null,
        pausedUntil: null,
        nightlyEnd: null,
      },
      pickedCameras: 0,
      signedIn: true,
      alertsHeldUntil: null,
    })
  })

  it('says until when alerts are held after one went (12 hours)', async () => {
    await env.DB.prepare('UPDATE fence_setting SET alerted_at = ?')
      .bind(new Date(NOW.getTime() - HOUR).toISOString())
      .run()
    expect((await fence()).alertsHeldUntil).toBe(
      new Date(NOW.getTime() + 11 * HOUR).toISOString(),
    )
    await env.DB.prepare('UPDATE fence_setting SET alerted_at = ?')
      .bind(new Date(NOW.getTime() - 13 * HOUR).toISOString())
      .run()
    expect((await fence()).alertsHeldUntil).toBeNull()
  })

  it('turns on with a closure, and off with the box unticked when closing', async () => {
    await send(AdminPath.STATUS, { status: TrackStatus.CLOSED_WET }, 'POST')
    expect((await fence()).state.isOn).toBe(true)
    await send(
      AdminPath.STATUS,
      { status: TrackStatus.CLOSED_TRACK_WORK, fenceAlerts: false },
      'POST',
    )
    const after = await fence()
    expect(after.state.reason).toBe(FenceReason.UNTICKED)
    expect(after.settings.isOnWhenClosed).toBe(false)
  })

  it('turns down a fence choice that is not true or false', async () => {
    const response = await send(
      AdminPath.STATUS,
      { status: TrackStatus.CLOSED_WET, fenceAlerts: 'yes' },
      'POST',
    )
    expect(response.status).toBe(400)
  })

  it('keeps the settings sent, and turns down ones that are wrong', async () => {
    const nightly = {
      ...DEFAULT_FENCE_SETTINGS,
      isNightly: true,
      nightlyStart: '21:30',
    }
    expect((await send(ADMIN_FENCE_PATH, nightly)).status).toBe(200)
    expect((await fence()).settings).toEqual(nightly)
    const wrong = await send(ADMIN_FENCE_PATH, {
      ...nightly,
      nightlyEnd: '21:30',
    })
    expect(wrong.status).toBe(400)
    expect((await json(wrong)).error).toBe(FenceProblem.TIMES)
  })

  it('changes only what is sent, so a page a minute behind keeps a pause', async () => {
    await send(FENCE_PAUSE_PATH, { hours: 2 }, 'POST')
    const changed = await json(
      await send(ADMIN_FENCE_PATH, { isNightly: true }),
    )
    expect(changed.settings).toEqual({
      ...DEFAULT_FENCE_SETTINGS,
      isNightly: true,
      pausedUntil: new Date(NOW.getTime() + 2 * HOUR).toISOString(),
    })
    expect((await send(ADMIN_FENCE_PATH, { isNightly: 'yes' })).status).toBe(
      400,
    )
    expect((await send(ADMIN_FENCE_PATH, [true])).status).toBe(400)
    // Nothing, a name it doesn't know, or a pause of its own choosing.
    expect((await send(ADMIN_FENCE_PATH, {})).status).toBe(400)
    expect(
      (await send(ADMIN_FENCE_PATH, { nightlyStrat: '21:00' })).status,
    ).toBe(400)
    expect(
      (await send(ADMIN_FENCE_PATH, { pausedUntil: '2027-01-01T00:00:00Z' }))
        .status,
    ).toBe(400)
    expect((await send(ADMIN_FENCE_PATH, { pausedUntil: null })).status).toBe(
      200,
    )
  })

  it('pauses for 1 to 4 hours from now, and only those', async () => {
    await send(AdminPath.STATUS, { status: TrackStatus.CLOSED_WET }, 'POST')
    const paused = await json(
      await send(FENCE_PAUSE_PATH, { hours: 2 }, 'POST'),
    )
    expect(paused.state).toMatchObject({
      isOn: false,
      reason: FenceReason.PAUSED,
      pausedUntil: new Date(NOW.getTime() + 2 * HOUR).toISOString(),
    })
    for (const hours of [0, 5, 1.5, '2'])
      expect((await send(FENCE_PAUSE_PATH, { hours }, 'POST')).status).toBe(400)
  })

  it("picks each camera's fence choice, kept apart from where its photos show", async () => {
    expect(
      (await send(adminCameraFencePath(11), { isFenceAlert: true })).status,
    ).toBe(200)
    // From when it's picked: clips from before never alert. Picked again
    // (a second tab, say), it keeps when it was first picked.
    const since = async () =>
      (
        await env.DB.prepare(
          'SELECT fence_since FROM camera WHERE id = 11',
        ).first<{ fence_since: string | null }>()
      )?.fence_since
    expect(await since()).toBe(NOW.toISOString())
    now = new Date(NOW.getTime() + HOUR)
    await send(adminCameraFencePath(11), { isFenceAlert: true })
    expect(await since()).toBe(NOW.toISOString())
    now = NOW
    expect((await fence()).pickedCameras).toBe(1)
    const cameras = (await json(await call(ADMIN_CAMERAS_PATH))).cameras
    expect(cameras[0]).toMatchObject({ isFenceAlert: true, shown: 'off' })
    expect(
      (await send(adminCameraFencePath(11), { isFenceAlert: 'on' })).status,
    ).toBe(400)
    expect(
      (await send(adminCameraFencePath(99), { isFenceAlert: true })).status,
    ).toBe(404)
  })

  it('is for signed-in admins only', async () => {
    delete env.DEV_ADMIN_EMAIL
    expect((await call(ADMIN_FENCE_PATH)).status).toBe(403)
    expect((await send(FENCE_PAUSE_PATH, { hours: 1 }, 'POST')).status).toBe(
      403,
    )
  })
})

describe("Riders' fence clips (D47)", () => {
  const keep = (id: number, recordedAt: Date) =>
    env.DB.prepare(
      `INSERT INTO fence_clip (id, camera_id, camera_name, address, recorded_at, found_at)
       VALUES (?, 11, 'Gate', ?, ?, ?)`,
    )
      .bind(
        id,
        `/api/v2/accounts/99/media/clip/${id}.mp4`,
        recordedAt.toISOString(),
        recordedAt.toISOString(),
      )
      .run()

  it("lists the last 7 days' clips, newest first, without Blink's addresses", async () => {
    await keep(1, new Date(NOW.getTime() - 8 * 24 * HOUR))
    await keep(2, new Date(NOW.getTime() - 2 * HOUR))
    await keep(3, new Date(NOW.getTime() - HOUR))
    const response = await call(FENCE_CLIPS_PATH)
    // Always the latest: a phone mustn't think the clip it just tapped
    // isn't there yet.
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const listed = await json(response)
    expect(listed).toEqual({
      clips: [
        {
          id: 3,
          camera: 'Gate',
          recordedAt: new Date(NOW.getTime() - HOUR).toISOString(),
        },
        {
          id: 2,
          camera: 'Gate',
          recordedAt: new Date(NOW.getTime() - 2 * HOUR).toISOString(),
        },
      ],
    })
  })

  it("plays a kept clip from Blink, in parts as a phone's player asks", async () => {
    await keep(4, new Date(NOW.getTime() - HOUR))
    const whole = await call(fenceClipVideoPath(4))
    expect(whole.status).toBe(200)
    expect(whole.headers.get('Content-Type')).toBe('video/mp4')
    expect(whole.headers.get('Accept-Ranges')).toBe('bytes')
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(VIDEO)
    expect(fetched).toEqual(['/api/v2/accounts/99/media/clip/4.mp4'])
    const part = await call(fenceClipVideoPath(4), {
      headers: { Range: 'bytes=10-19' },
    })
    expect(part.status).toBe(206)
    expect(part.headers.get('Content-Range')).toBe('bytes 10-19/100')
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([
      10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    ])
    const rest = await call(fenceClipVideoPath(4), {
      headers: { Range: 'bytes=95-' },
    })
    expect(rest.headers.get('Content-Range')).toBe('bytes 95-99/100')
    // Backwards, it's ignored, as the standard says: the whole clip.
    const backwards = await call(fenceClipVideoPath(4), {
      headers: { Range: 'bytes=5-3' },
    })
    expect(backwards.status).toBe(200)
    const beyond = await call(fenceClipVideoPath(4), {
      headers: { Range: 'bytes=200-300' },
    })
    expect(beyond.status).toBe(416)
  })

  it('plays with the sign-in as it is, never renewing or ending it for a rider', async () => {
    await keep(4, new Date(NOW.getTime() - HOUR))
    // Due for renewal in a few minutes: the every-minute job renews it.
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(new Date(NOW.getTime() + 2 * 60_000).toISOString())
      .run()
    expect((await call(fenceClipVideoPath(4))).status).toBe(200)
    // Blink refusing it: no clip now, and the sign-in isn't ended by it.
    refuse = true
    const refused = await call(fenceClipVideoPath(4))
    expect(refused.status).toBe(503)
    expect((await json(refused)).error).toBe(FenceProblem.CLIP)
    const account = await env.DB.prepare(
      'SELECT is_refused FROM blink_account',
    ).first<{ is_refused: number }>()
    expect(account?.is_refused).toBe(0)
    // Run out: no clip, and Blink isn't asked.
    refuse = false
    fetched = []
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(new Date(NOW.getTime() - 60_000).toISOString())
      .run()
    expect((await call(fenceClipVideoPath(4))).status).toBe(503)
    expect(fetched).toEqual([])
  })

  it('plays only a kept clip still within its 7 days', async () => {
    await keep(5, new Date(NOW.getTime() - 8 * 24 * HOUR))
    expect((await call(fenceClipVideoPath(5))).status).toBe(404)
    expect((await call(fenceClipVideoPath(6))).status).toBe(404)
    expect(fetched).toEqual([])
  })
})

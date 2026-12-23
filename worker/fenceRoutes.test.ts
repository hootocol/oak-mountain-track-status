import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AdminPath } from '../shared/apiPaths'
import { ADMIN_CAMERAS_PATH, adminCameraFencePath } from '../shared/cameras'
import {
  ADMIN_FENCE_PATH,
  DEFAULT_FENCE_SETTINGS,
  FENCE_CLIPS_PATH,
  FENCE_PAUSE_PATH,
  FENCE_TEST_DAYS,
  FENCE_TEST_PATH,
  FenceProblem,
  FenceReason,
  fenceClipVideoPath,
} from '../shared/fence'
import {
  AdminAlertTopic,
  AlertTag,
  AlertTopic,
  PushProblem,
} from '../shared/alerts'
import { formatClock, trackTimeOfDay } from '../shared/trackTime'
import { TrackStatus } from '../shared/track'
import { handle, type Env } from './api'
import { SignInRefused, type Blink, type BlinkClip } from './blink'
import { runFenceWatch } from './fence'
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
/** Blink's clips, as its list gives them, and the times it was asked from. */
let listed: BlinkClip[]
let listedSince: string[]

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
  async clipListing() {
    return 'Read 0 of 0 entries. Blink sent media: list of 0.'
  },
  async clips(_tokens, since) {
    listedSince.push(since)
    if (listed === null) throw new Error('Blink answered 500.')
    return listed
  },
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
  listed = []
  listedSince = []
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

  it('pauses for 1 to 8 whole hours from now, and only those', async () => {
    await send(AdminPath.STATUS, { status: TrackStatus.CLOSED_WET }, 'POST')
    for (const hours of [1, 8]) {
      const paused = await json(await send(FENCE_PAUSE_PATH, { hours }, 'POST'))
      expect(paused.state).toMatchObject({
        isOn: false,
        reason: FenceReason.PAUSED,
        pausedUntil: new Date(NOW.getTime() + hours * HOUR).toISOString(),
      })
    }
    for (const hours of [0, 9, 1.5, '2', null])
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
  const keep = (id: number, recordedAt: Date, isPartial = false) =>
    env.DB.prepare(
      `INSERT INTO fence_clip (id, camera_id, camera_name, address, recorded_at, found_at, is_partial)
       VALUES (?, 11, 'Gate', ?, ?, ?, ?)`,
    )
      .bind(
        id,
        `/api/v2/accounts/99/media/clip/${id}.mp4`,
        recordedAt.toISOString(),
        recordedAt.toISOString(),
        isPartial ? 1 : 0,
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
          id: '3',
          camera: 'Gate',
          recordedAt: new Date(NOW.getTime() - HOUR).toISOString(),
          isTest: false,
        },
        {
          id: '2',
          camera: 'Gate',
          recordedAt: new Date(NOW.getTime() - 2 * HOUR).toISOString(),
          isTest: false,
        },
      ],
    })
  })

  it("plays a kept clip from Blink, in parts as a phone's player asks", async () => {
    await keep(4, new Date(NOW.getTime() - HOUR))
    const whole = await call(fenceClipVideoPath('4'))
    expect(whole.status).toBe(200)
    expect(whole.headers.get('Content-Type')).toBe('video/mp4')
    expect(whole.headers.get('Accept-Ranges')).toBe('bytes')
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(VIDEO)
    expect(fetched).toEqual(['/api/v2/accounts/99/media/clip/4.mp4'])
    const part = await call(fenceClipVideoPath('4'), {
      headers: { Range: 'bytes=10-19' },
    })
    expect(part.status).toBe(206)
    expect(part.headers.get('Content-Range')).toBe('bytes 10-19/100')
    expect([...new Uint8Array(await part.arrayBuffer())]).toEqual([
      10, 11, 12, 13, 14, 15, 16, 17, 18, 19,
    ])
    const rest = await call(fenceClipVideoPath('4'), {
      headers: { Range: 'bytes=95-' },
    })
    expect(rest.headers.get('Content-Range')).toBe('bytes 95-99/100')
    // Backwards, it's ignored, as the standard says: the whole clip.
    const backwards = await call(fenceClipVideoPath('4'), {
      headers: { Range: 'bytes=5-3' },
    })
    expect(backwards.status).toBe(200)
    const beyond = await call(fenceClipVideoPath('4'), {
      headers: { Range: 'bytes=200-300' },
    })
    expect(beyond.status).toBe(416)
  })

  // A clip alerted before Blink had it whole (user, 2026-12-19) may be
  // cut short: it's read from Blink each time, never kept short.
  it("keeps a clip's video at the edge only when Blink had it whole", async () => {
    const saved = new Map<string, Response>()
    const edge = {
      match: async (request: Request) => saved.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => {
        saved.set(request.url, response)
      },
    }
    ;(globalThis as { caches?: unknown }).caches = { default: edge }
    try {
      await keep(4, new Date(NOW.getTime() - HOUR))
      await keep(5, new Date(NOW.getTime() - HOUR), true)
      expect((await call(fenceClipVideoPath('4'))).status).toBe(200)
      expect((await call(fenceClipVideoPath('5'))).status).toBe(200)
      expect([...saved.keys()].map((url) => new URL(url).pathname)).toEqual([
        fenceClipVideoPath('4'),
      ])
    } finally {
      delete (globalThis as { caches?: unknown }).caches
    }
  })

  it('plays with the sign-in as it is, never renewing or ending it for a rider', async () => {
    await keep(4, new Date(NOW.getTime() - HOUR))
    // Due for renewal in a few minutes: the every-minute job renews it.
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(new Date(NOW.getTime() + 2 * 60_000).toISOString())
      .run()
    expect((await call(fenceClipVideoPath('4'))).status).toBe(200)
    // Blink refusing it: no clip now, and the sign-in isn't ended by it.
    refuse = true
    const refused = await call(fenceClipVideoPath('4'))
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
    expect((await call(fenceClipVideoPath('4'))).status).toBe(503)
    expect(fetched).toEqual([])
  })

  it("lists and plays a clip by Blink's number exactly, too long for a JavaScript number", async () => {
    const BIG = '1739213827381239812'
    await env.DB.prepare(
      `INSERT INTO fence_clip (id, camera_id, camera_name, address, recorded_at, found_at)
       VALUES (?, 11, 'Gate', '/clip/big.mp4', ?, ?)`,
    )
      .bind(BIG, NOW.toISOString(), NOW.toISOString())
      .run()
    const listed = await json(await call(FENCE_CLIPS_PATH))
    expect(listed.clips.map((kept: { id: string }) => kept.id)).toEqual([BIG])
    expect((await call(fenceClipVideoPath(BIG))).status).toBe(200)
    expect(fetched).toEqual(['/clip/big.mp4'])
    // One off in its last digit is another clip.
    expect((await call(fenceClipVideoPath('1739213827381239813'))).status).toBe(
      404,
    )
  })

  it('plays only a kept clip still within its 7 days', async () => {
    await keep(5, new Date(NOW.getTime() - 8 * 24 * HOUR))
    expect((await call(fenceClipVideoPath('5'))).status).toBe(404)
    expect((await call(fenceClipVideoPath('6'))).status).toBe(404)
    expect(fetched).toEqual([])
  })
})

describe('A test fence alert (D49; user, 2026-12-18)', () => {
  const PHONE = 'https://web.push.apple.com/phone-1'
  const RIDER = 'https://web.push.apple.com/rider-1'
  const DAY = 24 * HOUR
  const clip = (
    id: number,
    cameraId: number,
    ago: number,
    more: Partial<BlinkClip> = {},
  ): BlinkClip => ({
    id: String(id),
    cameraId,
    camera: cameraId === 11 ? 'Gate' : 'Tower 2',
    createdAt: new Date(NOW.getTime() - ago).toISOString(),
    // A Live View saved in the Blink app, unless a test says motion.
    source: 'liveview',
    address: `/api/v2/accounts/99/media/clip/${id}.mp4`,
    deleted: false,
    partial: false,
    ...more,
  })
  const subscribe = async (endpoint: string, topic: string) => {
    await env.DB.prepare(
      `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
       VALUES (?, 'key', 'auth', ?)`,
    )
      .bind(endpoint, NOW.toISOString())
      .run()
    await subscribeTopic(endpoint, topic)
  }
  const subscribeTopic = (endpoint: string, topic: string) =>
    env.DB.prepare('INSERT INTO push_topic (topic, endpoint) VALUES (?, ?)')
      .bind(topic, endpoint)
      .run()
  const test = () => send(FENCE_TEST_PATH, {}, 'POST')
  const MOTION = { source: 'pir' }
  /** A motion clip the site kept while fence alerts were on. */
  const keptWhileOn = (listedClip: BlinkClip) =>
    env.DB.prepare(
      `INSERT INTO fence_clip (id, camera_id, camera_name, address, recorded_at, found_at)
       VALUES (?, ?, 'Gate', ?, ?, ?)`,
    )
      .bind(
        listedClip.id,
        listedClip.cameraId,
        listedClip.address,
        listedClip.createdAt,
        NOW.toISOString(),
      )
      .run()
  /** The test alerts queued, as the every-minute job sends them. */
  const testAlerts = async () =>
    (
      await env.DB.prepare(
        'SELECT topic, message FROM push_alert WHERE tag = ?',
      )
        .bind(AlertTag.fenceTest())
        .all<{ topic: string; message: string }>()
    ).results.map((row) => ({ topic: row.topic, ...JSON.parse(row.message) }))
  const queued = async () =>
    (
      await env.DB.prepare('SELECT topic, tag FROM push_alert').all<{
        topic: string
        tag: string
      }>()
    ).results
  /** The site's own alert key, so queued alerts (riders') would be kept. */
  let alertKey: string

  beforeAll(async () => {
    const pair = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign'],
    )) as CryptoKeyPair
    alertKey = JSON.stringify(
      await crypto.subtle.exportKey('jwk', pair.privateKey),
    )
  })

  beforeEach(async () => {
    env.VAPID_KEY = alertKey
    await env.DB.prepare(
      `INSERT INTO camera (id, network_id, name, seen_at) VALUES (12, 5, 'Tower 2', ?)`,
    )
      .bind(NOW.toISOString())
      .run()
    // Gate alerts; Tower 2 doesn't.
    await send(adminCameraFencePath(11), { isFenceAlert: true })
    await subscribe(PHONE, AdminAlertTopic.WEATHER)
    await subscribe(RIDER, AlertTopic.FENCE)
  })

  // An actual test, as a real one goes (user, 2026-12-19): to every phone
  // with fence alerts ticked, opening the riders' site. Never a motion clip
  // of the open track (user, 2026-12-22): only one kept while fence alerts
  // were on, or a Live View someone saved on purpose.
  it("sends a ticked camera's newest clip to every phone with fence alerts, as a real one goes", async () => {
    listed = [
      clip(1, 11, 3 * DAY),
      clip(2, 11, 2 * DAY),
      // Newer, but from a camera that doesn't alert, or deleted.
      clip(3, 12, DAY),
      clip(4, 11, HOUR, { deleted: true }),
      // Newer, but motion the site never kept: riders on the open track.
      clip(8, 11, 30 * 60_000, MOTION),
    ]
    const response = await test()
    expect(response.status).toBe(200)
    const recordedAt = new Date(NOW.getTime() - 2 * DAY).toISOString()
    expect(await json(response)).toEqual({
      camera: 'Gate',
      recordedAt,
      phones: 1,
    })
    // Old clips too: it reads back FENCE_TEST_DAYS, whatever was picked when.
    expect(listedSince).toEqual([
      new Date(NOW.getTime() - FENCE_TEST_DAYS * DAY).toISOString(),
    ])
    // Queued for the riders' topic, so the every-minute job sends it as it
    // sends a real one; the admin-only phone isn't sent it.
    expect(await testAlerts()).toEqual([
      {
        topic: AlertTopic.FENCE,
        title: "Test: Someone's at the track",
        body: `Gate camera, ${formatClock(trackTimeOfDay(new Date(recordedAt)))}, after hours. Tap to watch.`,
        // The riders' site, as a real one opens.
        url: '/?fence-clip=2',
        tag: AlertTag.fenceTest(),
      },
    ])
  })

  it('never picks a clip Blink is still uploading (user, 2026-12-19)', async () => {
    listed = [clip(2, 11, 2 * DAY), clip(5, 11, HOUR, { partial: true })]
    await test()
    expect((await testAlerts())[0].url).toBe('/?fence-clip=2')
  })

  it('names the camera as the site does, when Blink leaves its name out', async () => {
    listed = [clip(2, 11, 2 * DAY, { camera: '' })]
    expect((await json(await test())).camera).toBe('Gate')
    expect((await testAlerts())[0].body).toMatch(/^Gate camera,/)
  })

  // A test once sent the newest clip, which can be kids riding the open
  // track (review, 2026-12-22).
  it('sends a motion clip only once the site kept it while fence alerts were on', async () => {
    const open = clip(8, 11, HOUR, MOTION)
    listed = [open]
    expect((await json(await test())).error).toBe(FenceProblem.TEST_CLIP)
    expect(await testAlerts()).toEqual([])
    await keptWhileOn(open)
    expect((await json(await test())).camera).toBe('Gate')
    expect((await testAlerts())[0].url).toBe('/?fence-clip=8')
  })

  it('leaves a real alert for a clip it sent to go as it would have', async () => {
    await send(AdminPath.STATUS, { status: TrackStatus.CLOSED_WET }, 'POST')
    await runFenceWatch(env, { blink: blink(), now: NOW })
    now = new Date(NOW.getTime() + 10 * 60_000)
    listed = [clip(7, 11, -5 * 60_000, MOTION)]
    await runFenceWatch(env, { blink: blink(), now })
    expect((await json(await test())).camera).toBe('Gate')
    expect(await queued()).toContainEqual({
      topic: AlertTopic.FENCE,
      tag: AlertTag.fence(),
    })
    // Listed once, as the real clip it is, not again as a test.
    expect(await json(await call(FENCE_CLIPS_PATH))).toEqual({
      clips: [expect.objectContaining({ id: '7', isTest: false })],
    })
  })

  // Listed too, so it can be watched again once closed (user, 2026-12-19).
  it('plays its clip from the alert and lists it, marked as a test, without starting the 12-hour hold', async () => {
    listed = [clip(2, 11, 2 * DAY)]
    await test()
    const played = await call(fenceClipVideoPath('2'))
    expect(played.status).toBe(200)
    expect(fetched).toEqual(['/api/v2/accounts/99/media/clip/2.mp4'])
    expect(await json(await call(FENCE_CLIPS_PATH))).toEqual({
      clips: [
        {
          id: '2',
          camera: 'Gate',
          recordedAt: new Date(NOW.getTime() - 2 * DAY).toISOString(),
          isTest: true,
        },
      ],
    })
    expect((await fence()).alertsHeldUntil).toBeNull()
  })

  it('plays only the last test clip, for 7 days after the test', async () => {
    listed = [clip(2, 11, 2 * DAY)]
    await test()
    listed = [clip(5, 11, DAY)]
    await test()
    expect((await call(fenceClipVideoPath('2'))).status).toBe(404)
    expect((await call(fenceClipVideoPath('5'))).status).toBe(200)
    const listedIds = async () =>
      (await json(await call(FENCE_CLIPS_PATH))).clips.map(
        (kept: { id: string }) => kept.id,
      )
    expect(await listedIds()).toEqual(['5'])
    // A sign-in the every-minute job kept renewing.
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(new Date(NOW.getTime() + 9 * DAY).toISOString())
      .run()
    now = new Date(NOW.getTime() + 6.5 * DAY)
    expect((await call(fenceClipVideoPath('5'))).status).toBe(200)
    now = new Date(NOW.getTime() + 8 * DAY)
    expect((await call(fenceClipVideoPath('5'))).status).toBe(404)
    expect(await listedIds()).toEqual([])
  })

  it("finds a ticked camera's clip by name when Blink's number for it is another", async () => {
    listed = [clip(9, 11, HOUR, { cameraId: 987654 })]
    expect((await json(await test())).camera).toBe('Gate')
    expect((await testAlerts()).map((alert) => alert.url)).toEqual([
      '/?fence-clip=9',
    ])
  })

  it('says whether Blink listed clips at all, when none is from a ticked camera', async () => {
    listed = []
    expect((await json(await test())).error).toBe(FenceProblem.TEST_NO_CLIPS)
    // What Blink sent, by its fields' kinds, is kept for working out why.
    const noted = await env.DB.prepare(
      'SELECT what, reason FROM site_error',
    ).all<{ what: string; reason: string }>()
    expect(noted.results).toEqual([
      {
        what: "A test fence alert found no clips. Blink's list:",
        reason: 'Read 0 of 0 entries. Blink sent media: list of 0.',
      },
    ])
    listed = [clip(3, 12, DAY)]
    expect((await json(await test())).error).toBe(FenceProblem.TEST_CLIP)
  })

  // A montage of Blink's photos isn't a clip someone chose (user, 2026-12-22).
  it('never sends a snapshot montage', async () => {
    listed = [clip(2, 11, 2 * DAY, { source: 'snapshot' })]
    expect((await json(await test())).error).toBe(FenceProblem.TEST_CLIP)
    expect(await testAlerts()).toEqual([])
  })

  it('knows a Live View by the word in its address, when Blink gives no source', async () => {
    listed = [
      clip(3, 11, DAY, {
        source: null,
        address:
          '/media/EVM-777332016-1797977200000-1518573-sonoran-613666-liveview-7722253273730983216/video/contents',
      }),
    ]
    expect((await json(await test())).camera).toBe('Gate')
  })

  it('takes a Live View save, so a clip can be made from the Blink app', async () => {
    listed = [clip(2, 11, 2 * DAY, MOTION), clip(6, 11, 3 * HOUR)]
    await test()
    expect((await testAlerts()).map((alert) => alert.url)).toEqual([
      '/?fence-clip=6',
    ])
  })

  it("says what's missing when it can't send one", async () => {
    listed = [clip(2, 11, 2 * DAY)]
    const problem = async (response: Response) => [
      response.status,
      (await json(response)).error,
    ]
    // No phone has fence alerts ticked: Blink isn't asked.
    await env.DB.prepare('DELETE FROM push_topic WHERE topic = ?')
      .bind(AlertTopic.FENCE)
      .run()
    expect(await problem(await test())).toEqual([
      400,
      FenceProblem.TEST_NO_PHONES,
    ])
    expect(listedSince).toEqual([])
    await subscribeTopic(RIDER, AlertTopic.FENCE)
    // No clip from a ticked camera.
    listed = [clip(3, 12, DAY)]
    expect(await problem(await test())).toEqual([404, FenceProblem.TEST_CLIP])
    // No camera ticked: Blink isn't asked.
    await send(adminCameraFencePath(11), { isFenceAlert: false })
    listedSince = []
    expect(await problem(await test())).toEqual([
      400,
      FenceProblem.TEST_CAMERAS,
    ])
    expect(listedSince).toEqual([])
    expect(await testAlerts()).toEqual([])
  })

  it("says when Blink is signed out, or alerts aren't set up", async () => {
    listed = [clip(2, 11, 2 * DAY)]
    const problem = async () => {
      const response = await test()
      return [response.status, (await json(response)).error]
    }
    // Run out, but still signed in: the every-minute job renews it soon.
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(new Date(NOW.getTime() - 60_000).toISOString())
      .run()
    expect(await problem()).toEqual([503, FenceProblem.TEST_BLINK])
    // Signed out: sign in again.
    await env.DB.prepare('UPDATE blink_account SET is_refused = 1').run()
    expect(await problem()).toEqual([503, FenceProblem.TEST_SIGNED_OUT])
    await env.DB.prepare(
      'UPDATE blink_account SET is_refused = 0, expires_at = ?',
    )
      .bind(new Date(NOW.getTime() + HOUR).toISOString())
      .run()
    // Blink's list failing.
    listed = null as unknown as BlinkClip[]
    expect(await problem()).toEqual([502, FenceProblem.TEST_BLINK])
    // Alerts not set up on the site: nothing can go.
    delete env.VAPID_KEY
    const notSetUp = await test()
    expect(notSetUp.status).toBe(503)
    expect((await json(notSetUp)).error).toBe(PushProblem.NOT_SET_UP)
  })
})

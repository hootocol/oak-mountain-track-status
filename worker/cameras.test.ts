import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AdminAlertTopic } from '../shared/alerts'
import {
  ADMIN_CAMERAS_PATH,
  CAMERAS_PATH,
  CameraAdminPath,
  CameraProblem,
  CameraShown,
  CheckResult,
  adminCameraPath,
  adminCameraPhotoPath,
  cameraPhotoPath,
} from '../shared/cameras'
import { handle, type Deps, type Env } from './api'
import {
  CodeRefused,
  BlinkBusy,
  CameraKind,
  SignInBlocked,
  SignInRefused,
  type Blink,
  type BlinkCamera,
  type BlinkClip,
  type BlinkNotifications,
  type BlinkTokens,
  type PendingSignIn,
} from './blink'
import { CAMERA_READ_MINUTE, runCameraReads } from './cameras'
import { fakeD1, migration } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
const NOW = new Date('2026-12-18T15:10:00Z')
const HOUR = 3_600_000

let siteKey: JsonWebKey
beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  siteKey = (await crypto.subtle.exportKey(
    'jwk',
    pair.privateKey,
  )) as JsonWebKey
})

const tokensFor = (hardwareId: string, n = 1): BlinkTokens => ({
  accessToken: `access-${n}`,
  refreshToken: `refresh-${n}`,
  expiresAt: new Date(now.getTime() + 4 * HOUR).toISOString(),
  accountId: 99,
  region: 'u011',
  hardwareId,
})

const GATE: BlinkCamera = {
  id: 11,
  networkId: 5,
  kind: CameraKind.CAMERA,
  name: 'Gate',
  photo: '/gate/1.jpg',
  takenAt: '2026-12-18T15:00:00.000Z',
}
const FIRST_HALF: BlinkCamera = {
  id: 12,
  networkId: 5,
  kind: CameraKind.CAMERA,
  name: 'First half',
  photo: '/first/1.jpg',
  takenAt: '2026-12-18T15:00:00.000Z',
}
const SECOND_HALF: BlinkCamera = {
  id: 13,
  networkId: 6,
  kind: CameraKind.MINI,
  name: 'Second half',
  photo: '/second/1.jpg',
  takenAt: null,
}

const JPEG = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, n])

/** Blink, as the tests need it: what it lists, and what it was asked. */
function fakeBlink() {
  const asked = {
    signIns: [] as { email: string; password: string; hardwareId: string }[],
    codes: [] as string[],
    browserCodes: [] as {
      code: string
      verifier: string
      hardwareId: string
    }[],
    refreshes: 0,
    photos: [] as string[],
    tokensUsed: [] as string[],
    settingsSent: [] as BlinkNotifications[],
    clipsSince: [] as string[],
    clipsFetched: [] as string[],
    /** Cameras asked for a new photo, as `id kind`. */
    photoAsks: [] as string[],
  }
  const state = {
    needsCode: false,
    wrongPassword: false,
    wrongCode: false,
    refuseRefresh: false,
    refuseReads: false,
    cameras: [GATE, FIRST_HALF, SECOND_HALF],
    /** Photo addresses Blink won't give, and how it says so. */
    failingPhotos: new Map<string, Error>(),
    /** Photo addresses that come back too big to keep. */
    hugePhotos: new Set<string>(),
    notifications: { motion: false, low_battery: true } as BlinkNotifications,
    clips: [] as BlinkClip[],
    /** Blink ending a token early, once. */
    refuseNotificationsOnce: false,
    /** Errors for each clip-check step, by step. */
    failing: {} as Partial<
      Record<'notifications' | 'set' | 'clips' | 'clip', Error>
    >,
    /** Run as a renewal starts: another read renewing at the same moment. */
    duringRefresh: async () => {},
    /** Cameras that don't answer a photo request, and how. */
    failingAsks: new Map<number, Error>(),
  }
  const client: Blink = {
    async signIn(email, password, hardwareId) {
      asked.signIns.push({ email, password, hardwareId })
      if (state.wrongPassword) throw new SignInRefused('no')
      const pending: PendingSignIn = {
        cookies: 'session=s1',
        csrf: 'csrf-1',
        verifier: 'verifier-1',
        hardwareId,
      }
      return state.needsCode ? { pending } : { tokens: tokensFor(hardwareId) }
    },
    async browserSignIn(hardwareId) {
      return {
        address: `https://api.oauth.blink.com/oauth/v2/authorize?hardware_id=${hardwareId}`,
        verifier: 'browser-verifier',
      }
    },
    async finishBrowserSignIn(code, verifier, hardwareId) {
      asked.browserCodes.push({ code, verifier, hardwareId })
      if (state.wrongCode) throw new CodeRefused('Blink said: wrong code')
      return tokensFor(hardwareId)
    },
    async finishSignIn(pending, code) {
      asked.codes.push(code)
      if (state.wrongCode) throw new CodeRefused('no')
      return tokensFor(pending.hardwareId)
    },
    async refresh(tokens) {
      asked.refreshes++
      await state.duringRefresh()
      if (state.refuseRefresh) throw new SignInRefused('no')
      return tokensFor(tokens.hardwareId, 2)
    },
    async cameras(tokens) {
      asked.tokensUsed.push(tokens.accessToken)
      if (state.refuseReads) throw new SignInRefused('no')
      return state.cameras
    },
    async askForPhoto(_tokens, camera) {
      asked.photoAsks.push(`${camera.id} ${camera.kind}`)
      const failure = state.failingAsks.get(camera.id)
      if (failure) throw failure
    },
    async photo(_tokens, address) {
      asked.photos.push(address)
      const failure = state.failingPhotos.get(address)
      if (failure) throw failure
      if (state.hugePhotos.has(address))
        return { bytes: new Uint8Array(2_000_000), contentType: 'image/jpeg' }
      return { bytes: JPEG(asked.photos.length), contentType: 'image/jpeg' }
    },
    async notifications(tokens) {
      asked.tokensUsed.push(tokens.accessToken)
      if (state.refuseNotificationsOnce) {
        state.refuseNotificationsOnce = false
        throw new SignInRefused('no')
      }
      if (state.failing.notifications) throw state.failing.notifications
      return state.notifications
    },
    async setNotifications(_tokens, settings) {
      if (state.failing.set) throw state.failing.set
      asked.settingsSent.push(settings)
    },
    async clips(_tokens, since) {
      asked.clipsSince.push(since)
      if (state.failing.clips) throw state.failing.clips
      return state.clips
    },
    async clipListing() {
      throw new Error('not used')
    },
    async clip(_tokens, address) {
      asked.clipsFetched.push(address)
      if (state.failing.clip) throw state.failing.clip
      return { bytes: new Uint8Array(1500), contentType: 'video/mp4' }
    },
  }
  return { client, asked, state }
}

let env: Env
let now: Date
let blink: ReturnType<typeof fakeBlink>
const deps = (): Deps => ({
  now: () => now,
  weather: async () => null,
  blink: blink.client,
})

beforeEach(() => {
  env = {
    DB: fakeD1(),
    DEV_ADMIN_EMAIL: 'operator@example.com',
    VAPID_KEY: JSON.stringify(siteKey),
  }
  now = NOW
  blink = fakeBlink()
})

const call = (path: string, init: RequestInit = {}) =>
  handle(new Request(SITE + path, init), env, deps())
const send = (path: string, body: unknown, method = 'POST') =>
  call(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
// The replies, checked by the assertions themselves.
// oxlint-disable-next-line typescript/no-explicit-any
const json = async (response: Response): Promise<any> => response.json()
const account = async () => json(await call(ADMIN_CAMERAS_PATH))
const signIn = () =>
  send(CameraAdminPath.SIGN_IN, {
    email: 'track@example.com',
    password: 'the-password',
  })
const show = (id: number, shown: string) =>
  send(adminCameraPath(id), { shown }, 'PUT')
const readNow = () => send(CameraAdminPath.READ, {})
const alerts = async () =>
  (
    await env.DB.prepare('SELECT topic, message FROM push_alert').all<{
      topic: string
      message: string
    }>()
  ).results

describe('Signing in to Blink (user, 2026-12-17)', () => {
  it('starts signed out, with no cameras', async () => {
    expect(await account()).toEqual({
      signedIn: false,
      needsCode: false,
      refused: false,
      readAt: null,
      cameras: [],
    })
  })

  it('signs in and lists the cameras at once, every one off until picked', async () => {
    const signed = await signIn()
    expect(signed.status).toBe(200)
    const after = await account()
    expect(after.signedIn).toBe(true)
    expect(after.readAt).toBe(NOW.toISOString())
    expect(after.cameras).toEqual(
      [
        {
          id: 13,
          name: 'Second half',
          shown: CameraShown.OFF,
          isFenceAlert: false,
          hasPhoto: false,
          takenAt: null,
        },
        {
          id: 12,
          name: 'First half',
          shown: CameraShown.OFF,
          isFenceAlert: false,
          hasPhoto: false,
          takenAt: null,
        },
        {
          id: 11,
          name: 'Gate',
          shown: CameraShown.OFF,
          isFenceAlert: false,
          hasPhoto: false,
          takenAt: null,
        },
      ].sort((a, b) => a.name.localeCompare(b.name)),
    )
    // No photo is read for a camera that's off.
    expect(blink.asked.photos).toEqual([])
  })

  it('never keeps the password', async () => {
    await signIn()
    const { results: tables } = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table'",
    ).all<{ name: string }>()
    for (const { name } of tables) {
      const { results } = await env.DB.prepare(`SELECT * FROM ${name}`).all()
      expect(JSON.stringify(results)).not.toContain('the-password')
    }
    expect(blink.asked.signIns[0].password).toBe('the-password')
  })

  it('is one device to Blink: the same hardware id every time', async () => {
    await signIn()
    await send(CameraAdminPath.SIGN_OUT, {})
    await signIn()
    const [first, second] = blink.asked.signIns
    expect(first.hardwareId).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-/)
    expect(second.hardwareId).toBe(first.hardwareId)
  })

  it('asks for the code Blink sends, then finishes with it', async () => {
    blink.state.needsCode = true
    expect(await json(await signIn())).toEqual(
      expect.objectContaining({ signedIn: false, needsCode: true }),
    )
    const done = await send(CameraAdminPath.CODE, { code: '123456' })
    expect(done.status).toBe(200)
    expect(await json(done)).toEqual(
      expect.objectContaining({ signedIn: true, needsCode: false }),
    )
    expect(blink.asked.codes).toEqual(['123456'])
  })

  it('lets the operator try the code again when Blink turns it down', async () => {
    blink.state.needsCode = true
    await signIn()
    blink.state.wrongCode = true
    const wrong = await send(CameraAdminPath.CODE, { code: '000000' })
    expect(wrong.status).toBe(400)
    expect((await json(wrong)).error).toBe(CameraProblem.CODE_REFUSED)
    blink.state.wrongCode = false
    expect((await send(CameraAdminPath.CODE, { code: '123456' })).status).toBe(
      200,
    )
  })

  it('times out a sign-in waiting too long for its code', async () => {
    blink.state.needsCode = true
    await signIn()
    now = new Date(NOW.getTime() + 16 * 60_000)
    const late = await send(CameraAdminPath.CODE, { code: '123456' })
    expect(late.status).toBe(400)
    expect((await json(late)).error).toBe(CameraProblem.CODE_LATE)
    expect(blink.asked.codes).toEqual([])
  })

  it("counts the sign-in done even if the first read hiccups: the hour's read tries again", async () => {
    blink.state.cameras = []
    blink.client.cameras = async () => {
      throw new Error('Blink answered 503.')
    }
    const signed = await signIn()
    expect(signed.status).toBe(200)
    expect((await json(signed)).signedIn).toBe(true)
  })

  it('says a refusal while finishing is about the code', async () => {
    blink.state.needsCode = true
    await signIn()
    blink.client.finishSignIn = async () => {
      throw new SignInRefused('no')
    }
    const refused = await send(CameraAdminPath.CODE, { code: '123456' })
    expect(refused.status).toBe(400)
    expect((await json(refused)).error).toBe(CameraProblem.CODE_REFUSED)
  })

  it('says so when Blink turns down the password', async () => {
    blink.state.wrongPassword = true
    const refused = await signIn()
    expect(refused.status).toBe(400)
    expect((await json(refused)).error).toBe(CameraProblem.REFUSED)
    expect((await account()).signedIn).toBe(false)
  })

  it('says Blink blocked the site, not the password, and notes what Blink answered (user, 2026-12-18)', async () => {
    blink.client.signIn = async () => {
      throw new SignInBlocked(
        'Blink turned the sign-in away (406) before checking the password.',
      )
    }
    const blocked = await signIn()
    expect(blocked.status).toBe(503)
    expect((await json(blocked)).error).toBe(CameraProblem.BLOCKED)
    const { results } = await env.DB.prepare(
      'SELECT reason FROM site_error',
    ).all<{ reason: string }>()
    expect(results.map((r) => r.reason).join()).toContain('406')
  })

  it('needs an email and a password', async () => {
    const empty = await send(CameraAdminPath.SIGN_IN, {
      email: ' ',
      password: '',
    })
    expect(empty.status).toBe(400)
    expect(blink.asked.signIns).toEqual([])
  })

  it('a code with no sign-in waiting is turned away', async () => {
    const early = await send(CameraAdminPath.CODE, { code: '123456' })
    expect(early.status).toBe(400)
    expect((await json(early)).error).toBe(CameraProblem.NO_SIGN_IN)
  })

  it('is for signed-in admins only', async () => {
    delete env.DEV_ADMIN_EMAIL
    expect((await call(ADMIN_CAMERAS_PATH)).status).toBe(403)
    expect((await signIn()).status).toBe(403)
    expect(blink.asked.signIns).toEqual([])
  })

  it('signs out: forgets the sign-in and the photos, keeps where each shows', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    await readNow()
    await send(CameraAdminPath.SIGN_OUT, {})
    const after = await account()
    expect(after.signedIn).toBe(false)
    expect(after.cameras.find((c: { id: number }) => c.id === 12)).toEqual(
      expect.objectContaining({ shown: CameraShown.SITE, takenAt: null }),
    )
    expect((await json(await call(CAMERAS_PATH))).photos).toEqual([])
    const row = await env.DB.prepare(
      'SELECT access_token, refresh_token FROM blink_account',
    ).first()
    expect(row).toEqual({ access_token: null, refresh_token: null })
  })
})

describe('Signing in with your own browser (user, 2026-12-18)', () => {
  const CONSOLE_LINE =
    "Failed to launch 'immedia-blink://applinks.blink.com/signin/callback?code=browser-code&state=x' because the scheme does not have a registered handler."
  const getLink = async () =>
    (await json(await send(CameraAdminPath.BROWSER_SIGN_IN, {}))).address
  const paste = (address: string) =>
    send(CameraAdminPath.BROWSER_ADDRESS, { address })

  it("gives a sign-in link for the site's own device id, kept from sign-in to sign-in", async () => {
    const link = await getLink()
    const { hardware_id } = (await env.DB.prepare(
      'SELECT hardware_id FROM blink_account',
    ).first<{ hardware_id: string }>())!
    expect(link).toContain(hardware_id)
    expect(await getLink()).toContain(hardware_id)
  })

  it('signs in from the pasted console line, then checks a renewal and the camera list', async () => {
    await getLink()
    const done = await paste(CONSOLE_LINE)
    expect(done.status).toBe(200)
    const { account: after, check } = await json(done)
    expect(check).toEqual({
      renewal: CheckResult.WORKED,
      cameras: CheckResult.WORKED,
      cameraCount: 3,
    })
    expect(after.signedIn).toBe(true)
    expect(after.cameras).toHaveLength(3)
    expect(blink.asked.browserCodes).toEqual([
      expect.objectContaining({
        code: 'browser-code',
        verifier: 'browser-verifier',
      }),
    ])
    expect(blink.asked.refreshes).toBe(1)
    // The renewed tokens are the ones kept and used.
    expect(blink.asked.tokensUsed.at(-1)).toBe(tokensFor('x', 2).accessToken)
  })

  it('stays signed in, saying so, when Blink blocks the renewal or the list', async () => {
    await getLink()
    blink.client.refresh = async () => {
      throw new SignInBlocked('406')
    }
    blink.client.cameras = async () => {
      throw new SignInBlocked('406')
    }
    const { account: after, check } = await json(await paste(CONSOLE_LINE))
    expect(check).toEqual({
      renewal: CheckResult.BLOCKED,
      cameras: CheckResult.BLOCKED,
      cameraCount: 0,
    })
    expect(after.signedIn).toBe(true)
    expect(await alerts()).toEqual([])
  })

  it("needs the address, a link first, and a link that isn't too old", async () => {
    const noLink = await paste(CONSOLE_LINE)
    expect((await json(noLink)).error).toBe(CameraProblem.NO_BROWSER)
    await getLink()
    const bad = await paste('https://example.com/?code=nope')
    expect(bad.status).toBe(400)
    expect((await json(bad)).error).toBe(CameraProblem.ADDRESS)
    now = new Date(NOW.getTime() + 16 * 60_000)
    expect((await json(await paste(CONSOLE_LINE))).error).toBe(
      CameraProblem.BROWSER_LATE,
    )
    expect(blink.asked.browserCodes).toEqual([])
  })

  it('uses each link once, and forgets it at sign-out and at a password sign-in', async () => {
    await getLink()
    await paste(CONSOLE_LINE)
    expect((await json(await paste(CONSOLE_LINE))).error).toBe(
      CameraProblem.NO_BROWSER,
    )
    await getLink()
    await send(CameraAdminPath.SIGN_OUT, {})
    expect((await json(await paste(CONSOLE_LINE))).error).toBe(
      CameraProblem.NO_BROWSER,
    )
    await getLink()
    await signIn()
    expect((await json(await paste(CONSOLE_LINE))).error).toBe(
      CameraProblem.NO_BROWSER,
    )
  })

  it('ends the sign-in when Blink refuses both the list and a renewal', async () => {
    await getLink()
    blink.client.refresh = async () => {
      throw new SignInRefused('over')
    }
    blink.client.cameras = async () => {
      throw new SignInRefused('over')
    }
    const { account: after, check } = await json(await paste(CONSOLE_LINE))
    expect(check.renewal).toBe(CheckResult.REFUSED)
    expect(check.cameras).toBe(CheckResult.REFUSED)
    expect(after.signedIn).toBe(false)
    expect(after.refused).toBe(true)
  })

  it('says to get a new link when Blink turns the code down', async () => {
    await getLink()
    blink.state.wrongCode = true
    const refused = await paste(CONSOLE_LINE)
    expect(refused.status).toBe(400)
    expect((await json(refused)).error).toBe(CameraProblem.BROWSER_REFUSED)
    expect((await account()).signedIn).toBe(false)
    // Blink's reason is kept for the operator to read (user, 2026-12-18).
    const noted = await env.DB.prepare('SELECT reason FROM site_error').all<{
      reason: string
    }>()
    expect(noted.results.map((r) => r.reason).join(' ')).toContain('wrong code')
  })

  it('says Blink blocked the site when it turns the code trade away', async () => {
    await getLink()
    blink.client.finishBrowserSignIn = async () => {
      throw new SignInBlocked('406')
    }
    const blocked = await paste(CONSOLE_LINE)
    expect(blocked.status).toBe(503)
    expect((await json(blocked)).error).toBe(CameraProblem.BLOCKED)
  })
})

describe('Checking motion clips and their alert setting (D47)', () => {
  const clip = (id: number, createdAt: string, source = 'pir'): BlinkClip => ({
    id: String(id),
    cameraId: 11,
    camera: 'Gate',
    createdAt,
    source,
    address: `/clip/${id}.mp4`,
    deleted: false,
    partial: false,
  })
  const check = () => send(CameraAdminPath.CHECK_CLIPS, {})

  it('reads the alert settings, saves them back unchanged, lists a week of clips and downloads the newest', async () => {
    await signIn()
    blink.state.clips = [
      clip(1, '2026-12-17T10:00:00.000Z'),
      clip(2, '2026-12-18T14:00:00.000Z', 'liveview'),
      { ...clip(3, '2026-12-18T15:00:00.000Z'), deleted: true },
    ]
    const response = await check()
    expect(response.status).toBe(200)
    expect(await json(response)).toEqual({
      renewal: null,
      settings: CheckResult.WORKED,
      settingNames: ['motion: off', 'low_battery: on'],
      change: CheckResult.WORKED,
      clips: CheckResult.WORKED,
      clipCount: 3,
      newest: [
        {
          camera: 'Gate',
          createdAt: '2026-12-18T15:00:00.000Z',
          source: 'pir',
          deleted: true,
        },
        {
          camera: 'Gate',
          createdAt: '2026-12-18T14:00:00.000Z',
          source: 'liveview',
          deleted: false,
        },
        {
          camera: 'Gate',
          createdAt: '2026-12-17T10:00:00.000Z',
          source: 'pir',
          deleted: false,
        },
      ],
      download: CheckResult.WORKED,
      clipBytes: 1500,
    })
    // Sent back exactly as read: nothing on the account changes.
    expect(blink.asked.settingsSent).toEqual([
      { motion: false, low_battery: true },
    ])
    // A week back from now.
    expect(blink.asked.clipsSince).toEqual([
      new Date(NOW.getTime() - 7 * 24 * 3_600_000).toISOString(),
    ])
    // The newest clip not deleted.
    expect(blink.asked.clipsFetched).toEqual(['/clip/2.mp4'])
  })

  it("says which step Blink blocked, and doesn't change settings it couldn't read", async () => {
    await signIn()
    blink.state.failing.notifications = new SignInBlocked('Blink said 406')
    blink.state.clips = []
    const found = await json(await check())
    expect(found.settings).toBe(CheckResult.BLOCKED)
    expect(found.change).toBeNull()
    expect(found.clips).toBe(CheckResult.WORKED)
    expect(found.download).toBeNull()
    expect(blink.asked.settingsSent).toEqual([])
  })

  it('says when saving the setting fails, and still checks the clips', async () => {
    await signIn()
    blink.state.failing.set = new Error('Blink answered 500.')
    blink.state.clips = [clip(1, '2026-12-18T14:00:00.000Z')]
    const found = await json(await check())
    expect(found.change).toBe(CheckResult.FAILED)
    expect(found.download).toBe(CheckResult.WORKED)
  })

  it('renews a sign-in about to run out first, and says so (review)', async () => {
    await signIn()
    now = new Date(NOW.getTime() + 4 * HOUR)
    const found = await json(await check())
    expect(found.renewal).toBe(CheckResult.WORKED)
    expect(blink.asked.tokensUsed.at(-1)).toBe('access-2')
  })

  it('renews once when Blink ends a token early, rather than calling clips refused (review)', async () => {
    await signIn()
    blink.state.refuseNotificationsOnce = true
    const found = await json(await check())
    expect(found.renewal).toBe(CheckResult.WORKED)
    expect(found.settings).toBe(CheckResult.WORKED)
    expect(blink.asked.tokensUsed.at(-1)).toBe('access-2')
  })

  it('ends the sign-in, with its alert, when Blink refuses the renewal (review)', async () => {
    await signIn()
    now = new Date(NOW.getTime() + 4 * HOUR)
    blink.state.refuseRefresh = true
    const response = await check()
    expect(response.status).toBe(400)
    expect((await json(response)).error).toBe(CameraProblem.ENDED)
    expect((await account()).refused).toBe(true)
    expect(await alerts()).toHaveLength(1)
  })

  it('says Blink blocked the renewal, and checks nothing more (review)', async () => {
    await signIn()
    now = new Date(NOW.getTime() + 4 * HOUR)
    blink.client.refresh = async () => {
      throw new SignInBlocked('Blink answered 406.')
    }
    const found = await json(await check())
    expect(found.renewal).toBe(CheckResult.BLOCKED)
    expect(found.settings).toBeNull()
    expect(found.clips).toBeNull()
    expect(blink.asked.clipsSince).toEqual([])
  })

  it('needs a sign-in, and is for signed-in admins only', async () => {
    expect((await check()).status).toBe(400)
    await signIn()
    delete env.DEV_ADMIN_EMAIL
    expect((await check()).status).toBe(403)
    expect(blink.asked.clipsSince).toEqual([])
  })
})

describe("Each camera's photo", () => {
  beforeEach(async () => {
    await signIn()
  })

  it('reads the photos of the cameras that show, and only those', async () => {
    await show(11, CameraShown.ADMIN)
    await show(12, CameraShown.SITE)
    const read = await readNow()
    expect(read.status).toBe(200)
    expect(blink.asked.photos.sort()).toEqual(['/first/1.jpg', '/gate/1.jpg'])
    const { cameras } = await account()
    expect(cameras.find((c: { id: number }) => c.id === 12).takenAt).toBe(
      '2026-12-18T15:00:00.000Z',
    )
  })

  it("reads a photo only when it's a new one", async () => {
    await show(12, CameraShown.SITE)
    await readNow()
    await readNow()
    expect(blink.asked.photos).toEqual(['/first/1.jpg'])
    blink.state.cameras = [
      GATE,
      {
        ...FIRST_HALF,
        photo: '/first/2.jpg',
        takenAt: '2026-12-18T16:00:00.000Z',
      },
      SECOND_HALF,
    ]
    await readNow()
    expect(blink.asked.photos).toEqual(['/first/1.jpg', '/first/2.jpg'])
  })

  it('never shows riders a first photo Blink gives no time for: it may be days old', async () => {
    await show(13, CameraShown.SITE)
    await readNow()
    const { cameras } = await account()
    expect(cameras.find((c: { id: number }) => c.id === 13)).toEqual(
      expect.objectContaining({ hasPhoto: true, takenAt: null }),
    )
    expect((await json(await call(CAMERAS_PATH))).photos).toEqual([])
  })

  it("takes the read's time for a new photo Blink gives no time for", async () => {
    await show(13, CameraShown.SITE)
    await readNow()
    now = new Date(NOW.getTime() + HOUR)
    blink.state.cameras = [
      GATE,
      FIRST_HALF,
      { ...SECOND_HALF, photo: '/second/2.jpg' },
    ]
    await readNow()
    expect((await json(await call(CAMERAS_PATH))).photos).toEqual([
      { id: 13, name: 'Second half', takenAt: now.toISOString() },
    ])
  })

  it("keeps reading the other cameras when one camera's photo fails, and stays signed in", async () => {
    await show(11, CameraShown.SITE)
    await show(12, CameraShown.SITE)
    // Even Blink refusing one photo is that camera's trouble, not the sign-in's.
    blink.state.failingPhotos.set('/first/1.jpg', new SignInRefused('no'))
    blink.state.failingPhotos.set(
      '/gate/1.jpg',
      new Error('Blink answered 404.'),
    )
    blink.state.cameras = [
      FIRST_HALF,
      GATE,
      { ...SECOND_HALF, photo: '/second/1.jpg' },
    ]
    await show(13, CameraShown.SITE)
    expect((await readNow()).status).toBe(200)
    const after = await account()
    expect(after.signedIn).toBe(true)
    expect(after.refused).toBe(false)
    expect(
      after.cameras.find((c: { id: number }) => c.id === 13).hasPhoto,
    ).toBe(true)
    expect(await alerts()).toEqual([])
  })

  it('fetches a photo too big to keep only once', async () => {
    await show(12, CameraShown.SITE)
    blink.state.hugePhotos.add('/first/1.jpg')
    await readNow()
    await readNow()
    expect(blink.asked.photos).toEqual(['/first/1.jpg'])
    expect(
      (await account()).cameras.find((c: { id: number }) => c.id === 12)
        .hasPhoto,
    ).toBe(false)
  })

  it('takes only off, admin or site', async () => {
    const bad = await show(12, 'everywhere')
    expect(bad.status).toBe(400)
    expect((await json(bad)).error).toBe(CameraProblem.SHOWN)
    expect((await show(999, CameraShown.SITE)).status).toBe(404)
  })

  it("keeps a renamed camera's setting, and drops one Blink hasn't listed for a day", async () => {
    await show(11, CameraShown.ADMIN)
    await show(12, CameraShown.SITE)
    blink.state.cameras = [{ ...FIRST_HALF, name: 'Turn 1' }, SECOND_HALF]
    now = new Date(NOW.getTime() + HOUR)
    await readNow()
    // Left out once is likely Blink's hiccup: the gate keeps its setting.
    expect(
      (await account()).cameras.find((c: { id: number }) => c.id === 11).shown,
    ).toBe(CameraShown.ADMIN)
    now = new Date(NOW.getTime() + 25 * HOUR)
    await readNow()
    const { cameras } = await account()
    expect(
      cameras.map((c: { id: number; name: string; shown: string }) => [
        c.id,
        c.name,
        c.shown,
      ]),
    ).toEqual([
      [13, 'Second half', CameraShown.OFF],
      [12, 'Turn 1', CameraShown.SITE],
    ])
  })

  it('keeps a camera that sends fence alerts, and its choice, even unlisted (D47)', async () => {
    await readNow()
    await env.DB.prepare(
      'UPDATE camera SET is_fence_alert = 1 WHERE id = 11',
    ).run()
    blink.state.cameras = [FIRST_HALF, SECOND_HALF]
    now = new Date(NOW.getTime() + 25 * HOUR)
    await readNow()
    const gate = (await account()).cameras.find(
      (c: { id: number }) => c.id === 11,
    )
    expect(gate?.isFenceAlert).toBe(true)
  })

  it('shows the admin page the photos of admin and site cameras', async () => {
    await show(11, CameraShown.ADMIN)
    await readNow()
    const photo = await call(adminCameraPhotoPath(11, GATE.takenAt!))
    expect(photo.status).toBe(200)
    expect(photo.headers.get('Content-Type')).toBe('image/jpeg')
    expect([...new Uint8Array(await photo.arrayBuffer())]).toEqual([...JPEG(1)])
    await show(11, CameraShown.OFF)
    expect((await call(adminCameraPhotoPath(11, GATE.takenAt!))).status).toBe(
      404,
    )
  })
})

describe('The photos on the site', () => {
  beforeEach(async () => {
    await signIn()
    await show(11, CameraShown.ADMIN)
    await show(12, CameraShown.SITE)
    await readNow()
  })

  it("lists only the cameras on the site, never the gate's admin-only one", async () => {
    expect(await json(await call(CAMERAS_PATH))).toEqual({
      photos: [
        { id: 12, name: 'First half', takenAt: '2026-12-18T15:00:00.000Z' },
      ],
    })
  })

  it("serves a site camera's photo, and never an admin-only one", async () => {
    const photo = await call(cameraPhotoPath(12, FIRST_HALF.takenAt!))
    expect(photo.status).toBe(200)
    expect(photo.headers.get('Content-Type')).toBe('image/jpeg')
    expect(photo.headers.get('Cache-Control')).toMatch(/public/)
    expect((await call(cameraPhotoPath(11, GATE.takenAt!))).status).toBe(404)
    expect((await call(cameraPhotoPath(13, NOW.toISOString()))).status).toBe(
      404,
    )
  })

  it('is kept by phones only briefly, so a camera taken off the site goes soon', async () => {
    const photo = await call(cameraPhotoPath(12, FIRST_HALF.takenAt!))
    expect(photo.headers.get('Cache-Control')).toBe('public, max-age=300')
  })

  it('serves a photo only at its own address, so an old address never gets a newer photo', async () => {
    expect(
      (await call(cameraPhotoPath(12, '2026-12-18T14:00:00.000Z'))).status,
    ).toBe(404)
    expect((await call('/api/cameras/12/photo')).status).toBe(404)
  })

  it("keeps each photo at Cloudflare's edge, so busy mornings don't each read the database", async () => {
    const kept = new Map<string, Response>()
    const edge = {
      match: async (request: Request) => kept.get(request.url)?.clone(),
      put: async (request: Request, response: Response) => {
        kept.set(request.url, response)
      },
    }
    ;(globalThis as { caches?: unknown }).caches = { default: edge }
    try {
      const address = cameraPhotoPath(12, FIRST_HALF.takenAt!)
      const first = await call(address)
      expect(first.status).toBe(200)
      const bytes = [...new Uint8Array(await first.arrayBuffer())]
      await env.DB.prepare('DELETE FROM camera').run()
      const again = await call(address)
      expect(again.status).toBe(200)
      expect([...new Uint8Array(await again.arrayBuffer())]).toEqual(bytes)
      // A photo it won't serve isn't kept.
      expect((await call(cameraPhotoPath(11, GATE.takenAt!))).status).toBe(404)
      expect(kept.size).toBe(1)
    } finally {
      delete (globalThis as { caches?: unknown }).caches
    }
  })

  it('leaves out a photo more than three hours old', async () => {
    now = new Date(Date.parse(FIRST_HALF.takenAt!) + 3 * HOUR + 60_000)
    expect((await json(await call(CAMERAS_PATH))).photos).toEqual([])
    expect((await call(cameraPhotoPath(12, FIRST_HALF.takenAt!))).status).toBe(
      404,
    )
  })

  it("keeps the evening's last photo up overnight, as the cameras rest (user, 2026-12-18)", async () => {
    const evening = '2026-12-19T01:10:00.000Z' // 7:10 pm
    await env.DB.prepare('UPDATE camera SET taken_at = ? WHERE id = 12')
      .bind(evening)
      .run()
    now = new Date('2026-12-19T05:30:00Z') // 11:30 pm
    expect(
      (await json(await call(CAMERAS_PATH))).photos.map(
        (photo: { id: number }) => photo.id,
      ),
    ).toEqual([12])
    expect((await call(cameraPhotoPath(12, evening))).status).toBe(200)
  })

  it('stops showing a camera the moment it is turned off', async () => {
    await show(12, CameraShown.OFF)
    expect((await json(await call(CAMERAS_PATH))).photos).toEqual([])
    expect((await call(cameraPhotoPath(12, FIRST_HALF.takenAt!))).status).toBe(
      404,
    )
  })
})

describe('Asking cameras for a new photo (user, 2026-12-18)', () => {
  const at = (hours: number, minutes = 0) =>
    new Date(Date.UTC(2026, 11, 18, 15 + hours, minutes))
  const tick = (when: Date) =>
    runCameraReads(env, { blink: blink.client, now: when })
  const FIRST = `12 ${CameraKind.CAMERA}`
  const GATE_ASK = `11 ${CameraKind.CAMERA}`
  const SECOND = `13 ${CameraKind.MINI}`
  const noted = async () =>
    (
      await env.DB.prepare('SELECT what FROM site_error').all<{
        what: string
      }>()
    ).results.map((r) => r.what)

  // Asked at 3 hours, the photo left the site before the new one came:
  // First half was missing at 3:11 pm, its photo from 12:10 (user,
  // 2026-12-22). Asked 20 minutes ahead, the new one is read by 2:50.
  it('asks a camera not off 20 minutes before its newest photo is 3 hours old, then reads it 5 minutes later', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    // Photos taken at 9:00 am, read at 9:10.
    await readNow()
    await tick(at(2, 35))
    expect(blink.asked.photoAsks).toEqual([])
    await tick(at(2, 40))
    // Gate and Second half are off: never asked.
    expect(blink.asked.photoAsks).toEqual([FIRST])
    const reads = blink.asked.tokensUsed.length
    await tick(at(2, 44))
    expect(blink.asked.tokensUsed).toHaveLength(reads)
    await tick(at(2, 45))
    expect(blink.asked.tokensUsed).toHaveLength(reads + 1)
    // Read once for it, not again each minute after.
    await tick(at(2, 46))
    expect(blink.asked.tokensUsed).toHaveLength(reads + 1)
  })

  it('asks one camera per sync module at each check, cameras on the site first (Blink answered 409 to the rest, 2026-12-18)', async () => {
    await signIn()
    await show(11, CameraShown.ADMIN)
    await show(12, CameraShown.SITE)
    await readNow()
    await tick(at(3))
    expect(blink.asked.photoAsks).toEqual([FIRST])
    await tick(at(3, 5))
    expect(blink.asked.photoAsks).toEqual([FIRST, GATE_ASK])
    await tick(at(3, 10))
    expect(blink.asked.photoAsks).toEqual([FIRST, GATE_ASK])
  })

  it('asks again only every 3 hours while no new photo comes', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    await readNow()
    await tick(at(2, 40))
    await tick(at(2, 50))
    await tick(at(5, 35))
    expect(blink.asked.photoAsks).toEqual([FIRST])
    await tick(at(5, 40))
    expect(blink.asked.photoAsks).toEqual([FIRST, FIRST])
  })

  it('asks no camera whose photo is under 2 hours 40 minutes old', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    await readNow()
    // A new photo at 11:00 am, read at 11:10: not asked at noon, nor
    // until 1:40 pm.
    blink.state.cameras = [
      GATE,
      { ...FIRST_HALF, photo: '/first/2.jpg', takenAt: at(2).toISOString() },
      SECOND_HALF,
    ]
    await tick(at(2, 10))
    await tick(at(3))
    await tick(at(4, 35))
    expect(blink.asked.photoAsks).toEqual([])
    await tick(at(4, 40))
    expect(blink.asked.photoAsks).toEqual([FIRST])
  })

  // The photo an ask brings is as old as the ask: held to one ask in 3
  // hours, the next was asked as that photo left the site (review).
  it('asks again 2 hours 40 minutes after the photo an ask brought', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    await readNow()
    await tick(at(2, 40))
    expect(blink.asked.photoAsks).toEqual([FIRST])
    blink.state.cameras = [
      GATE,
      {
        ...FIRST_HALF,
        photo: '/first/2.jpg',
        takenAt: at(2, 41).toISOString(),
      },
      SECOND_HALF,
    ]
    await tick(at(2, 45))
    await tick(at(5, 20))
    expect(blink.asked.photoAsks).toEqual([FIRST])
    await tick(at(5, 25))
    expect(blink.asked.photoAsks).toEqual([FIRST, FIRST])
  })

  it('asks a camera with no photo it can show, at once', async () => {
    await signIn()
    // Second half's first photo has no time from Blink: riders don't see it.
    await show(13, CameraShown.SITE)
    await readNow()
    await tick(at(0, 15))
    expect(blink.asked.photoAsks).toEqual([SECOND])
    // Still none it can show: asked again only in 3 hours (review).
    await tick(at(0, 20))
    await tick(at(3, 10))
    expect(blink.asked.photoAsks).toEqual([SECOND])
    await tick(at(3, 15))
    expect(blink.asked.photoAsks).toEqual([SECOND, SECOND])
  })

  it('asks only from 6 am to 8 pm track time, to save battery on dark photos (user, 2026-12-18)', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    await readNow()
    // The 9 am photo is due a new one from 11:40 am; first checked at 8 pm.
    await tick(at(11))
    await tick(at(20, 55))
    expect(blink.asked.photoAsks).toEqual([])
    await tick(at(21))
    expect(blink.asked.photoAsks).toEqual([FIRST])
  })

  it("notes a camera that doesn't answer, asks it again in 3 hours, and still asks the rest", async () => {
    await signIn()
    await show(11, CameraShown.ADMIN)
    await show(12, CameraShown.SITE)
    await readNow()
    blink.state.failingAsks.set(12, new Error('Camera is offline'))
    await tick(at(3))
    await tick(at(3, 5))
    await tick(at(3, 10))
    expect(blink.asked.photoAsks).toEqual([FIRST, GATE_ASK])
    expect(await noted()).toEqual([
      "The First half camera wasn't asked for a new photo:",
    ])
  })

  it('asks a busy camera again at the next check, without noting it (Blink answered 409, 2026-12-18)', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    await readNow()
    blink.state.failingAsks.set(12, new BlinkBusy('Blink answered 409.'))
    await tick(at(3))
    blink.state.failingAsks.delete(12)
    await tick(at(3, 5))
    expect(blink.asked.photoAsks).toEqual([FIRST, FIRST])
    await tick(at(3, 10))
    expect(blink.asked.photoAsks).toEqual([FIRST, FIRST])
    expect(await noted()).toEqual([])
  })

  it('asks nothing while signed out', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    await readNow()
    await send(CameraAdminPath.SIGN_OUT, {})
    await tick(at(3))
    expect(blink.asked.photoAsks).toEqual([])
  })

  it("doesn't end the sign-in when Blink refuses one camera (review)", async () => {
    await signIn()
    await show(11, CameraShown.ADMIN)
    await show(12, CameraShown.SITE)
    await readNow()
    blink.state.failingAsks.set(12, new SignInRefused('no'))
    await tick(at(3))
    await tick(at(3, 5))
    expect(blink.asked.photoAsks).toEqual([FIRST, GATE_ASK])
    expect((await account()).refused).toBe(false)
    expect(await alerts()).toEqual([])
  })

  it('stops asking when Blink turns the site away (review)', async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    // Second half is on another sync module, and its photo has no time.
    await show(13, CameraShown.SITE)
    await readNow()
    blink.state.failingAsks.set(13, new SignInBlocked('slow down'))
    await tick(at(3))
    expect(blink.asked.photoAsks).toEqual([SECOND])
  })
})

describe('The hourly read', () => {
  const at = (minute: number) => new Date(Date.UTC(2026, 11, 18, 16, minute))

  it(`reads at ${CAMERA_READ_MINUTE} past each hour, and not before`, async () => {
    await signIn()
    await show(12, CameraShown.SITE)
    blink.asked.tokensUsed.length = 0
    await runCameraReads(env, {
      blink: blink.client,
      now: at(CAMERA_READ_MINUTE - 1),
    })
    expect(blink.asked.tokensUsed).toEqual([])
    await runCameraReads(env, {
      blink: blink.client,
      now: at(CAMERA_READ_MINUTE),
    })
    expect(blink.asked.tokensUsed).toHaveLength(1)
  })

  it('reads nothing while signed out', async () => {
    await runCameraReads(env, {
      blink: blink.client,
      now: at(CAMERA_READ_MINUTE),
    })
    expect(blink.asked.tokensUsed).toEqual([])
  })

  it('renews the sign-in when it is about to run out, and keeps the new tokens', async () => {
    await signIn()
    now = new Date(NOW.getTime() + 4 * HOUR)
    await readNow()
    expect(blink.asked.refreshes).toBe(1)
    expect(blink.asked.tokensUsed.at(-1)).toBe('access-2')
    const row = await env.DB.prepare(
      'SELECT refresh_token FROM blink_account',
    ).first()
    expect(row).toEqual({ refresh_token: 'refresh-2' })
  })

  it('alerts the operator once when Blink stops taking the sign-in, and stops reading', async () => {
    await signIn()
    now = new Date(NOW.getTime() + 4 * HOUR)
    blink.state.refuseRefresh = true
    expect((await readNow()).status).toBe(400)
    expect((await account()).refused).toBe(true)
    const sent = await alerts()
    expect(sent).toHaveLength(1)
    expect(sent[0].topic).toBe(AdminAlertTopic.CAMERAS)
    expect(JSON.parse(sent[0].message).title).toMatch(/Blink/)
    // The next hours try no more, and alert no more.
    await runCameraReads(env, {
      blink: blink.client,
      now: new Date(Date.UTC(2026, 11, 18, 20, CAMERA_READ_MINUTE)),
    })
    expect(blink.asked.refreshes).toBe(1)
    expect(await alerts()).toHaveLength(1)
    // Signing in again clears it.
    blink.state.refuseRefresh = false
    await signIn()
    expect((await account()).refused).toBe(false)
  })

  it('uses the tokens another read just renewed, rather than ending a good sign-in', async () => {
    await signIn()
    now = new Date(NOW.getTime() + 4 * HOUR)
    // The other read renews first, and Blink no longer takes the old token.
    blink.state.duringRefresh = async () => {
      await env.DB.prepare(
        "UPDATE blink_account SET access_token = 'access-9', refresh_token = 'refresh-9', expires_at = ?",
      )
        .bind(new Date(now.getTime() + 4 * HOUR).toISOString())
        .run()
    }
    blink.state.refuseRefresh = true
    expect((await readNow()).status).toBe(200)
    expect((await account()).refused).toBe(false)
    expect(blink.asked.tokensUsed.at(-1)).toBe('access-9')
    expect(await alerts()).toEqual([])
  })

  it('also counts a read Blink refuses as the sign-in ending', async () => {
    await signIn()
    blink.state.refuseReads = true
    await readNow()
    expect((await account()).refused).toBe(true)
    expect(await alerts()).toHaveLength(1)
  })

  it('renews once when Blink turns down a token early, before calling the sign-in ended', async () => {
    await signIn()
    const list = blink.client.cameras
    let refusals = 1
    blink.client.cameras = async (tokens) => {
      if (refusals-- > 0) throw new SignInRefused('no')
      return list(tokens)
    }
    expect((await readNow()).status).toBe(200)
    expect(blink.asked.refreshes).toBe(1)
    expect((await account()).refused).toBe(false)
    expect(await alerts()).toEqual([])
  })
})

describe('The migration (0035)', () => {
  it("gives phones with the weather check's admin alerts the Blink alert too", async () => {
    const db = fakeD1({ before: '0035_cameras.sql' })
    await db
      .prepare(
        `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
         VALUES ('a', 'k', 'x', '2026-12-01'), ('b', 'k', 'x', '2026-12-01')`,
      )
      .run()
    await db
      .prepare(
        "INSERT INTO push_topic (topic, endpoint) VALUES ('admin', 'a'), ('admin-feedback', 'b')",
      )
      .run()
    db.exec(migration('0035_cameras.sql'))
    const { results } = await db
      .prepare(
        'SELECT topic, endpoint FROM push_topic ORDER BY endpoint, topic',
      )
      .all()
    expect(results).toEqual([
      { topic: 'admin', endpoint: 'a' },
      { topic: AdminAlertTopic.CAMERAS, endpoint: 'a' },
      { topic: 'admin-feedback', endpoint: 'b' },
    ])
  })
})

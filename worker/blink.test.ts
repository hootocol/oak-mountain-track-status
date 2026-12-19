import { describe, expect, it } from 'vitest'
import {
  BLINK_OAUTH,
  BLINK_TIER_INFO,
  BlinkBusy,
  CameraKind,
  CodeRefused,
  SignInBlocked,
  SignInRefused,
  blinkClient,
  codeOf,
  type BlinkTokens,
} from './blink'

interface Sent {
  method: string
  url: URL
  headers: Headers
  body: string
}

const HARDWARE = '7B0B7E52-6B7E-4E0B-9B47-0C1F2A3B4C5D'
const SIGN_IN_PAGE = `<html><head>
<script id="oauth-args" type="application/json">{"csrf-token":"csrf-1","other":1}</script>
</head></html>`
const BACK_TO_APP =
  'immedia-blink://applinks.blink.com/signin/callback?code=the-code&state=x'
const TOKENS = {
  access_token: 'access-1',
  refresh_token: 'refresh-1',
  expires_in: 14_400,
}
const NOW = new Date('2026-12-18T15:00:00Z')

type Answer = (sent: Sent) => Response

/** Blink, answering each `METHOD https://host/path` as given, in turn. */
function blink(replies: Record<string, Answer | Answer[]>) {
  const sent: Sent[] = []
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    const one: Sent = {
      method,
      url,
      headers: new Headers(init.headers),
      body: init.body === undefined ? '' : String(init.body),
    }
    sent.push(one)
    const key = `${method} ${url.origin}${url.pathname}`
    const answers = replies[key]
    const answer = Array.isArray(answers) ? answers.shift() : answers
    return answer ? answer(one) : new Response('no', { status: 404 })
  }
  return {
    sent,
    client: blinkClient(fetcher as typeof fetch, () => NOW),
    to: (key: string) =>
      sent.filter(
        (s) => `${s.method} ${s.url.origin}${s.url.pathname}` === key,
      ),
  }
}

const redirect = (location: string, cookie?: string) => () => {
  const headers = new Headers({ Location: location })
  if (cookie) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 302, headers })
}

const AUTHORIZE = `GET ${BLINK_OAUTH}/oauth/v2/authorize`
const SIGN_IN_GET = `GET ${BLINK_OAUTH}/oauth/v2/signin`
const SIGN_IN_POST = `POST ${BLINK_OAUTH}/oauth/v2/signin`
const VERIFY = `POST ${BLINK_OAUTH}/oauth/v2/2fa/verify`
const TOKEN = `POST ${BLINK_OAUTH}/oauth/token`
const TIER = `GET ${BLINK_TIER_INFO}`
const HOME =
  'GET https://rest-u011.immedia-semi.com/api/v3/accounts/99/homescreen'

/** Blink's sign-in, up to the password: a cookie, then the page with its token. */
const signInPage = () => ({
  [AUTHORIZE]: [
    redirect(`${BLINK_OAUTH}/oauth/v2/signin`, 'session=s1; Path=/; HttpOnly'),
    redirect(BACK_TO_APP),
  ],
  [SIGN_IN_GET]: () =>
    new Response(SIGN_IN_PAGE, {
      headers: { 'Set-Cookie': 'csrf=c1; Path=/' },
    }),
})
const handsOutTokens = {
  [TOKEN]: () => Response.json(TOKENS),
  [TIER]: () => Response.json({ tier: 'u011', account_id: 99 }),
}

const SIGNED_IN: BlinkTokens = {
  accessToken: 'access-1',
  refreshToken: 'refresh-1',
  expiresAt: '2026-12-18T19:00:00.000Z',
  accountId: 99,
  region: 'u011',
  hardwareId: HARDWARE,
}

const base64Url = (bytes: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

describe("Blink's sign-in (user, 2026-12-17)", () => {
  it('signs in with the password alone when Blink asks no code, and keeps only tokens', async () => {
    const { client, to } = blink({
      ...signInPage(),
      [SIGN_IN_POST]: redirect(`${BLINK_OAUTH}/oauth/v2/authorize`),
      ...handsOutTokens,
    })
    expect(
      await client.signIn('me@example.com', 'the-password', HARDWARE),
    ).toEqual({
      tokens: SIGNED_IN,
    })
    const [posted] = to(SIGN_IN_POST)
    const form = new URLSearchParams(posted.body)
    expect(form.get('username')).toBe('me@example.com')
    expect(form.get('password')).toBe('the-password')
    expect(form.get('csrf-token')).toBe('csrf-1')
    // The cookies Blink set on the way, sent back as a browser would.
    expect(posted.headers.get('Cookie')).toBe('session=s1; csrf=c1')
  })

  it("proves it's the same sign-in that started (PKCE): the code's verifier matches its challenge", async () => {
    const { client, to } = blink({
      ...signInPage(),
      [SIGN_IN_POST]: redirect(`${BLINK_OAUTH}/oauth/v2/authorize`),
      ...handsOutTokens,
    })
    await client.signIn('me@example.com', 'the-password', HARDWARE)
    const challenge = to(AUTHORIZE)[0].url.searchParams.get('code_challenge')
    const verifier = new URLSearchParams(to(TOKEN)[0].body).get('code_verifier')
    expect(verifier).toMatch(/^[A-Za-z0-9_-]{43,}$/)
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(verifier!),
    )
    expect(challenge).toBe(base64Url(digest))
    expect(to(AUTHORIZE)[0].url.searchParams.get('hardware_id')).toBe(HARDWARE)
    const token = new URLSearchParams(to(TOKEN)[0].body)
    expect(token.get('code')).toBe('the-code')
    expect(token.get('grant_type')).toBe('authorization_code')
  })

  it('waits for the code Blink sends, keeping no password', async () => {
    const { client, to } = blink({
      ...signInPage(),
      [SIGN_IN_POST]: () =>
        Response.json(
          { tsv_state: 'needed', next_time_in_secs: 60 },
          { status: 202 },
        ),
    })
    const step = await client.signIn('me@example.com', 'the-password', HARDWARE)
    expect('pending' in step).toBe(true)
    if (!('pending' in step)) return
    expect(JSON.stringify(step.pending)).not.toContain('the-password')
    expect(step.pending.csrf).toBe('csrf-1')
    expect(step.pending.cookies).toBe('session=s1; csrf=c1')
    expect(to(TOKEN)).toHaveLength(0)
  })

  it('also waits for a code when Blink answers 412', async () => {
    const { client } = blink({
      ...signInPage(),
      [SIGN_IN_POST]: () => new Response(null, { status: 412 }),
    })
    const step = await client.signIn('me@example.com', 'the-password', HARDWARE)
    expect('pending' in step).toBe(true)
  })

  it('finishes with the code', async () => {
    const first = blink({
      ...signInPage(),
      [SIGN_IN_POST]: () => new Response(null, { status: 412 }),
    })
    const step = await first.client.signIn('me@example.com', 'pw', HARDWARE)
    if (!('pending' in step)) throw new Error('expected a code to be asked')
    const { client, to } = blink({
      [VERIFY]: () =>
        Response.json({ status: 'auth-completed' }, { status: 201 }),
      [AUTHORIZE]: redirect(BACK_TO_APP),
      ...handsOutTokens,
    })
    expect(await client.finishSignIn(step.pending, ' 123456 ')).toEqual(
      SIGNED_IN,
    )
    const verify = new URLSearchParams(to(VERIFY)[0].body)
    expect(verify.get('2fa_code')).toBe('123456')
    expect(verify.get('csrf-token')).toBe('csrf-1')
    expect(to(VERIFY)[0].headers.get('Cookie')).toBe('session=s1; csrf=c1')
    // The verifier from the start of the sign-in, kept with it.
    expect(new URLSearchParams(to(TOKEN)[0].body).get('code_verifier')).toBe(
      step.pending.verifier,
    )
  })

  it('says so when Blink turns down the password', async () => {
    const { client } = blink({
      ...signInPage(),
      [SIGN_IN_POST]: () =>
        Response.json(
          { error_cause: 'invalid_user_credentials' },
          { status: 401 },
        ),
    })
    await expect(
      client.signIn('me@example.com', 'wrong', HARDWARE),
    ).rejects.toBeInstanceOf(SignInRefused)
  })

  it("doesn't blame the password when Blink turns the site away before checking it (user, 2026-12-18)", async () => {
    // Blink's own sign-in page reads a 406 as rate limited, and a 429 too.
    for (const status of [406, 429]) {
      const { client } = blink({
        ...signInPage(),
        [SIGN_IN_POST]: () =>
          new Response(`${status} Not Acceptable`, { status }),
      })
      const failed = await client
        .signIn('me@example.com', 'right', HARDWARE)
        .catch((error: unknown) => error)
      expect(failed).toBeInstanceOf(SignInBlocked)
      expect(String(failed)).toContain(String(status))
    }
  })

  it("doesn't blame the password for a refusal that doesn't say it's the password", async () => {
    const { client } = blink({
      ...signInPage(),
      [SIGN_IN_POST]: () => new Response('', { status: 401 }),
    })
    const failed = await client
      .signIn('me@example.com', 'right', HARDWARE)
      .catch((error: unknown) => error)
    expect(failed).not.toBeInstanceOf(SignInRefused)
    expect(String(failed)).toContain('401')
  })

  it('says so when Blink turns down the code', async () => {
    const { client } = blink({
      [VERIFY]: () => Response.json({ status: 'bad-code' }, { status: 400 }),
    })
    await expect(
      client.finishSignIn(
        {
          cookies: 'session=s1',
          csrf: 'csrf-1',
          verifier: 'v',
          hardwareId: HARDWARE,
        },
        '000000',
      ),
    ).rejects.toBeInstanceOf(CodeRefused)
  })

  it('never takes the sign-in cookies to another site', async () => {
    const { client, sent } = blink({
      [AUTHORIZE]: redirect('https://elsewhere.example/login', 'session=s1'),
    })
    await expect(
      client.signIn('me@example.com', 'the-password', HARDWARE),
    ).rejects.toThrow('another site')
    expect(sent.every((s) => s.url.origin === BLINK_OAUTH)).toBe(true)
  })

  it("doesn't blame the password when Blink won't trade its own code for tokens", async () => {
    const { client } = blink({
      ...signInPage(),
      [SIGN_IN_POST]: redirect(`${BLINK_OAUTH}/oauth/v2/authorize`),
      [TOKEN]: () => new Response('no', { status: 400 }),
    })
    const failed = client
      .signIn('me@example.com', 'the-password', HARDWARE)
      .catch((error: unknown) => error)
    expect(await failed).not.toBeInstanceOf(SignInRefused)
    expect(String(await failed)).toContain("wouldn't trade its sign-in code")
  })

  it("fails plainly when Blink's sign-in page has changed", async () => {
    const { client } = blink({
      [AUTHORIZE]: redirect(`${BLINK_OAUTH}/oauth/v2/signin`),
      [SIGN_IN_GET]: () => new Response('<html>new look</html>'),
    })
    await expect(
      client.signIn('me@example.com', 'pw', HARDWARE),
    ).rejects.toThrow(/sign-in page/)
  })
})

describe('Signing in with your own browser (user, 2026-12-18)', () => {
  it("gives Blink's sign-in address for this site, sending Blink nothing itself", async () => {
    const { client, sent } = blink({})
    const { address, verifier } = await client.browserSignIn(HARDWARE)
    expect(sent).toHaveLength(0)
    const url = new URL(address)
    expect(`${url.origin}${url.pathname}`).toBe(
      `${BLINK_OAUTH}/oauth/v2/authorize`,
    )
    expect(url.searchParams.get('hardware_id')).toBe(HARDWARE)
    expect(url.searchParams.get('client_id')).toBe('ios')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    const digest = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(verifier),
    )
    expect(url.searchParams.get('code_challenge')).toBe(base64Url(digest))
  })

  it("trades the code from the browser's last address for tokens", async () => {
    const { client, to } = blink({ ...handsOutTokens })
    expect(
      await client.finishBrowserSignIn('the-code', 'verifier-1', HARDWARE),
    ).toEqual(SIGNED_IN)
    const traded = new URLSearchParams(to(TOKEN)[0].body)
    expect(traded.get('code')).toBe('the-code')
    expect(traded.get('code_verifier')).toBe('verifier-1')
    expect(traded.get('hardware_id')).toBe(HARDWARE)
    expect(traded.get('grant_type')).toBe('authorization_code')
  })

  it('says the code was turned down when Blink refuses it (used, or too old)', async () => {
    const { client } = blink({
      [TOKEN]: () => new Response('no', { status: 400 }),
    })
    await expect(
      client.finishBrowserSignIn('old-code', 'verifier-1', HARDWARE),
    ).rejects.toBeInstanceOf(CodeRefused)
  })

  it("keeps Blink's reason for turning the code down, and never the code (user, 2026-12-18)", async () => {
    const { client } = blink({
      [TOKEN]: [
        () =>
          Response.json(
            {
              error: 'invalid_grant',
              error_description:
                'The authorization code secret-code has expired',
            },
            { status: 400 },
          ),
        () =>
          new Response(
            '<html><head><title>Attention Required! | Cloudflare</title></head><body>secret-code</body></html>',
            { status: 403, headers: { 'Content-Type': 'text/html' } },
          ),
      ],
    })
    const expired = await client
      .finishBrowserSignIn('secret-code', 'verifier-1', HARDWARE)
      .catch((e: Error) => e)
    expect(expired).toBeInstanceOf(CodeRefused)
    expect((expired as Error).message).toContain('400')
    expect((expired as Error).message).toContain('invalid_grant')
    expect((expired as Error).message).toContain(
      'The authorization code [code] has expired',
    )
    const walled = await client
      .finishBrowserSignIn('secret-code', 'verifier-1', HARDWARE)
      .catch((e: Error) => e)
    expect((walled as Error).message).toContain('403')
    expect((walled as Error).message).toContain(
      'Attention Required! | Cloudflare',
    )
    for (const error of [expired, walled])
      expect((error as Error).message).not.toContain('secret-code')
  })

  it('says Blink blocked the site when its bot protection turns the trade away', async () => {
    const { client } = blink({
      [TOKEN]: () => new Response('406 Not Acceptable', { status: 406 }),
    })
    await expect(
      client.finishBrowserSignIn('the-code', 'verifier-1', HARDWARE),
    ).rejects.toBeInstanceOf(SignInBlocked)
    await expect(client.refresh(SIGNED_IN)).rejects.toBeInstanceOf(
      SignInBlocked,
    )
  })

  it('finds the code in whatever was pasted: the address, or the whole console line', () => {
    expect(codeOf(BACK_TO_APP)).toBe('the-code')
    expect(
      codeOf(
        `Failed to launch '${BACK_TO_APP}' because the scheme does not have a registered handler.`,
      ),
    ).toBe('the-code')
    expect(
      codeOf(
        'Fetch API cannot load immedia-blink://applinks.blink.com/signin/callback?code=a%2Fb. URL scheme "immedia-blink" is not supported.',
      ),
    ).toBe('a/b')
    expect(codeOf('nothing here')).toBeNull()
    expect(codeOf('https://elsewhere.example/?code=sneaky')).toBeNull()
  })
})

describe('Staying signed in', () => {
  it('trades the refresh token for new ones, keeping the account', async () => {
    const { client, to } = blink({
      [TOKEN]: () =>
        Response.json({
          access_token: 'access-2',
          refresh_token: 'refresh-2',
          expires_in: 3600,
        }),
    })
    expect(await client.refresh(SIGNED_IN)).toEqual({
      ...SIGNED_IN,
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      expiresAt: '2026-12-18T16:00:00.000Z',
    })
    const form = new URLSearchParams(to(TOKEN)[0].body)
    expect(form.get('grant_type')).toBe('refresh_token')
    expect(form.get('refresh_token')).toBe('refresh-1')
    expect(form.get('hardware_id')).toBe(HARDWARE)
  })

  it('keeps the old refresh token when Blink sends no new one', async () => {
    const { client } = blink({
      [TOKEN]: () =>
        Response.json({ access_token: 'access-2', expires_in: 3600 }),
    })
    expect((await client.refresh(SIGNED_IN)).refreshToken).toBe('refresh-1')
  })

  it('says the sign-in is over when Blink refuses the refresh token', async () => {
    const { client } = blink({
      [TOKEN]: () => new Response('', { status: 401 }),
    })
    await expect(client.refresh(SIGNED_IN)).rejects.toBeInstanceOf(
      SignInRefused,
    )
  })

  it("doesn't call a busy Blink a lost sign-in", async () => {
    const { client } = blink({
      [TOKEN]: () => new Response('', { status: 503 }),
    })
    const refused = client.refresh(SIGNED_IN)
    await expect(refused).rejects.toThrow(/503/)
    await expect(refused).rejects.not.toBeInstanceOf(SignInRefused)
  })
})

describe("The account's cameras", () => {
  it("lists every camera with its latest photo's address and when it was taken", async () => {
    const { client, to } = blink({
      [HOME]: () =>
        Response.json({
          cameras: [
            {
              id: 11,
              name: 'Gate',
              network_id: 5,
              type: 'catalina',
              // Only the time: the address is built from it.
              thumbnail: '1797606000',
            },
            {
              id: 12,
              name: 'First half',
              network_id: 5,
              type: 'sedona',
              thumbnail:
                '/api/v3/media/accounts/99/networks/5/sedona/12/thumbnail/thumbnail.jpg?ts=1797609600&ext=',
            },
          ],
          owls: [
            {
              id: 21,
              name: 'Second half',
              network_id: 6,
              type: 'owl',
              // The old kind: an address without the .jpg.
              thumbnail:
                '/media/production/account/99/network/6/owl/21/thumb_1',
            },
            {
              id: 22,
              name: 'Shed',
              network_id: 6,
              type: 'owl',
              thumbnail: null,
            },
          ],
          doorbells: [],
        }),
    })
    expect(await client.cameras(SIGNED_IN)).toEqual([
      {
        id: 11,
        networkId: 5,
        name: 'Gate',
        photo:
          '/api/v3/media/accounts/99/networks/5/catalina/11/thumbnail/thumbnail.jpg?ts=1797606000&ext=',
        takenAt: '2026-12-18T15:00:00.000Z',
        kind: CameraKind.CAMERA,
      },
      {
        id: 12,
        networkId: 5,
        name: 'First half',
        photo:
          '/api/v3/media/accounts/99/networks/5/sedona/12/thumbnail/thumbnail.jpg?ts=1797609600&ext=',
        takenAt: '2026-12-18T16:00:00.000Z',
        kind: CameraKind.CAMERA,
      },
      {
        id: 21,
        networkId: 6,
        name: 'Second half',
        photo: '/media/production/account/99/network/6/owl/21/thumb_1.jpg',
        takenAt: null,
        kind: CameraKind.MINI,
      },
      {
        id: 22,
        networkId: 6,
        name: 'Shed',
        photo: null,
        takenAt: null,
        kind: CameraKind.MINI,
      },
    ])
    expect(to(HOME)[0].headers.get('Authorization')).toBe('Bearer access-1')
  })

  it('asks each kind of camera for a new photo at its own address, as the Blink app does (user, 2026-12-18)', async () => {
    const BASE = 'POST https://rest-u011.immedia-semi.com'
    const CAMERA = `${BASE}/network/5/camera/11/thumbnail`
    const MINI = `${BASE}/api/v1/accounts/99/networks/6/owls/21/thumbnail`
    const DOORBELL = `${BASE}/api/v1/accounts/99/networks/7/doorbells/31/thumbnail`
    const { client, to } = blink({
      [CAMERA]: () => Response.json({ id: 1, network_id: 5 }),
      [MINI]: () => Response.json({ id: 2, network_id: 6 }),
      [DOORBELL]: () => Response.json({ id: 3, network_id: 7 }),
    })
    await client.askForPhoto(SIGNED_IN, {
      id: 11,
      networkId: 5,
      kind: CameraKind.CAMERA,
    })
    await client.askForPhoto(SIGNED_IN, {
      id: 21,
      networkId: 6,
      kind: CameraKind.MINI,
    })
    await client.askForPhoto(SIGNED_IN, {
      id: 31,
      networkId: 7,
      kind: CameraKind.DOORBELL,
    })
    for (const address of [CAMERA, MINI, DOORBELL]) {
      expect(to(address)).toHaveLength(1)
      expect(to(address)[0].headers.get('Authorization')).toBe(
        'Bearer access-1',
      )
    }
  })

  it('says the camera is busy when Blink answers 409 (2026-12-18)', async () => {
    const { client } = blink({
      'POST https://rest-u011.immedia-semi.com/network/5/camera/11/thumbnail':
        () => new Response(null, { status: 409 }),
    })
    await expect(
      client.askForPhoto(SIGNED_IN, {
        id: 11,
        networkId: 5,
        kind: CameraKind.CAMERA,
      }),
    ).rejects.toBeInstanceOf(BlinkBusy)
  })

  it('says the sign-in is over when Blink refuses a photo request', async () => {
    const { client } = blink({
      'POST https://rest-u011.immedia-semi.com/network/5/camera/11/thumbnail':
        () => new Response(null, { status: 401 }),
    })
    await expect(
      client.askForPhoto(SIGNED_IN, {
        id: 11,
        networkId: 5,
        kind: CameraKind.CAMERA,
      }),
    ).rejects.toBeInstanceOf(SignInRefused)
  })

  it('reads a photo from Blink with the sign-in', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 9])
    const { client, to } = blink({
      'GET https://rest-u011.immedia-semi.com/media/x/thumb.jpg': () =>
        new Response(jpeg, { headers: { 'Content-Type': 'image/jpeg' } }),
    })
    const photo = await client.photo(SIGNED_IN, '/media/x/thumb.jpg')
    expect(photo.contentType).toBe('image/jpeg')
    expect([...photo.bytes]).toEqual([...jpeg])
    expect(
      to(
        'GET https://rest-u011.immedia-semi.com/media/x/thumb.jpg',
      )[0].headers.get('Authorization'),
    ).toBe('Bearer access-1')
  })

  it("never sends the sign-in anywhere but the account's Blink server", async () => {
    const { client, sent } = blink({})
    await expect(
      client.photo(SIGNED_IN, 'https://elsewhere.example.com/thumb.jpg'),
    ).rejects.toThrow()
    await expect(
      client.photo(SIGNED_IN, '//elsewhere.example.com/x'),
    ).rejects.toThrow()
    expect(sent).toHaveLength(0)
  })

  it('turns down a photo that is not a picture', async () => {
    const { client } = blink({
      'GET https://rest-u011.immedia-semi.com/media/x/thumb.jpg': () =>
        new Response('<html>', { headers: { 'Content-Type': 'text/html' } }),
    })
    await expect(
      client.photo(SIGNED_IN, '/media/x/thumb.jpg'),
    ).rejects.toThrow()
  })

  it('says the sign-in is over when Blink refuses it', async () => {
    const { client } = blink({
      [HOME]: () => new Response('', { status: 401 }),
    })
    await expect(client.cameras(SIGNED_IN)).rejects.toBeInstanceOf(
      SignInRefused,
    )
  })
})

const SERVER = 'https://rest-u011.immedia-semi.com'
const NOTIFICATIONS = `${SERVER}/api/v1/accounts/99/notifications/configuration`
const CLIPS = `${SERVER}/api/v4/accounts/99/media`

describe("The account's motion clips and their alert setting (D47)", () => {
  it("reads the account's notification settings as Blink gives them", async () => {
    const given = { motion: false, low_battery: true, doorbell: true }
    const { client, to } = blink({
      [`GET ${NOTIFICATIONS}`]: () => Response.json({ notifications: given }),
    })
    expect(await client.notifications(SIGNED_IN)).toEqual(given)
    expect(to(`GET ${NOTIFICATIONS}`)[0].headers.get('Authorization')).toBe(
      'Bearer access-1',
    )
  })

  it("fails plainly when Blink's notification settings aren't as expected", async () => {
    const { client } = blink({
      [`GET ${NOTIFICATIONS}`]: () => Response.json({ something: 1 }),
    })
    await expect(client.notifications(SIGNED_IN)).rejects.toThrow(
      "notification settings weren't as expected",
    )
  })

  it("says Blink's bot protection blocked a read, not that it failed (review)", async () => {
    const { client } = blink({
      [`GET ${NOTIFICATIONS}`]: [
        () => new Response('', { status: 406 }),
        () => new Response('', { status: 429 }),
      ],
    })
    await expect(client.notifications(SIGNED_IN)).rejects.toBeInstanceOf(
      SignInBlocked,
    )
    await expect(client.notifications(SIGNED_IN)).rejects.toBeInstanceOf(
      SignInBlocked,
    )
  })

  it("says where Blink sent a clip, without the address's query (review)", async () => {
    const address = '/api/v2/accounts/99/media/clip/501.mp4'
    const { client, sent } = blink({
      [`GET ${SERVER}${address}`]: redirect(
        'https://videos.example.com/501.mp4?signature=secret',
      ),
    })
    const failed = client.clip(SIGNED_IN, address)
    await expect(failed).rejects.toThrow('videos.example.com')
    await expect(client.clip(SIGNED_IN, address)).rejects.not.toThrow('secret')
    // Nothing goes to the other site with the sign-in.
    expect(sent.every((s) => s.url.origin === SERVER)).toBe(true)
  })

  it('turns down a clip too big for the Worker to hold, by its size or as it comes (review)', async () => {
    const address = '/api/v2/accounts/99/media/clip/501.mp4'
    const big = 60_000_000
    const { client } = blink({
      [`GET ${SERVER}${address}`]: [
        () =>
          new Response('', {
            headers: {
              'Content-Type': 'video/mp4',
              'Content-Length': String(big),
            },
          }),
        () =>
          new Response(
            new ReadableStream({
              pull(controller) {
                controller.enqueue(new Uint8Array(10_000_000))
              },
            }),
            { headers: { 'Content-Type': 'video/mp4' } },
          ),
      ],
    })
    await expect(client.clip(SIGNED_IN, address)).rejects.toThrow('too big')
    await expect(client.clip(SIGNED_IN, address)).rejects.toThrow('too big')
  })

  it('sends the notification settings back to Blink as JSON, with the sign-in', async () => {
    const settings = { motion: true, low_battery: true }
    const { client, to } = blink({
      [`POST ${NOTIFICATIONS}`]: () => Response.json({ message: 'ok' }),
    })
    await client.setNotifications(SIGNED_IN, settings)
    const [sent] = to(`POST ${NOTIFICATIONS}`)
    expect(JSON.parse(sent.body)).toEqual({ notifications: settings })
    expect(sent.headers.get('Content-Type')).toBe('application/json')
    expect(sent.headers.get('Authorization')).toBe('Bearer access-1')
  })

  it('says the sign-in is over when Blink refuses a change', async () => {
    const { client } = blink({
      [`POST ${NOTIFICATIONS}`]: () => new Response('', { status: 401 }),
    })
    await expect(
      client.setNotifications(SIGNED_IN, { motion: true }),
    ).rejects.toBeInstanceOf(SignInRefused)
  })

  it('lists the clips recorded since a time, with their camera, time and source', async () => {
    const { client, to } = blink({
      [`POST ${CLIPS}`]: () =>
        Response.json({
          media: [
            {
              id: 501,
              created_at: '2026-12-18T14:03:11+00:00',
              deleted: false,
              device_id: 11,
              device_name: 'Gate',
              source: 'pir',
              media: '/api/v2/accounts/99/media/clip/501.mp4',
            },
            {
              id: 502,
              created_at: '2026-12-18T15:00:00+00:00',
              deleted: true,
              partial: true,
              device_name: 'Shed',
              media: '/api/v2/accounts/99/media/clip/502.mp4',
            },
            { id: 'not a clip' },
          ],
        }),
    })
    expect(await client.clips(SIGNED_IN, '2026-12-11T00:00:00.000Z')).toEqual([
      {
        id: '501',
        cameraId: 11,
        camera: 'Gate',
        createdAt: '2026-12-18T14:03:11.000Z',
        source: 'pir',
        address: '/api/v2/accounts/99/media/clip/501.mp4',
        deleted: false,
        partial: false,
      },
      {
        id: '502',
        cameraId: null,
        camera: 'Shed',
        createdAt: '2026-12-18T15:00:00.000Z',
        source: null,
        address: '/api/v2/accounts/99/media/clip/502.mp4',
        deleted: true,
        partial: true,
      },
    ])
    const [sent] = to(`POST ${CLIPS}`)
    // As Blink's own app writes the time.
    expect(sent.url.searchParams.get('start_time')).toBe(
      '2026-12-11T00:00:00+0000',
    )
    expect(sent.url.searchParams.has('pagination_key')).toBe(false)
  })

  it("takes a clip's video as a full web address too, as Blink's current list gives it (user, 2026-12-18)", async () => {
    const { client } = blink({
      [`POST ${CLIPS}`]: () =>
        Response.json({
          media: [
            {
              id: 503,
              created_at: '2026-12-18T14:03:11+00:00',
              device_id: 11,
              device_name: 'Gate',
              media:
                'https://rest-u011.immedia-semi.com/api/v2/accounts/99/media/clip/503.mp4?sig=abc',
            },
            // Not a secure web address, or not one at all: left out.
            {
              id: 505,
              created_at: '2026-12-18T14:03:11+00:00',
              media: 'http://rest-u011.immedia-semi.com/clip/505.mp4',
            },
            {
              id: 504,
              created_at: '2026-12-18T14:03:11+00:00',
              media: 'clip/504.mp4',
            },
          ],
        }),
    })
    const clips = await client.clips(SIGNED_IN, '2026-12-11T00:00:00.000Z')
    // Read from the account's own Blink server, as blinkpy does: the
    // sign-in never goes to another host.
    expect(clips.map((c) => [c.id, c.address])).toEqual([
      ['503', '/api/v2/accounts/99/media/clip/503.mp4?sig=abc'],
    ])
  })

  it("describes Blink's list by its fields' names and kinds alone, never their values (user, 2026-12-18)", async () => {
    const { client, to } = blink({
      [`POST ${CLIPS}`]: () =>
        Response.json({
          limit: 25,
          pagination_key: 'secret-key-abc',
          media: [
            {
              id: 503,
              created_at: '2026-12-18T14:03:11+00:00',
              deleted: false,
              // A colon in it isn't an address: none of it is said.
              device_name: 'Smith:Gate',
              media: 'https://rest-u011.immedia-semi.com/clip/503.mp4?sig=xyz',
              thumbnail: '/api/v3/thumb/503',
              tags: ['a'],
              extra: null,
            },
            { id: 'not a clip' },
          ],
        }),
    })
    const said = await client.clipListing(SIGNED_IN, '2026-12-11T00:00:00.000Z')
    expect(said).toBe(
      'Read 1 of 2 entries. Blink sent limit: number, pagination_key: text, media: list of 2. The first entry: id: number, created_at: date, deleted: true/false, device_name: text, media: https address, thumbnail: path, tags: list of 1, extra: empty.',
    )
    // Nothing Blink sent is in it: no address, key or name.
    for (const value of ['sig=xyz', 'secret-key-abc', 'mith', 'Gate', '503'])
      expect(said).not.toContain(value)
    // Asked as the list is: one page, from the same time.
    const [sent] = to(`POST ${CLIPS}`)
    expect(sent.url.searchParams.get('start_time')).toBe(
      '2026-12-11T00:00:00+0000',
    )
  })

  it("says what Blink sent when it isn't a list of clips", async () => {
    const { client } = blink({
      [`POST ${CLIPS}`]: () => Response.json({ clips: [], next: 'x' }),
    })
    expect(
      await client.clipListing(SIGNED_IN, '2026-12-11T00:00:00.000Z'),
    ).toBe('Read 0 of 0 entries. Blink sent clips: list of 0, next: text.')
  })

  it("keeps Blink's clip numbers exactly, however long (user, 2026-12-18)", async () => {
    // Too big for a JavaScript number: read as one, it comes out wrong.
    const { client } = blink({
      [`POST ${CLIPS}`]: () =>
        new Response(
          '{"media":[{"id":1739213827381239812,"created_at":"2026-12-18T14:03:11+00:00","device_id":11,"device_name":"Gate","media":"/clip/1.mp4"},{"id":"77","created_at":"2026-12-18T14:03:11+00:00","media":"/clip/2.mp4"},{"id":1.5,"created_at":"2026-12-18T14:03:11+00:00","media":"/clip/3.mp4"}]}',
          { headers: { 'Content-Type': 'application/json' } },
        ),
    })
    const clips = await client.clips(SIGNED_IN, '2026-12-11T00:00:00.000Z')
    expect(clips.map((c) => c.id)).toEqual(['1739213827381239812', '77'])
    expect(clips[0].cameraId).toBe(11)
  })

  it('leaves out a clip number the site could not keep: past the largest, or written with a leading 0', async () => {
    const entry = (id: string) =>
      `{"id":${id},"created_at":"2026-12-18T14:03:11+00:00","media":"/clip/${id.length}.mp4"}`
    const { client } = blink({
      [`POST ${CLIPS}`]: () =>
        new Response(
          `{"media":[${entry('9223372036854775807')},${entry('9223372036854775808')},${entry('"0123"')},${entry('0')}]}`,
          { headers: { 'Content-Type': 'application/json' } },
        ),
    })
    const clips = await client.clips(SIGNED_IN, '2026-12-11T00:00:00.000Z')
    expect(clips.map((c) => c.id)).toEqual(['9223372036854775807', '0'])
  })

  it('follows a page key Blink gives as a number', async () => {
    const page = (id: number, key?: number) => () =>
      Response.json({
        media: [
          {
            id,
            created_at: '2026-12-18T14:00:00+00:00',
            media: `/clip/${id}.mp4`,
          },
        ],
        ...(key ? { pagination_key: key } : {}),
      })
    const { client, to } = blink({ [`POST ${CLIPS}`]: [page(1, 42), page(2)] })
    const clips = await client.clips(SIGNED_IN, '2026-12-11T00:00:00.000Z')
    expect(clips.map((c) => c.id)).toEqual(['1', '2'])
    expect(
      to(`POST ${CLIPS}`).map((s) => s.url.searchParams.get('pagination_key')),
    ).toEqual([null, '42'])
  })

  it("follows Blink's pages of clips, and stops when it gives no new page", async () => {
    const page = (id: number, key?: string) => () =>
      Response.json({
        media: [
          {
            id,
            created_at: '2026-12-18T14:00:00+00:00',
            media: `/api/v2/accounts/99/media/clip/${id}.mp4`,
          },
        ],
        ...(key ? { pagination_key: key } : {}),
      })
    const { client, to } = blink({
      [`POST ${CLIPS}`]: [page(1, 'next-1'), page(2, 'next-1'), page(3)],
    })
    const clips = await client.clips(SIGNED_IN, '2026-12-11T00:00:00.000Z')
    // The second page gave back the key it was asked with: no further page.
    expect(clips.map((c) => c.id)).toEqual(['1', '2'])
    expect(
      to(`POST ${CLIPS}`).map((s) => s.url.searchParams.get('pagination_key')),
    ).toEqual([null, 'next-1'])
  })

  it('downloads a clip as the video it is, and turns down anything else', async () => {
    const mp4 = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112])
    const address = '/api/v2/accounts/99/media/clip/501.mp4'
    const { client } = blink({
      [`GET ${SERVER}${address}`]: [
        () => new Response(mp4, { headers: { 'Content-Type': 'video/mp4' } }),
        () =>
          new Response('<html>', { headers: { 'Content-Type': 'text/html' } }),
      ],
    })
    const clip = await client.clip(SIGNED_IN, address)
    expect(clip.contentType).toBe('video/mp4')
    expect([...clip.bytes]).toEqual([...mp4])
    await expect(client.clip(SIGNED_IN, address)).rejects.toThrow()
  })
})

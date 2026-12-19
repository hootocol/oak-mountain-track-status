import { isClipId } from '../shared/fence'
import { ContentType, Header, Method, bearer } from '../shared/http'

/**
 * The track's Blink cameras (user, 2026-12-17; PLAN D45). Blink has no
 * public API: this signs in and reads as Blink's own app does, the way the
 * open-source blinkpy library (behind Home Assistant's Blink support) does
 * it, as of blinkpy 0.26.0 (December 2026). Amazon changes it now and then,
 * so a failure here is expected some day, and nothing on the site depends
 * on it: the track photos just stop until this is updated.
 *
 * Signing in is a web sign-in with PKCE: the password goes to Blink only,
 * once, and is never kept; what's kept is the tokens it hands back.
 */
export const BLINK_OAUTH = 'https://api.oauth.blink.com'
/** Which of Blink's servers holds the account, and its number. */
export const BLINK_TIER_INFO =
  'https://rest-prod.immedia-semi.com/api/v1/users/tier_info'
const AUTHORIZE = `${BLINK_OAUTH}/oauth/v2/authorize`
const SIGN_IN = `${BLINK_OAUTH}/oauth/v2/signin`
const VERIFY = `${BLINK_OAUTH}/oauth/v2/2fa/verify`
const TOKEN = `${BLINK_OAUTH}/oauth/token`
/** Where Blink's sign-in sends its code: Blink's app, which isn't here. */
const BACK_TO_APP = 'immedia-blink://applinks.blink.com/signin/callback'
const CLIENT = 'ios'
const SCOPE = 'client'
/** The sign-in pages expect Blink's iPhone app's browser; its token calls, the app. */
const BROWSER =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1'
const APP = 'Blink/2511191620 CFNetwork/3860.200.71 Darwin/25.1.0'
const FORM = 'application/x-www-form-urlencoded'
const BLINK_TIMEOUT_MS = 15_000
/** Redirects followed on a sign-in page before giving up. */
const MOST_HOPS = 10
/** A token Blink doesn't say the life of lasts an hour, as blinkpy takes it. */
const DEFAULT_LIFE_S = 3600
/** Photos come as these; anything else is turned down. */
const PICTURES = new Set(['image/jpeg', 'image/png'])
/** Clips come as this; anything else is turned down. */
const VIDEOS = new Set<string>([ContentType.MP4])
/** More than a Worker should hold at once: a photo or clip this big is turned down. */
const MOST_MEDIA_BYTES = 50_000_000
/**
 * The most pages of clips read at once, as blinkpy does: a week's are far
 * fewer. A test fence alert reads 30 days: past these pages, some of those
 * clips may be left out.
 */
const MOST_CLIP_PAGES = 9
const JSON_TYPE = 'application/json'

/** What a sign-in gives, and all reading the cameras needs. */
export interface BlinkTokens {
  accessToken: string
  refreshToken: string
  /** When the access token runs out, as an ISO time. */
  expiresAt: string
  accountId: number
  /** The account's Blink server: `rest-<region>.immedia-semi.com`. */
  region: string
  /** This site, as one device to Blink: a UUID, kept from one sign-in to the next. */
  hardwareId: string
}

/** A sign-in waiting for the code Blink sent: no password in it. */
export interface PendingSignIn {
  cookies: string
  csrf: string
  verifier: string
  hardwareId: string
}

export type SignInStep = { tokens: BlinkTokens } | { pending: PendingSignIn }

/**
 * The kinds of Blink camera, as the Blink app asks them for a new photo
 * (blinkpy's request_new_image; user, 2026-12-18).
 */
export const CameraKind = {
  /** An Outdoor or Indoor camera, on a sync module. */
  CAMERA: 'camera',
  /** A Mini (Blink calls them owls). */
  MINI: 'mini',
  /** A Video Doorbell (Blink calls them lotus). */
  DOORBELL: 'doorbell',
} as const
export type CameraKind = (typeof CameraKind)[keyof typeof CameraKind]

/** What asking a camera for a new photo needs. */
export interface PhotoAsk {
  id: number
  networkId: number
  kind: CameraKind
}

/** One camera, as Blink lists it. */
export interface BlinkCamera {
  id: number
  networkId: number
  kind: CameraKind
  name: string
  /** Its latest photo's address on the account's Blink server; null with none. */
  photo: string | null
  /** When that photo was taken, when Blink says. */
  takenAt: string | null
}

export interface BlinkPhoto {
  bytes: Uint8Array
  contentType: string
}

/**
 * The account's notification settings, as Blink names them: which of its
 * alerts the operator's phone gets. Motion Clip is one of them (D47).
 */
export type BlinkNotifications = Record<string, unknown>

/** One clip a camera recorded, as Blink lists it (D47). */
export interface BlinkClip {
  /** Blink's number for it, as its digits (isClipId): it can be too long for a number. */
  id: string
  /** The camera's id, as on the home screen; null when Blink doesn't say. */
  cameraId: number | null
  camera: string
  createdAt: string
  /** What made it, as Blink says (motion, or a Live View save); null when not said. */
  source: string | null
  /** The video's address on the account's Blink server. */
  address: string
  deleted: boolean
  /** Blink is still uploading it, so it may not play whole yet. */
  partial: boolean
}

/** Blink turned down the password, or no longer takes the sign-in. */
export class SignInRefused extends Error {}
/** Blink turned down the code it sent. */
export class CodeRefused extends Error {}
/** Blink turned the sign-in away before checking the password. */
export class SignInBlocked extends Error {}

/**
 * Blink's 409: the sync module is still busy with a request before
 * (2026-12-18: asking three cameras on one at once got two of these).
 */
export class BlinkBusy extends Error {}

export interface Blink {
  signIn(
    email: string,
    password: string,
    hardwareId: string,
  ): Promise<SignInStep>
  finishSignIn(pending: PendingSignIn, code: string): Promise<BlinkTokens>
  /**
   * Blink's sign-in address for the operator's own browser, which Blink's
   * bot protection lets through (user, 2026-12-18); the verifier stays here.
   */
  browserSignIn(
    hardwareId: string,
  ): Promise<{ address: string; verifier: string }>
  /** Trades the code from the browser's last address for tokens. */
  finishBrowserSignIn(
    code: string,
    verifier: string,
    hardwareId: string,
  ): Promise<BlinkTokens>
  refresh(tokens: BlinkTokens): Promise<BlinkTokens>
  cameras(tokens: BlinkTokens): Promise<BlinkCamera[]>
  photo(tokens: BlinkTokens, address: string): Promise<BlinkPhoto>
  notifications(tokens: BlinkTokens): Promise<BlinkNotifications>
  setNotifications(
    tokens: BlinkTokens,
    settings: BlinkNotifications,
  ): Promise<void>
  /** The clips recorded since `since` (an ISO time), newest first as Blink lists them. */
  clips(tokens: BlinkTokens, since: string): Promise<BlinkClip[]>
  clip(tokens: BlinkTokens, address: string): Promise<BlinkPhoto>
  /**
   * The first page of Blink's list of clips since `since`, described by its
   * fields' names and kinds alone (never their values), for working out why
   * no clip was read (user, 2026-12-18).
   */
  clipListing(tokens: BlinkTokens, since: string): Promise<string>
  /**
   * Asks a camera to take a new photo; the next read of the cameras gets
   * it. Blink answers at once, and the camera takes it soon after.
   */
  askForPhoto(tokens: BlinkTokens, camera: PhotoAsk): Promise<void>
}

/** The kinds of camera on Blink's home screen, and what each is called in a photo's address. */
const KINDS = [
  { key: 'cameras', type: 'catalina', kind: CameraKind.CAMERA },
  { key: 'owls', type: 'owl', kind: CameraKind.MINI },
  { key: 'doorbells', type: 'lotus', kind: CameraKind.DOORBELL },
] as const

/** Where a camera is asked for a new photo, by its kind (blinkpy's). */
function photoAskAddress(accountId: number, camera: PhotoAsk): string {
  const { id, networkId, kind } = camera
  const network = `/api/v1/accounts/${accountId}/networks/${networkId}`
  switch (kind) {
    case CameraKind.MINI:
      return `${network}/owls/${id}/thumbnail`
    case CameraKind.DOORBELL:
      return `${network}/doorbells/${id}/thumbnail`
    case CameraKind.CAMERA:
      return `/network/${networkId}/camera/${id}/thumbnail`
  }
}

const REDIRECTS = new Set([301, 302, 303, 307, 308])
const REFUSED = new Set([401, 403])
const BUSY = 409
/** Blink's sign-in turning a client away before it checks the password. */
const BLOCKED = new Set([406, 429])
/** Blink's own word for a wrong email or password. */
const WRONG_PASSWORD = 'invalid_user_credentials'

/** Cookies a browser would keep, sent back as one header. */
class CookieJar {
  private readonly cookies = new Map<string, string>()
  constructor(saved = '') {
    for (const pair of saved.split('; ')) {
      const at = pair.indexOf('=')
      if (at > 0) this.cookies.set(pair.slice(0, at), pair.slice(at + 1))
    }
  }
  keep(response: Response) {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';')
      const at = pair.indexOf('=')
      if (at > 0)
        this.cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim())
    }
  }
  toString() {
    return [...this.cookies]
      .map(([name, value]) => `${name}=${value}`)
      .join('; ')
  }
}

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '')

/** PKCE: a secret for this sign-in, and the hash Blink checks it against. */
async function pkce() {
  const verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)))
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  )
  return { verifier, challenge: base64Url(new Uint8Array(digest)) }
}

/** Blink's sign-in address, as Blink's iPhone app opens it. */
function authorizeAddress(challenge: string, hardwareId: string) {
  const query = new URLSearchParams({
    app_brand: 'blink',
    app_version: '50.1',
    client_id: CLIENT,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    device_brand: 'Apple',
    device_model: 'iPhone16,1',
    device_os_version: '26.1',
    hardware_id: hardwareId,
    redirect_uri: BACK_TO_APP,
    response_type: 'code',
    scope: SCOPE,
  })
  return `${AUTHORIZE}?${query}`
}

/**
 * The code in the address Blink's sign-in ends at, from whatever the
 * operator pasted: the address, or the browser's whole console line with it.
 * Null with no such address.
 */
export function codeOf(pasted: string): string | null {
  const at = pasted.indexOf(`${BACK_TO_APP}?`)
  if (at === -1) return null
  // The address ends at a space or quote; a console line then adds a full stop.
  const rest = pasted.slice(at + BACK_TO_APP.length + 1)
  const end = rest.search(/[\s'"<>]/)
  const query = (end === -1 ? rest : rest.slice(0, end)).replace(/[.,;)]+$/, '')
  return new URLSearchParams(query).get('code') || null
}

/** Longest piece of Blink's reason kept: enough to read, never a page. */
const REASON_CHARS = 120

/**
 * Why Blink turned a request down, to tell bot protection from an old code
 * (user, 2026-12-18): the status, then its JSON `error` and
 * `error_description`, or the title of the page it sent instead.
 */
async function refusalOf(response: Response): Promise<string> {
  const body = await response.text().catch(() => '')
  let why: string[] = []
  try {
    const said = JSON.parse(body) as Record<string, unknown>
    why = [said.error, said.error_description].filter(
      (part): part is string => typeof part === 'string',
    )
  } catch {
    const title = /<title>([^<]*)<\/title>/i.exec(body)?.[1]
    if (title) why = [title.trim()]
  }
  return [String(response.status), ...why]
    .map((part) => part.slice(0, REASON_CHARS))
    .join(': ')
}

/** The page's sign-in token, from the JSON in its `oauth-args` script. */
function csrfOf(html: string): string | null {
  const script = /<script[^>]*id="oauth-args"[^>]*>([\s\S]*?)<\/script>/.exec(
    html,
  )?.[1]
  if (!script) return null
  try {
    const token: unknown = (JSON.parse(script) as Record<string, unknown>)[
      'csrf-token'
    ]
    return typeof token === 'string' && token !== '' ? token : null
  } catch {
    return null
  }
}

/** The time in a photo's address (`ts=`, in seconds), as an ISO time. */
function takenAtOf(address: string): string | null {
  const seconds = /[?&]ts=([0-9]{9,11})(?:&|$)/.exec(address)?.[1]
  return seconds ? new Date(Number(seconds) * 1000).toISOString() : null
}

/** A camera's latest photo's address, from what the home screen gives. */
function photoOf(
  thumbnail: unknown,
  type: string,
  accountId: number,
  networkId: number,
  id: number,
): string | null {
  const given = typeof thumbnail === 'number' ? String(thumbnail) : thumbnail
  if (typeof given !== 'string' || given === '') return null
  // Only the time: the address is built from it.
  if (/^[0-9]+$/.test(given))
    return `/api/v3/media/accounts/${accountId}/networks/${networkId}/${type}/${id}/thumbnail/thumbnail.jpg?ts=${given}&ext=`
  if (!given.startsWith('/') || given.startsWith('//')) return null
  // The old kind is an address without its ending.
  return given.includes('?') ? given : `${given}.jpg`
}

const numberOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isSafeInteger(value)
    ? value
    : typeof value === 'string' && /^[0-9]+$/.test(value)
      ? Number(value)
      : null

export function blinkClient(
  fetcher: typeof fetch = fetch,
  now: () => Date = () => new Date(),
): Blink {
  /** One request, its redirects not followed, its cookies kept. */
  const send = async (url: string, init: RequestInit, jar?: CookieJar) => {
    const headers = new Headers(init.headers)
    const cookies = jar?.toString()
    if (cookies) headers.set('Cookie', cookies)
    const response = await fetcher(url, {
      ...init,
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(BLINK_TIMEOUT_MS),
    })
    jar?.keep(response)
    return response
  }

  /** A sign-in page, following redirects as a browser does, keeping cookies on the way. */
  const page = async (start: string, jar: CookieJar) => {
    let url = start
    for (let hop = 0; hop < MOST_HOPS; hop++) {
      const response = await send(url, { headers: pageHeaders() }, jar)
      const location = response.headers.get('Location')
      if (!REDIRECTS.has(response.status) || location === null) return response
      const next = new URL(location, url)
      // The sign-in's cookies go to Blink alone, never to a host it sends us on to.
      if (next.origin !== BLINK_OAUTH)
        throw new Error("Blink's sign-in sent us to another site.")
      url = next.toString()
    }
    throw new Error("Blink's sign-in sent too many redirects.")
  }

  const pageHeaders = () => ({
    [Header.USER_AGENT]: BROWSER,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
    'Accept-Language': 'en-US,en;q=0.9',
  })
  const postHeaders = () => ({
    [Header.USER_AGENT]: BROWSER,
    Accept: '*/*',
    [Header.CONTENT_TYPE]: FORM,
    [Header.ORIGIN]: BLINK_OAUTH,
    Referer: SIGN_IN,
  })

  /** Takes the code from the end of Blink's sign-in, and trades it. */
  const tokensFor = async (
    jar: CookieJar,
    verifier: string,
    hardwareId: string,
  ): Promise<BlinkTokens> => {
    const back = await send(
      AUTHORIZE,
      {
        headers: {
          [Header.USER_AGENT]: BROWSER,
          Accept: '*/*',
          Referer: SIGN_IN,
        },
      },
      jar,
    )
    const location = back.headers.get('Location') ?? ''
    const code = REDIRECTS.has(back.status)
      ? new URL(location, AUTHORIZE).searchParams.get('code')
      : null
    if (!code) throw new Error("Blink's sign-in gave no code to trade.")
    // Turned down here, it's not the password or code (those were taken):
    // Blink changed something, so it isn't reported as either.
    return tokensForCode(code, verifier, hardwareId).catch((error: unknown) => {
      throw error instanceof SignInRefused
        ? new Error("Blink wouldn't trade its sign-in code for tokens.")
        : error
    })
  }

  /** Trades a sign-in code for tokens, then finds the account. */
  const tokensForCode = async (
    code: string,
    verifier: string,
    hardwareId: string,
  ): Promise<BlinkTokens> => {
    const given = await token(
      new URLSearchParams({
        app_brand: 'blink',
        client_id: CLIENT,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        hardware_id: hardwareId,
        redirect_uri: BACK_TO_APP,
        scope: SCOPE,
      }),
    )
    const tier = await send(BLINK_TIER_INFO, {
      headers: {
        [Header.AUTHORIZATION]: bearer(given.accessToken),
        [Header.USER_AGENT]: APP,
      },
    })
    if (!tier.ok)
      throw new Error(`Blink's account lookup answered ${tier.status}.`)
    const { tier: region, account_id } = await tier.json<{
      tier?: unknown
      account_id?: unknown
    }>()
    const accountId = numberOf(account_id)
    if (
      typeof region !== 'string' ||
      !/^[a-z0-9-]+$/.test(region) ||
      accountId === null
    )
      throw new Error("Blink's account lookup gave no account.")
    if (given.refreshToken === null)
      throw new Error("Blink's sign-in gave no refresh token.")
    return {
      accessToken: given.accessToken,
      refreshToken: given.refreshToken,
      expiresAt: given.expiresAt,
      accountId,
      region,
      hardwareId,
    }
  }

  /** Blink's token endpoint: a new access token, and maybe a new refresh token. */
  const token = async (form: URLSearchParams) => {
    const response = await send(TOKEN, {
      method: Method.POST,
      headers: {
        [Header.USER_AGENT]: APP,
        [Header.CONTENT_TYPE]: FORM,
        Accept: '*/*',
      },
      body: form.toString(),
    })
    if (BLOCKED.has(response.status))
      throw new SignInBlocked(
        `Blink turned the site away (${response.status}) when asked for tokens.`,
      )
    if (REFUSED.has(response.status) || response.status === 400)
      throw new SignInRefused(
        `Blink turned the token request down (${await refusalOf(response)}).`,
      )
    if (!response.ok)
      throw new Error(`Blink's sign-in answered ${response.status}.`)
    const given = await response.json<{
      access_token?: unknown
      refresh_token?: unknown
      expires_in?: unknown
    }>()
    if (typeof given.access_token !== 'string')
      throw new Error("Blink's sign-in gave no token.")
    const life = numberOf(given.expires_in) ?? DEFAULT_LIFE_S
    return {
      accessToken: given.access_token,
      refreshToken:
        typeof given.refresh_token === 'string' ? given.refresh_token : null,
      expiresAt: new Date(now().getTime() + life * 1000).toISOString(),
    }
  }

  /** The account's own Blink server, read with the sign-in. */
  const server = (tokens: BlinkTokens) =>
    `https://rest-${tokens.region}.immedia-semi.com`
  const read = async (
    tokens: BlinkTokens,
    address: string,
    sent?: { method: string; json?: unknown },
  ) => {
    const url = new URL(address, server(tokens))
    // The sign-in goes to the account's Blink server and nowhere else.
    if (
      !address.startsWith('/') ||
      address.startsWith('//') ||
      url.origin !== server(tokens)
    )
      throw new Error("That address isn't on the account's Blink server.")
    const response = await send(url.toString(), {
      method: sent?.method,
      headers: {
        [Header.AUTHORIZATION]: bearer(tokens.accessToken),
        [Header.USER_AGENT]: APP,
        ...(sent?.json !== undefined
          ? { [Header.CONTENT_TYPE]: JSON_TYPE }
          : {}),
      },
      body: sent?.json !== undefined ? JSON.stringify(sent.json) : undefined,
    })
    if (REFUSED.has(response.status))
      throw new SignInRefused('Blink no longer takes the sign-in.')
    if (BLOCKED.has(response.status))
      throw new SignInBlocked(`Blink answered ${response.status}.`)
    // Never followed with the sign-in; said by its site alone, as the rest
    // of the address may be a signed link.
    const location = response.headers.get('Location')
    if (REDIRECTS.has(response.status) && location !== null)
      throw new Error(
        `Blink answered ${response.status}, sending it to ${URL.canParse(location, url) ? new URL(location, url).host : 'another address'}.`,
      )
    if (response.status === BUSY)
      throw new BlinkBusy(`Blink answered ${response.status}.`)
    if (!response.ok) throw new Error(`Blink answered ${response.status}.`)
    return response
  }

  const notificationsAddress = (tokens: BlinkTokens) =>
    `/api/v1/accounts/${tokens.accountId}/notifications/configuration`

  /** A photo or clip, taken only as the kind it should be. */
  const media = async (
    tokens: BlinkTokens,
    address: string,
    kinds: ReadonlySet<string>,
    what: string,
  ): Promise<BlinkPhoto> => {
    const response = await read(tokens, address)
    const contentType = (response.headers.get(Header.CONTENT_TYPE) ?? '')
      .split(';')[0]
      .trim()
    if (!kinds.has(contentType))
      throw new Error(`Blink sent ${contentType || 'something'} for ${what}.`)
    const tooBig = () => new Error(`Blink sent ${what} too big to hold.`)
    if (Number(response.headers.get('Content-Length')) > MOST_MEDIA_BYTES)
      throw tooBig()
    // Counted as it comes, as Blink may not say its size.
    const parts: Uint8Array[] = []
    let size = 0
    const reader = response.body?.getReader()
    for (;;) {
      const part = reader ? await reader.read() : { done: true as const }
      if (part.done) break
      size += part.value.length
      if (size > MOST_MEDIA_BYTES) {
        await reader?.cancel()
        throw tooBig()
      }
      parts.push(part.value)
    }
    const bytes = new Uint8Array(size)
    let at = 0
    for (const part of parts) {
      bytes.set(part, at)
      at += part.length
    }
    return { bytes, contentType }
  }

  /** One page of Blink's list of clips since `since`, as Blink sends it. */
  const clipPage = async (
    tokens: BlinkTokens,
    since: string,
    key: string | null,
  ) => {
    const query = new URLSearchParams({ start_time: blinkTime(since) })
    if (key !== null) query.set('pagination_key', key)
    const response = await read(
      tokens,
      `/api/v4/accounts/${tokens.accountId}/media?${query}`,
      { method: Method.POST },
    )
    return JSON.parse(await response.text(), exactWholeNumbers) as Record<
      string,
      unknown
    >
  }

  /** A time as Blink's own app writes it: `2026-12-11T00:00:00+0000`. */
  const blinkTime = (iso: string) =>
    `${new Date(iso).toISOString().slice(0, 19)}+0000`

  return {
    async signIn(email, password, hardwareId) {
      const { verifier, challenge } = await pkce()
      const jar = new CookieJar()
      await page(authorizeAddress(challenge, hardwareId), jar)
      const signInPage = await page(SIGN_IN, jar)
      const csrf = signInPage.ok ? csrfOf(await signInPage.text()) : null
      if (csrf === null) throw new Error("Blink's sign-in page has changed.")
      const signedIn = await send(
        SIGN_IN,
        {
          method: Method.POST,
          headers: postHeaders(),
          body: new URLSearchParams({
            username: email,
            password,
            'csrf-token': csrf,
          }).toString(),
        },
        jar,
      )
      const pending = { cookies: jar.toString(), csrf, verifier, hardwareId }
      if (signedIn.status === 412) return { pending }
      if (signedIn.status === 202) {
        const said = (await signedIn.json().catch(() => ({}))) as Record<
          string,
          unknown
        >
        if (said.tsv_state || said.tsv_methods || said.next_time_in_secs)
          return { pending }
      }
      if (REDIRECTS.has(signedIn.status))
        return { tokens: await tokensFor(jar, verifier, hardwareId) }
      // As Blink's own sign-in page reads it: only a refusal that says so
      // is about the password. A 406 or 429 is Blink turning the site away
      // before it looks (its bot protection; user, 2026-12-18).
      if (BLOCKED.has(signedIn.status))
        throw new SignInBlocked(
          `Blink turned the sign-in away (${signedIn.status}) before checking the password.`,
        )
      const cause = await signedIn
        .clone()
        .json<{ error_cause?: unknown }>()
        .then((said) => said.error_cause)
        .catch(() => undefined)
      if (signedIn.status === 401 && cause === WRONG_PASSWORD)
        throw new SignInRefused('Blink turned down that email and password.')
      throw new Error(`Blink's sign-in answered ${signedIn.status}.`)
    },

    async finishSignIn(pending, code) {
      const jar = new CookieJar(pending.cookies)
      const verified = await send(
        VERIFY,
        {
          method: Method.POST,
          headers: postHeaders(),
          body: new URLSearchParams({
            '2fa_code': code.trim(),
            'csrf-token': pending.csrf,
            remember_me: 'false',
          }).toString(),
        },
        jar,
      )
      const said =
        verified.status === 201
          ? ((await verified.json().catch(() => ({}))) as { status?: unknown })
          : {}
      if (said.status !== 'auth-completed')
        throw new CodeRefused('Blink turned down that code.')
      return tokensFor(jar, pending.verifier, pending.hardwareId)
    },

    async browserSignIn(hardwareId) {
      const { verifier, challenge } = await pkce()
      return { address: authorizeAddress(challenge, hardwareId), verifier }
    },

    async finishBrowserSignIn(code, verifier, hardwareId) {
      // Refused here, the code is used or too old: a new sign-in gets a new one.
      return tokensForCode(code, verifier, hardwareId).catch(
        (error: unknown) => {
          throw error instanceof SignInRefused
            ? // Blink's reason, with the code itself never in it.
              new CodeRefused(error.message.split(code).join('[code]'))
            : error
        },
      )
    },

    async refresh(tokens) {
      const given = await token(
        new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokens.refreshToken,
          client_id: CLIENT,
          scope: SCOPE,
          hardware_id: tokens.hardwareId,
        }),
      )
      return {
        ...tokens,
        accessToken: given.accessToken,
        refreshToken: given.refreshToken ?? tokens.refreshToken,
        expiresAt: given.expiresAt,
      }
    },

    async cameras(tokens) {
      const home = await (
        await read(tokens, `/api/v3/accounts/${tokens.accountId}/homescreen`)
      ).json<Record<string, unknown>>()
      const cameras: BlinkCamera[] = []
      for (const { key, type, kind } of KINDS) {
        const listed = home[key]
        if (!Array.isArray(listed)) continue
        for (const device of listed as Record<string, unknown>[]) {
          const id = numberOf(device.id)
          const networkId = numberOf(device.network_id)
          if (id === null || networkId === null) continue
          const photo = photoOf(
            device.thumbnail,
            typeof device.type === 'string' && /^[a-z_]+$/.test(device.type)
              ? device.type
              : type,
            tokens.accountId,
            networkId,
            id,
          )
          cameras.push({
            id,
            networkId,
            kind,
            name:
              typeof device.name === 'string' && device.name.trim() !== ''
                ? device.name.trim()
                : `Camera ${id}`,
            photo,
            takenAt: photo === null ? null : takenAtOf(photo),
          })
        }
      }
      return cameras
    },

    photo: (tokens, address) => media(tokens, address, PICTURES, 'a photo'),

    async notifications(tokens) {
      const given = await (
        await read(tokens, notificationsAddress(tokens))
      ).json<{ notifications?: unknown }>()
      const settings = given.notifications
      if (
        typeof settings !== 'object' ||
        settings === null ||
        Array.isArray(settings)
      )
        throw new Error("Blink's notification settings weren't as expected.")
      return settings as BlinkNotifications
    },

    async setNotifications(tokens, settings) {
      await read(tokens, notificationsAddress(tokens), {
        method: Method.POST,
        json: { notifications: settings },
      })
    },

    async clips(tokens, since) {
      // Blink's current list (the app's, and blinkpy's): a page at a time,
      // each giving the key to the next.
      const clips: BlinkClip[] = []
      let key: string | null = null
      for (let page = 0; page < MOST_CLIP_PAGES; page++) {
        const given = await clipPage(tokens, since, key)
        if (Array.isArray(given.media)) clips.push(...clipsOf(given.media))
        // Text or a number, as Blink gives it.
        const next =
          typeof given.pagination_key === 'string' ||
          typeof given.pagination_key === 'number'
            ? String(given.pagination_key)
            : null
        // No key, or the same one again: there's no further page.
        if (next === null || next === key) break
        key = next
      }
      return clips
    },

    clip: (tokens, address) => media(tokens, address, VIDEOS, 'a clip'),

    async clipListing(tokens, since) {
      const given = await clipPage(tokens, since, null)
      const entries = Array.isArray(given.media) ? given.media : []
      const sent = Object.entries(given)
        .map(([name, value]) => `${name}: ${kindOf(value)}`)
        .join(', ')
      const [first] = entries
      const firstSaid =
        typeof first === 'object' && first !== null && !Array.isArray(first)
          ? ` The first entry: ${Object.entries(first)
              .map(([name, value]) => `${name}: ${kindOf(value)}`)
              .join(', ')}.`
          : ''
      return `Read ${clipsOf(entries).length} of ${entries.length} entries. Blink sent ${sent || 'nothing'}.${firstSaid}`
    },

    async askForPhoto(tokens, camera) {
      const answer = await read(
        tokens,
        photoAskAddress(tokens.accountId, camera),
        { method: Method.POST },
      )
      // Nothing in it is needed; read, the connection is freed for the next.
      await answer.body?.cancel()
    },
  }
}

/**
 * Reads a whole number too long for a JavaScript number as its digits, from
 * the text Blink sent: as a number it comes out wrong (user, 2026-12-18:
 * Blink's clip numbers are that long).
 */
function exactWholeNumbers(
  _key: string,
  value: unknown,
  context?: { source?: string },
): unknown {
  return typeof value === 'number' &&
    !Number.isSafeInteger(value) &&
    /^[0-9]+$/.test(context?.source ?? '')
    ? context?.source
    : value
}

/** A clip's number as its digits; null if it isn't a whole number. */
function clipIdOf(value: unknown): string | null {
  if (typeof value === 'number')
    return Number.isSafeInteger(value) && value >= 0 ? String(value) : null
  return typeof value === 'string' && isClipId(value) ? value : null
}

/** What kind of value something is, never the value itself. */
function kindOf(value: unknown): string {
  if (value === null || value === undefined) return 'empty'
  if (Array.isArray(value)) return `list of ${value.length}`
  if (typeof value === 'boolean') return 'true/false'
  if (typeof value === 'number') return 'number'
  if (typeof value === 'object') return 'object'
  if (typeof value !== 'string') return typeof value
  if (value.startsWith('/')) return 'path'
  // Only a web address is named: any other "word:" is text, said as such.
  if (/^https?:\/\//.test(value) && URL.canParse(value))
    return value.startsWith('https:') ? 'https address' : 'http address'
  if (/^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value)))
    return 'date'
  return 'text'
}

/**
 * A clip's video address on the account's own Blink server: Blink's current
 * list gives a full web address, as blinkpy reads it (user, 2026-12-18: no
 * clip was found while only a path was taken, likely why). As blinkpy does,
 * only its path is kept, so
 * the sign-in is only ever sent to the account's server. Null if neither.
 */
function mediaPathOf(media: unknown): string | null {
  if (typeof media !== 'string') return null
  if (media.startsWith('/')) return media
  if (!URL.canParse(media)) return null
  const url = new URL(media)
  return url.protocol === 'https:' ? `${url.pathname}${url.search}` : null
}

/** The clips in one page of Blink's list; anything not a clip is left out. */
function clipsOf(media: unknown[]): BlinkClip[] {
  const clips: BlinkClip[] = []
  for (const one of media as Record<string, unknown>[]) {
    const id = clipIdOf(one.id)
    const created =
      typeof one.created_at === 'string' ? Date.parse(one.created_at) : NaN
    if (id === null || Number.isNaN(created)) continue
    const address = mediaPathOf(one.media)
    if (address === null) continue
    clips.push({
      id,
      cameraId: numberOf(one.device_id),
      camera: typeof one.device_name === 'string' ? one.device_name : '',
      createdAt: new Date(created).toISOString(),
      source: typeof one.source === 'string' ? one.source : null,
      address,
      deleted: one.deleted === true,
      partial: one.partial === true,
    })
  }
  return clips
}

import { AdminAlertWords } from '../shared/adminAlerts'
import { AdminAlertTopic, AlertTag } from '../shared/alerts'
import {
  CameraShown,
  CheckResult,
  FRESH_PHOTO_HOURS,
  isCameraNight,
  isFreshPhoto,
  type AdminCamera,
  type CameraAccount,
  type ClipCheck,
  type SignInCheck,
  type TrackPhotos,
} from '../shared/cameras'
import { adminAlert } from './alerts'
import type { Env } from './api'
import { noteError } from './siteErrors'
import {
  BlinkBusy,
  CodeRefused,
  SignInBlocked,
  SignInRefused,
  type Blink,
  type BlinkCamera,
  type BlinkNotifications,
  type BlinkTokens,
  type CameraKind,
  type PendingSignIn,
  type SignInStep,
} from './blink'

/**
 * Track photos from the Blink cameras (user, 2026-12-17; PLAN D45): the
 * sign-in, kept in D1 for this site alone, and each camera's newest photo.
 */

/** The cameras are read at this many minutes past each hour (UTC), from the every-minute run. */
export const CAMERA_READ_MINUTE = 10
const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

/** A sign-in waiting for its code longer than this has to start again. */
export const CODE_WAIT_MINUTES = 15
/** A token this close to running out is renewed first. */
const RENEW_BEFORE_MS = 5 * MINUTE_MS
/** D1 keeps at most 2 MB a value; a bigger photo isn't kept. */
const MOST_PHOTO_BYTES = 1_900_000
/** A camera Blink hasn't listed for this long is gone. */
const CAMERA_GONE_MS = DAY_MS

interface AccountRow {
  hardware_id: string
  access_token: string | null
  refresh_token: string | null
  expires_at: string | null
  account_id: number | null
  region: string | null
  pending: string | null
  pending_at: string | null
  is_refused: number
  read_at: string | null
  browser_verifier: string | null
  browser_at: string | null
}

const accountRow = (env: Env) =>
  env.DB.prepare('SELECT * FROM blink_account WHERE id = 1').first<AccountRow>()

/** The kept sign-in, or null while signed out. */
function tokensOf(row: AccountRow | null): BlinkTokens | null {
  if (
    !row?.access_token ||
    !row.refresh_token ||
    !row.expires_at ||
    row.account_id === null ||
    !row.region
  )
    return null
  return {
    accessToken: row.access_token,
    refreshToken: row.refresh_token,
    expiresAt: row.expires_at,
    accountId: row.account_id,
    region: row.region,
    hardwareId: row.hardware_id,
  }
}

/** This site's device id to Blink, made at the first sign-in and kept. */
async function hardwareId(env: Env): Promise<string> {
  const row = await accountRow(env)
  if (row) return row.hardware_id
  const id = crypto.randomUUID().toUpperCase()
  await env.DB.prepare(
    'INSERT OR IGNORE INTO blink_account (id, hardware_id) VALUES (1, ?)',
  )
    .bind(id)
    .run()
  return (await accountRow(env))!.hardware_id
}

/** Keeps the tokens: a new sign-in's (`signedInAt`), or renewed ones. */
async function keepTokens(
  env: Env,
  tokens: BlinkTokens,
  signedInAt: Date | null,
) {
  await env.DB.prepare(
    `UPDATE blink_account SET access_token = ?, refresh_token = ?,
       expires_at = ?, account_id = ?, region = ?,
       signed_in_at = COALESCE(?, signed_in_at),
       pending = NULL, pending_at = NULL, is_refused = 0,
       browser_verifier = NULL, browser_at = NULL
     WHERE id = 1`,
  )
    .bind(
      tokens.accessToken,
      tokens.refreshToken,
      tokens.expiresAt,
      tokens.accountId,
      tokens.region,
      signedInAt?.toISOString() ?? null,
    )
    .run()
}

/** What the admin page shows of the sign-in and the cameras. */
export async function cameraAccount(
  env: Env,
  now: Date,
): Promise<CameraAccount> {
  const row = await accountRow(env)
  const { results } = await env.DB.prepare(
    `SELECT id, name, shown, taken_at AS takenAt,
       photo IS NOT NULL AS hasPhoto, is_fence_alert AS isFenceAlert
     FROM camera ORDER BY name COLLATE NOCASE, id`,
  ).all<
    Omit<AdminCamera, 'hasPhoto' | 'isFenceAlert'> & {
      hasPhoto: number
      isFenceAlert: number
    }
  >()
  return {
    signedIn: isSignedIn(row),
    needsCode: pendingOf(row, now) !== null,
    refused: row?.is_refused === 1,
    readAt: row?.read_at ?? null,
    cameras: results.map((camera) => ({
      ...camera,
      hasPhoto: camera.hasPhoto === 1,
      isFenceAlert: camera.isFenceAlert === 1,
    })),
  }
}

/** A sign-in waiting for its code, unless it has timed out. */
function pendingOf(row: AccountRow | null, now: Date): PendingSignIn | null {
  if (!row?.pending || !row.pending_at) return null
  if (
    now.getTime() - Date.parse(row.pending_at) >
    CODE_WAIT_MINUTES * MINUTE_MS
  )
    return null
  return JSON.parse(row.pending) as PendingSignIn
}

/** Whether a sign-in has been waiting for its code and timed out. */
export async function codeTimedOut(env: Env, now: Date) {
  const row = await accountRow(env)
  return Boolean(row?.pending) && pendingOf(row, now) === null
}

/**
 * Signs in to Blink with the operator's email and password, which go to
 * Blink and are never kept. Signed in, the cameras are read at once.
 */
export async function signInToBlink(
  env: Env,
  blink: Blink,
  now: Date,
  email: string,
  password: string,
): Promise<void> {
  const step: SignInStep = await blink.signIn(
    email,
    password,
    await hardwareId(env),
  )
  if ('pending' in step) {
    await env.DB.prepare(
      'UPDATE blink_account SET pending = ?, pending_at = ? WHERE id = 1',
    )
      .bind(JSON.stringify(step.pending), now.toISOString())
      .run()
    return
  }
  await keepTokens(env, step.tokens, now)
  await firstRead(env, blink, now)
}

/**
 * The read just after signing in: the sign-in stands whatever it finds, so
 * a hiccup is noted, not said as a failed sign-in; the hour's read tries again.
 */
async function firstRead(env: Env, blink: Blink, now: Date) {
  await readCameras(env, blink, now).catch((error: unknown) =>
    noteError(env, "The track cameras weren't read after signing in:", error),
  )
}

/**
 * Finishes a sign-in with the code Blink sent; false when no sign-in is
 * waiting for one (or it timed out).
 */
export async function finishBlinkSignIn(
  env: Env,
  blink: Blink,
  now: Date,
  code: string,
): Promise<boolean> {
  const pending = pendingOf(await accountRow(env), now)
  if (pending === null) return false
  await keepTokens(env, await blink.finishSignIn(pending, code), now)
  await firstRead(env, blink, now)
  return true
}

/**
 * A sign-in link for the operator's own browser (user, 2026-12-18): Blink's
 * bot protection turns the site's own sign-in away, but not a person's
 * browser. The link's secret half waits here for the address it ends at.
 */
export async function startBrowserSignIn(
  env: Env,
  blink: Blink,
  now: Date,
): Promise<string> {
  const { address, verifier } = await blink.browserSignIn(await hardwareId(env))
  await env.DB.prepare(
    'UPDATE blink_account SET browser_verifier = ?, browser_at = ? WHERE id = 1',
  )
    .bind(verifier, now.toISOString())
    .run()
  return address
}

/** Why a browser sign-in can't be finished yet. */
export const BrowserWait = {
  /** No link was given. */
  NONE: 'none',
  /** The link is older than CODE_WAIT_MINUTES. */
  LATE: 'late',
} as const
export type BrowserWait = (typeof BrowserWait)[keyof typeof BrowserWait]

/**
 * Finishes a browser sign-in with the code from the address it ended at,
 * then checks at once what the photos need: a renewal, and the camera list.
 * The sign-in stands unless Blink says it's over (refusing both the list
 * and a renewal), which ends it as on any read.
 */
export async function finishBrowserSignIn(
  env: Env,
  blink: Blink,
  now: Date,
  code: string,
): Promise<SignInCheck | BrowserWait> {
  const row = await accountRow(env)
  if (!row?.browser_verifier || !row.browser_at) return BrowserWait.NONE
  if (
    now.getTime() - Date.parse(row.browser_at) >
    CODE_WAIT_MINUTES * MINUTE_MS
  )
    return BrowserWait.LATE
  const tokens = await blink
    .finishBrowserSignIn(code, row.browser_verifier, row.hardware_id)
    .catch(async (error: unknown) => {
      // Noted with Blink's reason, to tell an old code from bot protection
      // (user, 2026-12-18).
      if (error instanceof CodeRefused)
        await noteError(env, 'Blink turned down a browser sign-in:', error)
      throw error
    })
  // Keeping them also clears the link: its code is used.
  await keepTokens(env, tokens, now)
  let renewal: CheckResult = CheckResult.WORKED
  try {
    await keepTokens(env, await blink.refresh(tokens), null)
  } catch (error) {
    renewal = await checkResultOf(env, 'renewing', error)
  }
  let cameras: CheckResult = CheckResult.WORKED
  try {
    await readCameras(env, blink, now)
  } catch (error) {
    cameras = await checkResultOf(env, 'listing the cameras', error)
  }
  const { count } = (await env.DB.prepare(
    'SELECT COUNT(*) AS count FROM camera WHERE seen_at = ?',
  )
    .bind(now.toISOString())
    .first<{ count: number }>())!
  return { renewal, cameras, cameraCount: count }
}

/** How a step of the check went wrong, noted with Blink's answer. */
async function checkResultOf(
  env: Env,
  doing: string,
  error: unknown,
): Promise<CheckResult> {
  await noteError(env, `Checking Blink, ${doing}:`, error)
  if (error instanceof SignInBlocked) return CheckResult.BLOCKED
  if (error instanceof SignInRefused) return CheckResult.REFUSED
  return CheckResult.FAILED
}

/** Forgets the sign-in and the photos; where each camera shows stays. */
export async function signOutOfBlink(env: Env) {
  await env.DB.batch([
    env.DB.prepare(
      `UPDATE blink_account SET access_token = NULL, refresh_token = NULL,
         expires_at = NULL, account_id = NULL, region = NULL,
         signed_in_at = NULL, pending = NULL, pending_at = NULL,
         browser_verifier = NULL, browser_at = NULL,
         is_refused = 0, read_at = NULL
       WHERE id = 1`,
    ),
    env.DB.prepare(
      `UPDATE camera SET photo = NULL, photo_type = NULL, photo_address = NULL,
         taken_at = NULL`,
    ),
  ])
}

/** Sets where a camera's photo shows; false for a camera there isn't. */
export async function showCamera(env: Env, id: number, shown: CameraShown) {
  const { meta } = await env.DB.prepare(
    'UPDATE camera SET shown = ? WHERE id = ?',
  )
    .bind(shown, id)
    .run()
  return meta.changes > 0
}

/**
 * Blink stopped taking the sign-in: noted, so the reads stop, and the
 * operator alerted, once, until signing in again.
 */
async function signInEnded(env: Env, now: Date) {
  const row = await accountRow(env)
  if (row?.is_refused === 1) return
  await env.DB.batch([
    env.DB.prepare('UPDATE blink_account SET is_refused = 1 WHERE id = 1'),
    ...adminAlert(
      env,
      now,
      AdminAlertTopic.CAMERAS,
      AlertTag.cameras(),
      AdminAlertWords.BLINK.title,
      AdminAlertWords.BLINK.body,
    ),
  ])
}

/**
 * New tokens for ones about to run out. Two reads at once (the hour's and
 * Read now) may both renew: if Blink turns this one down because the other
 * already did, the other's tokens are used, not taken as the sign-in ending.
 */
async function renew(
  env: Env,
  blink: Blink,
  tokens: BlinkTokens,
): Promise<BlinkTokens> {
  try {
    const renewed = await blink.refresh(tokens)
    await keepTokens(env, renewed, null)
    return renewed
  } catch (error) {
    if (!(error instanceof SignInRefused)) throw error
    const now = tokensOf(await accountRow(env))
    if (now && now.refreshToken !== tokens.refreshToken) return now
    throw error
  }
}

/**
 * Runs `step` with the sign-in: null while signed out or refused. Renewed
 * first when about to run out, and once more if Blink ends a token early;
 * a renewal Blink refuses ends the sign-in (alerted) and is thrown.
 */
export async function withBlink<T>(
  env: Env,
  blink: Blink,
  now: Date,
  step: (tokens: BlinkTokens) => Promise<T>,
): Promise<T | null> {
  const row = await accountRow(env)
  let tokens = tokensOf(row)
  if (tokens === null || row?.is_refused === 1) return null
  try {
    if (renewalDue(tokens, now)) tokens = await renew(env, blink, tokens)
    try {
      return await step(tokens)
    } catch (error) {
      if (!(error instanceof SignInRefused)) throw error
      return await step(await renew(env, blink, tokens))
    }
  } catch (error) {
    if (error instanceof SignInRefused) await signInEnded(env, now)
    throw error
  }
}

/**
 * Runs `step` with the sign-in exactly as it is, for riders' requests: null
 * while signed out, refused or run out, or when Blink refuses it. It never
 * renews or ends the sign-in: the every-minute job does that, alone, so a
 * rider's tap racing it can't end the sign-in by mistake (D47 review).
 */
export async function withCurrentBlink<T>(
  env: Env,
  now: Date,
  step: (tokens: BlinkTokens) => Promise<T>,
): Promise<T | null> {
  const row = await accountRow(env)
  const tokens = tokensOf(row)
  if (!isSignedIn(row) || tokens === null) return null
  if (Date.parse(tokens.expiresAt) <= now.getTime()) return null
  try {
    return await step(tokens)
  } catch (error) {
    if (error instanceof SignInRefused) return null
    throw error
  }
}

/** Signed in to Blink, with all a read needs, and not refused. */
export const isSignedIn = (row: AccountRow | null) =>
  tokensOf(row) !== null && row?.is_refused === 0

/** Whether the site is signed in to Blink now. */
export const blinkSignedIn = async (env: Env) =>
  isSignedIn(await accountRow(env))

/** Whether the tokens are about to run out, so are renewed first. */
const renewalDue = (tokens: BlinkTokens, now: Date) =>
  Date.parse(tokens.expiresAt) - now.getTime() < RENEW_BEFORE_MS

/** How far back the clip check lists clips, and how many it describes. */
const CLIP_CHECK_DAYS = 7
const CLIPS_DESCRIBED = 5

/**
 * Whether Blink lets the site do what fence alerts need (D47), checked
 * before they're built: reads the account's alert settings and sends them
 * back exactly as read, lists the last week's clips, and downloads
 * the newest one not deleted, keeping only its size. Each step says how it
 * went; null when signed out. The sign-in is renewed first when due, and
 * once more if Blink ends a token early; a renewal Blink refuses ends the
 * sign-in (alerted, as with the hourly read) and is thrown.
 */
export async function checkClips(
  env: Env,
  blink: Blink,
  now: Date,
): Promise<ClipCheck | null> {
  const row = await accountRow(env)
  let tokens = tokensOf(row)
  if (tokens === null || row?.is_refused === 1) return null
  const check: ClipCheck = {
    renewal: null,
    settings: null,
    settingNames: [],
    change: null,
    clips: null,
    clipCount: 0,
    newest: [],
    download: null,
    clipBytes: 0,
  }
  /** Renews the sign-in; false when Blink blocked or failed it. */
  const renewed = async (given: BlinkTokens) => {
    try {
      tokens = await renew(env, blink, given)
      check.renewal = CheckResult.WORKED
      return true
    } catch (error) {
      if (error instanceof SignInRefused) {
        await signInEnded(env, now)
        throw error
      }
      check.renewal = await checkResultOf(env, 'renewing the sign-in', error)
      return false
    }
  }
  if (renewalDue(tokens, now) && !(await renewed(tokens))) return check
  check.settings = CheckResult.WORKED
  check.clips = CheckResult.WORKED
  try {
    let settings: BlinkNotifications
    try {
      settings = await blink.notifications(tokens)
    } catch (error) {
      // Blink may end a token before the time it gave: renewed once first.
      if (!(error instanceof SignInRefused) || check.renewal !== null)
        throw error
      if (!(await renewed(tokens))) throw error
      settings = await blink.notifications(tokens)
    }
    check.settingNames = Object.entries(settings).map(
      ([name, value]) =>
        `${name}: ${value === true ? 'on' : value === false ? 'off' : JSON.stringify(value)}`,
    )
    try {
      // Exactly as read, so nothing on the account changes.
      await blink.setNotifications(tokens, settings)
      check.change = CheckResult.WORKED
    } catch (error) {
      check.change = await checkResultOf(
        env,
        'saving the alert settings',
        error,
      )
    }
  } catch (error) {
    check.settings = await checkResultOf(
      env,
      'reading the alert settings',
      error,
    )
  }
  try {
    const since = new Date(now.getTime() - CLIP_CHECK_DAYS * DAY_MS)
    const clips = [...(await blink.clips(tokens, since.toISOString()))].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt),
    )
    check.clipCount = clips.length
    check.newest = clips
      .slice(0, CLIPS_DESCRIBED)
      .map(({ camera, createdAt, source, deleted }) => ({
        camera,
        createdAt,
        source,
        deleted,
      }))
    const newest = clips.find((clip) => !clip.deleted)
    if (newest) {
      try {
        check.clipBytes = (
          await blink.clip(tokens, newest.address)
        ).bytes.length
        check.download = CheckResult.WORKED
      } catch (error) {
        check.download = await checkResultOf(env, 'downloading a clip', error)
      }
    }
  } catch (error) {
    check.clips = await checkResultOf(env, 'listing the clips', error)
  }
  return check
}

/**
 * Reads the cameras: Blink's list (names change, cameras come and go), then
 * each showing camera's photo, when it's a new one. Signed out or refused,
 * reads nothing. Blink refusing the sign-in ends it (`SignInRefused` thrown
 * on, after noting it).
 */
export async function readCameras(env: Env, blink: Blink, now: Date) {
  const row = await accountRow(env)
  let tokens = tokensOf(row)
  if (tokens === null || row?.is_refused === 1) return
  try {
    if (renewalDue(tokens, now)) tokens = await renew(env, blink, tokens)
    let listed: BlinkCamera[]
    try {
      listed = await blink.cameras(tokens)
    } catch (error) {
      // Blink may end a token before the time it gave: renewed once before
      // the sign-in counts as ended.
      if (!(error instanceof SignInRefused)) throw error
      tokens = await renew(env, blink, tokens)
      listed = await blink.cameras(tokens)
    }
    const seen = now.toISOString()
    await env.DB.batch([
      ...listed.map((camera) =>
        env.DB.prepare(
          `INSERT INTO camera (id, network_id, name, seen_at, kind)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET network_id = excluded.network_id,
             name = excluded.name, seen_at = excluded.seen_at,
             kind = excluded.kind`,
        ).bind(camera.id, camera.networkId, camera.name, seen, camera.kind),
      ),
      // A camera Blink hasn't listed for a day goes, with its photo and
      // setting. One read leaving cameras out is more likely Blink's hiccup
      // than cameras gone, so it takes a day; an empty list deletes nothing.
      // One that sends fence alerts stays until unpicked: that choice is
      // kept until the admin changes it (D47).
      ...(listed.length > 0
        ? [
            env.DB.prepare(
              'DELETE FROM camera WHERE seen_at < ? AND is_fence_alert = 0',
            ).bind(new Date(now.getTime() - CAMERA_GONE_MS).toISOString()),
          ]
        : []),
      env.DB.prepare('UPDATE blink_account SET read_at = ? WHERE id = 1').bind(
        seen,
      ),
    ])
    const { results: showing } = await env.DB.prepare(
      `SELECT id, photo_address AS address FROM camera WHERE shown != ?`,
    )
      .bind(CameraShown.OFF)
      .all<{ id: number; address: string | null }>()
    const kept = new Map(showing.map((c) => [c.id, c.address]))
    for (const camera of listed) {
      if (!kept.has(camera.id) || camera.photo === null) continue
      const before = kept.get(camera.id)
      if (before === camera.photo) continue
      // One camera's photo failing leaves the others, and the sign-in, be:
      // only the list above speaks for the sign-in.
      try {
        const photo = await blink.photo(tokens, camera.photo)
        if (photo.bytes.length > MOST_PHOTO_BYTES) {
          // Not fetched again until there's a newer one.
          await env.DB.prepare(
            `UPDATE camera SET photo = NULL, photo_type = NULL,
               photo_address = ?, taken_at = NULL WHERE id = ?`,
          )
            .bind(camera.photo, camera.id)
            .run()
          continue
        }
        await env.DB.prepare(
          `UPDATE camera SET photo = ?, photo_type = ?, photo_address = ?,
             taken_at = ? WHERE id = ?`,
        )
          .bind(
            photo.bytes,
            photo.contentType,
            camera.photo,
            // Without Blink's time, a photo that changed since the last read
            // is from the last hour; the first one seen may be old, so it has
            // no time, and riders don't see it.
            camera.takenAt ?? (before ? seen : null),
            camera.id,
          )
          .run()
      } catch (error) {
        await noteError(
          env,
          `The ${camera.name} camera's photo wasn't read:`,
          error,
        )
      }
    }
  } catch (error) {
    if (error instanceof SignInRefused) await signInEnded(env, now)
    throw error
  }
}

/** How often cameras with an old photo are looked for, to ask for a new one. */
const ASK_EVERY_MINUTES = 5
/** How long after asking the cameras are read again, for the new photos. */
const READ_AFTER_ASK_MINUTES = 5
/**
 * How long before a photo leaves the site its camera is asked for a new
 * one, so the new one is read before riders lose the old: asked at 3
 * hours, First half was missing at 3:11 pm (user, 2026-12-22).
 */
const ASK_AHEAD_MINUTES = 20

/**
 * Asks each camera not off for a new photo ASK_AHEAD_MINUTES before its
 * newest is FRESH_PHOTO_HOURS old (or when it has none riders can see):
 * a photo from 2 o'clock is asked for again at the first check from 4:40,
 * so the new one is normally up by 5 (user, 2026-12-18; ahead since
 * 2026-12-22), unless more cameras on one module are due at once. While
 * no photo comes after an ask, it's asked again only once in
 * FRESH_PHOTO_HOURS. A sync module takes one request at a time, so each
 * check asks one camera per module: the site's cameras first, then the
 * oldest photo.
 */
async function askForNewPhotos(env: Env, blink: Blink, now: Date) {
  if (isCameraNight(now)) return
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString()
  const ageing = ago(
    FRESH_PHOTO_HOURS * HOUR_MS - ASK_AHEAD_MINUTES * MINUTE_MS,
  )
  const lastAsk = ago(FRESH_PHOTO_HOURS * HOUR_MS)
  const { results: due } = await env.DB.prepare(
    `SELECT id, network_id AS networkId, kind, name FROM camera
     WHERE shown != ? AND kind IS NOT NULL
       AND (taken_at IS NULL OR taken_at <= ?)
       AND (photo_asked_at IS NULL OR photo_asked_at <= ?
            OR photo_asked_at < taken_at)
     ORDER BY shown = ? DESC, taken_at IS NOT NULL, taken_at, id`,
  )
    .bind(CameraShown.OFF, ageing, lastAsk, CameraShown.SITE)
    .all<{ id: number; networkId: number; kind: CameraKind; name: string }>()
  const firstOnModule = new Map<number, (typeof due)[number]>()
  for (const camera of due)
    if (!firstOnModule.has(camera.networkId))
      firstOnModule.set(camera.networkId, camera)
  if (firstOnModule.size === 0) return
  await withBlink(env, blink, now, async (tokens) => {
    for (const camera of firstOnModule.values()) {
      // One camera not answering (asleep, offline, or refused) leaves the
      // others and the sign-in be: only the camera list speaks for the
      // sign-in, at the read after. It's asked again in 3 hours either way;
      // a busy module, at the next check.
      let blocked = false
      try {
        await blink.askForPhoto(tokens, camera)
      } catch (error) {
        if (error instanceof BlinkBusy) continue
        blocked = error instanceof SignInBlocked
        await noteError(
          env,
          `The ${camera.name} camera wasn't asked for a new photo:`,
          error,
        )
      }
      await env.DB.prepare('UPDATE camera SET photo_asked_at = ? WHERE id = ?')
        .bind(now.toISOString(), camera.id)
        .run()
      // Blink turning the site away: the rest wait for the next check.
      if (blocked) return
    }
  })
}

/**
 * A camera was asked for a photo READ_AFTER_ASK_MINUTES ago: the cameras
 * are read once then for it. A read that fails isn't tried again each
 * minute; the hourly read gets the photo instead.
 */
async function askedJustBefore(env: Env, now: Date): Promise<boolean> {
  const at = (minutes: number) =>
    new Date(now.getTime() - minutes * MINUTE_MS).toISOString()
  const asked = await env.DB.prepare(
    `SELECT 1 FROM camera
     WHERE photo_asked_at <= ? AND photo_asked_at > ? LIMIT 1`,
  )
    .bind(at(READ_AFTER_ASK_MINUTES), at(READ_AFTER_ASK_MINUTES + 1))
    .first()
  return asked !== null
}

/**
 * The every-minute run's part, when signed in: at CAMERA_READ_MINUTE past
 * each hour, the cameras are read; every ASK_EVERY_MINUTES, a camera with
 * an old photo is asked for a new one, and read again a few minutes later.
 */
export async function runCameraReads(
  env: Env,
  { blink, now }: { blink: Blink; now: Date },
) {
  try {
    if (
      now.getUTCMinutes() === CAMERA_READ_MINUTE ||
      (await askedJustBefore(env, now))
    )
      await readCameras(env, blink, now)
    if (now.getUTCMinutes() % ASK_EVERY_MINUTES === 0)
      await askForNewPhotos(env, blink, now)
  } catch (error) {
    // Already noted, and the operator alerted: nothing more to say.
    if (error instanceof SignInRefused) return
    throw error
  }
}

/** Riders' list: the site's cameras with a photo new enough to show. */
export async function trackPhotos(env: Env, now: Date): Promise<TrackPhotos> {
  const { results } = await env.DB.prepare(
    `SELECT id, name, taken_at AS takenAt FROM camera
     WHERE shown = ? AND photo IS NOT NULL AND taken_at IS NOT NULL
     ORDER BY name COLLATE NOCASE, id`,
  )
    .bind(CameraShown.SITE)
    .all<{ id: number; name: string; takenAt: string }>()
  return { photos: results.filter((photo) => isFreshPhoto(photo.takenAt, now)) }
}

/**
 * A camera's kept photo, if it shows where it's asked for: the site asks
 * for site cameras' fresh photos only, by the time in their address (`at`),
 * so an old address never gets a newer photo; the admin page, any that shows.
 */
export async function cameraPhoto(
  env: Env,
  id: number,
  { forSite, now, at }: { forSite: boolean; now: Date; at?: string | null },
): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  const row = await env.DB.prepare(
    `SELECT shown, photo, photo_type AS type, taken_at AS takenAt
     FROM camera WHERE id = ? AND photo IS NOT NULL`,
  )
    .bind(id)
    .first<{
      shown: CameraShown
      photo: ArrayBuffer | Uint8Array | number[]
      type: string
      takenAt: string | null
    }>()
  if (row === null || row.shown === CameraShown.OFF) return null
  if (
    forSite &&
    (row.shown !== CameraShown.SITE ||
      row.takenAt === null ||
      row.takenAt !== at ||
      !isFreshPhoto(row.takenAt, now))
  )
    return null
  // D1 gives a BLOB back as an array of numbers; Node's SQLite, as bytes.
  return {
    bytes: new Uint8Array(row.photo as ArrayLike<number>),
    contentType: row.type,
  }
}

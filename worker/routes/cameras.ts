import { adminRoute } from '../../shared/apiPaths'
import {
  ADMIN_CAMERAS_PATH,
  CAMERAS_PATH,
  CameraAdminPath,
  CameraProblem,
  PHOTO_AT,
  isCameraShown,
} from '../../shared/cameras'
import { Header, Method } from '../../shared/http'
import type { Env } from '../api'
import {
  CodeRefused,
  SignInBlocked,
  SignInRefused,
  codeOf,
  type Blink,
} from '../blink'
import {
  BrowserWait,
  cameraAccount,
  cameraPhoto,
  checkClips,
  codeTimedOut,
  finishBlinkSignIn,
  readCameras,
  showCamera,
  finishBrowserSignIn,
  signInToBlink,
  signOutOfBlink,
  startBrowserSignIn,
  trackPhotos,
} from '../cameras'
import { noteError } from '../siteErrors'
import { ApiProblem, Problem, allow, body, reply } from './http'

const ADMIN_ROUTE = adminRoute(ADMIN_CAMERAS_PATH)
const SIGN_IN_ROUTE = adminRoute(CameraAdminPath.SIGN_IN)
const CODE_ROUTE = adminRoute(CameraAdminPath.CODE)
const SIGN_OUT_ROUTE = adminRoute(CameraAdminPath.SIGN_OUT)
const READ_ROUTE = adminRoute(CameraAdminPath.READ)
const BROWSER_SIGN_IN_ROUTE = adminRoute(CameraAdminPath.BROWSER_SIGN_IN)
const BROWSER_ADDRESS_ROUTE = adminRoute(CameraAdminPath.BROWSER_ADDRESS)
const CHECK_CLIPS_ROUTE = adminRoute(CameraAdminPath.CHECK_CLIPS)
const ADMIN_CAMERA = new RegExp(`^${ADMIN_ROUTE}/([0-9]{1,15})$`)
const ADMIN_PHOTO = new RegExp(`^${ADMIN_ROUTE}/([0-9]{1,15})/photo$`)
const SITE_PHOTO = new RegExp(`^${CAMERAS_PATH}/([0-9]{1,15})/photo$`)

/** Longer than any email, password or code: turned away unread. */
const LONGEST = 200
/** Longer than any console line with Blink's last address in it. */
const LONGEST_ADDRESS = 4000
/** Riders' list changes once an hour; a minute is fresh enough. */
const LIST_CACHE = 'public, max-age=60'
/**
 * A photo's address carries its time, so a newer photo is a new address.
 * Kept briefly all the same: a camera taken off the site (faces in it)
 * goes from phones within minutes.
 */
const PHOTO_CACHE = 'public, max-age=300'

const text = (value: unknown) =>
  typeof value === 'string' && value.length <= LONGEST ? value.trim() : ''

/** A photo, served only as the picture it is. */
const photoReply = (
  photo: { bytes: Uint8Array; contentType: string },
  cache: string,
) =>
  new Response(photo.bytes, {
    headers: {
      [Header.CONTENT_TYPE]: photo.contentType,
      [Header.CACHE_CONTROL]: cache,
      'X-Content-Type-Options': 'nosniff',
    },
  })

/** Blink's answers, as the admin page says them. */
async function blinkStep(
  env: Env,
  step: () => Promise<unknown>,
  refused: string = CameraProblem.REFUSED,
  codeRefused: string = CameraProblem.CODE_REFUSED,
) {
  try {
    await step()
  } catch (error) {
    if (error instanceof SignInRefused) throw new Problem(400, refused)
    if (error instanceof SignInBlocked) {
      // Noted with Blink's answer, so its blocking can be told from a password.
      await noteError(env, "Blink wouldn't let the site sign in:", error)
      throw new Problem(503, CameraProblem.BLOCKED)
    }
    if (error instanceof CodeRefused) throw new Problem(400, codeRefused)
    await noteError(env, "Blink's cameras weren't reached:", error)
    throw new Problem(502, CameraProblem.BLINK)
  }
}

/**
 * The track cameras on the admin page (D45): the Blink sign-in, each
 * camera's setting, and its photo. Null for any other address.
 */
export async function camerasAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
  blink: Blink,
): Promise<Response | null> {
  if (route !== ADMIN_ROUTE && !route.startsWith(`${ADMIN_ROUTE}/`)) return null
  if (route === ADMIN_ROUTE) {
    allow(request, Method.GET)
    return reply(await cameraAccount(env, now))
  }
  if (route === SIGN_IN_ROUTE) {
    allow(request, Method.POST)
    const sent = await body(request)
    const email = text(sent.email)
    const password =
      typeof sent.password === 'string' && sent.password.length <= LONGEST
        ? sent.password
        : ''
    if (email === '' || password === '')
      throw new Problem(400, CameraProblem.SIGN_IN)
    await blinkStep(env, () => signInToBlink(env, blink, now, email, password))
    return reply(await cameraAccount(env, now))
  }
  if (route === CODE_ROUTE) {
    allow(request, Method.POST)
    const code = text((await body(request)).code)
    if (code === '') throw new Problem(400, CameraProblem.CODE)
    let finished = false
    // Blink turning anything down here is about the code.
    await blinkStep(
      env,
      async () => {
        finished = await finishBlinkSignIn(env, blink, now, code)
      },
      CameraProblem.CODE_REFUSED,
    )
    if (!finished)
      throw new Problem(
        400,
        (await codeTimedOut(env, now))
          ? CameraProblem.CODE_LATE
          : CameraProblem.NO_SIGN_IN,
      )
    return reply(await cameraAccount(env, now))
  }
  if (route === BROWSER_SIGN_IN_ROUTE) {
    allow(request, Method.POST)
    let address = ''
    await blinkStep(env, async () => {
      address = await startBrowserSignIn(env, blink, now)
    })
    return reply({ address })
  }
  if (route === BROWSER_ADDRESS_ROUTE) {
    allow(request, Method.POST)
    const pasted = (await body(request)).address
    const code =
      typeof pasted === 'string' && pasted.length <= LONGEST_ADDRESS
        ? codeOf(pasted)
        : null
    if (code === null) throw new Problem(400, CameraProblem.ADDRESS)
    let done: Awaited<ReturnType<typeof finishBrowserSignIn>> = BrowserWait.NONE
    await blinkStep(
      env,
      async () => {
        done = await finishBrowserSignIn(env, blink, now, code)
      },
      CameraProblem.BROWSER_REFUSED,
      CameraProblem.BROWSER_REFUSED,
    )
    if (done === BrowserWait.NONE)
      throw new Problem(400, CameraProblem.NO_BROWSER)
    if (done === BrowserWait.LATE)
      throw new Problem(400, CameraProblem.BROWSER_LATE)
    return reply({ account: await cameraAccount(env, now), check: done })
  }
  if (route === SIGN_OUT_ROUTE) {
    allow(request, Method.POST)
    await signOutOfBlink(env)
    return reply(await cameraAccount(env, now))
  }
  if (route === READ_ROUTE || route === CHECK_CLIPS_ROUTE) {
    allow(request, Method.POST)
    if (!(await cameraAccount(env, now)).signedIn)
      throw new Problem(400, CameraProblem.NO_SIGN_IN)
    try {
      if (route === CHECK_CLIPS_ROUTE) {
        const check = await checkClips(env, blink, now)
        if (check === null) throw new Problem(400, CameraProblem.NO_SIGN_IN)
        return reply(check)
      }
      await readCameras(env, blink, now)
    } catch (error) {
      if (error instanceof Problem) throw error
      if (error instanceof SignInRefused)
        throw new Problem(400, CameraProblem.ENDED)
      await noteError(env, "Blink's cameras weren't reached:", error)
      throw new Problem(502, CameraProblem.BLINK)
    }
    return reply(await cameraAccount(env, now))
  }
  const photo = ADMIN_PHOTO.exec(route)
  if (photo) {
    allow(request, Method.GET)
    const found = await cameraPhoto(env, Number(photo[1]), {
      forSite: false,
      now,
    })
    if (found === null) throw new Problem(404, CameraProblem.NOT_FOUND)
    return photoReply(found, 'private, no-store')
  }
  const one = ADMIN_CAMERA.exec(route)
  if (!one) throw new Problem(404, ApiProblem.NOT_FOUND)
  allow(request, Method.PUT)
  const { shown } = await body(request)
  if (!isCameraShown(shown)) throw new Problem(400, CameraProblem.SHOWN)
  if (!(await showCamera(env, Number(one[1]), shown)))
    throw new Problem(404, CameraProblem.NOT_FOUND)
  return reply(await cameraAccount(env, now))
}

/**
 * Riders' track photos (D45): the list, and each photo, only of the
 * cameras the operator put on the site. Null for any other address.
 */
export async function camerasRoute(
  request: Request,
  env: Env,
  pathname: string,
  at: Date,
): Promise<Response | null> {
  if (pathname === CAMERAS_PATH) {
    allow(request, Method.GET)
    return Response.json(await trackPhotos(env, at), {
      headers: { [Header.CACHE_CONTROL]: LIST_CACHE },
    })
  }
  const photo = SITE_PHOTO.exec(pathname)
  if (!photo) return null
  allow(request, Method.GET)
  // A race morning's riders all open the same few photos: kept at
  // Cloudflare's edge for PHOTO_CACHE, so D1 reads each about once.
  const cache = edgeCache()
  const cached = await cache?.match(request)
  if (cached) return cached
  const found = await cameraPhoto(env, Number(photo[1]), {
    forSite: true,
    now: at,
    at: new URL(request.url).searchParams.get(PHOTO_AT),
  })
  if (found === null) throw new Problem(404, CameraProblem.NOT_FOUND)
  const served = photoReply(found, PHOTO_CACHE)
  await cache?.put(request, served.clone())
  return served
}

/** Cloudflare's cache in this data center; none outside Workers (tests). */
const edgeCache = (): Cache | null =>
  typeof caches === 'undefined'
    ? null
    : ((caches as unknown as { default?: Cache }).default ?? null)

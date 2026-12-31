import { ADMIN_API } from '../shared/adminApp'
import { adminRoute } from '../shared/apiPaths'
import { CALENDAR_PATH, raceCalendarDate } from '../shared/calendarFeed'
import type { Weather } from '../shared/weather'
import { claudeClient, type Asker } from './ask'
import { blinkClient, type Blink } from './blink'
import type { SheetReader } from './motoSheets'
import { noteError } from './siteErrors'
import { signedIn, type AuthEnv, type KeysFor } from './auth'
import { githubIssues, type GitHub } from './github'
import { crewRoute, turnstile, type HumanCheck } from './crew'
import { personRole } from './people'
import { usaBmxAdmin, type UsaBmxAdmin } from './usaBmxAdmin'
import { REVIEW_TIMEOUT_MS, claudeReviewer, type Reviewer } from './review'
import { admin } from './routes/admin'
import { feedbackRoute } from './routes/feedback'
import { forecast, forecastRoute } from './routes/forecast'
import { ApiProblem, Problem, reply } from './routes/http'
import { motoRoute } from './routes/moto'
import { pushRoute } from './routes/push'
import { ridersRoute } from './routes/riders'
import { camerasRoute } from './routes/cameras'
import { fenceRoute } from './routes/fence'
import { calendar } from './routes/schedule'
import { statusRoute } from './routes/status'
import { visitRoute } from './routes/visits'

/**
 * The API: each area answers its own addresses (`./routes`), the admin's
 * behind its sign-in.
 */

export { ApiProblem } from './routes/http'
export { forecast, weatherReply } from './routes/forecast'
export { ASK_LIMITS } from './routes/moto'
export { RIDER_SEARCH_LIMITS } from './routes/riders'
export { readTrack } from './routes/status'

export interface Env extends AuthEnv {
  DB: D1Database
  /** The site's key for alerts (VAPID), a JWK, set as a secret (D28). */
  VAPID_KEY?: string
  /** For rider questions (D31), set as a secret; questions are off without it. */
  ANTHROPIC_API_KEY?: string
  /**
   * A GitHub token that may only read and write the repo's issues, set as a
   * secret, for sending agreed forecast changes; off without it (D40).
   */
  GITHUB_TOKEN?: string
  /** The photo library's files (D39), in R2; it's off until R2 is. */
  MEDIA?: R2Bucket
  /**
   * The operator's own key for USA BMX's track-operator admin, set as a
   * secret, for sending local races to USA BMX; off without it (D41).
   */
  USABMX_TOKEN?: string
  /** Cloudflare's bot check for new volunteers (Turnstile): the secret, set as a secret. */
  TURNSTILE_SECRET?: string
  /** Its site key, for the sign-up page: not a secret. */
  TURNSTILE_SITE_KEY?: string
}

export interface Deps {
  now?: () => Date
  keysFor?: KeysFor
  /** Answers rider questions; Claude, when the key is set. */
  ask?: Asker
  /** Reads photos of moto sheets; Claude, when the key is set. */
  readSheet?: SheetReader
  /** The weather at the track; Open-Meteo's, by default. */
  weather?: () => Promise<Weather | null>
  /** Suggests changes to the forecast's rules; Claude, when the key is set. */
  review?: Reviewer
  /** Files and follows agreed forecast changes; GitHub's, when the token is set. */
  github?: GitHub
  /** USA BMX's track-operator admin; the operator's, when the key is set. */
  usaBmx?: UsaBmxAdmin
  /** The track's Blink cameras (D45); Blink's own, by default. */
  blink?: Blink
  /** Cloudflare's bot check for new volunteers; Turnstile's, by default. */
  humanCheck?: HumanCheck
}

export async function handle(
  request: Request,
  env: Env,
  {
    now = () => new Date(),
    keysFor,
    ask,
    readSheet,
    weather = () => forecast(env, now()),
    review,
    github,
    usaBmx,
    blink,
    humanCheck = turnstile,
  }: Deps = {},
): Promise<Response> {
  try {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith(`${ADMIN_API}/`)) {
      const staff = await signedIn(request, env, keysFor, personRole(env))
      if (staff === null) throw new Problem(403, ApiProblem.SIGN_IN)
      return await admin(
        request,
        env,
        staff,
        now(),
        adminRoute(pathname),
        weather,
        {
          review:
            review ??
            (env.ANTHROPIC_API_KEY
              ? claudeReviewer(
                  claudeClient(env.ANTHROPIC_API_KEY, REVIEW_TIMEOUT_MS),
                )
              : null),
          github:
            github ??
            (env.GITHUB_TOKEN ? githubIssues(env.GITHUB_TOKEN) : null),
          usaBmx:
            usaBmx ?? (env.USABMX_TOKEN ? usaBmxAdmin(env.USABMX_TOKEN) : null),
          blink: blink ?? blinkClient(),
        },
      )
    }
    const at = now()
    const raceFile = raceCalendarDate(pathname)
    if (pathname === CALENDAR_PATH || raceFile) {
      return await calendar(request, env, at, raceFile)
    }
    const answered =
      (await pushRoute(request, env, pathname, at)) ??
      (await motoRoute(
        request,
        env,
        pathname,
        at,
        { ask, readSheet },
        weather,
      )) ??
      (await crewRoute(request, env, pathname, at, humanCheck)) ??
      (await feedbackRoute(request, env, pathname, at)) ??
      (await visitRoute(request, env, pathname, at)) ??
      (await forecastRoute(request, env, pathname, at)) ??
      (await ridersRoute(request, env, pathname, at)) ??
      (await camerasRoute(request, env, pathname, at)) ??
      (await fenceRoute(request, env, pathname, at, blink ?? blinkClient())) ??
      (await statusRoute(request, env, pathname, at))
    if (answered) return answered
    throw new Problem(404, ApiProblem.NOT_FOUND)
  } catch (error) {
    if (error instanceof Problem)
      return reply({ error: error.message }, error.status)
    // Kept for the admin page, then failed as before.
    await noteError(
      env,
      `Something broke answering ${request.method} ${new URL(request.url).pathname}:`,
      error,
      now(),
    )
    throw error
  }
}

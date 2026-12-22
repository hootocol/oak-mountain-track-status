import { AdminPath, adminRoute } from '../../shared/apiPaths'
import { Method } from '../../shared/http'
import { MOTO_LIMITS_PATH, MOTO_USE_PATH } from '../../shared/motoUse'
import { QUESTIONS_PATH } from '../../shared/questionLog'
import type { Weather } from '../../shared/weather'
import type { Env } from '../api'
import { activityAdmin } from './activity'
import type { Blink } from '../blink'
import { camerasAdmin } from './cameras'
import { fenceAdmin } from './fence'
import { lessonsAdmin } from '../motoLessons'
import { errorsAdmin } from '../siteErrors'
import { motoUse } from '../motoUse'
import { questionLog } from '../questions'
import { feedbackAdmin } from './feedback'
import { forecastAdmin } from './forecast'
import {
  ApiProblem,
  Problem,
  allow,
  guardChange,
  guardOrigin,
  reply,
} from './http'
import { isLibraryRoute, isUpload, libraryAdmin } from './library'
import { pushAdmin } from './push'
import { reviewAdmin, type ReviewHelpers } from './review'
import type { UsaBmxAdmin } from '../usaBmxAdmin'
import { scheduleAdmin } from './schedule'
import { setAskLimits } from '../motoLimits'
import { statusAdmin } from './status'
import { usaBmxAdmin } from './usaBmx'
import { adminHere, visitCounts } from './visits'

const ME_ROUTE = adminRoute(AdminPath.ME)
const VISITS_ROUTE = adminRoute(AdminPath.VISITS)
const HERE_ROUTE = adminRoute(AdminPath.HERE)
const QUESTIONS_ROUTE = adminRoute(QUESTIONS_PATH)
const MOTO_USE_ROUTE = adminRoute(MOTO_USE_PATH)
const MOTO_LIMITS_ROUTE = adminRoute(MOTO_LIMITS_PATH)

/** The admin's outside helpers, each null when its key isn't set. */
export interface AdminHelpers extends ReviewHelpers {
  /** USA BMX's track-operator admin, with the operator's key (D41). */
  usaBmx: UsaBmxAdmin | null
  /** The track's Blink cameras (D45). */
  blink: Blink
}

/**
 * The admin's API, once its sign-in is checked: `route` is the address under
 * the admin's API. Every change comes only from this site.
 */
export async function admin(
  request: Request,
  env: Env,
  email: string,
  now: Date,
  route: string,
  weather: () => Promise<Weather | null>,
  helpers: AdminHelpers,
): Promise<Response> {
  if (request.method !== Method.GET) {
    if (isUpload(request, route)) guardOrigin(request)
    else guardChange(request)
  }
  if (isLibraryRoute(route)) {
    return await libraryAdmin(request, env, email, now, route)
  }
  if (route === ME_ROUTE) {
    allow(request, Method.GET)
    return reply({ email })
  }
  if (route === VISITS_ROUTE) {
    allow(request, Method.GET)
    return reply(await visitCounts(env, now))
  }
  if (route === HERE_ROUTE) {
    allow(request, Method.POST)
    await adminHere(request, env, now, email)
    return new Response(null, { status: 204 })
  }
  if (route === QUESTIONS_ROUTE) {
    allow(request, Method.GET)
    return reply(await questionLog(env, now))
  }
  if (route === MOTO_USE_ROUTE) {
    allow(request, Method.GET)
    return reply(await motoUse(env, now))
  }
  if (route === MOTO_LIMITS_ROUTE) {
    allow(request, Method.POST)
    return reply(await setAskLimits(request, env, now))
  }
  const answered =
    (await forecastAdmin(request, env, email, now, route, weather)) ??
    (await pushAdmin(request, env, now, route)) ??
    (await feedbackAdmin(request, env, now, route)) ??
    (await lessonsAdmin(request, env, now, route)) ??
    (await errorsAdmin(request, env, route)) ??
    (await reviewAdmin(request, env, now, route, helpers)) ??
    (await statusAdmin(request, env, email, now, route)) ??
    (await usaBmxAdmin(request, env, now, route, helpers.usaBmx)) ??
    (await activityAdmin(request, now, route, helpers.github)) ??
    // Before the cameras': a camera's fence choice is under its address.
    (await fenceAdmin(request, env, now, route, helpers)) ??
    (await camerasAdmin(request, env, now, route, helpers.blink)) ??
    (await scheduleAdmin(request, env, email, now, route))
  if (answered) return answered
  throw new Problem(404, ApiProblem.NOT_FOUND)
}

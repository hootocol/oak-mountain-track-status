import { AdminPath, adminRoute } from '../../shared/apiPaths'
import { Method } from '../../shared/http'
import { MOTO_LIMITS_PATH, MOTO_USE_PATH } from '../../shared/motoUse'
import { QUESTIONS_PATH } from '../../shared/questionLog'
import { PeopleProblem, seesEverything } from '../../shared/people'
import type { Weather } from '../../shared/weather'
import type { Env } from '../api'
import type { Staff } from '../auth'
import { peopleAdmin, staffName } from '../people'
import { isVolunteerAdmin, volunteersAdmin } from '../crew'
import { crewsAdmin, isCrewsRoute } from '../crews'
import { isRaceLeadsRoute, raceLeadsAdmin } from '../raceLeads'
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
import { ALERTS_ROUTE, pushAdmin } from './push'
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

/**
 * All a race lead may reach besides volunteers (PLAN item 19): the bell
 * too, which offers them only their own races' alerts.
 */
const LEAD_ROUTES = new Set([ME_ROUTE, HERE_ROUTE, ALERTS_ROUTE])

/** The admin's outside helpers, each null when its key isn't set. */
export interface AdminHelpers extends ReviewHelpers {
  /** USA BMX's track-operator admin, with the operator's key (D41). */
  usaBmx: UsaBmxAdmin | null
  /** The track's Blink cameras (D45). */
  blink: Blink
}

/**
 * The admin's API, once its sign-in is checked: `route` is the address under
 * the admin's API. Every change comes only from this site, and a race lead
 * reaches only what leads need: who they are, their alerts, new volunteers
 * and the volunteer list, race leads and every race's crew (PLAN items 19
 * and 20, D59).
 */
export async function admin(
  request: Request,
  env: Env,
  staff: Staff,
  now: Date,
  route: string,
  weather: () => Promise<Weather | null>,
  helpers: AdminHelpers,
): Promise<Response> {
  if (request.method !== Method.GET) {
    if (isUpload(request, route)) guardOrigin(request)
    else guardChange(request)
  }
  if (
    !seesEverything(staff.role) &&
    !LEAD_ROUTES.has(route) &&
    !isVolunteerAdmin(route) &&
    !isRaceLeadsRoute(route) &&
    !isCrewsRoute(route)
  ) {
    throw new Problem(403, PeopleProblem.LEADS_ONLY)
  }
  const { email } = staff
  if (isLibraryRoute(route)) {
    return await libraryAdmin(request, env, email, now, route)
  }
  if (route === ME_ROUTE) {
    allow(request, Method.GET)
    return reply({
      email,
      role: staff.role,
      name: await staffName(env, email),
    })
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
    (await peopleAdmin(request, env, staff, now, route)) ??
    (await volunteersAdmin(request, env, email, now, route)) ??
    (await raceLeadsAdmin(request, env, staff, now, route)) ??
    (await crewsAdmin(request, env, staff, now, route)) ??
    (await pushAdmin(request, env, staff, now, route)) ??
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

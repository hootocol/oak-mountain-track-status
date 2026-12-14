import { AdminPath, adminRoute } from '../../shared/apiPaths'
import { Method } from '../../shared/http'
import { QUESTIONS_PATH } from '../../shared/questionLog'
import { trackDate } from '../../shared/trackTime'
import type { Weather } from '../../shared/weather'
import type { Env } from '../api'
import { questionLog } from '../questions'
import type { Reviewer } from '../review'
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
import { reviewAdmin } from './review'
import { scheduleAdmin } from './schedule'
import { statusAdmin } from './status'
import { visitCounts } from './visits'

const ME_ROUTE = adminRoute(AdminPath.ME)
const VISITS_ROUTE = adminRoute(AdminPath.VISITS)
const QUESTIONS_ROUTE = adminRoute(QUESTIONS_PATH)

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
  review: Reviewer | null,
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
    return reply(await visitCounts(env, trackDate(now)))
  }
  if (route === QUESTIONS_ROUTE) {
    allow(request, Method.GET)
    return reply(await questionLog(env, now))
  }
  const answered =
    (await forecastAdmin(request, env, email, now, route, weather)) ??
    (await pushAdmin(request, env, now, route)) ??
    (await feedbackAdmin(request, env, now, route)) ??
    (await reviewAdmin(request, env, now, route, review)) ??
    (await statusAdmin(request, env, email, now, route)) ??
    (await scheduleAdmin(request, env, email, now, route))
  if (answered) return answered
  throw new Problem(404, ApiProblem.NOT_FOUND)
}

import { adminRoute } from '../../shared/apiPaths'
import {
  FEEDBACK_ADMIN_PATH,
  FEEDBACK_LIMITS,
  FEEDBACK_PATH,
  FeedbackProblem,
  feedbackProblem,
  type FeedbackKind,
} from '../../shared/feedback'
import { Method } from '../../shared/http'
import { trackDate } from '../../shared/trackTime'
import type { Env } from '../api'
import { feedbackLog, keepFeedback } from '../feedback'
import { countUse, type DailyUse } from './dailyUse'
import { Problem, allow, body, guardChange, reply } from './http'

const FEEDBACKS: DailyUse = {
  table: 'feedback_count',
  date: 'feedback_date',
  count: 'sends',
  limits: FEEDBACK_LIMITS,
  visitorLimit: FeedbackProblem.VISITOR_LIMIT,
  siteLimit: FeedbackProblem.SITE_LIMIT,
}

/** Feedback's admin route (user, 2026-12-13). */
const FEEDBACK_ROUTE = adminRoute(FEEDBACK_ADMIN_PATH)

/** A rider's feedback about the site; null for other paths. */
export async function feedbackRoute(
  request: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  if (path !== FEEDBACK_PATH) return null
  allow(request, Method.POST)
  guardChange(request)
  const { message, kind, page } = await body(request)
  const problem = feedbackProblem(message, kind)
  if (problem) throw new Problem(400, problem)
  await countUse(FEEDBACKS, request, env, trackDate(now))
  await keepFeedback(
    env,
    now,
    String(message),
    (kind ?? null) as FeedbackKind | null,
    page,
  )
  return reply({ sent: true })
}

/** What riders sent, for the operator; null for any other admin route. */
export async function feedbackAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (route !== FEEDBACK_ROUTE) return null
  allow(request, Method.GET)
  return reply(await feedbackLog(env, now))
}

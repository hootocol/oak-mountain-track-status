import {
  ALERT_TOPICS,
  PushPath,
  PushProblem,
  pushAddress,
  subscriptionProblem,
  type AlertTopic,
} from '../../shared/alerts'
import { adminRoute } from '../../shared/apiPaths'
import { Method } from '../../shared/http'
import { ADMIN_ALERTS_PATH } from '../../shared/weatherCheck'
import { siteKey } from '../alerts'
import type { Env } from '../api'
import { adminAlerts, forgetIfUnused } from '../trackDays'
import { isBrowserKey, publicKeyOf } from '../webPush'
import { Problem, allow, body, guardChange, reply } from './http'

/** Riders' topics, in the order riders see them. */
const RIDER_TOPICS = ALERT_TOPICS.map((t) => t.topic)

const PUSH_PATHS = new Set<string>(Object.values(PushPath))

const ALERTS_ROUTE = adminRoute(ADMIN_ALERTS_PATH)

/**
 * Subscribing to alerts (D28), or null for other paths. Only the browser
 * holding a subscription knows its address, so only it can change or read
 * its topics; no topics stops it.
 */
export async function pushRoute(
  request: Request,
  env: Env,
  path: string,
  now: Date,
): Promise<Response | null> {
  if (!PUSH_PATHS.has(path)) return null
  if (path === PushPath.KEY) {
    allow(request, Method.GET)
    const key = siteKey(env)
    if (key === null) throw new Problem(503, PushProblem.NOT_SET_UP)
    return reply({ key: publicKeyOf(key) })
  }
  allow(request, Method.POST)
  guardChange(request)
  const input = await body(request)
  const endpoint = pushAddress(
    typeof input.endpoint === 'string' ? input.endpoint : '',
  )
  if (path === PushPath.SUBSCRIPTION) {
    const problem = subscriptionProblem(input)
    if (problem) throw new Problem(400, problem)
    const { keys, topics } = input as {
      keys: { p256dh: string; auth: string }
      topics: AlertTopic[]
    }
    if (!(await isBrowserKey(keys.p256dh))) {
      throw new Problem(400, PushProblem.SUBSCRIPTION)
    }
    // Only riders' topics: an admin's alerts on the same phone stay (D32).
    const riderTopics = env.DB.prepare(
      `DELETE FROM push_topic WHERE endpoint = ? AND topic IN (${RIDER_TOPICS.map(() => '?').join(', ')})`,
    ).bind(endpoint, ...RIDER_TOPICS)
    await env.DB.batch(
      topics.length === 0
        ? [riderTopics, forgetIfUnused(env, endpoint)]
        : [
            env.DB.prepare(
              `INSERT INTO push_subscription (endpoint, p256dh, auth, created_at)
               VALUES (?, ?, ?, ?)
               ON CONFLICT (endpoint) DO UPDATE SET
                 p256dh = excluded.p256dh, auth = excluded.auth`,
            ).bind(endpoint, keys.p256dh, keys.auth, now.toISOString()),
            riderTopics,
            ...topics.map((topic) =>
              env.DB.prepare(
                'INSERT INTO push_topic (topic, endpoint) VALUES (?, ?)',
              ).bind(topic, endpoint),
            ),
          ],
    )
  }
  return reply({ topics: await topicsOf(env, endpoint) })
}

/** The operator's own alerts (D32), or null for any other admin route. */
export async function pushAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
): Promise<Response | null> {
  if (route !== ALERTS_ROUTE) return null
  allow(request, Method.POST)
  const state = await adminAlerts(env, now, await body(request))
  if (state === null) throw new Problem(400, PushProblem.SUBSCRIPTION)
  return reply(state)
}

/** A subscription's topics, in the order riders see them. */
async function topicsOf(env: Env, endpoint: string): Promise<AlertTopic[]> {
  const { results } = await env.DB.prepare(
    'SELECT topic FROM push_topic WHERE endpoint = ?',
  )
    .bind(endpoint)
    .all<{ topic: AlertTopic }>()
  const chosen = new Set(results.map((r) => r.topic))
  return RIDER_TOPICS.filter((t) => chosen.has(t))
}

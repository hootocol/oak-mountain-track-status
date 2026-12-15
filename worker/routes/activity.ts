import {
  ACTIVITY_DAYS,
  ACTIVITY_PATH,
  activityDays,
  type SiteActivity,
} from '../../shared/activity'
import { adminRoute } from '../../shared/apiPaths'
import { Method } from '../../shared/http'
import { RELEASES } from '../../shared/releases'
import { addDays, trackDate } from '../../shared/trackTime'
import type { GitHub } from '../github'
import { allow, reply } from './http'

const ROUTE = adminRoute(ACTIVITY_PATH)

/**
 * The last ACTIVITY_DAYS days' releases and pull requests, for the chart at the bottom
 * of the admin's Today (user, 2026-12-14). The releases are the site's own;
 * the pull requests are GitHub's, unknown when it can't be asked.
 */
export async function activityAdmin(
  request: Request,
  now: Date,
  route: string,
  github: GitHub | null,
): Promise<Response | null> {
  if (route !== ROUTE) return null
  allow(request, Method.GET)
  const today = trackDate(now)
  // Midnight UTC starts the first day before it starts at the track.
  const since = `${addDays(today, 1 - ACTIVITY_DAYS)}T00:00:00Z`
  const pulls = github
    ? await github.pullsOpened(since).catch((error: unknown) => {
        console.warn("Couldn't read GitHub's pull requests:", String(error))
        return null
      })
    : null
  const activity: SiteActivity = {
    days: activityDays(
      today,
      RELEASES.map((release) => release.date),
      pulls ?? [],
    ),
    pullsKnown: pulls !== null,
  }
  return reply(activity)
}

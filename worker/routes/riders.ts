import { ApiPath } from '../../shared/apiPaths'
import { Method } from '../../shared/http'
import { RidersProblem, SearchQuery } from '../../shared/riderPoints'
import { trackDate } from '../../shared/trackTime'
import type { Env } from '../api'
import { searchRiders } from '../riderPoints'
import { countUse, type DailyUse } from './dailyUse'
import { allow, reply } from './http'

/** Longer than any name: the rest is left out. */
const LONGEST_NAME = 80

/**
 * Searches a day, each visitor's and the whole site's: each reads a season's
 * standings, so these keep the database's free daily reads for the rest of
 * the site.
 */
export const RIDER_SEARCH_LIMITS = { visitor: 60, site: 1000 } as const

const SEARCHES: DailyUse = {
  table: 'search_count',
  date: 'search_date',
  count: 'searches',
  limits: RIDER_SEARCH_LIMITS,
  visitorLimit: RidersProblem.VISITOR_LIMIT,
  siteLimit: RidersProblem.SITE_LIMIT,
}

/**
 * Riders' points by name (D44): GET `?name=`, and `&season=` for a past
 * one. What was searched for isn't kept; only that the visitor searched,
 * for the day's limits. Null for any other address.
 */
export async function ridersRoute(
  request: Request,
  env: Env,
  pathname: string,
  at: Date,
): Promise<Response | null> {
  if (pathname !== ApiPath.RIDERS) return null
  allow(request, Method.GET)
  const today = trackDate(at)
  await countUse(SEARCHES, request, env, today)
  const query = new URL(request.url).searchParams
  const found = await searchRiders(
    env,
    (query.get(SearchQuery.NAME) ?? '').slice(0, LONGEST_NAME),
    today,
    query.get(SearchQuery.SEASON) ?? '',
  )
  // The profile number is for Moto's race history look; the page needs none.
  return reply({
    ...found,
    riders: found.riders.map(({ name, from, rankings }) => ({
      name,
      from,
      rankings,
    })),
  })
}

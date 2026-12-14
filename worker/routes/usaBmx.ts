import { Method } from '../../shared/http'
import { addDays, isTrackDate, trackDate } from '../../shared/trackTime'
import {
  MOST_SENT,
  USA_BMX_RACES_PATH,
  UsaBmxProblem,
  toSend,
  type UsaBmxRaces,
  type UsaBmxSent,
} from '../../shared/usaBmxRequests'
import { adminRoute } from '../../shared/apiPaths'
import type { Env } from '../api'
import { KeyRefused, WrongTrack, type UsaBmxAdmin } from '../usaBmxAdmin'
import { Problem, allow, body, reply } from './http'
import { races } from './schedule'

const ROUTE = adminRoute(USA_BMX_RACES_PATH)

/** USA BMX's answer, or the problem a rider-facing page can show. */
async function asked<T>(question: () => Promise<T>): Promise<T> {
  try {
    return await question()
  } catch (error) {
    if (error instanceof WrongTrack)
      throw new Problem(409, UsaBmxProblem.WRONG_TRACK)
    if (error instanceof KeyRefused)
      throw new Problem(502, UsaBmxProblem.KEY_REFUSED)
    throw new Problem(502, UsaBmxProblem.UNREACHABLE)
  }
}

/**
 * Sending the track's local races to USA BMX (user, 2026-12-14; PLAN D41):
 * GET lists the races USA BMX doesn't have yet, POST `{ dates }` sends the
 * ones picked, one at a time, stopping at the first that fails. Null for any
 * other address.
 */
export async function usaBmxAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
  usaBmx: UsaBmxAdmin | null,
): Promise<Response | null> {
  if (route !== ROUTE) return null
  allow(request, Method.GET, Method.POST)
  const dates =
    request.method === Method.POST ? pickedDates(await body(request)) : null
  if (!usaBmx) throw new Problem(503, UsaBmxProblem.NOT_SET_UP)
  const today = trackDate(now)
  const missing = async () =>
    toSend(
      await races(env, addDays(today, 1)),
      await asked(() => usaBmx.datesFrom(addDays(today, 1))),
      today,
    )
  if (dates === null) {
    return reply({ missing: await missing() } satisfies UsaBmxRaces)
  }
  await asked(() => usaBmx.checkTrack())
  const picked = new Set(dates)
  const sent: string[] = []
  for (const race of await missing()) {
    if (!picked.has(race.date)) continue
    try {
      await usaBmx.addLocalRace(race)
    } catch {
      return reply({ sent, failed: race.date } satisfies UsaBmxSent)
    }
    sent.push(race.date)
  }
  return reply({ sent, failed: null } satisfies UsaBmxSent)
}

/** The dates picked, turned away unless a short list of real dates. */
function pickedDates({ dates }: Record<string, unknown>): string[] {
  if (
    !Array.isArray(dates) ||
    dates.length === 0 ||
    dates.length > MOST_SENT ||
    !dates.every((date) => isTrackDate(date))
  )
    throw new Problem(400, UsaBmxProblem.BAD_DATES)
  return dates
}

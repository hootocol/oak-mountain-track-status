import { Method } from '../../shared/http'
import { addDays, isTrackDate, trackDate } from '../../shared/trackTime'
import {
  MOST_SENT,
  USA_BMX_CANCEL_PATH,
  USA_BMX_RACES_PATH,
  UsaBmxProblem,
  notHere,
  toSend,
  type UsaBmxCancelled,
  type UsaBmxRaces,
  type UsaBmxSent,
} from '../../shared/usaBmxRequests'
import { adminRoute } from '../../shared/apiPaths'
import type { Env } from '../api'
import { KeyRefused, WrongTrack, type UsaBmxAdmin } from '../usaBmxAdmin'
import { Problem, allow, body, reply } from './http'
import { races } from './schedule'

const ROUTE = adminRoute(USA_BMX_RACES_PATH)
const CANCEL_ROUTE = adminRoute(USA_BMX_CANCEL_PATH)
/** Before any race: `races` from here reads them all. */
const EVERY_RACE = '0000-01-01'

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
 * The track's races and USA BMX's (user, 2026-12-14; PLAN D41): GET lists
 * the races USA BMX doesn't have yet and the days USA BMX has a race this
 * calendar doesn't; POST `{ dates }` sends the ones picked, and POST
 * `{ dates }` to the cancel address cancels them on USA BMX (user,
 * 2026-12-15), each one at a time, stopping at the first that fails. Null
 * for any other address.
 */
export async function usaBmxAdmin(
  request: Request,
  env: Env,
  now: Date,
  route: string,
  usaBmx: UsaBmxAdmin | null,
): Promise<Response | null> {
  if (route !== ROUTE && route !== CANCEL_ROUTE) return null
  const cancelling = route === CANCEL_ROUTE
  if (cancelling) allow(request, Method.POST)
  else allow(request, Method.GET, Method.POST)
  const dates =
    request.method === Method.POST
      ? pickedDates(
          await body(request),
          cancelling ? UsaBmxProblem.BAD_CANCEL : UsaBmxProblem.BAD_DATES,
        )
      : null
  if (!usaBmx) throw new Problem(503, UsaBmxProblem.NOT_SET_UP)
  const today = trackDate(now)
  const tomorrow = addDays(today, 1)
  /** Both calendars, read afresh. */
  const both = async () => {
    const [here, there] = await Promise.all([
      // Every race: one past may be postponed to a day ahead.
      races(env, EVERY_RACE),
      asked(() => usaBmx.racesFrom(tomorrow)),
    ])
    const onUsaBmx = new Set(there.map((race) => race.date))
    /** Races USA BMX gave a number for: the ones that can be cancelled. */
    const numbered = new Set(
      there.flatMap((race) => (race.id === null ? [] : [race.date])),
    )
    return {
      here,
      there,
      onUsaBmx,
      // Days USA BMX has a race this calendar doesn't, to cancel there.
      extra: notHere(here, onUsaBmx, today).filter((date) =>
        numbered.has(date),
      ),
    }
  }
  /**
   * After USA BMX turns away one race: the key itself, if USA BMX turns
   * that away too, fails the whole tap, saying so; else just that race.
   */
  const keyStillTaken = async (error: unknown) => {
    if (error instanceof KeyRefused) await asked(() => usaBmx.checkTrack())
  }
  if (dates === null) {
    const { here, onUsaBmx, extra } = await both()
    return reply({
      missing: toSend(here, onUsaBmx, today),
      extra,
    } satisfies UsaBmxRaces)
  }
  await asked(() => usaBmx.checkTrack())
  const picked = new Set(dates)
  const { here, there, onUsaBmx, extra } = await both()
  const done: string[] = []
  if (cancelling) {
    // Only a race this calendar doesn't have, whatever was asked.
    const cancellable = new Set(extra)
    const toCancel = there
      .filter((race) => picked.has(race.date) && cancellable.has(race.date))
      .sort((a, b) => a.date.localeCompare(b.date))
    for (const { id, date } of toCancel) {
      if (id === null) continue
      try {
        await usaBmx.cancelRace(id)
      } catch (error) {
        await keyStillTaken(error)
        return reply({
          cancelled: done,
          failed: date,
        } satisfies UsaBmxCancelled)
      }
      done.push(date)
    }
    return reply({ cancelled: done, failed: null } satisfies UsaBmxCancelled)
  }
  for (const race of toSend(here, onUsaBmx, today)) {
    if (!picked.has(race.date)) continue
    try {
      await usaBmx.addLocalRace(race)
    } catch (error) {
      await keyStillTaken(error)
      return reply({ sent: done, failed: race.date } satisfies UsaBmxSent)
    }
    done.push(race.date)
  }
  return reply({ sent: done, failed: null } satisfies UsaBmxSent)
}

/** The dates picked, turned away unless a short list of real dates. */
function pickedDates(
  { dates }: Record<string, unknown>,
  problem: (typeof UsaBmxProblem)[keyof typeof UsaBmxProblem],
): string[] {
  if (
    !Array.isArray(dates) ||
    dates.length === 0 ||
    dates.length > MOST_SENT ||
    !dates.every((date) => isTrackDate(date))
  )
    throw new Problem(400, problem)
  return dates
}

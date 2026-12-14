import { SITE_USER_AGENT } from '../shared/place'
import { Header } from '../shared/http'
import { addDays, trackDate, trackTimeOfDay } from '../shared/trackTime'
import {
  EVENT_PAGE_SIZE,
  EVENT_STATES,
  eventPageUrl,
  parseEventPage,
  type BmxEvent,
  type OtherRaces,
} from '../shared/usaBmxEvents'
import type { Env } from './api'

/**
 * USA BMX's event list is read once a day (user, 2026-12-13), in the small
 * hours, on its own schedule: every 5 minutes, 7 to 11 UTC (1 or 2 to 5 or 6
 * AM at the track). Its runs never share the every-minute run's free-plan
 * limits (50 requests out, 50 database queries), which alerts nearly use up.
 * Each run reads a few pages, going on where the last left off.
 */
export const EVENT_READ_CRON = '*/5 7-11 * * *'
/** The hours at the track to read in, retrying if a read fails. */
export const READ_FROM = '01:00'
export const READ_UNTIL = '05:00'
/** Pages a run: 2 queries a page, a page a second. */
export const PAGES_PER_RUN = 8
/** A state's pages, at most: past this the list is giving nonsense. */
const MOST_PAGES = 100
/** A page that hasn't come by now isn't coming. */
const PAGE_TIMEOUT_MS = 10_000

/** One page of a state's upcoming races, as the list gives it. */
export type FetchEventPage = (state: string, page: number) => Promise<unknown>

/** Says who's asking, politely, and waits a second between pages. */
export const fetchEventPage: FetchEventPage = async (state, page) => {
  if (page > 1) await new Promise((resolve) => setTimeout(resolve, 1000))
  const response = await fetch(eventPageUrl(state, page), {
    headers: { [Header.USER_AGENT]: SITE_USER_AGENT },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  })
  if (!response.ok)
    throw new Error(`USA BMX's event list answered ${response.status}.`)
  return response.json()
}

interface ReadRow {
  read_on: string
  state_index: number
  page: number
  done_on: string | null
}

const COLUMNS = 14

/**
 * A page's races in one query (5 rows, 70 values: under D1's 100), each
 * marked seen today.
 */
const keep = (env: Env, events: readonly BmxEvent[], today: string) =>
  env.DB.prepare(
    `INSERT INTO bmx_event (id, kind, name, from_date, to_date, track, city,
       state, latitude, longitude, signup, racing, fee, seen_on)
     VALUES ${events.map(() => `(${Array(COLUMNS).fill('?').join(', ')})`).join(', ')}
     ON CONFLICT (id) DO UPDATE SET kind = excluded.kind, name = excluded.name,
       from_date = excluded.from_date, to_date = excluded.to_date,
       track = excluded.track, city = excluded.city, state = excluded.state,
       latitude = excluded.latitude, longitude = excluded.longitude,
       signup = excluded.signup, racing = excluded.racing, fee = excluded.fee,
       seen_on = excluded.seen_on`,
  ).bind(
    ...events.flatMap((event) => [
      event.id,
      event.kind,
      event.name,
      event.from,
      event.to,
      event.track,
      event.city,
      event.state,
      event.latitude,
      event.longitude,
      event.signup,
      event.racing,
      event.fee,
      today,
    ]),
  )

/**
 * The day's read of USA BMX's event list, a few pages a run, going on where
 * the last run left off. Once every state is read through, races the reads
 * stopped seeing are dropped. A failed page throws; the next run tries it
 * again, and the races read before stay until a read gets through.
 */
export async function runEventReads(
  env: Env,
  {
    now,
    fetchPage = fetchEventPage,
  }: { now: () => Date; fetchPage?: FetchEventPage },
) {
  const at = now()
  const time = trackTimeOfDay(at)
  if (time < READ_FROM || time >= READ_UNTIL) return
  const today = trackDate(at)
  const row = await env.DB.prepare(
    'SELECT read_on, state_index, page, done_on FROM bmx_event_read WHERE id = 1',
  ).first<ReadRow>()
  if (row?.done_on === today) return
  let [stateIndex, page] =
    row?.read_on === today ? [row.state_index, row.page] : [0, 1]
  const saveWhere = () =>
    env.DB.prepare(
      `INSERT INTO bmx_event_read (id, read_on, state_index, page)
       VALUES (1, ?, ?, ?)
       ON CONFLICT (id) DO UPDATE SET read_on = excluded.read_on,
         state_index = excluded.state_index, page = excluded.page`,
    ).bind(today, stateIndex, page)
  for (let n = 0; n < PAGES_PER_RUN && stateIndex < EVENT_STATES.length; n++) {
    const read = parseEventPage(await fetchPage(EVENT_STATES[stateIndex], page))
    if (read === null)
      throw new Error("USA BMX's event list wasn't the shape it was.")
    const last =
      read.items < EVENT_PAGE_SIZE ||
      page * EVENT_PAGE_SIZE >= read.total ||
      page >= MOST_PAGES
    if (last) [stateIndex, page] = [stateIndex + 1, 1]
    else page++
    // The races and where the read is, together: a page is read once.
    await env.DB.batch([
      ...(read.events.length ? [keep(env, read.events, today)] : []),
      saveWhere(),
    ])
  }
  if (stateIndex < EVENT_STATES.length) return
  // Read through: done for today, whatever comes next.
  await env.DB.prepare('UPDATE bmx_event_read SET done_on = ? WHERE id = 1')
    .bind(today)
    .run()
  const counts = await env.DB.prepare(
    `SELECT SUM(seen_on = ?) AS seen, SUM(to_date >= ?) AS upcoming
     FROM bmx_event`,
  )
    .bind(today, today)
    .first<{ seen: number | null; upcoming: number | null }>()
  const [seen, upcoming] = [counts?.seen ?? 0, counts?.upcoming ?? 0]
  // Under half: more likely the list broke than half the races went.
  if (seen * 2 < upcoming)
    throw new Error(
      `USA BMX's event list showed ${seen} of ${upcoming} races; kept them all.`,
    )
  // A race two reads in a row didn't see is gone (one miss may be pages
  // shifting mid-read). Gold Cup races that have started (the list stops
  // showing them) stay a year, so one that moved earlier is never given its
  // announced date once it's under way or over.
  await env.DB.prepare(
    `DELETE FROM bmx_event WHERE seen_on < ? AND NOT (
       kind LIKE '%gold cup%' AND from_date < ? AND to_date >= ?)`,
  )
    .bind(addDays(today, -1), today, addDays(today, -365))
    .run()
}

/**
 * The other tracks' races still to come, and this season's Gold Cup races
 * (past ones too, for the Gold Cup's dates), as the last full read left
 * them, in date order; null until the list has been read through once.
 */
export async function otherRaces(
  env: Env,
  today: string,
): Promise<OtherRaces | null> {
  const [read, events] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare('SELECT done_on FROM bmx_event_read WHERE id = 1'),
    env.DB.prepare(
      `SELECT id, kind, name, from_date AS "from", to_date AS "to", track, city,
         state, latitude, longitude, signup, racing, fee
       FROM bmx_event WHERE to_date >= ? OR kind LIKE '%gold cup%'
       ORDER BY from_date, id`,
    ).bind(today),
  ])
  const readOn = read.results[0]?.done_on
  if (typeof readOn !== 'string') return null
  return { readOn, events: events.results as unknown as BmxEvent[] }
}

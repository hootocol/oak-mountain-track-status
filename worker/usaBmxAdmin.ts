import { ContentType, Header, Method, bearer } from '../shared/http'
import { SITE_USER_AGENT } from '../shared/place'
import type { UsaBmxListed, UsaBmxRace } from '../shared/usaBmxRequests'

/**
 * USA BMX's track-operator admin (Directus), with the operator's own key, set
 * as the USABMX_TOKEN secret (user, 2026-12-14; PLAN D41). It only reads
 * Oak Mountain's races and adds local races, as the admin's Add Single Event
 * form does.
 */
export const USA_BMX_ADMIN = 'https://admin.usabmx.com'
/** Oak Mountain BMX on USA BMX. */
export const OAK_MOUNTAIN_TRACK = 551
/** The admin's Add Single Event flow (Flows, in the races list's sidebar). */
export const ADD_SINGLE_EVENT_FLOW = 'b3f91b1a-3708-40b7-9eeb-5a672bc8a912'
/** That form's event type for a Local Race. */
export const LOCAL_RACE_EVENT = '6'
const RACES = 'bmx_races'
/** The account's picked track, and the tracks it's a contact for. */
const ACCOUNT_TRACKS = 'current_track,bmx_tracks_contacts.bmx_tracks_id'
/** More of Oak Mountain's races than a few seasons hold. */
const MOST_READ = 500
/** A race's number, though USA BMX may give it as text; null with none. */
const idOf = (id: unknown): number | null =>
  typeof id === 'number' && Number.isSafeInteger(id)
    ? id
    : typeof id === 'string' &&
        /^[0-9]+$/.test(id) &&
        Number.isSafeInteger(Number(id))
      ? Number(id)
      : null

/** A race's status once cancelled, as USA BMX's admin writes it. */
const CANCELLED = 'CANCELLED'
const USA_BMX_TIMEOUT_MS = 10_000
/** `YYYY-MM-DD`, the day part of a date USA BMX gives. */
const DAY = 'YYYY-MM-DD'

/** The key's account isn't set to Oak Mountain, where the form puts races. */
export class WrongTrack extends Error {}
/** USA BMX didn't take the key: it was changed, or never right. */
export class KeyRefused extends Error {}
const REFUSED = new Set([401, 403])

export interface UsaBmxAdmin {
  /** Refuses unless the key's account is set to Oak Mountain BMX. */
  checkTrack(): Promise<void>
  /**
   * The races Oak Mountain has on USA BMX, `from` (`YYYY-MM-DD`) on; one
   * cancelled there isn't (user, 2026-12-15).
   */
  racesFrom(from: string): Promise<UsaBmxListed[]>
  /** Asks USA BMX for a local race, waiting for its approval. */
  addLocalRace(race: UsaBmxRace): Promise<void>
  /** Sets a race Cancelled: a track can't delete one there. */
  cancelRace(id: number): Promise<void>
}

export function usaBmxAdmin(
  token: string,
  fetcher: typeof fetch = fetch,
): UsaBmxAdmin {
  /** USA BMX's answer, once it's OK. */
  const ask = async (path: string, init: RequestInit = {}) => {
    const response = await fetcher(`${USA_BMX_ADMIN}${path}`, {
      ...init,
      headers: {
        [Header.AUTHORIZATION]: bearer(token),
        [Header.CONTENT_TYPE]: ContentType.JSON,
        [Header.USER_AGENT]: SITE_USER_AGENT,
      },
      signal: AbortSignal.timeout(USA_BMX_TIMEOUT_MS),
    })
    if (REFUSED.has(response.status)) throw new KeyRefused()
    if (!response.ok)
      throw new Error(`USA BMX's admin answered ${response.status}.`)
    return response
  }
  /** What USA BMX sent back, read. */
  const read = async (path: string) =>
    (await ask(path)).json<{ data?: unknown }>()
  return {
    async checkTrack() {
      const query = new URLSearchParams({ fields: ACCOUNT_TRACKS })
      const { data } = await read(`/users/me?${query}`)
      const account = data as
        { current_track?: unknown; bmx_tracks_contacts?: unknown } | undefined
      const linked = Array.isArray(account?.bmx_tracks_contacts)
        ? account.bmx_tracks_contacts.map((link: { bmx_tracks_id?: unknown }) =>
            Number(link?.bmx_tracks_id),
          )
        : []
      // The track picked at the top of USA BMX's admin, or, with none
      // picked, the one track the account is a contact for.
      const track =
        account?.current_track != null
          ? Number(account.current_track)
          : linked.length === 1
            ? linked[0]
            : null
      if (track !== OAK_MOUNTAIN_TRACK) throw new WrongTrack()
    },
    async racesFrom(from) {
      const query = new URLSearchParams({
        fields: 'id,begins_on,status',
        limit: String(MOST_READ),
        'filter[bmx_track_id][_eq]': String(OAK_MOUNTAIN_TRACK),
        'filter[begins_on][_gte]': from,
      })
      const { data } = await read(`/items/${RACES}?${query}`)
      if (!Array.isArray(data))
        throw new Error("USA BMX's admin sent no races list.")
      const listed: UsaBmxListed[] = []
      for (const race of data as {
        id?: unknown
        begins_on?: unknown
        status?: unknown
      }[]) {
        if (typeof race.begins_on !== 'string' || race.status === CANCELLED)
          continue
        // A day, though USA BMX may give it with a time.
        listed.push({
          id: idOf(race.id),
          date: race.begins_on.slice(0, DAY.length),
        })
      }
      return listed
    },
    async cancelRace(id) {
      await ask(`/items/${RACES}/${id}`, {
        method: Method.PATCH,
        body: JSON.stringify({ status: CANCELLED }),
      })
    },
    async addLocalRace({ date, registrationStart, registrationEnd }) {
      // An OK is enough: a flow with nothing to say back sends no body.
      await ask(`/flows/trigger/${ADD_SINGLE_EVENT_FLOW}`, {
        method: Method.POST,
        body: JSON.stringify({
          event_type: LOCAL_RACE_EVENT,
          begins_on: date,
          registration_start_time: registrationStart,
          registration_end_time: registrationEnd,
          collection: RACES,
        }),
      })
    },
  }
}

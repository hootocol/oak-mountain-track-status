import { noteError } from './siteErrors'
import { Header } from '../shared/http'
import { SITE_USER_AGENT, TRACK_NAME } from '../shared/place'
import { milesApart } from '../shared/usaBmxEvents'
import { addDays, trackDate } from '../shared/trackTime'
import { US_TRACKS, type UsTrack } from '../shared/usTracks'
import type { Env } from './api'

/**
 * USA BMX's list of US tracks, read again each week (user, 2026-12-16): the
 * list was read once, by hand, and tracks open, close and move. Each track's
 * spot measures drives from any town for Moto (`shared/racesNear.ts`). It's
 * read with the other tracks' races, on their nightly schedule
 * (EVENT_READ_CRON), so it takes no schedule of its own.
 */
export const TRACK_LIST_URL =
  'https://www.usabmx.com/api/directus/items/bmx_tracks?limit=-1&fields=name,city,state_abbreviation,country,latitude,longitude,active'

/** Days between reads. */
export const READ_EVERY_DAYS = 7

/** A list this short is broken, not the country's tracks. */
const FEWEST = 100

/** The list's whole answer: well under a megabyte. */
const TIMEOUT_MS = 20_000

/** Asks for the list. */
export type FetchTrackList = (url: string) => Promise<unknown>

export const fetchTrackList: FetchTrackList = async (url) => {
  const response = await fetch(url, {
    headers: { [Header.USER_AGENT]: SITE_USER_AGENT },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok)
    throw new Error(`USA BMX's track list answered ${response.status}.`)
  return response.json()
}

/**
 * Entries that aren't tracks: USA BMX's own office (its spot is in Arizona),
 * membership and test entries. Series and leagues have no spot, so the
 * spot check leaves them out too.
 */
const NOT_A_TRACK = /^usa ?bmx\b|^membership\b|\btest\b/i

/** Four places after the point: about 30 feet, plenty for a drive. */
const rounded = (degrees: number) => Math.round(degrees * 10_000) / 10_000

/** On one line: a name is one line of Moto's lookup. */
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/**
 * Oak Mountain as the site knows it: its own schedule is found by this name,
 * so a new name or a lapse on USA BMX's list doesn't lose it.
 */
const OURS = US_TRACKS.find(([, , name]) => name === TRACK_NAME)

/** A listing this close to Oak Mountain is Oak Mountain. */
const OURS_MILES = 1

const isOurs = ([, , name, latitude, longitude]: UsTrack) =>
  name === TRACK_NAME ||
  (OURS?.[3] != null &&
    OURS[4] != null &&
    latitude !== null &&
    longitude !== null &&
    milesApart(
      { latitude: OURS[3], longitude: OURS[4] },
      { latitude, longitude },
    ) <= OURS_MILES)

/** The open US tracks with a spot, as the site lists them; null if not a list. */
function tracksIn(answer: unknown): UsTrack[] | null {
  const data = (answer as { data?: unknown } | null)?.data
  if (!Array.isArray(data)) return null
  const listed = data.flatMap((entry: Record<string, unknown>): UsTrack[] => {
    const { name, city, state_abbreviation: state, country } = entry
    const latitude = Number(entry.latitude)
    const longitude = Number(entry.longitude)
    if (
      entry.active !== true ||
      country !== 'USA' ||
      typeof name !== 'string' ||
      typeof state !== 'string' ||
      NOT_A_TRACK.test(name.trim()) ||
      entry.latitude == null ||
      entry.longitude == null ||
      // In the US, Alaska and Hawaii too.
      !(latitude > 18 && latitude < 72 && longitude > -170 && longitude < -65)
    )
      return []
    return [
      [
        state.trim().toUpperCase(),
        typeof city === 'string' ? oneLine(city) : '',
        oneLine(name),
        rounded(latitude),
        rounded(longitude),
      ],
    ]
  })
  return [
    ...listed.filter((track) => !isOurs(track)),
    ...(OURS ? [OURS] : []),
  ].sort(
    (a, b) =>
      a[0].localeCompare(b[0]) ||
      a[1].localeCompare(b[1]) ||
      a[2].localeCompare(b[2]),
  )
}

interface ListRow {
  read_on: string | null
  tried_on: string
  tracks: string
}

/**
 * The week's read of the list, at most once a day: a failed read waits for
 * the next day, and keeps the list there was. So does a list under half the
 * last one, more likely broken than half the tracks gone.
 */
export async function runTrackListRead(
  env: Env,
  {
    now,
    fetchList = fetchTrackList,
  }: { now: () => Date; fetchList?: FetchTrackList },
) {
  const today = trackDate(now())
  const row = await env.DB.prepare(
    'SELECT read_on, tried_on, tracks FROM bmx_track_list WHERE id = 1',
  ).first<ListRow>()
  if (row?.tried_on === today) return
  if (row?.read_on && addDays(row.read_on, READ_EVERY_DAYS) > today) return
  await env.DB.prepare(
    `INSERT INTO bmx_track_list (id, tried_on) VALUES (1, ?)
     ON CONFLICT (id) DO UPDATE SET tried_on = excluded.tried_on`,
  )
    .bind(today)
    .run()
  const tracks = tracksIn(await fetchList(TRACK_LIST_URL))
  if (tracks === null)
    throw new Error("USA BMX's track list wasn't the shape it was.")
  const before = row ? (JSON.parse(row.tracks) as unknown[]).length : 0
  if (tracks.length < FEWEST || tracks.length * 2 < before)
    throw new Error(
      `USA BMX's track list had ${tracks.length} tracks, after ${before}; kept the last.`,
    )
  await env.DB.prepare(
    'UPDATE bmx_track_list SET read_on = ?, tracks = ? WHERE id = 1',
  )
    .bind(today, JSON.stringify(tracks))
    .run()
}

/** The tracks as last read, or the list kept in the code until one is. */
export async function knownTracks(env: Env): Promise<readonly UsTrack[]> {
  try {
    const row = await env.DB.prepare(
      'SELECT read_on, tracks FROM bmx_track_list WHERE id = 1',
    ).first<{ read_on: string | null; tracks: string }>()
    if (!row?.read_on) return US_TRACKS
    return JSON.parse(row.tracks) as UsTrack[]
  } catch (error) {
    // An older list still answers.
    await noteError(env, "The track list wasn't read:", error)
    return US_TRACKS
  }
}

import type Anthropic from '@anthropic-ai/sdk'
import { Header } from '../shared/http'
import { SITE_USER_AGENT } from '../shared/place'
import {
  GOLD_CUP_SEASON,
  findSheetMoto,
  goldCupPlaces,
  loose,
  qualifiersByRegion,
  type MotoRider,
  type QualifiersRaced,
  type RaceHighlight,
} from '../shared/motoPoints'
import {
  PointsKind,
  type RiderPoints,
  type RiderSearch,
} from '../shared/riderPoints'
import type { UsTrack } from '../shared/usTracks'
import type { Env } from './api'
import type { Lookup } from './ask'
import { copyOf, rankingLine, readWords, standingsWords } from './pointsLookup'
import { searchRiders } from './riderPoints'

/**
 * Points for the riders in one moto (user, 2026-12-29): "how many district
 * points or Gold Cup points ... riders in a moto have", and what each place
 * is worth in Gold Cup points once the asker says it was a Gold Cup race.
 */

const MOTO_INPUT = {
  type: 'object' as const,
  properties: {
    moto: {
      type: 'string',
      description:
        'The moto as its button names it ("Moto 23, 14 Expert"), or its number. Leave out when the sheet shows one moto.',
    },
  },
  additionalProperties: false,
}

/** Moto asking whether the race was a Gold Cup race: Yes and No to tap. */
export const GOLD_CUP_RACE_REQUEST: Omit<Lookup, 'run'> = {
  tool: {
    name: 'ask_gold_cup_race',
    description:
      "Shows the asker Yes and No buttons to tap: was the race a Gold Cup race? A moto sheet doesn't say. Use it when asked about Gold Cup points for places in a moto, unless the asker has already said in this conversation whether it was one.",
    input_schema: { type: 'object', properties: {} },
  } satisfies Anthropic.Tool,
  tag: 'gold_cup_race_request',
  failed:
    "The buttons couldn't be shown: ask in words whether it was a Gold Cup race.",
}

/** What Moto is told once the Yes and No buttons are up. */
export const GOLD_CUP_RACE_ASKED =
  "The page now shows Yes and No buttons. The asker sees only what you write from here on: write the whole answer now. Give no Gold Cup points yet; say, in a sentence, that a moto sheet doesn't show whether the race was a Gold Cup race, and to tap whether it was."

/** What each place in a moto is worth in Gold Cup points, worked out by the Worker. */
export const GOLD_CUP_PLACES_LOOKUP: Omit<Lookup, 'run'> = {
  tool: {
    name: 'gold_cup_points_by_place',
    description:
      "Gives what each place in a moto on the moto sheets is worth in Gold Cup points, to each rider, worked out from the rulebook's table. Use it only once the asker has said the race was a Gold Cup race; at any other race no one earns Gold Cup points. Give every place it gives.",
    input_schema: MOTO_INPUT,
  } satisfies Anthropic.Tool,
  tag: 'gold_cup_places',
  failed: "The Gold Cup points couldn't be worked out just now.",
}

/** Each rider's standings in a moto, and their Gold Cup qualifiers. */
export const MOTO_POINTS_LOOKUP: Omit<Lookup, 'run'> = {
  tool: {
    name: 'look_up_moto_points',
    description:
      "Looks up every rider in a moto on the moto sheets: their USA BMX points standings (district, Gold Cup in every region they're ranked in, national age group and national) for the race's season, and how many Gold Cup qualifiers they raced that season in each region. Use it when asked about the points, standings or Gold Cup qualifiers of the riders in a moto. Give every rider it gives, each with every ranking and region; never leave one out.",
    input_schema: MOTO_INPUT,
  } satisfies Anthropic.Tool,
  tag: 'moto_points',
  failed: "The riders' points couldn't be read just now.",
}

/** The moto asked for, or what to tell Moto instead. */
function motoOrHelp(sheets: readonly string[], input: unknown) {
  const asked =
    typeof input === 'object' && input !== null
      ? (input as Record<string, unknown>).moto
      : undefined
  const found = findSheetMoto(sheets, asked)
  if ('moto' in found) return found.moto
  if (found.labels.length === 0)
    return 'There is no moto sheet in this conversation: ask for one first (ask_for_moto_sheet).'
  return `Name one of the motos on the sheet: ${found.labels.join('; ')}. When it isn't clear which is the asker's, ask with ask_which_moto.`
}

export function lookUpGoldCupPlaces(
  sheets: readonly string[],
  input: unknown,
): string {
  const moto = motoOrHelp(sheets, input)
  return typeof moto === 'string' ? moto : goldCupPlaces(moto)
}

/** A rider's race history, as USA BMX's dashboard gives it. */
const RACE_HISTORY =
  'https://www.usabmx.com/api/backend/dashboard/race-highlight'
/** Races a page: the most USA BMX's page gives. */
const RACES_A_PAGE = 300
/** Pages read at most: a rider with 900 races over the years. */
const MOST_PAGES = 3
const HISTORY_TIMEOUT_MS = 10_000

/** A rider's races over every season; throws when USA BMX doesn't answer. */
export type FetchRaces = (profile: number) => Promise<RaceHighlight[]>

export const fetchRaces: FetchRaces = async (profile) => {
  const races: RaceHighlight[] = []
  for (let page = 1; page <= MOST_PAGES; page++) {
    const response = await fetch(
      `${RACE_HISTORY}?${new URLSearchParams({
        profile_id: String(profile),
        page: String(page),
        limit: String(RACES_A_PAGE),
      })}`,
      {
        headers: { [Header.USER_AGENT]: SITE_USER_AGENT },
        signal: AbortSignal.timeout(HISTORY_TIMEOUT_MS),
      },
    )
    if (!response.ok)
      throw new Error(`USA BMX's race history answered ${response.status}.`)
    const json = (await response.json()) as {
      total_records?: unknown
      data?: unknown
    }
    if (!Array.isArray(json.data))
      throw new Error("USA BMX's race history has lost its shape.")
    races.push(...(json.data as RaceHighlight[]))
    // Without a total, a short page is the last; with one, a page short of
    // it would leave races out (review, 2026-12-29).
    const total =
      typeof json.total_records === 'number' ? json.total_records : null
    if (total !== null && races.length >= total) return races
    if (json.data.length < RACES_A_PAGE) {
      if (total === null) return races
      throw new Error("USA BMX's race history came up short of its total.")
    }
  }
  // Counting only some of a rider's races could leave out qualifiers.
  throw new Error(
    `A race history has more races than the ${MOST_PAGES * RACES_A_PAGE} read.`,
  )
}

/** A rider as the sheet names them: "Holden Murphy (14E, FL03)". */
function riderWords(rider: MotoRider) {
  const about = [rider.ageProf, rider.district].filter(Boolean).join(', ')
  const who = rider.name ?? `Bike ${rider.plate ?? '?'} (name not read)`
  return about ? `${who} (${about})` : who
}

/**
 * The rider found for a sheet's row, or none, or many who could be. Only a
 * rider of the sheet's very name: a search also finds names that only start
 * the same ("Ava Kim" finds Avary Kimball), and giving their points would
 * give another child's (review, 2026-12-29). When the sheet shows a
 * district, the one ranked there; one ranked only in another district isn't
 * the sheet's rider.
 */
function riderFor(
  rider: MotoRider & { name: string },
  search: RiderSearch,
): RiderPoints | 'none' | 'many' {
  const named = search.riders.filter(
    (found) => loose(found.name) === loose(rider.name),
  )
  const districts = (found: RiderPoints) =>
    found.rankings.filter((r) => r.kind === PointsKind.DISTRICT)
  const could = rider.district
    ? ([
        named.filter((f) =>
          districts(f).some((r) => r.area === rider.district),
        ),
        named.filter((f) => districts(f).length === 0),
      ].find((riders) => riders.length > 0) ?? [])
    : named
  // A search cut short may have left the sheet's rider out, for one of the
  // same name elsewhere to stand in for (review, 2026-12-29).
  if (search.more) return 'many'
  if (could.length === 1) return could[0]
  return could.length === 0 ? 'none' : 'many'
}

function qualifierLine(season: string, raced: QualifiersRaced) {
  const regions = raced.regions.map((r) => `${r.region} ${r.qualifiers}`)
  const unplaced =
    raced.unplaced > 0
      ? [`${raced.unplaced} at a track whose region isn't known`]
      : []
  const all = [...regions, ...unplaced]
  const drawn =
    season === GOLD_CUP_SEASON
      ? ''
      : ` (regions as the ${GOLD_CUP_SEASON} Gold Cup schedule draws them)`
  return all.length === 0
    ? `Gold Cup qualifiers raced in ${season}: none`
    : `Gold Cup qualifiers raced in ${season}, by region${drawn}: ${all.join('; ')}`
}

/** The riders' standings and Gold Cup qualifiers, as Moto is given them. */
export async function lookUpMotoPoints(
  env: Env,
  sheets: readonly string[],
  input: unknown,
  today: string,
  {
    tracks,
    races = fetchRaces,
    noted = async () => {},
  }: {
    tracks: () => Promise<readonly UsTrack[]>
    races?: FetchRaces
    /** A race history that couldn't be read, for the admin page. */
    noted?: (error: unknown) => Promise<void>
  },
): Promise<string> {
  const moto = motoOrHelp(sheets, input)
  if (typeof moto === 'string') return moto
  const copy = await copyOf(env)
  const newest = copy.seasons[0] ?? today.slice(0, 4)
  const season =
    moto.season && copy.seasons.includes(moto.season) ? moto.season : newest
  const lines = [
    `${standingsWords(season, copy)} standings${readWords(season, copy)}, for the riders of ${moto.label}, in the sheet's order:`,
  ]
  if (moto.season && moto.season !== season)
    lines.push(
      `The race is from ${moto.season}, whose standings this site doesn't have: these are ${season}'s.`,
    )
  // One search at a time: each reads the season's lists.
  const found: (RiderPoints | null | 'many' | 'none')[] = []
  for (const rider of moto.riders) {
    if (!rider.name) {
      found.push(null)
      continue
    }
    const name = rider.name
    found.push(
      riderFor(
        { ...rider, name },
        await searchRiders(env, name, today, season),
      ),
    )
  }
  const history = await historiesFor(found, season, tracks, races, noted)
  moto.riders.forEach((rider, index) => {
    const each = found[index]
    lines.push(`${riderWords(rider)}:`)
    if (each === null) lines.push('- not looked up: the name was not read')
    else if (each === 'none')
      lines.push(`- not in USA BMX's ${season} standings`)
    else if (each === 'many')
      lines.push(
        "- more than one rider has this name, and the sheet doesn't show which: not looked up",
      )
    else {
      for (const r of each.rankings) lines.push(`- ${rankingLine(r)}`)
      if (each.rankings.length === 0) lines.push('- no rankings')
      lines.push(`- ${history[index]}`)
    }
  })
  return lines.join('\n')
}

/** Each found rider's Gold Cup qualifiers line, read at once. */
async function historiesFor(
  found: (RiderPoints | null | string)[],
  season: string,
  tracks: () => Promise<readonly UsTrack[]>,
  races: FetchRaces,
  noted: (error: unknown) => Promise<void>,
): Promise<string[]> {
  const known = found.some((f) => typeof f === 'object' && f?.profile)
  const list = known ? await tracks() : []
  return Promise.all(
    found.map(async (each) => {
      if (typeof each !== 'object' || each === null) return ''
      if (each.profile === undefined)
        return 'Gold Cup qualifiers raced: not known (USA BMX shows no profile number for this rider)'
      try {
        return qualifierLine(
          season,
          qualifiersByRegion(await races(each.profile), season, list),
        )
      } catch (error) {
        await noted(error)
        return "Gold Cup qualifiers raced: USA BMX's race history couldn't be read just now"
      }
    }),
  )
}

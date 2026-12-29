/**
 * Points for the riders in one moto (user, 2026-12-29): what each place is
 * worth in Gold Cup points, and the motos of a sheet as Moto was given it,
 * so the Worker can look up each rider's standings and Gold Cup qualifiers.
 */
import { GOLD_CUP_2027 } from './goldCup'
import {
  CLASS_LINE,
  NAME_NOT_READ,
  PointsColumn,
  SKILL_NOT_READ,
  UNREAD,
  motoLabel,
  placePoints,
  type SheetClass,
} from './motoSheets'
import type { UsTrack } from './usTracks'

/**
 * Gold Cup points for 1st to 8th in a main (2026 rulebook, VII, the Gold
 * Cup / State / Provincial table): no rider points added, and a qualifier's
 * triple points never multiply them.
 */
export const GOLD_CUP_POINTS: Record<PointsColumn, readonly number[]> = {
  [PointsColumn.NOVICE]: [18, 17, 16, 15, 14, 13, 12, 11],
  [PointsColumn.INTERMEDIATE]: [19, 18, 17, 16, 15, 14, 13, 12],
  [PointsColumn.EXPERT]: [20, 19, 18, 17, 16, 15, 14, 13],
  [PointsColumn.GIRLS_EXPERT]: [20, 19, 18, 17, 16, 15, 14, 13],
  [PointsColumn.CRUISER]: [20, 19, 18, 17, 16, 15, 14, 13],
}
/** Gold Cup points for a rider who doesn't make the main (DNQ). */
export const GOLD_CUP_DNQ = 10
/** The most riders a main has. */
const MAIN_RIDERS = 8

/**
 * Whether the race was a Gold Cup race, for the asker to tap (user,
 * 2026-12-29: "moto just needs to ask if it is a GC race"). `words` is
 * what tapping it sends.
 */
export const GOLD_CUP_RACE_ANSWERS = [
  { short: 'Yes', words: 'Yes, it was a Gold Cup race' },
  { short: 'No', words: 'No, it was not a Gold Cup race' },
] as const

/** The season the Gold Cup schedule this site has is for. */
export const GOLD_CUP_SEASON = GOLD_CUP_2027[0].finals.from.slice(0, 4)

/** A rider on a moto, as Moto was given the sheet; null where it wasn't read. */
export interface MotoRider {
  name: string | null
  /** Their bike number, to name them by when the name wasn't read. */
  plate: string | null
  /** Their district (AL01); null when the sheet shows none, or GC and the like. */
  district: string | null
  ageProf: string | null
}

/** One moto of a sheet, read back from the text Moto was given. */
export interface SheetMoto {
  /** As its button names it: "Moto 23, 14 Expert". */
  label: string
  /** The race's year, from its date; null when the date wasn't read. */
  season: string | null
  riders: MotoRider[]
  /** As much of the class as its points need. */
  sheet: SheetClass
}

const RIDER = /^- (.+?), bike (\S+)(?: \(([^)]*)\))?: (.+)$/
const DISTRICT = /^[A-Z]{2}\d{2}$/
const YEAR = /\b(\d{4})\b/

const read = (value: string | undefined) =>
  value === undefined || value.trim() === UNREAD ? null : value.trim()

/** The motos of a sheet as Moto was given it (`describeSheet`), in order. */
export function sheetMotosOf(text: string): SheetMoto[] {
  return text.split(/\n\s*\n/).flatMap((block) => {
    // Notes can come before a class's first line (review, 2026-12-29).
    const all = block.trim().split('\n')
    const at = all.findIndex((line) => CLASS_LINE.test(line))
    if (at < 0) return []
    const found = CLASS_LINE.exec(all[at])!
    const lines = all.slice(at + 1)
    const [, date, name, moto, count] = found
    const riders = lines.flatMap((line): MotoRider[] => {
      const rider = RIDER.exec(line)
      if (!rider) return []
      const [, who, plate, where, about] = rider
      const district = where?.split(',')[0].trim() ?? ''
      const ageProf = about.split(/[,;]/)[0].trim()
      return [
        {
          name: who === NAME_NOT_READ ? null : who,
          plate: read(plate),
          district: DISTRICT.test(district) ? district : null,
          ageProf: ageProf === SKILL_NOT_READ ? null : ageProf,
        },
      ]
    })
    return [
      {
        label: motoLabel(name, read(moto)),
        season: YEAR.exec(read(date) ?? '')?.[1] ?? null,
        riders,
        sheet: {
          class: name,
          riders_count: read(count),
          riders: riders.map((r) => ({
            name: r.name,
            plate: r.plate,
            age_prof: r.ageProf,
          })),
        },
      },
    ]
  })
}

/** A name as asked, matched however it's written: "moto 5", "Moto 5, 10 Novice". */
export const loose = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, ' ')
    .trim()

/**
 * The moto asked for, from the latest sheet that has it: by its button's
 * name, its number or its class; the only one when none is named. Else the
 * motos there are, to say.
 */
export function findSheetMoto(
  sheets: readonly string[],
  asked: unknown,
): { moto: SheetMoto } | { labels: string[] } {
  const want = loose(typeof asked === 'string' ? asked : '')
  const latest = sheetMotosOf(sheets.at(-1) ?? '')
  if (!want) return latest.length === 1 ? { moto: latest[0] } : labels(latest)
  const number = /^(?:moto )?(\S+)$/.exec(want)?.[1]
  for (const sheet of [...sheets].reverse()) {
    const motos = sheetMotosOf(sheet)
    // Two motos of the class or number asked for are named, never one
    // picked (review, 2026-12-29).
    const found = [
      motos.filter((m) => loose(m.label) === want),
      motos.filter((m) => loose(m.sheet.class ?? '') === want),
      motos.filter(
        (m) =>
          number !== undefined && loose(m.label).startsWith(`moto ${number} `),
      ),
    ].find((matched) => matched.length > 0)
    if (found) return found.length === 1 ? { moto: found[0] } : labels(found)
  }
  return labels(latest)
}

const labels = (motos: SheetMoto[]) => ({ labels: motos.map((m) => m.label) })

const PLACES = [
  'First',
  'Second',
  'Third',
  'Fourth',
  'Fifth',
  'Sixth',
  'Seventh',
  'Eighth',
]

const listed = (names: string[]) =>
  names.length < 2
    ? names.join('')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/**
 * What each place in a moto is worth in Gold Cup points, to each rider: by
 * the same column as district points (rulebook VII, rules 7 to 9), one
 * place for each rider in the class, up to a main's 8. Worked out here, not
 * left to Moto.
 */
export function goldCupPlaces({ label, sheet }: SheetMoto): string {
  const opening = `Gold Cup points by place for ${label} (rulebook VII, the Gold Cup / State table: no rider points added, and never multiplied; earned only at a Gold Cup qualifier and on the Saturday and Sunday of a Gold Cup Finals, never at its Friday pre-race).`
  const all = placePoints(sheet)
  if (all.length === 0)
    return `${opening} An open class earns no points (rulebook VII, rule 7).`
  const count = Number.parseInt(sheet.riders_count ?? '', 10)
  const riders = Number.isFinite(count) ? count : all.length
  const places = Math.min(riders, MAIN_RIDERS)
  const parts = [...new Set(all.map((p) => p.column))].map((column) => {
    const list = all.filter((p) => p.column === column)
    const names = listed(
      list.map((p) => `${p.who}${p.ageProf ? ` (${p.ageProf})` : ''}`),
    )
    if (!column)
      return `${names}: can't tell, as a rider not read or not on this sheet could be of a higher skill.`
    const earn = list.length === 1 ? 'earns' : 'earn'
    const points = GOLD_CUP_POINTS[column]
      .slice(0, places)
      .map((n, i) => `${PLACES[i]} ${n}`)
      .join(', ')
    return `${names} ${earn} ${column} points: ${points}.`
  })
  const dnq =
    riders > MAIN_RIDERS
      ? [`A rider who doesn't make the main earns ${GOLD_CUP_DNQ}.`]
      : []
  return [opening, ...parts, ...dnq].join(' ')
}

/** A state's (or province's) Gold Cup region, as the schedule draws them. */
const REGION_OF_STATE = new Map<string, string>(
  GOLD_CUP_2027.flatMap(({ region, qualifiers }) =>
    qualifiers.map(([state]) => [state, region] as const),
  ),
)
/** A Gold Cup qualifier track's region, by its name as the schedule gives it. */
const REGION_OF_TRACK = new Map<string, string>(
  GOLD_CUP_2027.flatMap(({ region, qualifiers }) =>
    qualifiers.map(([, , track]) => [loose(track), region] as const),
  ),
)

export const regionOfState = (state: string): string | null =>
  REGION_OF_STATE.get(state) ?? null

/** A race of a rider's, as USA BMX's race history gives it. */
export interface RaceHighlight {
  bmx_race_id?: unknown
  track_name?: unknown
  race_name?: unknown
  season?: unknown
}

const QUALIFIER = /^gold cup qualifier\b/i

/** A rider's Gold Cup qualifiers in a season, by region, and those it couldn't place. */
export interface QualifiersRaced {
  regions: { region: string; qualifiers: number }[]
  unplaced: number
}

/**
 * How many Gold Cup qualifiers a rider raced in a season, in each region
 * (user, 2026-12-29), from their race history: each race once (a rider in
 * two classes shows twice), placed by its track, as the Gold Cup schedule
 * this site has draws the regions.
 */
export function qualifiersByRegion(
  races: readonly RaceHighlight[],
  season: string,
  tracks: readonly UsTrack[],
): QualifiersRaced {
  const stateOf = new Map(tracks.map(([state, , name]) => [loose(name), state]))
  const seen = new Set<unknown>()
  const counts = new Map<string, number>()
  let unplaced = 0
  for (const race of races) {
    if (String(race.season) !== season) continue
    if (typeof race.race_name !== 'string' || !QUALIFIER.test(race.race_name))
      continue
    if (seen.has(race.bmx_race_id)) continue
    seen.add(race.bmx_race_id)
    const track = loose(
      typeof race.track_name === 'string' ? race.track_name : '',
    )
    const state = stateOf.get(track)
    const region =
      REGION_OF_TRACK.get(track) ?? (state ? regionOfState(state) : null)
    if (!track || !region) unplaced++
    else counts.set(region, (counts.get(region) ?? 0) + 1)
  }
  return {
    regions: [...counts].map(([region, qualifiers]) => ({
      region,
      qualifiers,
    })),
    unplaced,
  }
}

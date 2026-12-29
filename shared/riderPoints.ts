/**
 * Rider points (D44): riders' district, Gold Cup, NAG (national age group)
 * and national rankings, this season and past ones, from USA BMX's public
 * standings (the lists its own points pages load), copied each night, so a
 * rider is found by name and read in one card: easier than USA BMX's own
 * site (user, 2026-12-15).
 */

/** USA BMX's backend, as its points pages call it. */
const BACKEND = 'https://www.usabmx.com/api/backend/v2/points'
/** The lists' districts, age groups and regions, as the points pages read them. */
const REFERENCE =
  'https://www.usabmx.com/api/directus/items/bmx_pointsref_selections'

/** The kinds of ranking, named as USA BMX's addresses name them. */
export const PointsKind = {
  DISTRICT: 'district',
  GOLD_CUP: 'gold-cup',
  /** National age group. */
  NAG: 'nag',
  NATIONAL: 'national',
} as const
export type PointsKind = (typeof PointsKind)[keyof typeof PointsKind]

/** How a rider's card orders them. */
export const KIND_ORDER: readonly PointsKind[] = [
  PointsKind.DISTRICT,
  PointsKind.GOLD_CUP,
  PointsKind.NAG,
  PointsKind.NATIONAL,
]

/** The headings riders read. */
export const KIND_WORDS: Record<PointsKind, string> = {
  [PointsKind.DISTRICT]: 'District',
  [PointsKind.GOLD_CUP]: 'Gold Cup',
  [PointsKind.NAG]: 'National age group (NAG)',
  [PointsKind.NATIONAL]: 'National',
}

/**
 * The district and national lists read: class and cruiser, boys and girls.
 * (USA BMX's Stacyc and mountain bike lists are left out.)
 */
export const POINTS_CLASSES = [
  'Boys',
  'Girls',
  'Cruiser',
  'Girls Cruiser',
] as const

/** The first season USA BMX's standings go back to. */
export const FIRST_SEASON = '2017'

/** What each part of the reference list is: its column and its parent. */
const Reference = {
  /** USA's districts. */
  DISTRICT: { column: 'District', parent: '100' },
  REGION: { column: 'Region', parent: '200' },
  GOLD_CUP_AGE: { column: 'Age_Group', parent: '200' },
  /** NAG's age groups are its own: 10 Boys, not 10 Expert. */
  NAG_AGE: { column: 'Age_Group', parent: '400' },
} as const

/** One request for a season's districts, regions and age groups. */
export const pointsReferenceUrl = (season: string) =>
  `${REFERENCE}?${new URLSearchParams({
    'filter[season][_eq]': season,
    'filter[parent_xref][_in]': '100,200,400',
    'filter[filter_column_xref][_in]': 'District,Region,Age_Group',
    fields: 'filter_column_xref,parent_xref,column_value',
    sort: 'position',
    limit: '1000',
  })}`

export interface PointsReference {
  districts: string[]
  regions: string[]
  goldCupAges: string[]
  nagAges: string[]
}

/** The reference list read, or null if it's lost its shape or any part is empty. */
export function parsePointsReference(json: unknown): PointsReference | null {
  const data = (json as { data?: unknown })?.data
  if (!Array.isArray(data)) return null
  const of = ({ column, parent }: { column: string; parent: string }) => [
    ...new Set(
      data
        .filter(
          (item: {
            filter_column_xref?: unknown
            parent_xref?: unknown
            column_value?: unknown
          }) =>
            item?.filter_column_xref === column &&
            item.parent_xref === parent &&
            typeof item.column_value === 'string',
        )
        .map((item: { column_value: string }) => item.column_value),
    ),
  ]
  const reference = {
    districts: of(Reference.DISTRICT),
    regions: of(Reference.REGION),
    goldCupAges: of(Reference.GOLD_CUP_AGE),
    nagAges: of(Reference.NAG_AGE),
  }
  return Object.values(reference).every((values) => values.length)
    ? reference
    : null
}

/** One list of standings, in a season: NAG and national have no area. */
export interface PointsList {
  season: string
  kind: PointsKind
  /** The district (AL01) or Gold Cup region (South East); '' otherwise. */
  area: string
  /** The class list (Boys, Cruiser) or age group (10 Expert; NAG's 10 Boys). */
  group: string
}

/** A season's lists: national, NAG, then Gold Cup, then the districts. */
export function pointsLists(
  reference: PointsReference,
  season: string,
): PointsList[] {
  const list = (kind: PointsKind, area: string, group: string) => ({
    season,
    kind,
    area,
    group,
  })
  return [
    ...POINTS_CLASSES.map((group) => list(PointsKind.NATIONAL, '', group)),
    ...reference.nagAges.map((group) => list(PointsKind.NAG, '', group)),
    ...reference.regions.flatMap((area) =>
      reference.goldCupAges.map((group) =>
        list(PointsKind.GOLD_CUP, area, group),
      ),
    ),
    ...reference.districts.flatMap((area) =>
      POINTS_CLASSES.map((group) => list(PointsKind.DISTRICT, area, group)),
    ),
  ]
}

/** A page of a list, asked as USA BMX's own points pages ask. */
export function pointsPageUrl(list: PointsList, page: number) {
  const year = list.season
  const query: Record<string, string> =
    list.kind === PointsKind.DISTRICT
      ? {
          year,
          sanction: 'USA',
          district: list.area,
          'points-class': list.group,
        }
      : list.kind === PointsKind.GOLD_CUP
        ? { year, region: list.area, 'age-group': list.group }
        : list.kind === PointsKind.NAG
          ? { year, 'age-group': list.group }
          : { year, 'points-class': list.group }
  // current-page, as USA BMX's pages ask: it answers page= with page 1.
  return `${BACKEND}/${list.kind}?${new URLSearchParams({ ...query, 'current-page': String(page) })}`
}

/**
 * A rider's place on a list, as kept (short, as there are tens of
 * thousands): profile number (null where USA BMX shows none), first and
 * last name as USA BMX writes them, place, points, the rider's own class
 * (10 Expert, 21-30 Cruiser; null where the list doesn't say), where
 * they're from ("Pelham, AL"), which only NAG lists show, and the rider's
 * USA BMX membership number, which only district lists show, and only
 * there when they do (pages read before it was kept have none). The
 * membership number is never shown: it only tells riders apart (user,
 * 2026-12-16).
 */
export type Ranked = [
  profile: number | null,
  first: string,
  last: string,
  place: number,
  points: number,
  riderClass: string | null,
  from: string | null,
  member?: number,
]

export interface PointsPage {
  /** The list's last page; 0 for an empty list. */
  lastPage: number
  ranked: Ranked[]
}

interface PointsRow {
  place?: unknown
  bmxMemberId?: unknown
  points?: unknown
  age_group?: unknown
  rider?: {
    profile_id?: unknown
    first_name?: unknown
    last_name?: unknown
    city?: unknown
    state?: unknown
  }
}

/** Words in capitals, as people write them: O'Neil-Beebe. */
const capitalized = (words: string) =>
  words
    .toLowerCase()
    .replace(
      /(^|[\s'-])(\p{L})/gu,
      (_, before: string, letter: string) => before + letter.toUpperCase(),
    )

/** Where a rider's from, when a list says: "Pelham, AL". */
function fromOf(rider: { city?: unknown; state?: unknown }) {
  const parts = [rider.city, rider.state].filter(
    (part): part is string => typeof part === 'string' && part.trim() !== '',
  )
  if (parts.length === 0) return null
  const [city, state] = parts.map((part) => part.trim())
  // USA BMX writes the city in capitals: as people write it, the state not.
  return [capitalized(city), state].filter(Boolean).join(', ')
}

/**
 * A rider's own class on a list. District and national lists rank a class
 * list (Boys, Cruiser) across every age (user, 2026-12-15), and each row
 * says the rider's class; a Gold Cup list is one class, which rows don't
 * repeat; NAG's age groups (10 Boys) aren't classes.
 */
function riderClassOn(list: PointsList, row: PointsRow) {
  if (list.kind === PointsKind.GOLD_CUP) return list.group
  if (list.kind === PointsKind.NAG) return null
  return typeof row.age_group === 'string' ? row.age_group : null
}

/** A page read, or null if it's lost its shape. */
export function parsePointsPage(
  json: unknown,
  list: PointsList,
): PointsPage | null {
  const { data, meta } = (json ?? {}) as { data?: unknown; meta?: unknown }
  const lastPage = (meta as { last_page?: unknown } | undefined)?.last_page
  if (!Array.isArray(data) || typeof lastPage !== 'number') return null
  const ranked: Ranked[] = []
  for (const row of data as (PointsRow | null)[]) {
    if (row === null || typeof row !== 'object') continue
    const rider = row.rider
    if (
      typeof rider?.first_name !== 'string' ||
      typeof rider.last_name !== 'string' ||
      typeof row.place !== 'number'
    )
      // Not a rider: the rest of the page still is.
      continue
    // No points: USA BMX shows why instead (an expired membership).
    if (typeof row.points !== 'number') continue
    const found: Ranked = [
      typeof rider.profile_id === 'number' ? rider.profile_id : null,
      rider.first_name,
      rider.last_name,
      row.place,
      row.points,
      riderClassOn(list, row),
      fromOf(rider),
    ]
    if (typeof row.bmxMemberId === 'number') found.push(row.bmxMemberId)
    ranked.push(found)
  }
  return { lastPage, ranked }
}

/** A place as riders say it: 1st, 2nd, 3rd, 11th, 22nd. */
export function ordinal(place: number) {
  const teen = place % 100 >= 11 && place % 100 <= 13
  const suffix = teen ? 'th' : (['th', 'st', 'nd', 'rd'][place % 10] ?? 'th')
  return `${place}${suffix}`
}

/** A search needs this many letters, so it's a name, not the whole list. */
/** A search's address: `?name=`, and `&season=` for a past one (D44). */
export const SearchQuery = { NAME: 'name', SEASON: 'season' } as const

/** A search's address query, the season left out when it's the newest. */
export const searchQuery = (name: string, season: string | null) =>
  new URLSearchParams(
    season
      ? { [SearchQuery.NAME]: name, [SearchQuery.SEASON]: season }
      : { [SearchQuery.NAME]: name },
  )

/** Why a search was turned away (D44). */
export const RidersProblem = {
  VISITOR_LIMIT: "That's all the searches for today. Search again tomorrow.",
  SITE_LIMIT:
    'Rider points has had all the searches it can take today. Search again tomorrow.',
} as const

export const MIN_SEARCH_LETTERS = 3
/** Riders a search shows at most. */
export const MOST_RIDERS = 20

/** A name's words in capitals, as USA BMX writes them; only letters, ' and -. */
export const searchWords = (query: string) =>
  query
    .toUpperCase()
    // A phone's curly apostrophe, as USA BMX's straight one.
    .replace(/[\u2018\u2019]/g, "'")
    .split(/\s+/)
    .map((word) => word.replace(/[^\p{L}'-]/gu, ''))
    .filter((word) => /\p{L}/u.test(word))

/** A name's letters, as searched: too few and it isn't looked for. */
export const searchLetters = (query: string) =>
  searchWords(query).join('').replace(/['-]/g, '').length

/** Each word starts a first or last name, or one part of either. */
export function nameMatches(
  words: readonly string[],
  first: string,
  last: string,
) {
  const names = [first, last, ...`${first} ${last}`.split(/[\s-]+/)]
  return words.every((word) => names.some((name) => name.startsWith(word)))
}

/** A name as people write it: "BRADEN O'NEIL" is Braden O'Neil. */
export const riderName = (first: string, last: string) =>
  capitalized(`${first} ${last}`)

/** One of a rider's rankings, as their card shows it. */
export interface Ranking {
  kind: PointsKind
  area: string
  /** What the place is among: Boys (every age), 10 Expert, NAG's 10 Boys. */
  group: string
  /** The rider's own class on it, where the list says. */
  riderClass: string | null
  place: number
  points: number
}

/** A rider found: their name, where they're from if known, every ranking. */
export interface RiderPoints {
  name: string
  /** USA BMX's profile number, when the lists show one: for their race history. */
  profile?: number
  from: string | null
  rankings: Ranking[]
}

/** A ranking found by a search, with the list it's on. */
export interface FoundRanking extends PointsList {
  ranked: Ranked
}

const isCruiser = (group: string) => group.includes('Cruiser')

const byCard = (a: Ranking, b: Ranking) =>
  KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) ||
  Number(isCruiser(a.group)) - Number(isCruiser(b.group)) ||
  a.area.localeCompare(b.area) ||
  a.group.localeCompare(b.group)

/** An age band, as written in a class or age group: 17-20, 10, 5 & Under. */
function ageBand(text: string | null): [number, number] | null {
  const age = text === null ? null : ageOf(text)
  if (age === null) return null
  const [low, high = low] = age.split(/[- &]+/).map(Number)
  if (age.endsWith('Under')) return [0, low]
  if (age.endsWith('Over')) return [low, Infinity]
  return [low, high]
}

/** A ranking's age: the rider's class, or a NAG list's age group. */
const ageOfRanking = (kind: PointsKind, group: string, ranked: Ranked) =>
  ageBand(ranked[5] ?? (kind === PointsKind.NAG ? group : null))

/**
 * The riders found, each with all their rankings (user, 2026-12-16). Lists
 * are linked by USA BMX's profile number, and district lists by membership
 * number too, so two riders with one name stay apart. A rider with a
 * profile number shows it on every list (the 2026 standings bear this
 * out), so a row without one never joins such a rider; it joins a rider
 * without one by their exact name, only when that rider is the only one
 * whose age fits. Otherwise it stands on its own. By name, then where they
 * race.
 */
export function groupRiders(found: readonly FoundRanking[]): RiderPoints[] {
  const riders = new Map<string, RiderPoints>()
  /** The rider a membership number belongs to. */
  const memberKey = new Map<number, string>()
  /** Riders with no profile number, by exact name: their keys. */
  const unnumbered = new Map<string, string[]>()
  /** Each rider's age bands, from every ranking. */
  const ages = new Map<string, [number, number][]>()
  const nameOf = ([, first, last]: Ranked) => `${first}\n${last}`
  const add = (key: string, { kind, area, group, ranked }: FoundRanking) => {
    const [profile, first, last, place, points, riderClass, from, member] =
      ranked
    let rider = riders.get(key)
    if (!rider) {
      rider = {
        name: riderName(first, last),
        ...(profile !== null && { profile }),
        from: null,
        rankings: [],
      }
      riders.set(key, rider)
      if (profile === null) {
        const name = nameOf(ranked)
        unnumbered.set(name, [...(unnumbered.get(name) ?? []), key])
      }
    }
    rider.from ??= from
    if (member !== undefined) memberKey.set(member, key)
    const band = ageOfRanking(kind, group, ranked)
    if (band) ages.set(key, [...(ages.get(key) ?? []), band])
    // A list kept twice part way through a read: the first found is newest.
    if (
      rider.rankings.some(
        (r) => r.kind === kind && r.area === area && r.group === group,
      )
    )
      return
    rider.rankings.push({ kind, area, group, riderClass, place, points })
  }
  /** Whether a rider's ages all overlap a band. */
  const ageFits = (key: string, band: [number, number] | null) =>
    band === null ||
    (ages.get(key) ?? []).every(
      ([low, high]) => low <= band[1] && band[0] <= high,
    )
  // Profile numbers first, then membership numbers, then neither.
  for (const ranking of found) {
    const [profile] = ranking.ranked
    if (profile !== null) add(`#${profile}`, ranking)
  }
  for (const ranking of found) {
    const [profile, , , , , , , member] = ranking.ranked
    if (profile === null && member !== undefined)
      add(memberKey.get(member) ?? `m${member}`, ranking)
  }
  let alone = 0
  for (const ranking of found) {
    const { kind, group, ranked } = ranking
    const [profile, , , , , , , member] = ranked
    if (profile !== null || member !== undefined) continue
    const band = ageOfRanking(kind, group, ranked)
    const could = (unnumbered.get(nameOf(ranked)) ?? []).filter((key) =>
      ageFits(key, band),
    )
    add(could.length === 1 ? could[0] : `@${alone++}`, ranking)
  }
  const list = [...riders.values()]
  for (const rider of list) rider.rankings.sort(byCard)
  return list.sort(
    (a, b) =>
      a.name.localeCompare(b.name) || byCard(a.rankings[0], b.rankings[0]),
  )
}

/** A class's age: 10, 17-20, 5 & Under, 56 & Over. */
const ageOf = (group: string) =>
  /^\d+(?:-\d+)?(?: & (?:Under|Over))?/.exec(group)?.[0] ?? null

/**
 * A rider's age, class and cruiser class, apart (their age bands needn't
 * match: user, 2026-12-15), the district's first: the one raced now. With
 * only NAG to go on, its age group gives the age.
 */
export function riderClasses(rankings: readonly Ranking[]) {
  const classes = [...rankings]
    .sort(byCard)
    .flatMap((r) => (r.riderClass === null ? [] : [r.riderClass]))
  const race = classes.find((c) => !isCruiser(c)) ?? null
  const cruiser = classes.find(isCruiser) ?? null
  const from =
    race ?? cruiser ?? rankings.find((r) => r.kind === PointsKind.NAG)?.group
  return { age: from == null ? null : ageOf(from), race, cruiser }
}

/** A search's answer. */
export interface RiderSearch {
  /** The season shown. */
  season: string
  /** Seasons there are standings for, newest first. */
  seasons: string[]
  /** The day the standings were last read through; null before the first. */
  readOn: string | null
  /** More riders matched than are shown: more of the name narrows it. */
  more: boolean
  riders: RiderPoints[]
}

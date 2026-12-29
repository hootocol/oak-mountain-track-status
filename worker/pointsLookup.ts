import type { RiderPointsLink } from '../shared/ask'
import { SitePath } from '../shared/sitePages'
import {
  FIRST_SEASON,
  KIND_WORDS,
  MIN_SEARCH_LETTERS,
  PointsKind,
  ordinal,
  riderClasses,
  riderName,
  searchLetters,
  searchQuery,
  searchWords,
  type Ranked,
  type Ranking,
  type RiderSearch,
} from '../shared/riderPoints'
import { formatTrackDate } from '../shared/trackTime'
import type { Env } from './api'
import type { Lookup } from './ask'
import { searchRiders } from './riderPoints'

/**
 * Moto's look at riders' points (D44): a rider's rankings by name, or a
 * list's places ("who was second in 10x NAG last year?"), from the copy of
 * USA BMX's standings. Its answer is plain text for Claude to answer from.
 */
export const POINTS_TOOL = {
  name: 'look_up_points',
  description: `Looks up USA BMX points standings, copied nightly from usabmx.com: this season and past ones. Use it for any question about a rider's points, place or ranking, or who is ranked where.
Either give rider (a name or part of one) for that rider's rankings, or give kind and list for a list's places. When a rider is found, a button to their card on this site's Rider points page shows under your answer: say they can tap it, and don't write an address.
District and national lists each rank Boys, Girls, Cruiser or Girls Cruiser with every age together; their rows show each rider's own class.
Gold Cup lists are per region and class: an age group and skill (10 Novice, 10 Intermediate, 10 Expert, 10 Girls Expert) or a cruiser age group (10 Cruiser, 41-45 Cruiser).
NAG (national age group) lists are per age group, for boys, girls and cruisers alike, as 15 Boys, 15-16 Girls, 15 Cruiser or 15-16 Girls Cruiser: "10x NAG" is the 10 Boys list. Some girls' and older age groups span years (15-16 Girls, 17-20 Men, 41-45 Cruiser).
If you aren't sure of a list's name, look it up anyway: when there's no such list, the answer names the lists there are. Never tell a rider a list doesn't exist without looking.
When no rider has the name asked and the answer gives riders with the same last name, say which rider you mean ("Calen Pyper, if that's who you meant"): never answer as if they were the rider asked about.
District lists need area: the district, like AL01 (Alabama). Gold Cup lists need area: the region (South East, South Central, North East, North Central, South West, North West).
"Last year" is the season before this one; seasons are calendar years.`,
  input_schema: {
    type: 'object' as const,
    properties: {
      rider: { type: 'string', description: "A rider's name, or part of it." },
      season: {
        type: 'string',
        description: 'The season, a year like 2025. Leave out for this season.',
      },
      kind: {
        type: 'string',
        enum: Object.values(PointsKind),
        description: 'The kind of list.',
      },
      list: {
        type: 'string',
        description:
          'The list: Boys, Girls, Cruiser or Girls Cruiser (district, national); 10 Expert or 10 Cruiser (Gold Cup); 15 Boys, 15-16 Girls, 15 Cruiser or 15-16 Girls Cruiser (NAG).',
      },
      area: {
        type: 'string',
        description: 'The district (AL01) or Gold Cup region (South East).',
      },
      from_place: {
        type: 'integer',
        minimum: 1,
        description: 'The first place wanted. Default 1.',
      },
      to_place: {
        type: 'integer',
        minimum: 1,
        description: 'The last place wanted. Default 10 places on.',
      },
    },
    additionalProperties: false,
  },
}

/** The points lookup, as Moto is offered it; its run is the route's. */
export const POINTS_LOOKUP: Omit<Lookup, 'run'> = {
  tool: POINTS_TOOL,
  tag: 'standings',
  failed: "The standings couldn't be read just now.",
}

/** Places a list answer gives at most. */
const MOST_PLACES = 25
/** Places a list answer gives unless asked. */
const PLACES = 10
/** Longer than any name or list name. */
const LONGEST = 80
/** A kind's list names named at most, when the one asked for isn't there. */
const MOST_NAMES = 120

const HELP =
  'Ask for a rider by name, or a list by kind (district, gold-cup, nag or national) and list name.'

const KINDS = new Set<string>(Object.values(PointsKind))
/** Lists ranked with every age together; their rows say each rider's class. */
const EVERY_AGE = new Set<string>([PointsKind.DISTRICT, PointsKind.NATIONAL])
/** The area each kind's lists need, in words. */
const AREA_NEEDED: Partial<Record<PointsKind, string>> = {
  [PointsKind.DISTRICT]:
    'District lists are by district: say which, like AL01.',
  [PointsKind.GOLD_CUP]:
    'Gold Cup lists are by region: say which, like South East.',
}

const text = (value: unknown) =>
  typeof value === 'string' ? value.trim().slice(0, LONGEST) : ''

const place = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? value
    : null

const points = (n: number) => `${n.toLocaleString('en-US')} points`

/** What a ranking is among, as Moto says it. */
function listWords(kind: string, area: string, group: string) {
  const every = EVERY_AGE.has(kind) ? ' (every age together)' : ''
  return `${area ? `${area}, ` : ''}${group}${every}`
}

/** What the copy holds: when last read through, its seasons, the final ones. */
interface Copy {
  readOn: string | null
  seasons: string[]
  finals: Set<string>
}

export async function copyOf(env: Env): Promise<Copy> {
  const row = await env.DB.prepare(
    `SELECT done_on, seasons,
       (SELECT json_group_array(season) FROM points_season) AS finals
     FROM points_read WHERE id = 1`,
  ).first<{ done_on: string | null; seasons: string; finals: string }>()
  return {
    readOn: row?.done_on ?? null,
    seasons: JSON.parse(row?.seasons ?? '[]') as string[],
    finals: new Set(JSON.parse(row?.finals ?? '[]') as string[]),
  }
}

/** A season's standings as Moto names them: final once they are. */
export const standingsWords = (season: string, copy: Copy) =>
  `USA BMX's ${copy.finals.has(season) ? 'final ' : ''}${season}`

/** When a season was read, or that it's still coming in. */
export function readWords(season: string, copy: Copy) {
  if (!copy.seasons.includes(season))
    return ' (still coming in to this site, so some may be missing)'
  if (copy.finals.has(season) || copy.readOn === null) return ''
  return `, as read ${formatTrackDate(copy.readOn)}`
}

/** A list or area name, matched however it's written: Southeast, South East. */
const looseName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '')

const TOO_SHORT = `Ask with at least ${MIN_SEARCH_LETTERS} letters of the name.`

/** A season the site will never have, said so rather than "coming in". */
const NOT_KEPT = `This site has USA BMX's standings from ${FIRST_SEASON} to this season.`

/** A year asked for that's outside the seasons kept; anything else isn't a year. */
const notKept = (season: string, today: string) =>
  /^[0-9]{4}$/.test(season) &&
  (season < FIRST_SEASON || season > today.slice(0, 4))

/** A lookup's answer, for Claude, and the rider found to link to, if one was. */
export interface PointsLookup {
  text: string
  riderPoints: RiderPointsLink | null
}

/** Riders with the last name, at most, offered for a name that matched no one. */
export const MOST_BY_SURNAME = 5

const textOnly = (text: string): PointsLookup => ({ text, riderPoints: null })

/** Moto's lookup, answered from the copy; never throws on input. */
export async function lookUpPoints(
  env: Env,
  input: unknown,
  today: string,
): Promise<PointsLookup> {
  if (typeof input !== 'object' || input === null) return textOnly(HELP)
  const asked = input as Record<string, unknown>
  const season = text(asked.season)
  const rider = text(asked.rider)
  if (rider) return riderAnswer(env, rider, season, today)
  const kind = text(asked.kind)
  const list = text(asked.list)
  if (!KINDS.has(kind) || !list) return textOnly(HELP)
  return textOnly(
    await listAnswer(env, {
      asked: season,
      today,
      kind: kind as PointsKind,
      list,
      area: text(asked.area),
      from: place(asked.from_place) ?? 1,
      to: place(asked.to_place),
    }),
  )
}

async function riderAnswer(
  env: Env,
  rider: string,
  asked: string,
  today: string,
): Promise<PointsLookup> {
  if (searchLetters(rider) < MIN_SEARCH_LETTERS) return textOnly(TOO_SHORT)
  if (notKept(asked, today)) return textOnly(NOT_KEPT)
  const [found, copy] = await Promise.all([
    searchRiders(env, rider, today, asked),
    copyOf(env),
  ])
  const { season } = found
  const coming = !copy.seasons.includes(season)
  if (found.riders.length === 0) {
    if (found.more)
      return textOnly(
        `Too many riders match “${rider}”: a fuller name narrows it.`,
      )
    const missing = coming
      ? `No rider named “${rider}” in USA BMX's ${season} standings so far: they're still coming in to this site.`
      : `No rider named “${rider}” in USA BMX's ${season} standings.`
    // A first name misheard or misspelled ("Caleb" for Calen): the riders
    // with the last name, so Moto can say who it found.
    // Its words as searched: a phone's curly apostrophe as USA BMX's.
    const words = searchWords(rider)
    const surname = words.at(-1) ?? ''
    if (words.length < 2 || searchLetters(surname) < MIN_SEARCH_LETTERS)
      return textOnly(missing)
    const bySurname = await searchRiders(env, surname, today, asked)
    // The last name itself, not names it starts (Lee, not Leeds).
    const named = bySurname.riders.filter(
      (each) => searchWords(each.name).at(-1) === surname,
    )
    // A common last name gives too many to guess between.
    if (named.length === 0 || named.length > MOST_BY_SURNAME || bySurname.more)
      return textOnly(missing)
    // As USA BMX writes it: Pyper, O'Neil.
    const shown = named[0].name.split(' ').at(-1)!
    const read = coming ? '' : readWords(season, copy)
    return ridersFound(
      { ...bySurname, riders: named },
      shown,
      `${missing} Riders named “${shown}”${read}:`,
    )
  }
  return ridersFound(
    found,
    rider,
    `${standingsWords(season, copy)} standings${readWords(season, copy)}. Riders named “${rider}”:`,
  )
}

/** The riders a search found, each with every ranking they hold. */
function ridersFound(
  found: RiderSearch,
  name: string,
  opening: string,
): PointsLookup {
  const { season } = found
  const lines = [opening]
  for (const each of found.riders) {
    const { race, cruiser } = riderClasses(each.rankings)
    const about = [
      each.from && `from ${each.from}`,
      race && `class ${race}`,
      cruiser && `cruiser ${cruiser}`,
    ].filter(Boolean)
    lines.push(`${each.name}${about.length ? ` (${about.join('; ')})` : ''}:`)
    for (const r of each.rankings) lines.push(`- ${rankingLine(r)}`)
  }
  const several = found.riders.length
  if (found.more || several > MOST_BY_SURNAME)
    lines.push(
      'Many riders have that name: unless the question says which, ask where the rider is from or their class, rather than list them.',
    )
  else if (several > 1)
    lines.push(
      `${several} riders have that name: unless the question says which, list them, with where each is from when it's shown, their class and district, and ask which one is meant.`,
    )
  if (found.more) lines.push('More riders match; a fuller name narrows it.')
  const query = searchQuery(name, season === found.seasons[0] ? null : season)
  return {
    text: lines.join('\n'),
    riderPoints: {
      path: `${SitePath.RIDERS}?${query}`,
      rider: found.riders.length === 1 ? found.riders[0].name : null,
    },
  }
}

export const rankingLine = (r: Ranking) =>
  `${KIND_WORDS[r.kind]} ${listWords(r.kind, r.area, r.group)}: ${ordinal(r.place)}, ${points(r.points)}`

async function listAnswer(
  env: Env,
  q: {
    asked: string
    today: string
    kind: PointsKind
    list: string
    area: string
    from: number
    to: number | null
  },
) {
  const needed = AREA_NEEDED[q.kind]
  if (needed && !q.area) return needed
  if (notKept(q.asked, q.today)) return NOT_KEPT
  const copy = await copyOf(env)
  // The newest season read, unless asked.
  const season = /^\d{4}$/.test(q.asked)
    ? q.asked
    : (copy.seasons[0] ?? q.today.slice(0, 4))
  // The kind's lists, by the list key's start: kind|area|group.
  const { results: all } = await env.DB.prepare(
    `SELECT DISTINCT area, grp FROM points_page
     WHERE season = ? AND list >= ? AND list < ? ORDER BY area, grp`,
  )
    .bind(season, `${q.kind}|`, `${q.kind}}`)
    .all<{ area: string; grp: string }>()
  if (all.length === 0)
    return `USA BMX's ${season} standings aren't on this site yet: past seasons come in one a night.`
  const [group, area] = [looseName(q.list), looseName(q.area)]
  const inGroup = all.filter((l) => looseName(l.grp) === group)
  const match = inGroup.find((l) => looseName(l.area) === area)
  const words = KIND_WORDS[q.kind]
  if (!match) {
    const missing = `No ${words} list “${listWords('', q.area, q.list)}” in USA BMX's ${season} standings.`
    if (inGroup.length > 0)
      return `${missing} ${inGroup[0].grp} is ranked in: ${inGroup.map((l) => l.area).join(', ')}.`
    const names = [...new Set(all.map((l) => l.grp))].slice(0, MOST_NAMES)
    return `${missing} Its lists: ${names.join(', ')}.`
  }
  const to = Math.min(q.to ?? q.from + PLACES - 1, q.from + MOST_PLACES - 1)
  // Only pages holding the places asked for, newest read first: an older
  // copy of a page, still kept part way through a read, can repeat a rider.
  const { results } = await env.DB.prepare(
    `SELECT riders FROM points_page
     WHERE season = ? AND list = ?
       AND json_extract(riders, '$[0][3]') <= ?
       AND json_extract(riders, '$[#-1][3]') >= ?
     ORDER BY crawl DESC, page`,
  )
    .bind(season, `${q.kind}|${match.area}|${match.grp}`, to, q.from)
    .all<{ riders: string }>()
  const seen = new Set<string>()
  const ranked = results
    .flatMap((row) => JSON.parse(row.riders) as Ranked[])
    .filter(([profile, first, last, , , , , member]) => {
      // By number where there is one: two riders can share a name.
      const key =
        profile !== null
          ? `#${profile}`
          : member !== undefined
            ? `m${member}`
            : `${first}\n${last}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    .filter(([, , , at]) => at >= q.from && at <= to)
    .sort((a, b) => a[3] - b[3])
  const heading = `${standingsWords(season, copy)} ${words} standings, ${listWords(q.kind, match.area, match.grp)}${readWords(season, copy)}:`
  if (ranked.length === 0)
    return `${heading}\nNobody at ${ordinal(q.from)}${to > q.from ? ` to ${ordinal(to)}` : ''}.`
  return [
    heading,
    ...ranked.map(([, first, last, at, total, riderClass, from]) => {
      const about = [EVERY_AGE.has(q.kind) && riderClass, from].filter(Boolean)
      return `${ordinal(at)} ${riderName(first, last)}${about.length ? ` (${about.join('; ')})` : ''}: ${points(total)}`
    }),
  ].join('\n')
}

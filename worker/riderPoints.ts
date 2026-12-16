import { noteError } from './siteErrors'
import { Header } from '../shared/http'
import { SITE_USER_AGENT } from '../shared/place'
import {
  FIRST_SEASON,
  MIN_SEARCH_LETTERS,
  MOST_RIDERS,
  groupRiders,
  nameMatches,
  searchLetters,
  parsePointsPage,
  parsePointsReference,
  pointsLists,
  pointsPageUrl,
  pointsReferenceUrl,
  searchWords,
  type FoundRanking,
  type PointsKind,
  type PointsList,
  type PointsPage,
  type Ranked,
  type RiderSearch,
} from '../shared/riderPoints'
import { trackDate, trackTimeOfDay } from '../shared/trackTime'
import type { Env } from './api'

/**
 * USA BMX's standings are read each night (D44), every minute from 8 to 11
 * UTC (2 or 3 to 5 or 6 AM at the track), and through the rest of the day
 * while past seasons are still to come, on their own schedules: the free
 * plan's limits (50 requests out, 50 database queries) are each run's own.
 * A season is about 2,300 pages; each run goes on where the last left off.
 */
export const POINTS_READ_CRON = '* 8-11 * * *'
/**
 * The rest of the day's hours, for past seasons while any are still to come
 * (user, 2026-12-16); with every one in, its runs stop at a glance.
 */
export const POINTS_DAY_CRON = '* 0-7,12-23 * * *'
/** The hours at the track to read in. */
export const READ_FROM = '02:00'
export const READ_UNTIL = '06:00'
/**
 * Pages a run: a request and a query each, two a second (user, 2026-12-16),
 * under the 50 requests a run may make on the free plan.
 */
export const PAGES_PER_RUN = 40
/** A list's pages, at most: past this the list is giving nonsense. */
const MOST_PAGES = 200
/** A page that hasn't come by now isn't coming. */
const PAGE_TIMEOUT_MS = 10_000
/** Between requests, so USA BMX isn't hurried: two a second at most. */
export const PAUSE_MS = 500
/** Tries at a page before the read goes on without it (its last copy kept). */
export const MOST_TRIES = 3
/** A run stops by now, so the next minute's doesn't start on top of it. */
export const RUN_MS = 40_000

/**
 * USA BMX's answer, or null when there's no such list (400 or 404), so one
 * list can't stop a read. Too busy, refused or down throws: the page is tried
 * again.
 */
export type FetchPoints = (url: string) => Promise<unknown>

/** Says who's asking. */
export const fetchPoints: FetchPoints = async (url) => {
  const response = await fetch(url, {
    headers: { [Header.USER_AGENT]: SITE_USER_AGENT },
    signal: AbortSignal.timeout(PAGE_TIMEOUT_MS),
  })
  if (response.status === 400 || response.status === 404) {
    console.warn(`USA BMX turned away ${url}: ${response.status}`)
    return null
  }
  if (!response.ok)
    throw new Error(`USA BMX's standings answered ${response.status}.`)
  return response.json()
}

const pause = () => new Promise<void>((done) => setTimeout(done, PAUSE_MS))

/** A list's key, as kept: kind|area|group (its season is kept apart). */
const keyOf = (list: PointsList) => `${list.kind}|${list.area}|${list.group}`

/** The seasons a read covers. */
const seasonsOf = (lists: readonly PointsList[]) => [
  ...new Set(lists.map((list) => list.season)),
]

interface ReadRow {
  read_on: string
  crawl: number
  lists: string
  list_index: number
  page: number
  tries: number
  gave_up: string
  done_on: string | null
  /** The season of the read's last list: a past one, for a day's read. */
  last_season: string | null
}

/** The page of a read through: no page is next (pages count from 1). */
const THROUGH = 0

/**
 * The seasons a new read covers: this one, and the newest past one not yet
 * read after it ended (back to USA BMX's first), so past seasons come in
 * one a night and are then left alone.
 */
async function seasonsToRead(env: Env, season: string) {
  const past = await pastSeasonToRead(env, season)
  return past ? [season, past] : [season]
}

/** The newest past season not final yet, or null when every one is. */
async function pastSeasonToRead(env: Env, season: string) {
  const { results } = await env.DB.prepare(
    'SELECT season FROM points_season',
  ).all<{ season: string }>()
  const final = new Set(results.map((row) => row.season))
  for (let year = Number(season) - 1; year >= Number(FIRST_SEASON); year--)
    if (!final.has(String(year))) return String(year)
  return null
}

/**
 * The read of USA BMX's standings, a few pages a run, going on where the
 * last run left off, even into the next night; a page and where the read is
 * are kept together, so a page is read once. A page that fails throws; the
 * next run tries it again, and after a few tries the read goes on to the
 * next list, keeping that list's last copy. Read through, each season's
 * pages the read didn't see go and a past season is final, unless the read
 * saw under half of that season's pages (more likely the standings broke than
 * half the riders went); a past season with a list given up on isn't final.
 */
export async function runPointsReads(
  env: Env,
  {
    now,
    fetchPoints: fetchPage = fetchPoints,
    wait = pause,
    pagesPerRun = PAGES_PER_RUN,
  }: {
    now: () => Date
    fetchPoints?: FetchPoints
    wait?: () => Promise<void>
    /** For tests whose seasons are smaller than a run. */
    pagesPerRun?: number
  },
) {
  const at = now()
  const time = trackTimeOfDay(at)
  const today = trackDate(at)
  const night = time >= READ_FROM && time < READ_UNTIL
  // Until every past season is in, they're read through the day too, one at
  // a time, once this season has been (user, 2026-12-16); then nights only.
  const past = night ? null : await pastSeasonToRead(env, today.slice(0, 4))
  if (!night && past === null) return
  const row = await env.DB.prepare(
    `SELECT read_on, crawl, lists, list_index, page, tries, gave_up, done_on,
       json_extract(lists, '$[#-1].season') AS last_season
     FROM points_read WHERE id = 1`,
  ).first<ReadRow>()
  // Part way, a read goes on, whichever schedule it began on.
  const reading = row !== null && row.page !== THROUGH
  if (night && row?.done_on === today) return
  if (!night) {
    if (!row?.done_on) return
    // A past season read today that still isn't final (a list given up
    // on) waits for tomorrow, rather than being read all day.
    if (!reading && row.read_on === today && row.last_season === past) return
  }
  let asked = 0
  const ask = async (url: string) => {
    if (asked++) await wait()
    return fetchPage(url)
  }
  let lists: PointsList[]
  let readOn: string
  let {
    crawl,
    list_index: index,
    page,
    tries,
    gave_up: gaveUpIn,
  } = row ?? {
    crawl: 0,
    list_index: 0,
    page: 1,
    tries: 0,
    gave_up: '[]',
  }
  if (reading) {
    lists = JSON.parse(row.lists) as PointsList[]
    readOn = row.read_on
  } else {
    lists = []
    for (const season of past
      ? [past]
      : await seasonsToRead(env, today.slice(0, 4))) {
      // A season whose lists don't come waits for another night, so it
      // can't stop the other: this one's aren't out on New Year's Day.
      try {
        const reference = parsePointsReference(
          await ask(pointsReferenceUrl(season)),
        )
        if (reference === null) throw new Error("it wasn't the shape it was")
        lists.push(...pointsLists(reference, season))
      } catch (error) {
        await noteError(
          env,
          `USA BMX's ${season} points lists weren't read:`,
          error,
        )
      }
    }
    if (lists.length === 0) {
      // A day's past season whose lists won't come waits for tomorrow too,
      // as one read today would: marked read through today, by day.
      if (past)
        await env.DB.prepare(
          `UPDATE points_read SET read_on = ?, page = ${THROUGH}, by_day = 1,
             lists = json_array(json_object('season', ?))
           WHERE id = 1`,
        )
          .bind(today, past)
          .run()
      throw new Error("USA BMX's points lists weren't read for any season.")
    }
    ;[crawl, index, page, tries, gaveUpIn, readOn] = [
      crawl + 1,
      0,
      1,
      0,
      '[]',
      today,
    ]
    // done_on stays the last read's day until this one is through.
    await env.DB.prepare(
      `INSERT INTO points_read (id, read_on, crawl, lists, list_index, page,
         by_day)
       VALUES (1, ?, ?, ?, 0, 1, ?)
       ON CONFLICT (id) DO UPDATE SET read_on = excluded.read_on,
         crawl = excluded.crawl, lists = excluded.lists, list_index = 0,
         page = 1, tries = 0, gave_up = '[]', by_day = excluded.by_day`,
    )
      .bind(today, crawl, JSON.stringify(lists), past ? 1 : 0)
      .run()
  }
  for (let n = 0; n < pagesPerRun && index < lists.length; n++) {
    if (now().getTime() - at.getTime() > RUN_MS) return
    const list = lists[index]
    let read: PointsPage
    try {
      read = await readPage(ask, list, page)
    } catch (error) {
      tries++
      if (tries < MOST_TRIES) {
        await env.DB.prepare('UPDATE points_read SET tries = ? WHERE id = 1')
          .bind(tries)
          .run()
        throw error
      }
      // Given up on: the list's pages from here keep their last copy, and
      // its season isn't final this read.
      await env.DB.batch([
        env.DB.prepare(
          `UPDATE points_page SET crawl = ?
           WHERE season = ? AND list = ? AND page >= ?`,
        ).bind(crawl, list.season, keyOf(list), page),
        env.DB.prepare(
          `UPDATE points_read SET list_index = ?, page = 1, tries = 0,
             gave_up = (SELECT json_group_array(value) FROM (
               SELECT value FROM json_each(gave_up) UNION SELECT ?))
           WHERE id = 1`,
        ).bind(index + 1, list.season),
      ])
      throw error
    }
    const statements = read.ranked.length
      ? [
          env.DB.prepare(
            `INSERT INTO points_page (season, list, page, crawl, kind, area,
               grp, riders)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (season, list, page) DO UPDATE SET
               crawl = excluded.crawl, riders = excluded.riders`,
          ).bind(
            list.season,
            keyOf(list),
            page,
            crawl,
            list.kind,
            list.area,
            list.group,
            JSON.stringify(read.ranked),
          ),
        ]
      : []
    tries = 0
    if (page >= read.lastPage || page >= MOST_PAGES)
      [index, page] = [index + 1, 1]
    else page++
    await env.DB.batch([
      ...statements,
      env.DB.prepare(
        'UPDATE points_read SET list_index = ?, page = ?, tries = 0 WHERE id = 1',
      ).bind(index, page),
    ])
  }
  if (index < lists.length) return
  // Read through: done for tonight, whatever comes next.
  const seasons = seasonsOf(lists)
  const gaveUp = JSON.parse(gaveUpIn) as string[]
  const { results: counts } = await env.DB.prepare(
    `SELECT season, SUM(crawl = ?1) AS seen, SUM(crawl < ?1) AS unseen
     FROM points_page WHERE season IN (SELECT value FROM json_each(?2))
     GROUP BY season`,
  )
    .bind(crawl, JSON.stringify(seasons))
    .all<{ season: string; seen: number; unseen: number }>()
  const broke = counts.filter((count) => count.seen < count.unseen)
  const whole = seasons.filter(
    (season) => !broke.some((count) => count.season === season),
  )
  await env.DB.batch([
    ...whole.map((season) =>
      env.DB.prepare(
        'DELETE FROM points_page WHERE season = ? AND crawl < ?',
      ).bind(season, crawl),
    ),
    ...whole
      .filter(
        (season) => !gaveUp.includes(season) && season < readOn.slice(0, 4),
      )
      .map((season) =>
        env.DB.prepare(
          'INSERT OR IGNORE INTO points_season (season, final_on) VALUES (?, ?)',
        ).bind(season, today),
      ),
    // Through. done_on is the day this season was last read through, so a
    // day's read of a past season leaves it, and the night still reads this.
    env.DB.prepare(
      `UPDATE points_read SET read_on = ?1, page = ${THROUGH},
         done_on = CASE WHEN by_day THEN done_on ELSE ?1 END, seasons = (
           SELECT json_group_array(season) FROM (
             SELECT DISTINCT season FROM points_page ORDER BY season DESC))
       WHERE id = 1`,
    ).bind(today),
  ])
  if (broke.length > 0)
    throw new Error(
      broke
        .map(
          ({ season, seen, unseen }) =>
            `USA BMX's ${season} standings showed ${seen} of ${seen + unseen} pages; kept them all.`,
        )
        .join(' '),
    )
}

/** A page of a list, or throws when USA BMX's answer isn't one. */
async function readPage(
  ask: (url: string) => Promise<unknown>,
  list: PointsList,
  page: number,
): Promise<PointsPage> {
  const answer = await ask(pointsPageUrl(list, page))
  // No such list: on to the next.
  if (answer === null) return { lastPage: 0, ranked: [] }
  const read = parsePointsPage(answer, list)
  if (read === null)
    throw new Error("USA BMX's standings weren't the shape they were.")
  // Another page than asked for would keep its riders twice and lose these.
  const shown = (answer as { meta?: { current_page?: unknown } }).meta
    ?.current_page
  if (typeof shown === 'number' && shown !== page)
    throw new Error(`USA BMX gave page ${shown} for page ${page}.`)
  return read
}

/** A name's rankings found this far, at most: past it, the name is too short. */
export const MOST_FOUND = 2000

/** A name's words the database matches, at most; the rest are matched after. */
const MOST_WORDS = 6

/** A season as asked for: four digits, or none (this one). */
const isSeason = (value: string) => /^\d{4}$/.test(value)

/**
 * The riders whose name matches, with every ranking they hold in a season
 * (the newest read unless asked; D44). The database finds pages holding the
 * name's longest word and rankings holding every word; each word must then
 * start a first or last name.
 */
export async function searchRiders(
  env: Env,
  query: string,
  today: string,
  asked = '',
): Promise<RiderSearch> {
  const read = await env.DB.prepare(
    'SELECT done_on, seasons FROM points_read WHERE id = 1',
  ).first<{ done_on: string | null; seasons: string }>()
  const seasons = JSON.parse(read?.seasons ?? '[]') as string[]
  const season = isSeason(asked) ? asked : (seasons[0] ?? today.slice(0, 4))
  const none: RiderSearch = {
    season,
    seasons,
    readOn: read?.done_on ?? null,
    more: false,
    riders: [],
  }
  const words = searchWords(query)
  if (searchLetters(query) < MIN_SEARCH_LETTERS) return none
  // Only letters, ' and -: nothing LIKE reads as a wildcard.
  const longest = `%${words.reduce((a, b) => (b.length > a.length ? b : a), '')}%`
  const named = words.slice(0, MOST_WORDS)
  // Newest read first, so an older copy of a list still kept comes second.
  const { results } = await env.DB.prepare(
    `SELECT p.kind, p.area, p.grp, j.value AS ranked
     FROM points_page p, json_each(p.riders) j
     WHERE p.season = ? AND p.riders LIKE ?
       ${named
         .map(
           () => `AND json_extract(j.value, '$[1]') || ' ' ||
             json_extract(j.value, '$[2]') LIKE ?`,
         )
         .join('\n')}
     ORDER BY p.crawl DESC
     LIMIT ${MOST_FOUND + 1}`,
  )
    .bind(season, longest, ...named.map((word) => `%${word}%`))
    .all<{ kind: PointsKind; area: string; grp: string; ranked: string }>()
  // Too many to show whole: a rider's card could miss rankings.
  if (results.length > MOST_FOUND) return { ...none, more: true }
  const rankings: FoundRanking[] = []
  for (const result of results) {
    const ranked = JSON.parse(result.ranked) as Ranked
    if (nameMatches(words, ranked[1], ranked[2]))
      rankings.push({
        season,
        kind: result.kind,
        area: result.area,
        group: result.grp,
        ranked,
      })
  }
  const riders = groupRiders(rankings)
  return {
    ...none,
    more: riders.length > MOST_RIDERS,
    riders: riders.slice(0, MOST_RIDERS),
  }
}

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  MOST_RIDERS,
  PointsKind,
  pointsPageUrl,
  pointsReferenceUrl,
  type PointsList,
} from '../shared/riderPoints'
import type { Env } from './api'
import { fakeD1 } from './testing/fakeD1'
import {
  MOST_FOUND,
  MOST_TRIES,
  PAGES_PER_RUN,
  PAUSE_MS,
  RUN_MS,
  fetchPoints as fetchFromUsaBmx,
  runPointsReads,
  searchRiders,
  type FetchPoints,
} from './riderPoints'

/** At the track (Central time, December), on a day. */
const at = (time: string, date = '2026-12-16') =>
  new Date(`${date}T${time}:00-06:00`)

const REFERENCE = {
  data: [
    {
      filter_column_xref: 'District',
      parent_xref: '100',
      column_value: 'AL01',
    },
    {
      filter_column_xref: 'Age_Group',
      parent_xref: '200',
      column_value: '10 Expert',
    },
    {
      filter_column_xref: 'Region',
      parent_xref: '200',
      column_value: 'South East',
    },
    {
      filter_column_xref: 'Age_Group',
      parent_xref: '400',
      column_value: '10 Boys',
    },
  ],
}
const AL_BOYS: PointsList = {
  season: '2026',
  kind: PointsKind.DISTRICT,
  area: 'AL01',
  group: 'Boys',
}
const AL_CRUISER: PointsList = { ...AL_BOYS, group: 'Cruiser' }
const GOLD_CUP: PointsList = {
  season: '2026',
  kind: PointsKind.GOLD_CUP,
  area: 'South East',
  group: '10 Expert',
}
const NAG: PointsList = {
  season: '2026',
  kind: PointsKind.NAG,
  area: '',
  group: '10 Boys',
}
const NATIONAL_BOYS: PointsList = {
  season: '2026',
  kind: PointsKind.NATIONAL,
  area: '',
  group: 'Boys',
}
/** The reference above's lists in a season: national 4, NAG, Gold Cup, district 4. */
const LISTS = 10

const row = (
  first: string,
  last: string,
  profile: number | null,
  place = 1,
  ageGroup = '10 Expert',
) => ({
  place,
  rider: { profile_id: profile, first_name: first, last_name: last },
  points: 100 - place,
  status: null,
  age_group: ageGroup,
})

let env: Env
/** Each list's pages, by the page's address. */
let pages: Map<string, unknown>
let asked: string[]
let waits: number
let failing: string | null
/** Pages that fail this many more times, then come. */
let flaky: Map<string, number>
let refused: Set<string>
/** What runs threw. */
let errors: string[]

/** Pages a run here: a season of these lists takes more than one run. */
const RUN_PAGES = 20

/** A list's riders, 25 a page as USA BMX gives them. */
function list(of: PointsList, riders: ReturnType<typeof row>[]) {
  const last = Math.ceil(riders.length / 25)
  for (let page = 1; page <= Math.max(last, 1); page++)
    pages.set(pointsPageUrl(of, page), {
      data: riders.slice((page - 1) * 25, page * 25),
      meta: { current_page: page, per_page: 25, last_page: last },
    })
}

const fetchPoints: FetchPoints = async (url) => {
  asked.push(url)
  if (url === failing) throw new Error('USA BMX is down')
  const fails = flaky.get(url) ?? 0
  if (fails > 0) {
    flaky.set(url, fails - 1)
    throw new Error('USA BMX is down')
  }
  if (refused.has(url)) return null
  if (url.includes('pointsref')) return REFERENCE
  return pages.get(url) ?? { data: [], meta: { last_page: 0 } }
}

const run = (when: Date) =>
  runPointsReads(env, {
    now: () => when,
    fetchPoints,
    wait: async () => void waits++,
    pagesPerRun: RUN_PAGES,
  })

/** Runs every minute from 2 AM until the reads stop. */
async function readAll(date = '2026-12-16') {
  for (let minute = 0; minute < 10; minute++)
    await run(at(`02:${String(minute).padStart(2, '0')}`, date)).catch(
      (error: Error) => errors.push(error.message),
    )
}

/** The seasons each reference read asked for, in order. */
const referencesAsked = () =>
  asked
    .filter((url) => url.includes('pointsref'))
    .map((url) => new URL(url).searchParams.get('filter[season][_eq]'))

const names = async (query: string, date = '2026-12-16', season?: string) =>
  (await searchRiders(env, query, date, season)).riders.map(
    (rider) => rider.name,
  )

beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  pages = new Map()
  asked = []
  waits = 0
  failing = null
  flaky = new Map()
  refused = new Set()
  errors = []
})

describe("reading USA BMX's standings each night (D44)", () => {
  it('reads every list of this season and a past one, every page, in the small hours', async () => {
    list(
      AL_BOYS,
      Array.from({ length: 30 }, (_, n) =>
        row('RIDER', `NUMBER${n}`, n, n + 1),
      ),
    )
    await run(at('01:59'))
    expect(asked).toEqual([])
    await readAll()
    expect(referencesAsked()).toEqual(['2026', '2025'])
    // Two references, every list of both seasons once, and Boys' second page.
    expect(asked).toHaveLength(2 + 2 * LISTS + 1)
    expect(asked).toContain(pointsPageUrl(AL_BOYS, 2))
    expect(asked).toContain(pointsPageUrl({ ...NAG, season: '2025' }, 1))
    expect(errors).toEqual([])
  })

  it('waits a second between requests, none before the first', async () => {
    await run(at('02:00'))
    expect(waits).toBe(asked.length - 1)
  })

  it('asks twice a second, 40 pages a run, within what a run may ask (user, 2026-12-16)', () => {
    expect(PAUSE_MS).toBe(500)
    expect(PAGES_PER_RUN).toBe(40)
    // The free plan's 50 requests a run: two seasons' lists, then the pages.
    expect(2 + PAGES_PER_RUN).toBeLessThanOrEqual(50)
    expect(PAGES_PER_RUN * PAUSE_MS).toBeLessThan(RUN_MS)
  })

  it('reads 40 pages a run on the site, when no other number is given', async () => {
    list(
      AL_BOYS,
      Array.from({ length: 2000 }, (_, n) => row('R', `M${n}`, n, n + 1)),
    )
    await runPointsReads(env, {
      now: () => at('02:00'),
      fetchPoints,
      wait: async () => void waits++,
    })
    expect(asked).toHaveLength(2 + PAGES_PER_RUN)
  })

  it('reads a few pages a run, going on where the last left off', async () => {
    await run(at('02:00'))
    expect(asked).toHaveLength(2 + RUN_PAGES)
    await run(at('02:01'))
    expect(asked).toHaveLength(2 + 2 * LISTS)
    expect(new Set(asked).size).toBe(asked.length)
  })

  it('reads once a night, and each past season once, newest first', async () => {
    await readAll()
    const once = asked.length
    await run(at('03:00'))
    expect(asked).toHaveLength(once)
    await readAll('2026-12-17')
    await readAll('2026-12-18')
    expect(referencesAsked()).toEqual([
      '2026',
      '2025',
      '2026',
      '2024',
      '2026',
      '2023',
    ])
  })

  it('reads this season only once every past one is in', async () => {
    for (let day = 16; day < 16 + 9; day++)
      await readAll(`2026-12-${String(day).padStart(2, '0')}`)
    asked = []
    await readAll('2026-12-25')
    expect(referencesAsked()).toEqual(['2026'])
  })

  // The history loaded in a day, not a season a night (user, 2026-12-16).
  it('reads past seasons through the day, one at a time, until every one is in', async () => {
    list({ ...AL_BOYS, season: '2017' }, [row('ZED', 'OLDTIMER', 5)])
    // More pages than a run reads: a season read over several runs.
    list(
      { ...AL_BOYS, season: '2024' },
      Array.from({ length: 600 }, (_, n) => row('R', `M${n}`, 1000 + n, n + 1)),
    )
    await readAll()
    asked = []
    for (let hour = 6; hour < 24; hour++)
      for (const minute of ['00', '01'])
        await run(at(`${String(hour).padStart(2, '0')}:${minute}`)).catch(
          (error: Error) => errors.push(error.message),
        )
    expect(errors).toEqual([])
    expect(referencesAsked()).toEqual([
      '2024',
      '2023',
      '2022',
      '2021',
      '2020',
      '2019',
      '2018',
      '2017',
    ])
    expect(await names('oldtimer', '2026-12-16', '2017')).toEqual([
      'Zed Oldtimer',
    ])
    // Every past season in: nothing more through the day.
    asked = []
    await run(at('14:00'))
    expect(asked).toEqual([])
  })

  it("doesn't skip the night's read of this season when a day's read ends after midnight", async () => {
    list(
      { ...AL_BOYS, season: '2024' },
      Array.from({ length: 600 }, (_, n) => row('R', `M${n}`, 1000 + n, n + 1)),
    )
    await readAll()
    await run(at('23:59'))
    await run(at('00:30', '2026-12-17'))
    asked = []
    await readAll('2026-12-17')
    expect(referencesAsked()).toContain('2026')
  })

  it('tries a past season that fails through the day once a day, not all day', async () => {
    await readAll()
    failing = pointsPageUrl({ ...AL_BOYS, season: '2024' }, 1)
    for (let minute = 0; minute < 20; minute++)
      await run(at(`13:${String(minute).padStart(2, '0')}`)).catch(
        () => undefined,
      )
    expect(referencesAsked()).toEqual(['2026', '2025', '2024'])
    asked = []
    for (let minute = 0; minute < 3; minute++)
      await run(
        at(`13:${String(minute).padStart(2, '0')}`, '2026-12-17'),
      ).catch(() => undefined)
    expect(referencesAsked()).toEqual(['2024'])
  })

  it("tries a past season whose lists won't come through the day once a day, not every minute", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await readAll()
    refused.add(pointsReferenceUrl('2024'))
    asked = []
    for (let minute = 0; minute < 5; minute++)
      await run(at(`13:${String(minute).padStart(2, '0')}`)).catch(
        () => undefined,
      )
    expect(referencesAsked()).toEqual(['2024'])
    asked = []
    await run(at('13:00', '2026-12-17')).catch(() => undefined)
    expect(referencesAsked()).toEqual(['2024'])
  })

  it("carries the night's read on through the day while past seasons are still to come", async () => {
    // Three pages: more than a run reads.
    list(
      AL_BOYS,
      Array.from({ length: 60 }, (_, n) => row('R', `N${n}`, n, n + 1)),
    )
    await readAll()
    await run(at('05:59', '2026-12-17'))
    asked = []
    await run(at('06:00', '2026-12-17'))
    expect(referencesAsked()).toEqual([])
    // The rest of the night's read: its three Boys pages and the other lists.
    expect(asked).toHaveLength(LISTS * 2 + 2 - RUN_PAGES)
    // Not this season alone: it waits for the night, as before.
    for (let day = 18; day < 18 + 9; day++)
      await readAll(`2026-12-${String(day).padStart(2, '0')}`)
    // Longer than a run, so it's still part way at 6.
    list(
      AL_BOYS,
      Array.from({ length: 600 }, (_, n) => row('R', `N${n}`, n, n + 1)),
    )
    await run(at('05:59', '2026-12-27'))
    asked = []
    await run(at('06:00', '2026-12-27'))
    expect(asked).toEqual([])
  })

  it('reads a season once more after it ends, for its final standings', async () => {
    for (let day = 16; day < 16 + 10; day++)
      await readAll(`2026-12-${String(day).padStart(2, '0')}`)
    asked = []
    await readAll('2027-01-01')
    expect(referencesAsked()).toEqual(['2027', '2026'])
    asked = []
    await readAll('2027-01-02')
    expect(referencesAsked()).toEqual(['2027'])
  })

  it("carries a read that didn't finish on into the next night", async () => {
    // Three pages: more than a run reads.
    list(
      AL_BOYS,
      Array.from({ length: 60 }, (_, n) => row('R', `N${n}`, n, n + 1)),
    )
    await run(at('05:59'))
    asked = []
    await run(at('02:00', '2026-12-17'))
    expect(referencesAsked()).toEqual([])
    expect(asked).toHaveLength(LISTS * 2 + 2 - RUN_PAGES)
  })

  it("starts the next night's read after one that finished a night late", async () => {
    list(
      AL_BOYS,
      Array.from({ length: 60 }, (_, n) => row('R', `N${n}`, n, n + 1)),
    )
    await run(at('05:59'))
    await readAll('2026-12-17')
    asked = []
    await readAll('2026-12-18')
    expect(referencesAsked()).toEqual(['2026', '2024'])
    expect((await searchRiders(env, 'r', '2026-12-18')).readOn).toBe(
      '2026-12-18',
    )
  })

  it('tries a page that failed again next run', async () => {
    failing = pointsPageUrl(GOLD_CUP, 1)
    await expect(run(at('02:00'))).rejects.toThrow('USA BMX is down')
    failing = null
    await run(at('02:01'))
    expect(
      asked.filter((url) => url === pointsPageUrl(GOLD_CUP, 1)),
    ).toHaveLength(2)
    expect(
      asked.filter((url) => url === pointsPageUrl(NATIONAL_BOYS, 1)),
    ).toHaveLength(1)
  })

  // USA BMX once answered every page with the first one, and the read kept
  // the top 25 five times over.
  it('keeps no page that comes back as another page', async () => {
    list(
      AL_BOYS,
      Array.from({ length: 30 }, (_, n) => row(`R${n}`, 'ROW', n)),
    )
    pages.set(pointsPageUrl(AL_BOYS, 2), pages.get(pointsPageUrl(AL_BOYS, 1)))
    await readAll()
    expect(errors.some((e) => /page 1 for page 2/.test(e))).toBe(true)
    const kept = await env.DB.prepare(
      'SELECT count(*) AS n FROM points_page WHERE page = 2',
    ).first<{ n: number }>()
    expect(kept?.n).toBe(0)
  })

  it("goes past a list USA BMX turns away, so one can't stop the read", async () => {
    refused.add(pointsPageUrl(GOLD_CUP, 1))
    list(AL_BOYS, [row('BRADEN', 'BEEBE', 77)])
    await readAll()
    expect(errors).toEqual([])
    expect(await names('beebe')).toEqual(['Braden Beebe'])
  })

  it("drops pages a read didn't see, once read through", async () => {
    list(AL_BOYS, [row('BRADEN', 'BEEBE', 77)])
    list(AL_CRUISER, [row('ANA', 'RUIZ', 88)])
    await readAll()
    pages.delete(pointsPageUrl(AL_CRUISER, 1))
    await readAll('2026-12-17')
    expect(errors).toEqual([])
    expect(await names('beebe', '2026-12-17')).toEqual(['Braden Beebe'])
    expect(await names('ruiz', '2026-12-17')).toEqual([])
  })

  it("keeps a past season's standings once final, while other nights read others", async () => {
    list({ ...AL_BOYS, season: '2025' }, [row('ANA', 'RUIZ', 88)])
    await readAll()
    pages.clear()
    await readAll('2026-12-17')
    expect(errors).toEqual([])
    expect(await names('ruiz', '2026-12-17', '2025')).toEqual(['Ana Ruiz'])
  })

  it('keeps the standings when a read saw under half of them', async () => {
    for (const of of [AL_BOYS, AL_CRUISER, GOLD_CUP])
      list(of, [row('BRADEN', 'BEEBE', 77)])
    await readAll()
    pages.clear()
    list(AL_BOYS, [row('BRADEN', 'BEEBE', 77)])
    await readAll('2026-12-17')
    expect(errors).toEqual([
      "USA BMX's 2026 standings showed 1 of 3 pages; kept them all.",
    ])
    expect(
      (await searchRiders(env, 'beebe', '2026-12-17')).riders[0].rankings,
    ).toHaveLength(3)
  })
})

describe("when USA BMX's standings misbehave (D44)", () => {
  afterEach(() => vi.unstubAllGlobals())

  it('counts tries afresh after a page comes, so one failure later is tried again', async () => {
    flaky.set(pointsPageUrl(GOLD_CUP, 1), 2)
    flaky.set(pointsPageUrl(AL_BOYS, 1), 1)
    list(AL_BOYS, [row('BRADEN', 'BEEBE', 77)])
    await readAll()
    expect(errors).toHaveLength(3)
    expect(
      asked.filter((url) => url === pointsPageUrl(AL_BOYS, 1)),
    ).toHaveLength(2)
    expect(await names('beebe')).toEqual(['Braden Beebe'])
  })

  it("reads a past season when this one's lists aren't out yet", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    refused.add(pointsReferenceUrl('2026'))
    list({ ...AL_BOYS, season: '2025' }, [row('ANA', 'RUIZ', 88)])
    await readAll()
    expect(errors).toEqual([])
    expect(await names('ruiz', '2026-12-16', '2025')).toEqual(['Ana Ruiz'])
  })

  it("reads this season when a past one's lists won't come", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    failing = pointsReferenceUrl('2025')
    list(AL_BOYS, [row('BRADEN', 'BEEBE', 77)])
    await readAll()
    expect(errors).toEqual([])
    expect(await names('beebe')).toEqual(['Braden Beebe'])
  })

  it("finalizes a past season when only this season's list was given up on", async () => {
    failing = pointsPageUrl(GOLD_CUP, 1)
    await readAll()
    expect(errors).toHaveLength(MOST_TRIES)
    asked = []
    await readAll('2026-12-17')
    expect(referencesAsked()).toEqual(['2026', '2024'])
  })

  it('reads a past season again when a list of it was given up on', async () => {
    failing = pointsPageUrl({ ...GOLD_CUP, season: '2025' }, 1)
    await readAll()
    expect(errors).toHaveLength(MOST_TRIES)
    asked = []
    await readAll('2026-12-17')
    expect(referencesAsked()).toEqual(['2026', '2025'])
  })

  it('gives up on a page that keeps failing, keeping its last copy, so the read goes on', async () => {
    list(GOLD_CUP, [row('BRADEN', 'BEEBE', 77)])
    await readAll()
    failing = pointsPageUrl(GOLD_CUP, 1)
    await readAll('2026-12-17')
    expect(errors).toEqual(Array(MOST_TRIES).fill('USA BMX is down'))
    const found = await searchRiders(env, 'beebe', '2026-12-17')
    expect(found.readOn).toBe('2026-12-17')
    expect(found.riders[0].rankings.map((r) => r.kind)).toEqual([
      PointsKind.GOLD_CUP,
    ])
  })

  it('keeps a season USA BMX showed too little of, apart from one it showed whole', async () => {
    for (const of of [AL_BOYS, AL_CRUISER, GOLD_CUP])
      list(of, [row('BRADEN', 'BEEBE', 77)])
    for (const of of [AL_BOYS, AL_CRUISER, GOLD_CUP, NAG])
      list({ ...of, season: '2024' }, [row('ANA', 'RUIZ', 88)])
    await readAll()
    pages.clear()
    for (const of of [AL_BOYS, AL_CRUISER, GOLD_CUP, NAG])
      list({ ...of, season: '2024' }, [row('ANA', 'RUIZ', 88)])
    list(AL_BOYS, [row('BRADEN', 'BEEBE', 77)])
    await readAll('2026-12-17')
    expect(errors).toEqual([
      "USA BMX's 2026 standings showed 1 of 3 pages; kept them all.",
    ])
    expect(
      (await searchRiders(env, 'beebe', '2026-12-17')).riders[0].rankings,
    ).toHaveLength(3)
    // 2024 was read whole: final, and not read again.
    asked = []
    await readAll('2026-12-18')
    expect(referencesAsked()).toEqual(['2026', '2023'])
  })

  it("doesn't take a page USA BMX is too busy to give as an empty list", async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 429 }))
    await expect(fetchFromUsaBmx('https://usabmx.example/p')).rejects.toThrow()
    vi.stubGlobal('fetch', async () => new Response('', { status: 404 }))
    expect(await fetchFromUsaBmx('https://usabmx.example/p')).toBeNull()
  })

  it('stops a run that has gone on too long, before the next one starts', async () => {
    let clock = at('02:00').getTime()
    await runPointsReads(env, {
      now: () => new Date((clock += 10_000)),
      fetchPoints,
      wait: async () => {},
    })
    expect(asked.length).toBeGreaterThan(2)
    expect(asked.length).toBeLessThan(2 + RUN_MS / 10_000 + 2)
  })

  it('keeps the last read day while the next read is part way', async () => {
    list(
      AL_BOYS,
      Array.from({ length: 60 }, (_, n) => row('R', `N${n}`, n, n + 1)),
    )
    list(AL_CRUISER, [row('BRADEN', 'BEEBE', 77)])
    await readAll()
    await run(at('02:00', '2026-12-17'))
    expect((await searchRiders(env, 'beebe', '2026-12-17')).readOn).toBe(
      '2026-12-16',
    )
  })
})

describe('finding a rider by name (D44)', () => {
  beforeEach(async () => {
    list(AL_BOYS, [row('BRADEN', 'BEEBE', 77, 3), row('ANA', 'RUIZ', null, 4)])
    list(AL_CRUISER, [row('BRADEN', 'BEEBE', 77, 2, '10 Cruiser')])
    list(GOLD_CUP, [row('BRADEN', 'BEEBE', 77, 1)])
    list(NATIONAL_BOYS, [row('BRADEN', 'BEEBE', 77, 40)])
    list({ ...AL_BOYS, season: '2025' }, [
      row('BRADEN', 'BEEBE', 77, 9, '9 Expert'),
    ])
    await readAll()
  })

  it('finds a rider by any part of their name, with every ranking they hold this season', async () => {
    const ranking = (
      kind: PointsKind,
      area: string,
      group: string,
      place: number,
      riderClass = '10 Expert',
    ) => ({ kind, area, group, riderClass, place, points: 100 - place })
    expect(await searchRiders(env, 'bra bee', '2026-12-16')).toEqual({
      season: '2026',
      seasons: ['2026', '2025'],
      readOn: '2026-12-16',
      more: false,
      riders: [
        {
          name: 'Braden Beebe',
          profile: 77,
          from: null,
          rankings: [
            ranking(PointsKind.DISTRICT, 'AL01', 'Boys', 3),
            ranking(PointsKind.DISTRICT, 'AL01', 'Cruiser', 2, '10 Cruiser'),
            ranking(PointsKind.GOLD_CUP, 'South East', '10 Expert', 1),
            ranking(PointsKind.NATIONAL, '', 'Boys', 40),
          ],
        },
      ],
    })
  })

  it('finds a rider in a past season', async () => {
    const found = await searchRiders(env, 'beebe', '2026-12-16', '2025')
    expect(found.season).toBe('2025')
    expect(found.riders[0].rankings).toEqual([
      {
        kind: PointsKind.DISTRICT,
        area: 'AL01',
        group: 'Boys',
        riderClass: '9 Expert',
        place: 9,
        points: 91,
      },
    ])
  })

  it("takes this season when the season asked for isn't one", async () => {
    expect(
      (await searchRiders(env, 'beebe', '2026-12-16', "2025' OR 1")).season,
    ).toBe('2026')
  })

  it("finds nothing for a name that's too short, or isn't a name", async () => {
    expect(await names('be')).toEqual([])
    expect(await names('%%%')).toEqual([])
    expect(await names('bee%be')).toEqual(await names('beebe'))
    expect(await names('bee%be')).toEqual(['Braden Beebe'])
  })

  it("doesn't match the middle of a name", async () => {
    expect(await names('eebe')).toEqual([])
    expect(await names('uiz')).toEqual([])
  })

  it('shows the first riders and says there are more', async () => {
    list(
      AL_BOYS,
      Array.from({ length: MOST_RIDERS + 5 }, (_, n) =>
        row('SAM', `SMITH${String(n).padStart(2, '0')}`, 1000 + n),
      ),
    )
    await readAll('2026-12-17')
    const found = await searchRiders(env, 'sam smith', '2026-12-17')
    expect(found.riders).toHaveLength(MOST_RIDERS)
    expect(found.more).toBe(true)
  })

  it('opens on the newest season read, before a new one has been', async () => {
    const found = await searchRiders(env, 'beebe', '2027-01-01')
    expect(found.season).toBe('2026')
    expect(found.riders).toHaveLength(1)
  })

  it('shows a ranking once, from the newest read, when an older copy of its list is still kept', async () => {
    await env.DB.prepare(
      `INSERT INTO points_page (season, list, page, crawl, kind, area, grp, riders)
       VALUES ('2026', 'district|AL01|Boys', 9, 0, 'district', 'AL01', 'Boys', ?)`,
    )
      .bind(
        JSON.stringify([[77, 'BRADEN', 'BEEBE', 230, 1, '10 Expert', null]]),
      )
      .run()
    const [beebe] = (await searchRiders(env, 'beebe', '2026-12-16')).riders
    expect(
      beebe.rankings.filter(
        (r) => r.kind === PointsKind.DISTRICT && r.group === 'Boys',
      ),
    ).toEqual([expect.objectContaining({ place: 3 })])
  })

  it('asks for more of the name when it matches too many rankings to show whole', async () => {
    await env.DB.prepare(
      `INSERT INTO points_page (season, list, page, crawl, kind, area, grp, riders)
       VALUES ('2026', 'national||Boys', 9, 1, 'national', '', 'Boys', ?)`,
    )
      .bind(
        JSON.stringify(
          Array.from({ length: MOST_FOUND + 1 }, (_, n) => [
            5000 + n,
            'SAM',
            `SAMPLE${n}`,
            n + 1,
            1,
            '10 Expert',
            null,
          ]),
        ),
      )
      .run()
    const found = await searchRiders(env, 'sam', '2026-12-16')
    expect(found.riders).toEqual([])
    expect(found.more).toBe(true)
  })

  it('finds a whole name even when one of its words is in too many others', async () => {
    await env.DB.prepare(
      `INSERT INTO points_page (season, list, page, crawl, kind, area, grp, riders)
       VALUES ('2026', 'national||Boys', 9, 1, 'national', '', 'Boys', ?)`,
    )
      .bind(
        JSON.stringify([
          [9999, 'JOHN', 'SMITH', 1, 1, '10 Expert', null],
          ...Array.from({ length: MOST_FOUND + 1 }, (_, n) => [
            5000 + n,
            `ALEX${n}`,
            'SMITH',
            n + 2,
            1,
            '10 Expert',
            null,
          ]),
        ]),
      )
      .run()
    const found = await searchRiders(env, 'john smith', '2026-12-16')
    expect(found.riders.map((rider) => rider.name)).toEqual(['John Smith'])
    expect(found.more).toBe(false)
  })

  it('says when the standings were last read, and null before the first', async () => {
    env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
    expect(await searchRiders(env, 'beebe', '2026-12-16')).toEqual({
      season: '2026',
      seasons: [],
      readOn: null,
      more: false,
      riders: [],
    })
  })
})

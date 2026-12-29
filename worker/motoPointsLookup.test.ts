import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import { GOLD_CUP_SEASON, type RaceHighlight } from '../shared/motoPoints'
import { describeSheet, type SheetClass } from '../shared/motoSheets'
import type { Ranked } from '../shared/riderPoints'
import type { UsTrack } from '../shared/usTracks'
import type { Env } from './api'
import {
  fetchRaces,
  lookUpGoldCupPlaces,
  lookUpMotoPoints,
  type FetchRaces,
} from './motoPointsLookup'
import { fakeD1 } from './testing/fakeD1'

const TODAY = '2026-12-29'
const SEASON = '2026'

let env: Env

async function keep(
  kind: string,
  area: string,
  group: string,
  riders: Ranked[],
) {
  await env.DB.prepare(
    `INSERT INTO points_page (season, list, page, crawl, kind, area, grp, riders)
     VALUES (?, ?, 1, 1, ?, ?, ?, ?)`,
  )
    .bind(
      SEASON,
      `${kind}|${area}|${group}`,
      kind,
      area,
      group,
      JSON.stringify(riders),
    )
    .run()
}

const MOTO: SheetClass = {
  track: '1830',
  class: '13 Expert',
  date: '05/22/2026',
  groups: '1',
  riders_count: '4',
  moto: '12',
  riders: [
    { plate: '5', type: 'AL01', name: 'NOAH MARKS', age_prof: '13E' },
    { plate: '6', type: 'TN02', name: 'SAM SMITH', age_prof: '13E' },
    { plate: '7', type: 'AL01', name: 'NEW KID', age_prof: '13E' },
    { plate: '8', type: 'AL01', name: null, age_prof: '13E' },
  ],
}
const OTHER: SheetClass = { ...MOTO, class: '9 Novice', moto: '3', riders: [] }
const SHEETS = [describeSheet([MOTO, OTHER])]

const TRACKS: readonly UsTrack[] = [
  ['AL', 'Pelham', 'Oak Mountain BMX', null, null],
  ['TX', 'Pearland', 'Pearland BMX', null, null],
]
const qualifier = (
  id: number,
  track: string,
  season = 2026,
): RaceHighlight => ({
  bmx_race_id: id,
  track_name: track,
  race_name: 'Gold Cup Qualifier TRIPLE',
  season,
})

let asked: number[]
const races: FetchRaces = async (profile) => {
  asked.push(profile)
  if (profile === 99) throw new Error('down')
  return profile === 77
    ? [
        qualifier(1, 'Oak Mountain BMX'),
        qualifier(2, 'Oak Mountain BMX'),
        qualifier(3, 'Pearland BMX'),
        qualifier(4, 'Pearland BMX', 2025),
      ]
    : []
}

const look = (input: unknown, sheets = SHEETS) =>
  lookUpMotoPoints(env, sheets, input, TODAY, {
    tracks: async () => TRACKS,
    races,
  })

beforeEach(async () => {
  asked = []
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  await env.DB.prepare(
    `INSERT INTO points_read (id, read_on, crawl, lists, list_index, page, done_on, seasons)
     VALUES (1, ?, 1, '[]', 0, 1, ?, '["2026","2025"]')`,
  )
    .bind(TODAY, TODAY)
    .run()
  await keep('district', 'AL01', 'Boys', [
    [77, 'NOAH', 'MARKS', 3, 412, '13 Expert', null, 501],
  ])
  // Another Noah Marks, in another district: the sheet's district tells them apart.
  await keep('district', 'GA01', 'Boys', [
    [78, 'NOAH', 'MARKS', 9, 100, '15 Expert', null, 502],
  ])
  await keep('gold-cup', 'South East', '13 Expert', [
    [77, 'NOAH', 'MARKS', 2, 58, '13 Expert', null],
  ])
  await keep('gold-cup', 'South Central', '13 Expert', [
    [77, 'NOAH', 'MARKS', 5, 19, '13 Expert', null],
  ])
  await keep('district', 'TN02', 'Boys', [
    [99, 'SAM', 'SMITH', 1, 900, '13 Expert', null, 600],
  ])
})

describe('the points of every rider in a moto (user, 2026-12-29)', () => {
  it('gives each rider every ranking, Gold Cup in each region, and qualifiers by region', async () => {
    const text = await look({ moto: 'Moto 12, 13 Expert' })
    const lines = text.split('\n')
    expect(lines[0]).toBe(
      "USA BMX's 2026 standings, as read Tuesday, December 29, for the riders of Moto 12, 13 Expert, in the sheet's order:",
    )
    expect(lines).toContain('Noah Marks (13E, AL01):')
    expect(lines).toContain(
      '- District AL01, Boys (every age together): 3rd, 412 points',
    )
    expect(lines).toContain('- Gold Cup South East, 13 Expert: 2nd, 58 points')
    expect(lines).toContain(
      '- Gold Cup South Central, 13 Expert: 5th, 19 points',
    )
    expect(lines).toContain(
      `- Gold Cup qualifiers raced in 2026, by region (regions as the ${GOLD_CUP_SEASON} Gold Cup schedule draws them): Southeast 2; South Central 1`,
    )
    expect(text).not.toContain('GA01')
  })

  it("says when a rider's race history couldn't be read, and still gives their points", async () => {
    const text = await look({ moto: '12' })
    expect(text).toContain('Sam Smith (13E, TN02):\n- District TN02')
    expect(text).toContain("race history couldn't be read just now")
  })

  it("says who isn't in the standings, and who couldn't be read", async () => {
    const text = await look({ moto: '12' })
    expect(text).toContain(
      "New Kid (13E, AL01):\n- not in USA BMX's 2026 standings",
    )
    expect(text).toContain(
      'Bike 8 (name not read) (13E, AL01):\n- not looked up',
    )
    expect(asked.sort()).toEqual([77, 99])
  })

  it("doesn't guess between two riders with one name when the sheet shows no district", async () => {
    const sheets = [
      describeSheet([
        {
          ...MOTO,
          riders: [
            { plate: '5', type: 'GC', name: 'NOAH MARKS', age_prof: '13E' },
          ],
        },
      ]),
    ]
    const text = await look({}, sheets)
    expect(text).toContain('more than one rider has this name')
    expect(asked).toEqual([])
  })

  // A search finds names that only start the same, and riders of other
  // districts: neither is the sheet's rider (review, 2026-12-29).
  it("never gives another rider's points: not a name that only starts the same, nor one of another district", async () => {
    await keep('district', 'AL01', 'Girls', [
      [55, 'AVARY', 'KIMBALL', 2, 300, '8 Novice', null, 701],
    ])
    await keep('district', 'CA02', 'Boys', [
      [56, 'ELI', 'NG', 1, 999, '8 Novice', null, 702],
    ])
    const sheets = [
      describeSheet([
        {
          ...MOTO,
          riders: [
            { plate: '1', type: 'AL01', name: 'AVA KIM', age_prof: '8N' },
            { plate: '2', type: 'AL01', name: 'ELI NG', age_prof: '8N' },
          ],
        },
      ]),
    ]
    const text = await look({}, sheets)
    expect(text).toContain(
      "Ava Kim (8N, AL01):\n- not in USA BMX's 2026 standings",
    )
    expect(text).toContain(
      "Eli Ng (8N, AL01):\n- not in USA BMX's 2026 standings",
    )
    expect(text).not.toContain('Kimball')
    expect(text).not.toContain('CA02')
    expect(asked).toEqual([])
  })

  // A search cut short may have left the sheet's rider out (review, 2026-12-29).
  it("doesn't take the one rider of the name a search cut short found", async () => {
    const many: Ranked[] = Array.from({ length: 25 }, (_, i) => [
      300 + i,
      'AVA',
      `KIM${'X'.repeat(i)}`,
      i + 1,
      10,
      '8 Novice',
      null,
      800 + i,
    ])
    await keep('district', 'FL03', 'Girls', many)
    const sheets = [
      describeSheet([
        {
          ...MOTO,
          riders: [{ plate: '1', type: 'GC', name: 'AVA KIM', age_prof: '8N' }],
        },
      ]),
    ]
    const text = await look({}, sheets)
    expect(text).toContain('Ava Kim (8N):\n- more than one rider')
    expect(asked).toEqual([])
  })

  it("names the motos to pick from when it can't tell which, and asks for a sheet when there's none", async () => {
    expect(await look({})).toContain('Moto 12, 13 Expert; Moto 3, 9 Novice')
    expect(await look({}, [])).toContain('ask_for_moto_sheet')
  })

  it("uses the newest standings for a race whose season this site doesn't have, and says so", async () => {
    const sheets = [describeSheet([{ ...MOTO, date: '05/22/2019' }])]
    const text = await look({}, sheets)
    expect(text).toContain(
      "The race is from 2019, whose standings this site doesn't have: these are 2026's.",
    )
  })
})

describe('Gold Cup points for each place in a moto', () => {
  it('works out every place from the sheet', () => {
    expect(lookUpGoldCupPlaces(SHEETS, { moto: 'moto 12' })).toContain(
      'earn Expert points: First 20, Second 19, Third 18, Fourth 17.',
    )
    expect(lookUpGoldCupPlaces(SHEETS, {})).toContain('Name one of the motos')
  })
})

describe("reading a rider's race history from USA BMX", () => {
  const page = (count: number, total?: number) =>
    Response.json({
      ...(total !== undefined && { total_records: total }),
      data: Array.from({ length: count }, (_, i) => qualifier(i, 'Oak')),
    })

  it('reads every page, even when USA BMX leaves out the total (review, 2026-12-29)', async () => {
    const pages = [page(300), page(12)]
    const fetch = vi.fn(async () => pages.shift()!)
    vi.stubGlobal('fetch', fetch)
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    expect(await fetchRaces(77)).toHaveLength(312)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('says so when a page comes up short of the total, rather than count some races', async () => {
    const pages = [page(50, 450), page(50, 450)]
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => pages.shift()!),
    )
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    await expect(fetchRaces(77)).rejects.toThrow(/short/)
  })

  it('stops at the total, and says when there are more races than it reads', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => page(300, 300)),
    )
    onTestFinished(() => {
      vi.unstubAllGlobals()
    })
    expect(await fetchRaces(77)).toHaveLength(300)
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => page(300, 5000)),
    )
    await expect(fetchRaces(77)).rejects.toThrow(/more races than/)
  })
})

import { beforeEach, describe, expect, it } from 'vitest'
import type { Ranked } from '../shared/riderPoints'
import type { Env } from './api'
import { lookUpPoints, MOST_BY_SURNAME, POINTS_TOOL } from './pointsLookup'
import { fakeD1 } from './testing/fakeD1'

const TODAY = '2026-12-16'

let env: Env

async function keep(
  season: string,
  kind: string,
  area: string,
  group: string,
  riders: Ranked[],
  page = 1,
) {
  await env.DB.prepare(
    `INSERT INTO points_page (season, list, page, crawl, kind, area, grp, riders)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?)`,
  )
    .bind(
      season,
      `${kind}|${area}|${group}`,
      page,
      kind,
      area,
      group,
      JSON.stringify(riders),
    )
    .run()
}

const look = async (input: unknown) =>
  (await lookUpPoints(env, input, TODAY)).text

beforeEach(async () => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  await env.DB.prepare(
    `INSERT INTO points_read (id, read_on, crawl, lists, list_index, page, done_on, seasons)
     VALUES (1, ?, 1, '[]', 0, 1, ?, '["2026","2025"]')`,
  )
    .bind(TODAY, TODAY)
    .run()
  await env.DB.prepare(
    "INSERT INTO points_season (season, final_on) VALUES ('2025', '2026-12-16')",
  ).run()
  await keep('2026', 'district', 'AL01', 'Boys', [
    [77, 'BRADEN', 'BEEBE', 3, 412, '10 Expert', null],
  ])
  await keep('2026', 'nag', '', '10 Boys', [
    [77, 'BRADEN', 'BEEBE', 5, 1450, null, 'Pelham, AL'],
  ])
  await keep('2025', 'nag', '', '10 Boys', [
    [10, 'ALEX', 'ONE', 1, 2000, null, 'Austin, TX'],
    [11, 'BO', 'TWO', 2, 1900, null, null],
    [12, 'CY', 'THREE', 3, 1800, null, 'Mesa, AZ'],
  ])
  await keep('2026', 'national', '', 'Boys', [
    [20, 'DEE', 'FIRST', 1, 6277, '16 Expert', null],
  ])
  await keep(
    '2026',
    'national',
    '',
    'Boys',
    [[21, 'EVE', 'TWENTY-SIX', 26, 900, '12 Expert', null]],
    2,
  )
})

describe("Moto's look at riders' points (D44)", () => {
  it("gives a rider's rankings this season, and the page to see them on", async () => {
    expect(await look({ rider: 'beebe' })).toBe(
      [
        "USA BMX's 2026 standings, as read Wednesday, December 16. Riders named “beebe”:",
        'Braden Beebe (from Pelham, AL; class 10 Expert):',
        '- District AL01, Boys (every age together): 3rd, 412 points',
        '- National age group (NAG) 10 Boys: 5th, 1,450 points',
      ].join('\n'),
    )
  })

  it("gives the rider's card on this site, for a button under Moto's answer", async () => {
    expect(
      (await lookUpPoints(env, { rider: 'beebe' }, TODAY)).riderPoints,
    ).toEqual({ path: '/rider-points?name=beebe', rider: 'Braden Beebe' })
    await keep('2026', 'district', 'AL01', 'Girls', [
      [78, 'BREE', 'BEEBE', 1, 500, '9 Girls Expert', null],
    ])
    // Two riders: the list of them, to pick from.
    expect(
      (await lookUpPoints(env, { rider: 'beebe' }, TODAY)).riderPoints,
    ).toEqual({ path: '/rider-points?name=beebe', rider: null })
    expect(
      (await lookUpPoints(env, { rider: 'zed' }, TODAY)).riderPoints,
    ).toBeNull()
    expect(
      (await lookUpPoints(env, { kind: 'nag', list: '10 Boys' }, TODAY))
        .riderPoints,
    ).toBeNull()
  })

  // A first name misheard or misspelled ("Caleb" for Calen) still finds the
  // rider, by the last name, and Moto can say who it found.
  it('gives the riders with the last name asked for when the whole name matches no one', async () => {
    const found = await lookUpPoints(env, { rider: 'Brady Beebe' }, TODAY)
    expect(found.text).toBe(
      [
        "No rider named “Brady Beebe” in USA BMX's 2026 standings. Riders named “Beebe”, as read Wednesday, December 16:",
        'Braden Beebe (from Pelham, AL; class 10 Expert):',
        '- District AL01, Boys (every age together): 3rd, 412 points',
        '- National age group (NAG) 10 Boys: 5th, 1,450 points',
      ].join('\n'),
    )
    expect(found.riderPoints).toEqual({
      path: '/rider-points?name=Beebe',
      rider: 'Braden Beebe',
    })
    expect(await look({ rider: 'Brady Zed' })).toBe(
      "No rider named “Brady Zed” in USA BMX's 2026 standings.",
    )
    expect(await look({ rider: 'Brady Beebe?' })).toContain(
      'Riders named “Beebe”, as read',
    )
    // The last name itself, not one it starts.
    await keep('2026', 'district', 'AL01', 'Cruiser', [
      [79, 'BO', 'BEEBEE', 2, 300, '41-45 Cruiser', null],
    ])
    expect(await look({ rider: 'Brady Beebe' })).not.toContain('Beebee')
    // Typed on a phone, with its curly apostrophe.
    await keep('2026', 'district', 'AL01', 'Girls', [
      [80, 'ANA', "O'NEIL", 1, 500, '9 Girls Expert', null],
    ])
    expect(await look({ rider: 'Brady O’Neil' })).toContain('Ana O')
  })

  it('names no one by the last name when many riders share it', async () => {
    const smiths = (count: number): Ranked[] =>
      Array.from({ length: count }, (_, n) => [
        100 + n,
        `RIDER${String.fromCharCode(65 + n)}`,
        'SMITH',
        n + 1,
        100,
        '10 Expert',
        null,
      ])
    await keep('2026', 'district', 'AL01', 'Girls', smiths(MOST_BY_SURNAME))
    expect(await look({ rider: 'Jo Smith' })).toContain('Riders named “Smith”')
    await keep('2026', 'district', 'AL01', 'Cruiser', [
      smiths(MOST_BY_SURNAME + 1).at(-1)!,
    ])
    expect(await look({ rider: 'Jo Smith' })).toBe(
      "No rider named “Jo Smith” in USA BMX's 2026 standings.",
    )
  })

  // Two John Mooneys race: Moto mustn't pick one and answer as if sure.
  it('says to ask which rider is meant when several have the name', async () => {
    expect(await look({ rider: 'beebe' })).not.toMatch(/which one/)
    await keep('2026', 'district', 'AL01', 'Girls', [
      [78, 'BREE', 'BEEBE', 1, 500, '9 Girls Expert', null],
    ])
    expect(await look({ rider: 'beebe' })).toMatch(
      /2 riders have that name: unless the question says which.*ask which one/,
    )
  })

  it('asks where from or what class, rather than list them, when many riders have the name', async () => {
    await keep(
      '2026',
      'district',
      'AL01',
      'Girls',
      Array.from({ length: MOST_BY_SURNAME + 1 }, (_, n): Ranked => [
        200 + n,
        `RIDER${String.fromCharCode(65 + n)}`,
        'JONES',
        n + 1,
        100,
        '10 Expert',
        null,
      ]),
    )
    const said = await look({ rider: 'jones' })
    expect(said).toMatch(
      /Many riders have that name.*ask where the rider is from or their class/,
    )
    expect(said).not.toMatch(/ask which one/)
  })

  it('says when no rider matches', async () => {
    expect(await look({ rider: 'zed', season: '2025' })).toBe(
      "No rider named “zed” in USA BMX's 2025 standings.",
    )
  })

  it("gives a list's places in a past season: who was second in 10x NAG last year", async () => {
    expect(
      await look({
        season: '2025',
        kind: 'nag',
        list: '10 boys',
        from_place: 2,
        to_place: 2,
      }),
    ).toBe(
      "USA BMX's final 2025 National age group (NAG) standings, 10 Boys:\n2nd Bo Two: 1,900 points",
    )
  })

  it("gives the top ten by default, with each rider's class on an every-age list", async () => {
    expect(await look({ kind: 'national', list: 'Boys' })).toBe(
      [
        "USA BMX's 2026 National standings, Boys (every age together), as read Wednesday, December 16:",
        '1st Dee First (16 Expert): 6,277 points',
      ].join('\n'),
    )
  })

  it('reads every page of a list, for a place further down', async () => {
    expect(
      await look({ kind: 'national', list: 'Boys', from_place: 26 }),
    ).toContain('26th Eve Twenty-Six (12 Expert): 900 points')
  })

  it('gives a rider once, from the newest read, when an older copy of a page is still kept', async () => {
    await env.DB.prepare(
      `INSERT INTO points_page (season, list, page, crawl, kind, area, grp, riders)
       VALUES ('2026', 'national||Boys', 3, 0, 'national', '', 'Boys', ?)`,
    )
      .bind(JSON.stringify([[20, 'DEE', 'FIRST', 2, 6000, '16 Expert', null]]))
      .run()
    expect(await look({ kind: 'national', list: 'Boys' })).toBe(
      [
        "USA BMX's 2026 National standings, Boys (every age together), as read Wednesday, December 16:",
        '1st Dee First (16 Expert): 6,277 points',
      ].join('\n'),
    )
  })

  it('lists two riders with one name and no profile number, told apart by membership number (user, 2026-12-16)', async () => {
    await keep('2026', 'district', 'CA06', 'Boys', [
      [null, 'JOHN', 'MOONEY', 1, 80, '51-55 Novice', null, 555],
      [null, 'JOHN', 'MOONEY', 2, 71, '9 Novice', null, 556],
    ])
    expect(
      await look({ kind: 'district', list: 'Boys', area: 'CA06' }),
    ).toContain(
      [
        '1st John Mooney (51-55 Novice): 80 points',
        '2nd John Mooney (9 Novice): 71 points',
      ].join('\n'),
    )
  })

  it('links a past season by its year', async () => {
    await keep('2025', 'district', 'AL01', 'Boys', [
      [77, 'BRADEN', 'BEEBE', 8, 300, '9 Expert', null],
    ])
    expect(
      (await lookUpPoints(env, { rider: 'beebe', season: '2025' }, TODAY))
        .riderPoints,
    ).toEqual({
      path: '/rider-points?name=beebe&season=2025',
      rider: 'Braden Beebe',
    })
  })

  it("names a kind's lists when the one asked for isn't there", async () => {
    expect(await look({ kind: 'nag', list: '10 Expert' })).toBe(
      "No National age group (NAG) list “10 Expert” in USA BMX's 2026 standings. Its lists: 10 Boys.",
    )
  })

  it('asks for the district or region a list needs', async () => {
    expect(await look({ kind: 'district', list: 'Boys' })).toBe(
      'District lists are by district: say which, like AL01.',
    )
  })

  it("calls a season final only once it's been read after it ended", async () => {
    await keep('2024', 'nag', '', '10 Boys', [
      [30, 'GUS', 'OLD', 1, 900, null, null],
    ])
    expect(await look({ season: '2024', kind: 'nag', list: '10 Boys' })).toBe(
      "USA BMX's 2024 National age group (NAG) standings, 10 Boys (still coming in to this site, so some may be missing):\n1st Gus Old: 900 points",
    )
    expect(await look({ rider: 'zed', season: '2024' })).toBe(
      "No rider named “zed” in USA BMX's 2024 standings so far: they're still coming in to this site.",
    )
  })

  it('finds a Gold Cup region however it is written, and names the regions a class is in', async () => {
    await keep('2026', 'gold-cup', 'South East', '10 Expert', [
      [77, 'BRADEN', 'BEEBE', 2, 90, '10 Expert', null],
    ])
    await keep('2026', 'gold-cup', 'South Central', '10 Expert', [
      [40, 'TY', 'WEST', 1, 95, '10 Expert', null],
    ])
    expect(
      await look({ kind: 'gold-cup', list: '10 expert', area: 'Southeast' }),
    ).toContain('2nd Braden Beebe: 90 points')
    expect(
      await look({ kind: 'gold-cup', list: '10 Expert', area: 'North West' }),
    ).toBe(
      "No Gold Cup list “North West, 10 Expert” in USA BMX's 2026 standings. 10 Expert is ranked in: South Central, South East.",
    )
  })

  it('says which seasons the site has, for one it never will', async () => {
    const has = "This site has USA BMX's standings from 2017 to this season."
    expect(await look({ season: '2014', kind: 'nag', list: '10 Boys' })).toBe(
      has,
    )
    expect(await look({ season: '2030', rider: 'beebe' })).toBe(has)
  })

  it('asks for more of a name too short to look for', async () => {
    expect(await look({ rider: 'Al' })).toBe(
      'Ask with at least 3 letters of the name.',
    )
  })

  it("says a past season that isn't in yet comes in later", async () => {
    expect(await look({ season: '2019', kind: 'nag', list: '10 Boys' })).toBe(
      "USA BMX's 2019 standings aren't on this site yet: past seasons come in one a night.",
    )
  })

  it('turns away a question it can’t look up', async () => {
    const help =
      'Ask for a rider by name, or a list by kind (district, gold-cup, nag or national) and list name.'
    expect(await look({})).toBe(help)
    expect(await look('beebe')).toBe(help)
    expect(await look({ kind: 'state', list: 'Boys' })).toBe(help)
  })
})

describe("Moto's points tool, as described to Moto", () => {
  // Moto read "experts only, as 10 Boys or 9 Girls" as all NAG had, and
  // turned down "the 15 cruiser NAG top 10" (user, 2026-12-15).
  it('says to name the rider it used when the name asked matched no one', () => {
    expect(POINTS_TOOL.description).toMatch(
      /never answer as if they were the rider asked about/,
    )
  })

  it('names every kind of NAG list, and no skill limit', () => {
    const told = [
      POINTS_TOOL.description,
      POINTS_TOOL.input_schema.properties.list.description,
    ].join(' ')
    expect(told).not.toMatch(/experts? only/i)
    for (const list of [
      '15 Boys',
      '15-16 Girls',
      '15 Cruiser',
      '15-16 Girls Cruiser',
    ])
      expect(POINTS_TOOL.description).toContain(list)
  })
})

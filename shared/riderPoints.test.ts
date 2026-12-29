import { describe, expect, it } from 'vitest'
import {
  PointsKind,
  groupRiders,
  nameMatches,
  ordinal,
  parsePointsPage,
  parsePointsReference,
  pointsLists,
  pointsPageUrl,
  riderClasses,
  riderName,
  searchWords,
  type PointsList,
  type Ranked,
  type Ranking,
} from './riderPoints'

const DISTRICT: PointsList = {
  season: '2026',
  kind: PointsKind.DISTRICT,
  area: 'AL01',
  group: 'Boys',
}
const GOLD_CUP: PointsList = {
  season: '2026',
  kind: PointsKind.GOLD_CUP,
  area: 'South East',
  group: '10 Expert',
}
const NAG: PointsList = {
  season: '2025',
  kind: PointsKind.NAG,
  area: '',
  group: '10 Boys',
}
const NATIONAL: PointsList = {
  season: '2026',
  kind: PointsKind.NATIONAL,
  area: '',
  group: 'Boys',
}

const row = (
  first: string,
  last: string,
  profile: number | null,
  more: Record<string, unknown> = {},
) => ({
  place: 1,
  rider: { profile_id: profile, first_name: first, last_name: last },
  points: 412,
  status: null,
  ...more,
})

const reference = (column: string, parent: string, value: string) => ({
  filter_column_xref: column,
  parent_xref: parent,
  column_value: value,
})

describe('the lists read each night', () => {
  it("reads a season's districts, regions and age groups, NAG's apart", () => {
    expect(
      parsePointsReference({
        data: [
          reference('District', '100', 'AL01'),
          reference('Region', '200', 'South East'),
          reference('Age_Group', '200', '10 Expert'),
          reference('Age_Group', '400', '10 Boys'),
          reference('District', '100', 'GA01'),
          reference('District', '100', 'AL01'),
          // Canada's districts.
          reference('District', '110', 'BC01'),
        ],
      }),
    ).toEqual({
      districts: ['AL01', 'GA01'],
      regions: ['South East'],
      goldCupAges: ['10 Expert'],
      nagAges: ['10 Boys'],
    })
  })

  it("won't take a reference list that's lost its shape or is missing a part", () => {
    expect(parsePointsReference({ data: [] })).toBeNull()
    expect(parsePointsReference({ error: 'down' })).toBeNull()
    expect(
      parsePointsReference({
        data: [
          reference('District', '100', 'AL01'),
          reference('Region', '200', 'South East'),
          reference('Age_Group', '200', '10 Expert'),
        ],
      }),
    ).toBeNull()
  })

  it('reads national, NAG, every Gold Cup region and age group, then every district, class and cruiser', () => {
    const lists = pointsLists(
      {
        districts: ['AL01'],
        regions: ['South East'],
        goldCupAges: ['10 Expert', '10 Cruiser'],
        nagAges: ['10 Boys'],
      },
      '2026',
    )
    expect(lists.map((l) => [l.kind, l.area, l.group])).toEqual([
      [PointsKind.NATIONAL, '', 'Boys'],
      [PointsKind.NATIONAL, '', 'Girls'],
      [PointsKind.NATIONAL, '', 'Cruiser'],
      [PointsKind.NATIONAL, '', 'Girls Cruiser'],
      [PointsKind.NAG, '', '10 Boys'],
      [PointsKind.GOLD_CUP, 'South East', '10 Expert'],
      [PointsKind.GOLD_CUP, 'South East', '10 Cruiser'],
      [PointsKind.DISTRICT, 'AL01', 'Boys'],
      [PointsKind.DISTRICT, 'AL01', 'Girls'],
      [PointsKind.DISTRICT, 'AL01', 'Cruiser'],
      [PointsKind.DISTRICT, 'AL01', 'Girls Cruiser'],
    ])
    expect(new Set(lists.map((l) => l.season))).toEqual(new Set(['2026']))
  })

  it("asks for each list's page as USA BMX's own points pages do", () => {
    expect(pointsPageUrl(DISTRICT, 2)).toBe(
      'https://www.usabmx.com/api/backend/v2/points/district?year=2026&sanction=USA&district=AL01&points-class=Boys&current-page=2',
    )
    expect(pointsPageUrl(GOLD_CUP, 1)).toBe(
      'https://www.usabmx.com/api/backend/v2/points/gold-cup?year=2026&region=South+East&age-group=10+Expert&current-page=1',
    )
    expect(pointsPageUrl(NAG, 1)).toBe(
      'https://www.usabmx.com/api/backend/v2/points/nag?year=2025&age-group=10+Boys&current-page=1',
    )
    expect(pointsPageUrl({ ...NATIONAL, group: 'Girls Cruiser' }, 1)).toBe(
      'https://www.usabmx.com/api/backend/v2/points/national?year=2026&points-class=Girls+Cruiser&current-page=1',
    )
  })
})

describe('reading a page of standings', () => {
  it("keeps each rider's place, points and own class, and the list's last page", () => {
    expect(
      parsePointsPage(
        {
          data: [
            row('BRADEN', 'BEEBE', 77, { age_group: '10 Expert' }),
            row('ANA', 'RUIZ', null, {
              place: 2,
              points: 300,
              age_group: '12 Intermediate',
            }),
          ],
          meta: { current_page: 1, per_page: 25, last_page: 5 },
        },
        DISTRICT,
      ),
    ).toEqual({
      lastPage: 5,
      ranked: [
        [77, 'BRADEN', 'BEEBE', 1, 412, '10 Expert', null],
        [null, 'ANA', 'RUIZ', 2, 300, '12 Intermediate', null],
      ],
    })
  })

  it('keeps the membership number district lists give, which tells riders apart (user, 2026-12-16)', () => {
    expect(
      parsePointsPage(
        {
          data: [
            row('JOHN', 'MOONEY', null, {
              age_group: '51-55 Novice',
              bmxMemberId: 555,
            }),
            row('ANA', 'RUIZ', 88, { bmxMemberId: 'not a number' }),
          ],
          meta: { last_page: 1 },
        },
        DISTRICT,
      )?.ranked,
    ).toEqual([
      [null, 'JOHN', 'MOONEY', 1, 412, '51-55 Novice', null, 555],
      [88, 'ANA', 'RUIZ', 1, 412, null, null],
    ])
  })

  it("takes a Gold Cup rider's class from the list, which rows don't repeat", () => {
    expect(
      parsePointsPage(
        { data: [row('BRADEN', 'BEEBE', 77)], meta: { last_page: 1 } },
        GOLD_CUP,
      )?.ranked,
    ).toEqual([[77, 'BRADEN', 'BEEBE', 1, 412, '10 Expert', null]])
  })

  it("keeps where a NAG rider's from, and no class: 10 Boys isn't one", () => {
    expect(
      parsePointsPage(
        {
          data: [
            row('BRADEN', 'BEEBE', 77, {
              rider: {
                profile_id: 77,
                first_name: 'BRADEN',
                last_name: 'BEEBE',
                city: 'PELHAM ',
                state: 'AL',
              },
            }),
            row('ANA', 'RUIZ', 88, {
              rider: {
                profile_id: 88,
                first_name: 'ANA',
                last_name: 'RUIZ',
                city: '',
                state: null,
              },
            }),
          ],
          meta: { last_page: 1 },
        },
        NAG,
      )?.ranked,
    ).toEqual([
      [77, 'BRADEN', 'BEEBE', 1, 412, null, 'Pelham, AL'],
      [88, 'ANA', 'RUIZ', 1, 412, null, null],
    ])
  })

  it('leaves out riders shown without points (an expired membership)', () => {
    expect(
      parsePointsPage(
        {
          data: [
            row('BRADEN', 'BEEBE', 77, { points: null, status: 'EXPIRED' }),
          ],
          meta: { last_page: 1 },
        },
        GOLD_CUP,
      )?.ranked,
    ).toEqual([])
  })

  it('reads an empty list as done', () => {
    expect(
      parsePointsPage({ data: [], meta: { last_page: 0 } }, DISTRICT),
    ).toEqual({ lastPage: 0, ranked: [] })
  })

  it("won't take a page that's lost its shape", () => {
    expect(parsePointsPage({ statusCode: 400 }, DISTRICT)).toBeNull()
    expect(parsePointsPage({ data: [], meta: {} }, DISTRICT)).toBeNull()
  })

  it("leaves out a row that isn't a rider, keeping the page's others", () => {
    expect(
      parsePointsPage(
        {
          data: [{ place: 1 }, null, row('BRADEN', 'BEEBE', 77)],
          meta: { last_page: 1 },
        },
        DISTRICT,
      )?.ranked.map((ranked) => ranked[2]),
    ).toEqual(['BEEBE'])
  })
})

describe('finding a rider by name', () => {
  it('takes the words of a name, in capitals, as USA BMX writes them', () => {
    expect(searchWords("  braden  o'neil-Beebe! ")).toEqual([
      'BRADEN',
      "O'NEIL-BEEBE",
    ])
    expect(searchWords('% _ ;')).toEqual([])
    // A phone's curly apostrophe, as USA BMX's straight one.
    expect(searchWords('O’Neil o‘neil')).toEqual(["O'NEIL", "O'NEIL"])
  })

  it('matches each word to the start of a first or last name', () => {
    expect(nameMatches(['BRA', 'BEE'], 'BRADEN', 'BEEBE')).toBe(true)
    expect(nameMatches(['BEEBE'], 'BRADEN', 'BEEBE')).toBe(true)
    expect(nameMatches(['BEEBE', 'BRADEN'], 'BRADEN', 'BEEBE')).toBe(true)
    expect(nameMatches(['RADEN'], 'BRADEN', 'BEEBE')).toBe(false)
    expect(nameMatches(['BRADEN', 'SMITH'], 'BRADEN', 'BEEBE')).toBe(false)
    // Either half of a double-barrelled name.
    expect(nameMatches(['JONES'], 'ANA', 'SMITH-JONES')).toBe(true)
    expect(nameMatches(['MARY'], 'ANNA MARY', 'RUIZ')).toBe(true)
  })

  it('writes a name as people do', () => {
    expect(riderName('BRADEN', "O'NEIL-BEEBE")).toBe("Braden O'Neil-Beebe")
    expect(riderName('ANNA MARY', 'RUIZ')).toBe('Anna Mary Ruiz')
  })
})

describe("putting a rider's rankings together", () => {
  const found = (list: PointsList, ranked: Ranked) => ({ ...list, ranked })

  it('links lists by profile number', () => {
    const riders = groupRiders([
      found(DISTRICT, [77, 'BRADEN', 'BEEBE', 3, 412, '10 Expert', null]),
      found(GOLD_CUP, [77, 'BRADEN', 'BEEBE', 2, 90, '10 Expert', null]),
      found(NAG, [77, 'BRADEN', 'BEEBE', 5, 60, null, 'Pelham, AL']),
      found(NATIONAL, [77, 'BRADEN', 'BEEBE', 40, 120, '10 Expert', null]),
      found(DISTRICT, [88, 'ANA', 'RUIZ', 1, 500, '10 Girls Expert', null]),
    ])
    expect(riders).toEqual([
      {
        name: 'Ana Ruiz',
        profile: 88,
        from: null,
        rankings: [
          {
            kind: PointsKind.DISTRICT,
            area: 'AL01',
            group: 'Boys',
            riderClass: '10 Girls Expert',
            place: 1,
            points: 500,
          },
        ],
      },
      {
        name: 'Braden Beebe',
        profile: 77,
        from: 'Pelham, AL',
        rankings: [
          {
            kind: PointsKind.DISTRICT,
            area: 'AL01',
            group: 'Boys',
            riderClass: '10 Expert',
            place: 3,
            points: 412,
          },
          {
            kind: PointsKind.GOLD_CUP,
            area: 'South East',
            group: '10 Expert',
            riderClass: '10 Expert',
            place: 2,
            points: 90,
          },
          {
            kind: PointsKind.NAG,
            area: '',
            group: '10 Boys',
            riderClass: null,
            place: 5,
            points: 60,
          },
          {
            kind: PointsKind.NATIONAL,
            area: '',
            group: 'Boys',
            riderClass: '10 Expert',
            place: 40,
            points: 120,
          },
        ],
      },
    ])
  })

  it('keeps one place a list, the first found, when a list is kept twice part way through a read', () => {
    const [rider] = groupRiders([
      found(DISTRICT, [77, 'BRADEN', 'BEEBE', 3, 412, '10 Expert', null]),
      found(DISTRICT, [77, 'BRADEN', 'BEEBE', 9, 200, '10 Expert', null]),
      found(DISTRICT, [null, 'BRADEN', 'BEEBE', 8, 210, '10 Expert', null]),
    ])
    expect(rider.rankings.map((r) => r.place)).toEqual([3])
  })

  it('keeps two riders with the same name apart, and a row that could be either on its own', () => {
    const riders = groupRiders([
      found(DISTRICT, [77, 'SAM', 'LEE', 3, 412, '10 Expert', null]),
      found({ ...DISTRICT, area: 'CA03' }, [
        99,
        'SAM',
        'LEE',
        1,
        800,
        '40 Cruiser',
        null,
      ]),
      found(GOLD_CUP, [null, 'SAM', 'LEE', 2, 90, '10 Expert', null]),
    ])
    expect(riders.map((r) => r.rankings.map((x) => x.area))).toEqual([
      ['AL01'],
      ['CA03'],
      ['South East'],
    ])
  })

  it('keeps two riders with one name apart by membership number, though one has no profile number (user, 2026-12-16)', () => {
    const riders = groupRiders([
      found(DISTRICT, [
        49246,
        'JOHN',
        'MOONEY',
        6,
        4245,
        '17-20 Expert',
        null,
        391790,
      ]),
      found({ ...DISTRICT, area: 'CA06' }, [
        null,
        'JOHN',
        'MOONEY',
        98,
        71,
        '51-55 Novice',
        null,
        555,
      ]),
    ])
    expect(riders.map((r) => r.rankings.map((x) => x.area))).toEqual([
      ['AL01'],
      ['CA06'],
    ])
  })

  it("links a rider's lists by membership number, and a row with no numbers by name when their age fits (user, 2026-12-16)", () => {
    const riders = groupRiders([
      found(DISTRICT, [
        null,
        'BRADEN',
        'BEEBE',
        1,
        6277,
        '17-20 Expert',
        null,
        382755,
      ]),
      found({ ...DISTRICT, group: 'Cruiser' }, [
        null,
        'BRADEN',
        'BEEBE',
        9,
        659,
        '17-20 Cruiser',
        null,
        382755,
      ]),
      found({ ...NAG, group: '17-20 Boys' }, [
        null,
        'BRADEN',
        'BEEBE',
        5,
        60,
        null,
        'Pelham, AL',
      ]),
    ])
    expect(riders).toHaveLength(1)
    expect(riders[0].rankings.map((r) => [r.kind, r.group])).toEqual([
      [PointsKind.DISTRICT, 'Boys'],
      [PointsKind.DISTRICT, 'Cruiser'],
      [PointsKind.NAG, '17-20 Boys'],
    ])
  })

  it('never joins a row with no profile number to a rider who has one: they show it on every list (user, 2026-12-16)', () => {
    const riders = groupRiders([
      found(DISTRICT, [49246, 'JOHN', 'MOONEY', 6, 4245, '17-20 Expert', null]),
      found({ ...DISTRICT, area: 'CA06' }, [
        null,
        'JOHN',
        'MOONEY',
        98,
        71,
        '51-55 Novice',
        null,
      ]),
      found(NATIONAL, [null, 'JOHN', 'MOONEY', 300, 20, '51-55 Novice', null]),
    ])
    expect(riders.map((r) => r.rankings.map((x) => x.kind + x.area))).toEqual([
      ['districtAL01'],
      ['districtCA06', 'national'],
    ])
  })

  it('reads ages written "& Under" and "& Over" when joining by name', () => {
    const riders = groupRiders([
      found(DISTRICT, [
        null,
        'ANA',
        'RUIZ',
        1,
        50,
        '5 & Under Novice',
        null,
        3,
      ]),
      found({ ...DISTRICT, area: 'TX01' }, [
        null,
        'ANA',
        'RUIZ',
        2,
        40,
        '56 & Over Cruiser',
        null,
        4,
      ]),
      found(GOLD_CUP, [null, 'ANA', 'RUIZ', 1, 90, '5 & Under Novice', null]),
      found(NATIONAL, [null, 'ANA', 'RUIZ', 9, 30, '56 & Over Expert', null]),
    ])
    expect(riders.map((r) => r.rankings.map((x) => x.kind + x.area))).toEqual([
      ['districtAL01', 'gold-cupSouth East'],
      ['districtTX01', 'national'],
    ])
  })

  it('joins a row with no numbers to the one rider of that name whose age fits', () => {
    const riders = groupRiders([
      found(DISTRICT, [
        null,
        'JOHN',
        'MOONEY',
        6,
        4245,
        '17-20 Expert',
        null,
        1,
      ]),
      found({ ...DISTRICT, area: 'CA06' }, [
        null,
        'JOHN',
        'MOONEY',
        98,
        71,
        '51-55 Novice',
        null,
        2,
      ]),
      found({ ...NAG, group: '17-20 Boys' }, [
        null,
        'JOHN',
        'MOONEY',
        4,
        900,
        null,
        null,
      ]),
      found(GOLD_CUP, [
        null,
        'JOHN',
        'MOONEY',
        1,
        90,
        '5 & Under Novice',
        null,
      ]),
    ])
    expect(riders.map((r) => r.rankings.map((x) => x.kind + x.area))).toEqual([
      ['districtAL01', 'nag'],
      ['districtCA06'],
      ['gold-cupSouth East'],
    ])
  })

  it('leaves a row with no numbers on its own when two riders have the name', () => {
    const riders = groupRiders([
      found(DISTRICT, [null, 'SAM', 'LEE', 3, 412, '10 Expert', null, 1]),
      found({ ...DISTRICT, area: 'CA03' }, [
        null,
        'SAM',
        'LEE',
        1,
        800,
        '10 Cruiser',
        null,
        2,
      ]),
      found(GOLD_CUP, [null, 'SAM', 'LEE', 2, 90, '10 Expert', null]),
    ])
    expect(riders).toHaveLength(3)
  })

  it('puts district first, then Gold Cup, NAG and national, class before cruiser', () => {
    const riders = groupRiders([
      found(NATIONAL, [77, 'SAM', 'LEE', 9, 1, '10 Expert', null]),
      found({ ...DISTRICT, group: 'Cruiser' }, [
        77,
        'SAM',
        'LEE',
        2,
        1,
        '10 Cruiser',
        null,
      ]),
      found(NAG, [77, 'SAM', 'LEE', 4, 1, null, null]),
      found(GOLD_CUP, [77, 'SAM', 'LEE', 3, 1, '10 Expert', null]),
      found(DISTRICT, [77, 'SAM', 'LEE', 1, 1, '10 Expert', null]),
    ])
    expect(riders[0].rankings.map((r) => [r.kind, r.group])).toEqual([
      [PointsKind.DISTRICT, 'Boys'],
      [PointsKind.DISTRICT, 'Cruiser'],
      [PointsKind.GOLD_CUP, '10 Expert'],
      [PointsKind.NAG, '10 Boys'],
      [PointsKind.NATIONAL, 'Boys'],
    ])
  })
})

describe("a rider's age, class and cruiser", () => {
  const ranking = (
    kind: PointsKind,
    group: string,
    riderClass: string | null,
  ): Ranking => ({ kind, area: 'AL01', group, riderClass, place: 1, points: 1 })

  it('reads class and cruiser apart; their age bands needn’t match', () => {
    expect(
      riderClasses([
        ranking(PointsKind.DISTRICT, 'Boys', '21-25 Expert'),
        ranking(PointsKind.DISTRICT, 'Cruiser', '21-30 Cruiser'),
      ]),
    ).toEqual({ age: '21-25', race: '21-25 Expert', cruiser: '21-30 Cruiser' })
  })

  it('takes the district class first, as the one the rider races now', () => {
    expect(
      riderClasses([
        ranking(PointsKind.NATIONAL, 'Boys', '9 Expert'),
        ranking(PointsKind.DISTRICT, 'Boys', '10 Expert'),
      ]),
    ).toEqual({ age: '10', race: '10 Expert', cruiser: null })
  })

  it("takes the age from a girls' or open-ended class too", () => {
    expect(
      riderClasses([
        ranking(
          PointsKind.GOLD_CUP,
          '5 & Under Girls Expert',
          '5 & Under Girls Expert',
        ),
      ]).age,
    ).toBe('5 & Under')
    expect(
      riderClasses([
        ranking(PointsKind.DISTRICT, 'Girls Cruiser', '9-10 Girls Cruiser'),
      ]),
    ).toEqual({ age: '9-10', race: null, cruiser: '9-10 Girls Cruiser' })
  })

  it('takes the age from NAG when nothing else says', () => {
    expect(riderClasses([ranking(PointsKind.NAG, '10 Boys', null)])).toEqual({
      age: '10',
      race: null,
      cruiser: null,
    })
  })
})

describe('places', () => {
  it('says them as riders do', () => {
    expect(
      [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112].map(ordinal),
    ).toEqual([
      '1st',
      '2nd',
      '3rd',
      '4th',
      '11th',
      '12th',
      '13th',
      '21st',
      '22nd',
      '23rd',
      '101st',
      '111th',
      '112th',
    ])
  })
})

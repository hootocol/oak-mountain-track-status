import { describe, expect, it } from 'vitest'
import {
  MAX_SHEETS,
  describeSheet,
  MoveUp,
  moveUpWins,
  ownGroup,
  parseSheetReading,
  PointsColumn,
  placePoints,
  SHEET_RACE_POINTS,
  raceOfSheet,
  sheetDoubts,
  sentSheet,
  sheetMotos,
  sheetOutlines,
  motoOutlinesOf,
  shortMotoLabel,
  MAX_MOTO_CHOICES,
  MAX_MOTO_WORDS,
  type SheetClass,
} from './motoSheets'

const NEWLINE = String.fromCharCode(10)

// Read from a photo of a real sheet (user, 2026-12-16).
const RIDERS = [
  {
    plate: '308',
    type: 'FL03',
    name: 'HOLDEN MURPHY',
    age_prof: '14E',
    hometown: 'PARRISH, FL',
    lane_1st: '1',
    lane_2nd: '5',
  },
  {
    plate: '39',
    type: 'AL01',
    name: 'NOAH MARKS',
    age_prof: '13I',
    hometown: 'MOODY, AL',
    lane_1st: '8',
    lane_2nd: '4',
  },
  {
    plate: '1',
    type: 'GC',
    name: 'HARLAN DIXON',
    age_prof: '13E',
    hometown: 'EADS, TN',
    lane_1st: '4',
    lane_2nd: '8',
  },
]
const FOURTEEN_EXPERT: SheetClass = {
  track: '1830',
  class: '14 Expert',
  date: '07/14/2024',
  groups: '1',
  qualifiers: '1 - 2 To Main',
  riders_count: '4',
  moto: '23',
  main_gates: '7, 6, 4',
  riders: RIDERS,
}

describe("a rider's own age group, from the age on the sheet (user, 2026-12-16)", () => {
  it('reads the age and skill letter the sheet prints after the serial number', () => {
    expect(ownGroup('13I')).toBe('13 Intermediate')
    expect(ownGroup('8N')).toBe('8 Novice')
    expect(ownGroup('15E')).toBe('15 Expert')
  })

  it('puts riders 17 and up in their age range: 47 Expert is 46-50 Expert', () => {
    expect(ownGroup('47E')).toBe('46-50 Expert')
    expect(ownGroup('30E')).toBe('26-35 Expert')
    expect(ownGroup('17N')).toBe('17-20 Novice')
    expect(ownGroup('56I')).toBe('56 & Over Intermediate')
    expect(ownGroup('71E')).toBe('56 & Over Expert')
  })

  it('puts the youngest in their own group', () => {
    expect(ownGroup('4N')).toBe('5 & Under Novice')
    expect(ownGroup('5N')).toBe('5 & Under Novice')
    expect(ownGroup('6N')).toBe('6 Novice')
  })

  it('uses the cruiser age groups for cruiser riders', () => {
    expect(ownGroup('60C')).toBe('56-60 Cruiser')
    expect(ownGroup('25C')).toBe('21-30 Cruiser')
    expect(ownGroup('7C')).toBe('7 & Under Cruiser')
    expect(ownGroup('66C')).toBe('66 & Over Cruiser')
  })

  it("leaves a letter it doesn't know, or an age it can't read, to Moto", () => {
    expect(ownGroup('15X')).toBeNull()
    expect(ownGroup(null)).toBeNull()
    expect(ownGroup('E')).toBeNull()
  })
})

describe("doubts about a sheet's reading (user, 2026-12-16)", () => {
  it('has none when every district matches its hometown', () => {
    expect(sheetDoubts(FOURTEEN_EXPERT)).toEqual([])
  })

  it("names a row whose district isn't in its hometown's state: a sign of a misread", () => {
    const shifted = {
      ...FOURTEEN_EXPERT,
      riders: [{ ...RIDERS[0], hometown: 'MOODY, AL' }, ...RIDERS.slice(1)],
    }
    expect(sheetDoubts(shifted)).toEqual([
      "Holden Murphy's district, FL03, isn't in Moody, AL.",
    ])
  })

  it('reads the hometown with the country in front, and skips Gold Cup and other plates', () => {
    const sheet = {
      ...FOURTEEN_EXPERT,
      riders: [
        { ...RIDERS[1], hometown: 'USA - MOODY, AL' },
        { ...RIDERS[2], hometown: 'USA - ALABASTER, AL' },
      ],
    }
    expect(sheetDoubts(sheet)).toEqual([])
  })
})

describe('the parsed reading', () => {
  it('takes the array out of whatever is around it', () => {
    expect(
      parseSheetReading(`Here it is:\n[${JSON.stringify(FOURTEEN_EXPERT)}]`),
    ).toEqual({ turn: 0, classes: [FOURTEEN_EXPERT] })
  })

  it("takes numbers as text and drops whatever else isn't text, so nothing after trips on it (review, 2026-12-16)", () => {
    const [read] = parseSheetReading(
      JSON.stringify([
        {
          class: '14 Expert',
          track: 1830,
          riders_count: 4,
          groups: { one: 1 },
          riders: [
            { plate: 39, name: 'NOAH MARKS', lane_1st: 8, age_prof: true },
            null,
            'a rider',
          ],
        },
        { class: '9 Novice', riders: {} },
        42,
      ]),
    ).classes
    expect(read).toEqual({
      class: '14 Expert',
      track: '1830',
      riders_count: '4',
      groups: null,
      riders: [
        { plate: '39', name: 'NOAH MARKS', lane_1st: '8', age_prof: null },
      ],
    })
    const all = parseSheetReading(
      JSON.stringify([{ class: '9 Novice', riders: {} }]),
    ).classes
    expect(all).toEqual([{ class: '9 Novice', riders: null }])
    // And it can be described and checked without throwing.
    expect(() => describeSheet([read, ...all])).not.toThrow()
    expect(() => [read, ...all].map(sheetDoubts)).not.toThrow()
  })

  it('is empty when nothing could be read', () => {
    const none = { turn: 0, classes: [] }
    expect(parseSheetReading('Sorry, I cannot read this.')).toEqual(none)
    expect(parseSheetReading('[{"broken"')).toEqual(none)
    expect(parseSheetReading('{"turn": 90, "classes": [')).toEqual(none)
  })

  // A sideways photo read badly; turned upright it read right (2026-12-20).
  it("takes which way the photo must turn, and each block's corners", () => {
    const reading = parseSheetReading(
      JSON.stringify({
        turn: 270,
        classes: [
          {
            class: '8 Novice',
            corners: [
              [10, 20],
              [300, 22],
              [298, 400],
              [12, 398],
            ],
          },
        ],
      }),
    )
    expect(reading).toEqual({
      turn: 270,
      classes: [
        {
          class: '8 Novice',
          corners: [
            [10, 20],
            [300, 22],
            [298, 400],
            [12, 398],
          ],
        },
      ],
    })
  })

  it('takes only a quarter turn, and only four corners of two numbers', () => {
    const read = (turn: unknown, corners: unknown) =>
      parseSheetReading(
        JSON.stringify({ turn, classes: [{ class: '9 Novice', corners }] }),
      )
    expect(read(45, null).turn).toBe(0)
    expect(read('90', null).turn).toBe(0)
    expect(read(180, null).turn).toBe(180)
    for (const corners of [
      [
        [1, 2],
        [3, 4],
        [5, 6],
      ],
      [
        [1, 2],
        [3, 4],
        [5, 6],
        [7, '8'],
      ],
      [
        [1, 2],
        [3, 4],
        [5, 6],
        [7, 8, 9],
      ],
      'a box',
    ])
      expect(read(0, corners).classes[0]).toEqual({ class: '9 Novice' })
  })
})

// "A four-sided polygon around the motos on the sheet, and you would tap
// one" (user, 2026-12-20), drawn only when it looks right.
describe('the outlines of the motos on a photo', () => {
  const SIZE = { width: 2000, height: 1500 }
  // Read from the Mag Ridge photo, at an angle (2026-12-20).
  const MAG_RIDGE: SheetClass[] = [
    {
      class: '15 Expert',
      moto: '19',
      corners: [
        [692, 326],
        [1738, 340],
        [1695, 770],
        [697, 718],
      ],
    },
    {
      class: '17-20 Expert',
      moto: '20',
      corners: [
        [708, 752],
        [1686, 800],
        [1645, 1180],
        [706, 1120],
      ],
    },
    {
      class: '51-55 Expert',
      moto: '21',
      corners: [
        [710, 1128],
        [1630, 1185],
        [1622, 1500],
        [706, 1500],
      ],
    },
  ]

  it('gives each moto its corners, as parts of the photo, named as its button', () => {
    const outlines = sheetOutlines(MAG_RIDGE, SIZE)
    expect(outlines.map((outline) => outline.moto)).toEqual([
      'Moto 19, 15 Expert',
      'Moto 20, 17-20 Expert',
      'Moto 21, 51-55 Expert',
    ])
    expect(outlines[0].corners).toEqual([
      [0.346, 0.217],
      [0.869, 0.227],
      [0.848, 0.513],
      [0.349, 0.479],
    ])
  })

  // Review, 2026-12-20: named as the buttons are, or its outline isn't drawn.
  it('names a moto whose number was unread by its class alone, as its button', () => {
    const [first, ...rest] = MAG_RIDGE
    const outlines = sheetOutlines([{ ...first, moto: ' ? ' }, ...rest], SIZE)
    expect(outlines[0].moto).toBe('15 Expert')
    expect(sheetMotos(describeSheet([{ ...first, moto: ' ? ' }]))).toEqual([
      '15 Expert',
    ])
    expect(sheetOutlines([{ ...first, moto: '' }, ...rest], SIZE)[0].moto).toBe(
      '15 Expert',
    )
  })

  it('gives none for one moto: there is nothing to pick', () => {
    expect(sheetOutlines(MAG_RIDGE.slice(0, 1), SIZE)).toEqual([])
  })

  it('gives none when any moto has no corners, or no class read', () => {
    const [first, ...rest] = MAG_RIDGE
    expect(sheetOutlines([{ ...first, corners: null }, ...rest], SIZE)).toEqual(
      [],
    )
    expect(sheetOutlines([{ ...first, class: null }, ...rest], SIZE)).toEqual(
      [],
    )
  })

  // Sonnet's outline of a sideways photo cut across two motos (2026-12-20).
  it('gives none when a shape is skewed, not a block seen at an angle', () => {
    const skewed = {
      ...MAG_RIDGE[0],
      corners: [
        [315, 85],
        [880, 105],
        [750, 1290],
        [320, 1290],
      ] as [number, number][],
    }
    expect(sheetOutlines([skewed, MAG_RIDGE[2]], SIZE)).toEqual([])
  })

  it('gives none when a shape crosses itself', () => {
    const crossed = {
      ...MAG_RIDGE[0],
      corners: [
        [692, 326],
        [1695, 770],
        [1738, 340],
        [697, 718],
      ] as [number, number][],
    }
    expect(sheetOutlines([crossed, ...MAG_RIDGE.slice(1)], SIZE)).toEqual([])
  })

  // Corners near square and sides alike can still cross over each other.
  it('gives none for a crossed shape whose corners and sides pass', () => {
    const top = {
      ...MAG_RIDGE[0],
      corners: [
        [100, 50],
        [1900, 50],
        [1900, 500],
        [100, 500],
      ] as [number, number][],
    }
    const crossed = {
      ...MAG_RIDGE[1],
      corners: [
        [1370, 766],
        [1333, 1417],
        [14, 660],
        [14, 1205],
      ] as [number, number][],
    }
    expect(sheetOutlines([top, crossed], SIZE)).toEqual([])
  })

  it('gives none when its left and right sides differ much', () => {
    const top = {
      ...MAG_RIDGE[0],
      corners: [
        [100, 50],
        [1900, 50],
        [1900, 500],
        [100, 500],
      ] as [number, number][],
    }
    const uneven = {
      ...MAG_RIDGE[1],
      corners: [
        [100, 600],
        [1000, 600],
        [1000, 1200],
        [100, 900],
      ] as [number, number][],
    }
    expect(sheetOutlines([top, uneven], SIZE)).toEqual([])
    // Its sides evened up, it's drawn: the sides are what's wrong.
    const even = {
      ...uneven,
      corners: [
        [100, 600],
        [1000, 600],
        [1000, 1150],
        [100, 1050],
      ] as [number, number][],
    }
    expect(sheetOutlines([top, even], SIZE)).toHaveLength(2)
  })

  it('gives none for a shape leaning too far to be a block', () => {
    const leaning = {
      ...MAG_RIDGE[0],
      corners: [
        [100, 100],
        [1000, 100],
        [1600, 500],
        [700, 500],
      ] as [number, number][],
    }
    expect(sheetOutlines([leaning, MAG_RIDGE[2]], SIZE)).toEqual([])
  })

  it('gives none when two motos overlap much', () => {
    const over = {
      ...MAG_RIDGE[1],
      corners: [
        [692, 500],
        [1738, 520],
        [1695, 900],
        [697, 880],
      ] as [number, number][],
    }
    expect(sheetOutlines([MAG_RIDGE[0], over], SIZE)).toEqual([])
    // Touching along an edge, as the Mag Ridge motos do, is fine.
    expect(sheetOutlines(MAG_RIDGE, SIZE)).toHaveLength(3)
  })

  it('gives none for a shape off the photo or too small to tap', () => {
    const off = {
      ...MAG_RIDGE[2],
      corners: [
        [710, 1128],
        [1630, 1185],
        [1622, 1700],
        [706, 1700],
      ] as [number, number][],
    }
    expect(sheetOutlines([MAG_RIDGE[0], off], SIZE)).toEqual([])
    const tiny = {
      ...MAG_RIDGE[2],
      corners: [
        [710, 1128],
        [760, 1128],
        [760, 1160],
        [710, 1160],
      ] as [number, number][],
    }
    expect(sheetOutlines([MAG_RIDGE[0], tiny], SIZE)).toEqual([])
  })

  it('takes a corner just past the edge as on it', () => {
    const edge = {
      ...MAG_RIDGE[2],
      corners: [
        [710, 1128],
        [1630, 1185],
        [1622, 1510],
        [706, 1510],
      ] as [number, number][],
    }
    const [, , last] = sheetOutlines([...MAG_RIDGE.slice(0, 2), edge], SIZE)
    expect(last.corners[2]).toEqual([0.811, 1])
  })

  it("gives none without the photo's size", () => {
    expect(sheetOutlines(MAG_RIDGE, null)).toEqual([])
  })
})

// Counted on 2026-12-21: Moto's question is about 73,000 tokens without
// sheets, and each whole-page sheet adds about 6,000. Four keep it under
// the 100,000 past which Haiku's price rises fivefold; five went past it
// (user, 2026-12-21: "4 sheets").
describe('the sheets a conversation may carry', () => {
  it('is four', () => {
    expect(MAX_SHEETS).toBe(4)
  })
})

describe('a sheet as Moto is given it', () => {
  it('gives the race, the class and each rider with their own age group', () => {
    const text = describeSheet([FOURTEEN_EXPERT])
    expect(text).toContain(
      'Race at track 1830 on 07/14/2024: class 14 Expert, moto 23, 1 group, 4 riders, main gates 7, 6, 4',
    )
    expect(text).toContain(
      '- Noah Marks, bike 39 (AL01, Moody, AL): 13I, own group 13 Intermediate; lanes 8, 4',
    )
    expect(text).toContain(
      '- Harlan Dixon, bike 1 (GC, Eads, TN): 13E, own group 13 Expert; lanes 4, 8',
    )
  })

  // Moto said all four in a 15 Expert moto were in their own group when one
  // was a 13 Expert, and only saw it a turn later (user, 2026-12-16): who
  // was moved is worked out here, not left to Moto to spot.
  it('names each rider not in their own group, worked out from the rows', () => {
    expect(describeSheet([FOURTEEN_EXPERT])).toContain(
      'Not in their own group: Noah Marks (own group 13 Intermediate), Harlan Dixon (own group 13 Expert).',
    )
  })

  it('says when every rider is in their own group, and who could not be read', () => {
    const [holden, noah] = RIDERS
    expect(describeSheet([{ ...FOURTEEN_EXPERT, riders: [holden] }])).toContain(
      'Every rider read is in their own group, 14 Expert.',
    )
    expect(
      describeSheet([
        { ...FOURTEEN_EXPERT, riders: [holden, { ...noah, age_prof: null }] },
      ]),
    ).toContain(
      'Every rider read is in their own group, 14 Expert. Not read: Noah Marks.',
    )
  })

  it('says nothing of own groups when no rider could be read', () => {
    const text = describeSheet([
      {
        ...FOURTEEN_EXPERT,
        riders: RIDERS.map((rider) => ({ ...rider, age_prof: null })),
      },
    ])
    expect(text).not.toMatch(/own group:|in their own group,|Not read:/)
  })

  it("says nothing of own groups when the class's name isn't an age group, rather than call everyone moved", () => {
    const text = describeSheet([{ ...FOURTEEN_EXPERT, class: '14 Exp' }])
    expect(text).not.toMatch(/own group:|in their own group,/)
  })

  it('says what it could not read, rather than guess', () => {
    const text = describeSheet([
      {
        ...FOURTEEN_EXPERT,
        riders: [{ ...RIDERS[0], age_prof: null }],
      },
    ])
    expect(text).toContain(
      '- Holden Murphy, bike 308 (FL03, Parrish, FL): age and skill not read',
    )
  })

  // Moto said a rider's 8-digit membership number must match their bike
  // number (user, 2026-12-21): a sheet's number is the bike number, and the
  // serial never reaches Moto.
  it('gives the bike number, and never the serial', () => {
    const text = describeSheet([
      {
        ...FOURTEEN_EXPERT,
        riders: [{ ...RIDERS[1], serial: '18304586' }],
      },
    ])
    expect(text).toContain('Noah Marks, bike 39')
    expect(text).not.toContain('18304586')
    expect(text).not.toContain('#39')
  })

  it("names a rider by bike number when their name couldn't be read", () => {
    const text = describeSheet([
      { ...FOURTEEN_EXPERT, riders: [{ ...RIDERS[1], name: null }] },
    ])
    expect(text).toContain('- name not read, bike 39 (AL01')
    expect(text).toContain('Not in their own group: bike 39')
  })

  it("gives the lanes in moto order, marking one it couldn't read, and the main's", () => {
    const text = describeSheet([
      {
        ...FOURTEEN_EXPERT,
        riders: [{ ...RIDERS[0], lane_1st: null, lane_3rd: '2', main: '7' }],
      },
    ])
    expect(text).toContain('; lanes ?, 5, 2; main 7')
  })

  // What a rider has to do in the race (user, 2026-12-21): how the class
  // moves on, worked out from the sheet's qualifiers by rulebook XIII.
  describe("how it's raced", () => {
    const raced = (sheet: Partial<SheetClass>) =>
      describeSheet([{ ...FOURTEEN_EXPERT, ...sheet }])
        .split(NEWLINE)
        .find((line) => line.startsWith("How it's raced:"))

    it('explains total points: three motos, lowest total wins, no main', () => {
      expect(raced({ qualifiers: 'Total Points', riders_count: '3' })).toBe(
        "How it's raced: total points (rulebook XIII): every rider races three motos, 1 point for 1st, 2 for 2nd and so on; lowest total wins, no main. On this sheet, the third moto's lane is the 3rd lane; with no 3rd lane, it's the main lane, as the third moto runs with the mains.",
      )
    })

    it('explains a transfer where one rider misses the main', () => {
      // A class of 4: 1st place in the 1st moto, then 1st and 2nd in the
      // 2nd; a three-rider main.
      expect(raced({})).toBe(
        "How it's raced: transfer (rulebook XIII): the winner of the 1st moto goes to the main, then the top 2 of the rest in the 2nd; a rider who transfers sits out until the main. One rider doesn't transfer, and gets last place main points.",
      )
    })

    it('explains a lane selection transfer, where every rider transfers', () => {
      // A class of 5: 1st and 2nd, then 1st, 2nd and 3rd: all five.
      expect(raced({ qualifiers: '2 - 3 To Main', riders_count: '5' })).toBe(
        "How it's raced: transfer (rulebook XIII): the top 2 of the 1st moto go to the main, then the top 3 of the rest in the 2nd; a rider who transfers sits out until the main. Every rider transfers (Lane Selection Transfer): main gate picks go in transfer order.",
      )
    })

    it('says neither when the counts are for more than one group, or unread', () => {
      for (const sheet of [
        // Counts that would say Lane Selection Transfer in one group of 5.
        { groups: '2', riders_count: '5', qualifiers: '2 - 3 To Main' },
        { groups: '1', riders_count: '9', qualifiers: '4 - 5 To Main' },
        // Or Transfer, one short.
        { groups: '2', riders_count: '5', qualifiers: '2 - 2 To Main' },
        { groups: '1', riders_count: '10', qualifiers: '4 - 5 To Main' },
        { riders_count: null },
      ])
        expect(raced(sheet)).not.toMatch(/One rider|Every rider/)
    })

    it("says nothing when the qualifiers line can't be understood, and gives it as read", () => {
      expect(raced({ qualifiers: null })).toBeUndefined()
      expect(raced({ qualifiers: 'Mains only' })).toBeUndefined()
      expect(
        describeSheet([{ ...FOURTEEN_EXPERT, qualifiers: 'Mains only' }]),
      ).toContain('4 riders, qualifiers Mains only, main gates')
    })

    it('comes just after the race line', () => {
      const lines = describeSheet([FOURTEEN_EXPERT]).split(NEWLINE)
      expect(lines[1]).toMatch(/^How it's raced:/)
    })
  })

  it('knows which race a sheet is from, to keep sheets to one race', () => {
    expect(raceOfSheet(describeSheet([FOURTEEN_EXPERT]))).toBe(
      'track 1830 on 7/14/2024',
    )
    expect(raceOfSheet('nothing here')).toBeNull()
  })

  it("names no race when the track or date wasn't read, so it's never called another race (review, 2026-12-16)", () => {
    expect(
      raceOfSheet(describeSheet([{ ...FOURTEEN_EXPERT, date: null }])),
    ).toBeNull()
    expect(
      raceOfSheet(describeSheet([{ ...FOURTEEN_EXPERT, track: null }])),
    ).toBeNull()
  })

  it('names the same race however the date was written', () => {
    const race = (date: string) =>
      raceOfSheet(describeSheet([{ ...FOURTEEN_EXPERT, date }]))
    expect(race('7/14/2024')).toBe(race('07/14/2024'))
    expect(race('Jul 14, 2024')).toBe('track 1830 on Jul 14, 2024')
    expect(race('Jul 14, 2024')).not.toBe(race('Jul 15, 2024'))
  })
})

describe('what the rider is shown sending', () => {
  it('names the sheet Moto asked for', () => {
    expect(sentSheet('14 Intermediate')).toBe(
      "Here's the 14 Intermediate sheet.",
    )
    expect(sentSheet(null)).toBe("Here's the moto sheet.")
  })
})

// Whether a win would count toward moving up, by the 2026 rulebook's
// Proficiency Advancement (page 5), worked out from the roster alone: the
// winner beats everyone else in the class (user, 2026-12-20).
describe('whether a win in a class would count toward moving up', () => {
  const rider = (name: string, ageProf: string | null) => ({
    name,
    age_prof: ageProf,
  })
  const novices: SheetClass = {
    class: '13 Novice',
    riders_count: '5',
    riders: [
      rider('ADA AYERS', '13N'),
      rider('BEN BOND', '14N'),
      rider('CAL COX', '12N'),
      rider('DEV DUNN', '12N'),
      rider('ELI ROSS', '13I'),
    ],
  }
  const verdict = (sheet: SheetClass, name: string) =>
    moveUpWins(sheet).find((win) => win.who === name)

  it('counts a win that beats at least two riders their age or older, at their skill or higher', () => {
    // Ada (13N) would beat Ben (14N, older) and Eli (13I, same age, higher).
    expect(verdict(novices, 'Ada Ayers')).toMatchObject({
      counts: MoveUp.COUNTS,
      beats: 2,
    })
  })

  it("doesn't count a win over younger riders moved up into the class", () => {
    // Ben (14N) is the oldest: no one 14 or older to beat.
    expect(verdict(novices, 'Ben Bond')).toMatchObject({
      counts: MoveUp.DOES_NOT,
      beats: 0,
    })
  })

  it("doesn't count riders below the winner's skill", () => {
    // Eli (13I) beats only Novices.
    expect(verdict(novices, 'Eli Ross')).toMatchObject({
      counts: MoveUp.DOES_NOT,
      beats: 0,
    })
  })

  it('counts riders in the same age group as the winner, the youngest group included', () => {
    const youngest: SheetClass = {
      class: '5 & Under Novice',
      riders: [rider('AMY', '4N'), rider('BO', '5N'), rider('CY', '3N')],
    }
    expect(verdict(youngest, 'Amy')).toMatchObject({
      counts: MoveUp.COUNTS,
      beats: 2,
    })
  })

  it('from 17 up, counts riders their age group or younger instead', () => {
    const adults: SheetClass = {
      class: '21-25 Intermediate',
      riders: [
        rider('ADAM', '23I'),
        rider('BART', '19I'),
        rider('CARL', '25I'),
        rider('DALE', '30I'),
        rider('EARL', '40E'),
      ],
    }
    // Adam (21-25) beats Bart (17-20) and Carl (21-25), not the older two.
    expect(verdict(adults, 'Adam')).toMatchObject({
      counts: MoveUp.COUNTS,
      beats: 2,
    })
    // Dale (26-35) beats all three younger ones; Earl, older, doesn't count.
    expect(verdict(adults, 'Dale')).toMatchObject({
      counts: MoveUp.COUNTS,
      beats: 3,
    })
  })

  // 17-20 is the fastest group: a 17-20 win counts only over 17-20 riders
  // (user, 2026-12-20). Older riders are outside "or younger"; riders 16 and
  // under are the track's reading, as the rulebook doesn't say.
  it('counts a 17-20 win only over other 17-20 riders, not 16 and under or older', () => {
    const fastest = (others: string[]) => ({
      class: '17-20 Novice',
      riders: [
        rider('AL', '17N'),
        ...others.map((ageProf, index) => rider(`R${index}`, ageProf)),
      ],
    })
    expect(verdict(fastest(['19N', '20N']), 'Al')?.counts).toBe(MoveUp.COUNTS)
    expect(verdict(fastest(['16N', '16N']), 'Al')?.counts).toBe(MoveUp.DOES_NOT)
    expect(verdict(fastest(['22N', '24N']), 'Al')?.counts).toBe(MoveUp.DOES_NOT)
  })

  it('counts an older adult win over younger adults, down to 17-20 and no further', () => {
    const forties: SheetClass = {
      class: '41-45 Novice',
      riders: [
        rider('AL', '41N'),
        rider('BO', '19N'),
        rider('CY', '16N'),
        rider('DI', '15N'),
      ],
    }
    // Al beats one 17-20 rider; the two pulled-up kids don't count.
    expect(verdict(forties, 'Al')).toMatchObject({
      counts: MoveUp.DOES_NOT,
      beats: 1,
    })
  })

  it('gives no verdict for Experts or cruiser riders: they have no move-up wins', () => {
    const mixed: SheetClass = {
      class: '13 Expert',
      riders: [rider('ABE', '13E'), rider('BEA', '13I'), rider('CAT', '14C')],
    }
    expect(moveUpWins(mixed).map((win) => win.who)).toEqual(['Bea'])
  })

  it('never counts a win in an open or cruiser class', () => {
    for (const name of ['13-14 Open', '13-14 Cruiser'])
      expect(
        moveUpWins({ ...novices, class: name }).every(
          (win) => win.counts === MoveUp.DOES_NOT,
        ),
      ).toBe(true)
  })

  it("can't tell when an unread rider could make the difference, but counts when it can't", () => {
    const unread: SheetClass = {
      ...novices,
      riders: [...novices.riders!.slice(0, 4), rider('ELI ROSS', null)],
    }
    // Ada beats Ben; Eli unread could be the second.
    expect(verdict(unread, 'Ada Ayers')?.counts).toBe(MoveUp.CANT_TELL)
    // Cal (12N) beats Ada, Ben and Dev already: Eli doesn't matter.
    expect(verdict(unread, 'Cal Cox')).toMatchObject({
      counts: MoveUp.COUNTS,
      beats: 3,
    })
  })

  it("can't tell from a sheet showing only part of a class", () => {
    const part: SheetClass = { ...novices, groups: '2', riders_count: '9' }
    expect(
      moveUpWins(part).every((win) => win.counts === MoveUp.CANT_TELL),
    ).toBe(true)
  })

  it('gives Moto a line for the class saying, for each rider, whether a win would count and why', () => {
    const text = describeSheet([novices])
    expect(text).toContain(
      'If they won this class (Proficiency Advancement): Ada Ayers (13N) would count toward moving up, beating 2 riders 13 or older at Novice or higher; Ben Bond (14N) would not, beating 0 riders 14 or older at Novice or higher;',
    )
    expect(text).toContain(
      'Eli Ross (13I) would not, beating 0 riders 13 or older at Intermediate or higher.',
    )
  })
})

describe('a Girls Expert on a sheet (G, as "12G": user, 2026-12-20)', () => {
  const rider = (name: string, ageProf: string | null) => ({
    name,
    age_prof: ageProf,
  })

  it('counts her as an Intermediate a Novice or Intermediate win can beat', () => {
    const sheet: SheetClass = {
      class: '12 Intermediate',
      riders: [rider('ADA', '12I'), rider('BEA', '12G'), rider('CY', '13I')],
    }
    expect(moveUpWins(sheet).find((win) => win.who === 'Ada')).toMatchObject({
      counts: MoveUp.COUNTS,
      beats: 2,
    })
  })

  it("gives her own group from the rulebook's Girls Expert classes", () => {
    expect(ownGroup('4G')).toBe('5 & Under Girls Expert')
    expect(ownGroup('12G')).toBe('12 Girls Expert')
    expect(ownGroup('14G')).toBe('14 Girls Expert')
    expect(ownGroup('15G')).toBe('15-16 Girls Expert')
    expect(ownGroup('17G')).toBe('17-20 Women Expert')
    expect(ownGroup('33G')).toBe('31-40 Women Expert')
    expect(ownGroup('50G')).toBe('41-50 Women Expert')
    expect(ownGroup('55G')).toBe('51 & Over Women Expert')
  })

  it('tells Moto she is out of her own group, not that she was not read', () => {
    const text = describeSheet([
      {
        class: '12 Intermediate',
        riders: [rider('AL ADAMS', '12I'), rider('BEA BELL', '12G')],
      },
    ])
    expect(text).toContain(
      'Not in their own group: Bea Bell (own group 12 Girls Expert).',
    )
    expect(text).not.toContain('Not read')
  })

  it('gives her no move-up verdict: Girls Experts have no move-up wins', () => {
    const sheet: SheetClass = {
      class: '12 Intermediate',
      riders: [rider('ADA', '12I'), rider('BEA', '12G'), rider('CY', '13I')],
    }
    expect(moveUpWins(sheet).map((win) => win.who)).toEqual(['Ada', 'Cy'])
  })
})

describe('what each place is worth, for each rider (district points, VII)', () => {
  const rider = (name: string, ageProf: string | null) => ({
    name,
    age_prof: ageProf,
  })
  const NOVICE = [25, 20, 15, 12, 10, 7, 5, 3]
  const INTERMEDIATE = [50, 40, 30, 25, 20, 15, 10, 5]
  const EXPERT = [100, 80, 60, 50, 40, 30, 20, 10]
  const of = (sheet: SheetClass, name: string) =>
    placePoints(sheet).find((points) => points.who === name)

  it('gives Novices in a Novice class Novice points, plus a point for each rider', () => {
    const sheet: SheetClass = {
      class: '8 Novice',
      riders_count: '3',
      riders: [rider('AL', '8N'), rider('BO', '8N'), rider('CY', '7N')],
    }
    expect(of(sheet, 'Al')).toMatchObject({
      column: PointsColumn.NOVICE,
      places: NOVICE,
      riderPoints: 3,
    })
  })

  it('gives everyone the highest skill on the gate: a Novice with Intermediates gets Intermediate points', () => {
    const sheet: SheetClass = {
      class: '12 Intermediate',
      riders_count: '3',
      riders: [rider('AL', '12N'), rider('BO', '12I'), rider('CY', '13I')],
    }
    expect(of(sheet, 'Al')).toMatchObject({
      column: PointsColumn.INTERMEDIATE,
      places: INTERMEDIATE,
    })
  })

  it('gives everyone Expert points when an Expert is on the gate', () => {
    const sheet: SheetClass = {
      class: '13 Intermediate',
      riders: [rider('AL', '13N'), rider('BO', '13I'), rider('CY', '12E')],
    }
    expect(of(sheet, 'Al')).toMatchObject({
      column: PointsColumn.EXPERT,
      places: EXPERT,
    })
  })

  it("gives a Girls Expert her own points, without raising the boys' (rule 9)", () => {
    const sheet: SheetClass = {
      class: '12 Intermediate',
      riders_count: '4',
      riders: [
        rider('AL', '12N'),
        rider('BO', '12I'),
        rider('BEA', '12G'),
        rider('CY', '13I'),
      ],
    }
    expect(of(sheet, 'Al')).toMatchObject({
      column: PointsColumn.INTERMEDIATE,
      places: INTERMEDIATE,
      riderPoints: 4,
    })
    expect(of(sheet, 'Bea')).toMatchObject({
      column: PointsColumn.GIRLS_EXPERT,
      places: EXPERT,
      riderPoints: 4,
    })
  })

  it('gives a Novice boy racing only a Girls Expert Intermediate points (user, 2026-12-20)', () => {
    const sheet: SheetClass = {
      class: '9 Intermediate',
      riders: [rider('AL', '9N'), rider('BO', '9N'), rider('BEA', '9G')],
    }
    expect(of(sheet, 'Al')?.column).toBe(PointsColumn.INTERMEDIATE)
  })

  it('gives every rider in a Girls Expert class Girls Expert points, the Novice girls too', () => {
    const sheet: SheetClass = {
      class: '13-14 Girls Expert',
      riders: [rider('ANN', '13G'), rider('BEA', '14G'), rider('CAT', '13N')],
    }
    expect(of(sheet, 'Cat')).toMatchObject({
      column: PointsColumn.GIRLS_EXPERT,
      places: EXPERT,
    })
  })

  it('gives cruiser riders cruiser points', () => {
    const sheet: SheetClass = {
      class: '41-45 Cruiser',
      riders: [rider('AL', '42C'), rider('BO', '44C'), rider('CY', '41C')],
    }
    expect(of(sheet, 'Al')).toMatchObject({
      column: PointsColumn.CRUISER,
      places: EXPERT,
    })
  })

  it('gives no points in an open class (rule 7)', () => {
    const sheet: SheetClass = {
      class: '13-14 Open',
      riders: [rider('AL', '13N'), rider('BO', '14I'), rider('CY', '13E')],
    }
    expect(placePoints(sheet)).toEqual([])
  })

  it("can't tell a Novice's or Intermediate's points when a rider not read or not shown could be higher", () => {
    const unread: SheetClass = {
      class: '12 Intermediate',
      riders: [rider('AL', '12N'), rider('BO', '12I'), rider('CY', null)],
    }
    expect(of(unread, 'Al')?.column).toBeNull()
    const partial: SheetClass = {
      class: '12 Intermediate',
      riders_count: '9',
      riders: [rider('AL', '12N'), rider('BO', '12I'), rider('CY', '13I')],
    }
    expect(of(partial, 'Al')).toMatchObject({ column: null, riderPoints: 9 })
    // An Expert shown settles it: no one can be higher.
    const expert: SheetClass = {
      ...partial,
      riders: [...(partial.riders ?? []), rider('DI', '12E')],
    }
    expect(of(expert, 'Al')?.column).toBe(PointsColumn.EXPERT)
  })

  it('says rider points only from the class count the sheet prints', () => {
    const sheet: SheetClass = {
      class: '8 Novice',
      riders: [rider('AL', '8N'), rider('BO', '8N'), rider('CY', '7N')],
    }
    expect(of(sheet, 'Al')?.riderPoints).toBeNull()
  })

  it("tells Moto each rider's points by place", () => {
    const text = describeSheet([
      {
        class: '12 Intermediate',
        riders_count: '3',
        riders: [
          rider('AL ADAMS', '12N'),
          rider('BEA BELL', '12G'),
          rider('CY COX', '13I'),
        ],
      },
    ])
    expect(text).toContain(
      "Points by place, in district points (rulebook VII; a multi-point race multiplies every point, rider points too: rule 6), one place for each rider in the class, up to 8, each place's points with its rider points already in. Al Adams (12N) and Cy Cox (13I) earn Intermediate points: at single points First 53, Second 43, Third 33; at double points First 106, Second 86, Third 66; at triple points First 159, Second 129, Third 99; at quadruple points First 212, Second 172, Third 132. Bea Bell (12G) earns Girls Expert points: at single points First 103, Second 83, Third 63; at double points First 206, Second 166, Third 126; at triple points First 309, Second 249, Third 189; at quadruple points First 412, Second 332, Third 252. Those include rider points, one for each of the 3 riders in the class: 3 at single points, 6 at double points, 9 at triple points, 12 at quadruple points.",
    )
  })

  // Sheets don't say a race's points, so Moto asks (user, 2026-12-20).
  it("multiplies rider points without the class's count too", () => {
    const text = describeSheet([
      { class: '8 Novice', riders: [rider('AL', '8N'), rider('BO', '7N')] },
    ])
    expect(text).toContain(
      'Each also earns rider points on top, one for each rider in the class at single points, two at double points, three at triple points, four at quadruple points.',
    )
  })

  it('offers the four race points an asker can pick, each with its multiplier', () => {
    expect(
      SHEET_RACE_POINTS.map(({ times, short, words }) => [times, short, words]),
    ).toEqual([
      [1, 'Single', 'Single points'],
      [2, 'Double', 'Double points'],
      [3, 'Triple', 'Triple points'],
      [4, 'Quadruple', 'Quadruple points'],
    ])
  })

  // "All finish positions applicable for the race. In this case 3 but it
  // could be up to 8" (user, 2026-12-20): a main has at most 8.
  it('gives a place for each rider, up to the 8 in a main', () => {
    const many = describeSheet([
      {
        class: '30 Expert',
        riders_count: '12',
        riders: [rider('AL', '30E'), rider('BO', '30E')],
      },
    ])
    expect(many).toContain('Eighth 22')
    expect(many).not.toContain('Ninth')
    // Without the class's count, the riders read.
    const two = describeSheet([
      { class: '8 Novice', riders: [rider('AL', '8N'), rider('BO', '7N')] },
    ])
    expect(two).toContain('at single points First 25, Second 20;')
    expect(two).not.toContain('Third')
  })

  it('tells Moto an open class earns no points', () => {
    const text = describeSheet([
      { class: '13-14 Open', riders: [rider('AL', '13N')] },
    ])
    expect(text).toContain(
      'An open class earns no points (rulebook VII, rule 7).',
    )
  })
})

// Moto took the first moto on a photo of three (user, 2026-12-20).
describe('the motos on a sheet, for the asker to pick one', () => {
  const block = (name: string, moto: string | null): SheetClass => ({
    track: '1782',
    class: name,
    date: '08/03/2024',
    moto,
    riders_count: '3',
    riders: [{ name: 'AL ADAMS', age_prof: '15E' }],
  })

  it('names each by its moto number and class, in order', () => {
    const text = `Note: One row may be misread.\n${describeSheet([
      block('15 Expert', '19'),
      block('17-20 Expert', '20'),
      block('51-55 Expert', '21'),
    ])}`
    expect(sheetMotos(text)).toEqual([
      'Moto 19, 15 Expert',
      'Moto 20, 17-20 Expert',
      'Moto 21, 51-55 Expert',
    ])
  })

  it('names a class by itself when its moto number was not read', () => {
    expect(sheetMotos(describeSheet([block('9 Novice', null)]))).toEqual([
      '9 Novice',
    ])
  })
})

// Outlines come from the site and from what the browser kept: each is checked.
describe('outlines as sent or kept', () => {
  const GOOD = {
    moto: 'Moto 19, 15 Expert',
    corners: [
      [0.3, 0.2],
      [0.9, 0.2],
      [0.9, 0.5],
      [0.3, 0.5],
    ],
  }

  it('keeps each that has a short name and four corners within the photo', () => {
    expect(motoOutlinesOf([GOOD])).toEqual([GOOD])
  })

  it('drops any that has not', () => {
    const corners = GOOD.corners
    for (const wrong of [
      { ...GOOD, moto: '' },
      { ...GOOD, moto: 'x'.repeat(MAX_MOTO_WORDS + 1) },
      { ...GOOD, moto: 42 },
      { ...GOOD, corners: corners.slice(0, 3) },
      { ...GOOD, corners: [...corners.slice(0, 3), [1.2, 0.5]] },
      { ...GOOD, corners: [...corners.slice(0, 3), [-0.1, 0.5]] },
      { ...GOOD, corners: [...corners.slice(0, 3), [0.5]] },
      { ...GOOD, corners: [...corners.slice(0, 3), ['0.5', 0.5]] },
      null,
      'a moto',
    ])
      expect(motoOutlinesOf([wrong, GOOD])).toEqual([GOOD])
    expect(motoOutlinesOf('outlines')).toEqual([])
    expect(motoOutlinesOf(undefined)).toEqual([])
  })

  it('keeps no more than there are moto buttons', () => {
    const many = Array.from({ length: MAX_MOTO_CHOICES + 2 }, (_, i) => ({
      ...GOOD,
      moto: `Moto ${i}, 9 Novice`,
    }))
    expect(motoOutlinesOf(many)).toHaveLength(MAX_MOTO_CHOICES)
  })
})

describe("a moto's short name, on its outline", () => {
  it('is its number, or its class when its number was unread', () => {
    expect(shortMotoLabel('Moto 20, 17-20 Expert')).toBe('Moto 20')
    expect(shortMotoLabel('17-20 Expert')).toBe('17-20 Expert')
  })
})

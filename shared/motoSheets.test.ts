import { describe, expect, it } from 'vitest'
import {
  describeSheet,
  MoveUp,
  moveUpWins,
  ownGroup,
  parseSheetReading,
  raceOfSheet,
  sheetDoubts,
  sentSheet,
  type SheetClass,
} from './motoSheets'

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
    expect(ownGroup('15G')).toBeNull()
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
    ).toEqual([FOURTEEN_EXPERT])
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
    )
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
    )
    expect(all).toEqual([{ class: '9 Novice', riders: null }])
    // And it can be described and checked without throwing.
    expect(() => describeSheet([read, ...all])).not.toThrow()
    expect(() => [read, ...all].map(sheetDoubts)).not.toThrow()
  })

  it('is empty when nothing could be read', () => {
    expect(parseSheetReading('Sorry, I cannot read this.')).toEqual([])
    expect(parseSheetReading('[{"broken"')).toEqual([])
  })
})

describe('a sheet as Moto is given it', () => {
  it('gives the race, the class and each rider with their own age group', () => {
    const text = describeSheet([FOURTEEN_EXPERT])
    expect(text).toContain(
      'Race at track 1830 on 07/14/2024: class 14 Expert, moto 23, 1 group, 4 riders, qualifiers 1 - 2 To Main, main gates 7, 6, 4',
    )
    expect(text).toContain(
      '- #39 Noah Marks (AL01, Moody, AL): 13I, own group 13 Intermediate; lanes 8, 4',
    )
    expect(text).toContain(
      '- #1 Harlan Dixon (GC, Eads, TN): 13E, own group 13 Expert; lanes 4, 8',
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
      '- #308 Holden Murphy (FL03, Parrish, FL): age and skill not read',
    )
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

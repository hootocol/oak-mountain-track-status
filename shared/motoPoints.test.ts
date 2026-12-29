import { describe, expect, it } from 'vitest'
import {
  GOLD_CUP_DNQ,
  GOLD_CUP_POINTS,
  GOLD_CUP_RACE_ANSWERS,
  GOLD_CUP_SEASON,
  findSheetMoto,
  goldCupPlaces,
  qualifiersByRegion,
  regionOfState,
  sheetMotosOf,
} from './motoPoints'
import { PointsColumn, describeSheet, type SheetClass } from './motoSheets'

const FOURTEEN_EXPERT: SheetClass = {
  track: '1830',
  class: '14 Expert',
  date: '07/14/2024',
  groups: '1',
  qualifiers: '1 - 2 To Main',
  riders_count: '4',
  moto: '23',
  riders: [
    {
      plate: '308',
      type: 'FL03',
      name: 'HOLDEN MURPHY',
      age_prof: '14E',
      hometown: 'PARRISH, FL',
    },
    {
      plate: '39',
      type: 'AL01',
      name: 'NOAH MARKS',
      age_prof: '13I',
      hometown: 'MOODY, AL',
    },
    { plate: '1', type: 'GC', name: 'HARLAN DIXON', age_prof: '13E' },
    { plate: '7', type: 'AL01', name: null, age_prof: '14E' },
  ],
}
const TEN_NOVICE: SheetClass = {
  track: '1830',
  class: '10 Novice',
  date: '07/14/2024',
  groups: '1',
  riders_count: '3',
  moto: '5',
  riders: [
    { plate: '12', type: 'AL01', name: 'AMY LEE', age_prof: '10N' },
    { plate: '13', type: 'AL02', name: 'BO LEE', age_prof: '10N' },
    { plate: '14', name: 'CY LEE', age_prof: '9N' },
  ],
}
const SHEET = describeSheet([FOURTEEN_EXPERT, TEN_NOVICE])

describe("a sheet's motos, read back from the text Moto is given", () => {
  it('names each moto as its button does, with its riders and season', () => {
    const motos = sheetMotosOf(SHEET)
    expect(motos.map((m) => m.label)).toEqual([
      'Moto 23, 14 Expert',
      'Moto 5, 10 Novice',
    ])
    expect(motos[0].season).toBe('2024')
    expect(motos[0].riders).toEqual([
      { name: 'Holden Murphy', plate: '308', district: 'FL03', ageProf: '14E' },
      { name: 'Noah Marks', plate: '39', district: 'AL01', ageProf: '13I' },
      { name: 'Harlan Dixon', plate: '1', district: null, ageProf: '13E' },
      { name: null, plate: '7', district: 'AL01', ageProf: '14E' },
    ])
    expect(motos[0].sheet.riders_count).toBe('4')
    expect(motos[1].riders[2]).toEqual({
      name: 'Cy Lee',
      plate: '14',
      district: null,
      ageProf: '9N',
    })
  })

  // A sheet's text can start with notes, such as a row that may be misread
  // (review, 2026-12-29): its first class still counts.
  it('reads a sheet whose text starts with a note', () => {
    const noted = `Note: One row may be misread.\nNote: Another.\n${describeSheet([TEN_NOVICE])}`
    expect(sheetMotosOf(noted).map((m) => m.label)).toEqual([
      'Moto 5, 10 Novice',
    ])
  })

  it('finds the moto asked for by its button, its number or its class', () => {
    for (const asked of ['Moto 5, 10 Novice', 'moto 5', '5', '10 novice'])
      expect(findSheetMoto([SHEET], asked)).toMatchObject({
        moto: { label: 'Moto 5, 10 Novice' },
      })
  })

  it('takes the only moto when none is named, and the latest sheet first', () => {
    const one = describeSheet([TEN_NOVICE])
    expect(findSheetMoto([one], '')).toMatchObject({
      moto: { label: 'Moto 5, 10 Novice' },
    })
    const newer = describeSheet([{ ...TEN_NOVICE, date: '05/22/2027' }])
    expect(findSheetMoto([one, newer], '5')).toMatchObject({
      moto: { season: '2027' },
    })
  })

  it('names the motos there are when it can’t tell which', () => {
    expect(findSheetMoto([SHEET], '')).toEqual({
      labels: ['Moto 23, 14 Expert', 'Moto 5, 10 Novice'],
    })
    expect(findSheetMoto([SHEET], 'moto 99')).toEqual({
      labels: ['Moto 23, 14 Expert', 'Moto 5, 10 Novice'],
    })
    expect(findSheetMoto([], 'moto 5')).toEqual({ labels: [] })
  })

  it("doesn't pick one of two motos of the class asked for (review, 2026-12-29)", () => {
    const two = describeSheet([TEN_NOVICE, { ...TEN_NOVICE, moto: '6' }])
    expect(findSheetMoto([two], '10 Novice')).toEqual({
      labels: ['Moto 5, 10 Novice', 'Moto 6, 10 Novice'],
    })
    // Nor one of two motos of the number asked for.
    const same = describeSheet([TEN_NOVICE, { ...FOURTEEN_EXPERT, moto: '5' }])
    expect(findSheetMoto([same], 'moto 5')).toEqual({
      labels: ['Moto 5, 10 Novice', 'Moto 5, 14 Expert'],
    })
  })
})

describe('Gold Cup points by place (rulebook VII, Gold Cup / State table)', () => {
  it('is the rulebook table: no rider points, 10 for a rider not in the main', () => {
    expect(GOLD_CUP_POINTS[PointsColumn.NOVICE]).toEqual([
      18, 17, 16, 15, 14, 13, 12, 11,
    ])
    expect(GOLD_CUP_POINTS[PointsColumn.INTERMEDIATE]).toEqual([
      19, 18, 17, 16, 15, 14, 13, 12,
    ])
    for (const column of [
      PointsColumn.EXPERT,
      PointsColumn.GIRLS_EXPERT,
      PointsColumn.CRUISER,
    ])
      expect(GOLD_CUP_POINTS[column]).toEqual([20, 19, 18, 17, 16, 15, 14, 13])
    expect(GOLD_CUP_DNQ).toBe(10)
  })

  it('gives every place the moto has, by the highest skill on the gate', () => {
    const [expert, novice] = sheetMotosOf(SHEET)
    const text = goldCupPlaces(expert)
    expect(text).toContain(
      'Holden Murphy (14E), Noah Marks (13I), Harlan Dixon (13E) and bike 7 (14E) earn Expert points: First 20, Second 19, Third 18, Fourth 17.',
    )
    expect(text).toContain('no rider points')
    expect(text).toContain('never multiplied')
    expect(text).not.toContain('Fifth')
    expect(goldCupPlaces(novice)).toContain(
      'earn Novice points: First 18, Second 17, Third 16.',
    )
  })

  it("adds 10 for a rider who doesn't make the main, when the class is bigger than one", () => {
    const big = describeSheet([
      {
        ...TEN_NOVICE,
        riders_count: '10',
        riders: TEN_NOVICE.riders,
      },
    ])
    const [moto] = sheetMotosOf(big)
    expect(goldCupPlaces(moto)).toContain(
      "A rider who doesn't make the main earns 10.",
    )
    expect(goldCupPlaces(sheetMotosOf(SHEET)[1])).not.toContain('make the main')
    // Eight riders all make the main (review, 2026-12-29).
    const eight = describeSheet([{ ...TEN_NOVICE, riders_count: '8' }])
    expect(goldCupPlaces(sheetMotosOf(eight)[0])).not.toContain('make the main')
  })

  it('says an open class earns none', () => {
    const open = describeSheet([{ ...TEN_NOVICE, class: '9-10 Open' }])
    expect(goldCupPlaces(sheetMotosOf(open)[0])).toContain('earns no points')
  })

  it('offers Yes and No to tap, for whether it was a Gold Cup race', () => {
    expect(GOLD_CUP_RACE_ANSWERS.map((a) => a.short)).toEqual(['Yes', 'No'])
    expect(new Set(GOLD_CUP_RACE_ANSWERS.map((a) => a.words)).size).toBe(2)
  })
})

describe('Gold Cup qualifiers raced, by region', () => {
  const tracks: [string, string, string, number, number][] = [
    ['AL', 'Pelham', 'Oak Mountain BMX', 0, 0],
    ['MS', 'Ridgeland', 'Mag Ridge BMX Park', 0, 0],
    ['TX', 'Pearland', 'Pearland BMX', 0, 0],
  ]
  const race = (
    bmx_race_id: number,
    track_name: string | null,
    race_name = 'Gold Cup Qualifier TRIPLE',
    season = Number(GOLD_CUP_SEASON),
  ) => ({ bmx_race_id, track_name, race_name, season })

  it('maps a state to its region as the Gold Cup schedule draws them', () => {
    expect(regionOfState('AL')).toBe('Southeast')
    expect(regionOfState('TX')).toBe('South Central')
    expect(regionOfState('ZZ')).toBeNull()
  })

  it("counts each qualifier once, in the season asked, by its track's region", () => {
    const counted = qualifiersByRegion(
      [
        race(1, 'Oak Mountain BMX'),
        // Two classes at one race show twice.
        race(1, 'Oak Mountain BMX'),
        race(2, 'Mag Ridge BMX Park'),
        race(3, 'Pearland BMX'),
        race(4, 'Oak Mountain BMX', 'Local Race SINGLE'),
        race(5, 'Oak Mountain BMX', 'Gold Cup Final QUADRUPLE'),
        race(6, 'Pearland BMX', 'Gold Cup Qualifier TRIPLE', 2020),
      ],
      GOLD_CUP_SEASON,
      tracks,
    )
    expect(counted).toEqual({
      regions: [
        { region: 'Southeast', qualifiers: 2 },
        { region: 'South Central', qualifiers: 1 },
      ],
      unplaced: 0,
    })
  })

  it("counts a qualifier at a track it can't place apart", () => {
    expect(
      qualifiersByRegion(
        [race(1, 'Nowhere BMX'), race(2, null)],
        GOLD_CUP_SEASON,
        tracks,
      ),
    ).toEqual({ regions: [], unplaced: 2 })
  })
})

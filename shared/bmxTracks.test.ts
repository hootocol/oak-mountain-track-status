import { describe, expect, it } from 'vitest'
import {
  BMX_GUIDE,
  GOLD_CUP_2027,
  NATIONALS_2027,
  goldCupLines,
  nationalLine,
} from './bmxTracks'
import { US_TRACKS } from './usTracks'

describe('the guide to other tracks and the nationals', () => {
  it('knows when and where the Dixieland National is', () => {
    const dixieland = NATIONALS_2027.find(
      (n) => n.name === 'Dixieland Nationals',
    )
    expect(dixieland && nationalLine(dixieland)).toBe(
      'Dixieland Nationals: Fri, Apr 30 to Sun, May 2, 2027, Cobb County BMX, Powder Springs, GA',
    )
  })

  it('has every national in 2027, in order, each ending on or after it starts', () => {
    expect(NATIONALS_2027).toHaveLength(30)
    NATIONALS_2027.forEach((national, i) => {
      expect(national.from.startsWith('2027-')).toBe(true)
      expect(national.to >= national.from).toBe(true)
      if (i > 0) expect(national.from >= NATIONALS_2027[i - 1].from).toBe(true)
    })
  })

  it('lists every national, and the other tracks nearby', () => {
    for (const national of NATIONALS_2027)
      expect(BMX_GUIDE).toContain(nationalLine(national))
    for (const track of [
      'Fountain City BMX',
      'Circle City BMX',
      'Mag Ridge BMX Park',
      'Music City BMX',
      'Cobb County BMX',
      'High Springs BMX',
    ])
      expect(BMX_GUIDE).toContain(track)
  })

  it('says when it was looked up, so answers say to check the track', () => {
    expect(BMX_GUIDE).toContain('December 13, 2026')
  })
})

describe('the 2027 Gold Cup series', () => {
  const southeast = () => GOLD_CUP_2027.find((r) => r.region === 'Southeast')!

  it("knows Oak Mountain's own qualifier and the Southeast finals", () => {
    const [qualifiers, finals] = goldCupLines(southeast())
    expect(qualifiers).toContain('Sat, May 22, 2027, Oak Mountain BMX (AL)')
    expect(finals).toBe(
      'Southeast Gold Cup Finals: Fri, Sep 24 to Sun, Sep 26, 2027, High Springs BMX, High Springs, FL',
    )
  })

  it('has all six regions, every qualifier in 2027 and in date order', () => {
    expect(GOLD_CUP_2027.map((r) => r.region)).toEqual([
      'Southeast',
      'South Central',
      'Northeast',
      'North Central',
      'Southwest',
      'Northwest',
    ])
    expect(GOLD_CUP_2027.reduce((n, r) => n + r.qualifiers.length, 0)).toBe(92)
    for (const { qualifiers, finals } of GOLD_CUP_2027) {
      const dates = qualifiers.flatMap(([, date]) => (date ? [date] : []))
      expect(dates).toEqual([...dates].sort())
      for (const date of [...dates, finals.from, finals.to])
        expect(date.startsWith('2027-')).toBe(true)
      expect(finals.to >= finals.from).toBe(true)
      expect(dates.every((date) => date < finals.from)).toBe(true)
    }
  })

  it('says when a qualifier has no date yet', () => {
    const northwest = GOLD_CUP_2027.find((r) => r.region === 'Northwest')!
    expect(goldCupLines(northwest)[0]).toContain(
      'date not set yet, Idaho Indoor BMX (ID)',
    )
  })

  it('puts every region in the guide', () => {
    for (const region of GOLD_CUP_2027)
      for (const line of goldCupLines(region)) expect(BMX_GUIDE).toContain(line)
    expect(BMX_GUIDE).toContain('Oak Mountain BMX is in the Southeast region')
  })
})

describe('the guide to every US track', () => {
  it('names every USA BMX track in the US, by state', () => {
    expect(US_TRACKS).toHaveLength(261)
    for (const [state, city, name] of US_TRACKS)
      expect(BMX_GUIDE).toContain(`${name} (${city}, ${state})`)
  })
})

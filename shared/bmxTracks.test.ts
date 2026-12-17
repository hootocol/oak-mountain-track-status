import { describe, expect, it } from 'vitest'
import {
  BMX_GUIDE,
  GOLD_CUP_2027,
  SOUTHEAST_MILES,
  NATIONALS_2027,
  goldCupLines,
  nationalLine,
} from './bmxTracks'
import { TRACK_CONTACTS } from './trackContacts'
import { US_TRACKS } from './usTracks'

describe('the guide to other tracks and the nationals', () => {
  it('knows when and where the Dixieland National is', () => {
    const dixieland = NATIONALS_2027.find(
      (n) => n.name === 'Dixieland Nationals',
    )
    expect(dixieland && nationalLine(dixieland)).toBe(
      "Dixieland Nationals: Fri, Apr 30 to Sun, May 2, 2027, Cobb County BMX, Powder Springs, GA, about 2.5 hours' drive",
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

  it("gives each national's rough drive and says which are indoor", () => {
    for (const national of NATIONALS_2027)
      expect(national.driveHours).toBeGreaterThan(0)
    const blueRidge = NATIONALS_2027.find(
      (n) => n.name === 'Blue Ridge Nationals',
    )!
    expect(nationalLine(blueRidge)).toContain(', indoor')
    const indoor = NATIONALS_2027.filter((n) => n.indoor).map((n) => n.name)
    expect(indoor).toEqual([
      'Blue Ridge Nationals',
      'Show Me State Nationals',
      'So-Cal Nationals',
      'Cajun Nationals',
      'Great Northwest Nationals',
      'Vegas Nationals',
      'Race of Champions',
      'Grand Nationals',
    ])
    // Within 7 hours: what a rider asking "no more than seven hours" hears.
    expect(
      NATIONALS_2027.filter((n) => n.driveHours <= 7).map((n) => n.name),
    ).toEqual([
      'Cajun Nationals',
      'Carolina Nationals',
      'Dixieland Nationals',
      'Music City Nationals',
      'Hoosier Nationals',
      'Derby City Nationals',
    ])
    expect(BMX_GUIDE).toContain('drive times are rough')
    // From the rider's own town, when they name one (user, 2026-12-13),
    // measured by the site, never guessed (user, 2026-12-16).
    expect(BMX_GUIDE).toContain("When a rider names the town they'd start from")
    expect(BMX_GUIDE).toContain('find_races_near')
    expect(BMX_GUIDE).not.toMatch(/from what you know/)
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

  it('knows roughly how far each Southeast qualifier is from Oak Mountain', () => {
    const others = southeast()
      .qualifiers.map(([, , track]) => track)
      .filter((track) => track !== 'Oak Mountain BMX')
    expect(Object.keys(SOUTHEAST_MILES).sort()).toEqual(
      [...others, southeast().finals.track].sort(),
    )
    for (const [track, miles] of Object.entries(SOUTHEAST_MILES))
      expect(BMX_GUIDE).toContain(`${track}, about ${miles} miles`)
    // The ones a rider asking "within 200 miles" should hear about.
    expect(SOUTHEAST_MILES['Noonday BMX']).toBeLessThan(200)
    expect(SOUTHEAST_MILES['Bradley BMX']).toBeLessThan(200)
    expect(SOUTHEAST_MILES['Shelby Farms BMX']).toBeGreaterThan(200)
  })

  // Moto told a parent they had to race two qualifiers to race the Finals
  // (user, 2026-12-16): anyone can race them; the qualifiers count only for
  // the Gold Cup plates, and the Race of Champions is the race you qualify for.
  it('says anyone can race the Gold Cup Finals; qualifiers count toward the plates', () => {
    expect(BMX_GUIDE).toMatch(
      /any USA BMX member can race the Gold Cup Finals, with no qualifying/i,
    )
    expect(BMX_GUIDE).toMatch(
      /two qualifiers in the region and both Saturday and Sunday of its Finals[^\n]*Gold Cup plate/i,
    )
    expect(BMX_GUIDE).toMatch(
      /only race a rider must qualify for is the Race of Champions/i,
    )
    expect(BMX_GUIDE).not.toMatch(/for who can race the finals/i)
  })

  it('says no other track is a qualifier', () => {
    expect(BMX_GUIDE).toContain(
      'Only the tracks listed here are 2027 Gold Cup qualifiers',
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

  it('gives who to reach at each track, as USA BMX lists them (user, 2026-12-14)', () => {
    expect(TRACK_CONTACTS.length).toBeGreaterThan(200)
    for (const [state, name, contacts] of TRACK_CONTACTS)
      expect(BMX_GUIDE).toContain(`${name} (${state}): ${contacts}`)
    // A track's own roles come through where it gives them.
    expect(BMX_GUIDE).toContain('Track Operator: Clark Dufrene Jr')
    // No emails: USA BMX hides them from automatic reading.
    expect(BMX_GUIDE).not.toMatch(/[\w.]+@[\w-]+\.[a-z]/i)
    // Oak Mountain's own people come from the track guide, not this list.
    expect(TRACK_CONTACTS.map(([, name]) => name)).not.toContain(
      'Oak Mountain BMX',
    )
    expect(BMX_GUIDE).toContain('TO means track operator')
    // Roles only as listed: a name alone isn't called the operator.
    expect(BMX_GUIDE).toContain(
      "Don't say who the track operator is unless the listing says so",
    )
  })
})

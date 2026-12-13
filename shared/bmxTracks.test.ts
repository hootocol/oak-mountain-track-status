import { describe, expect, it } from 'vitest'
import { BMX_GUIDE, NATIONALS_2027, nationalLine } from './bmxTracks'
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

describe('the guide to every US track', () => {
  it('names every USA BMX track in the US, by state', () => {
    expect(US_TRACKS).toHaveLength(261)
    for (const [state, city, name] of US_TRACKS)
      expect(BMX_GUIDE).toContain(`${name} (${city}, ${state})`)
  })
})

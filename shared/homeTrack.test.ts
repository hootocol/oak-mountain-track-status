import { describe, expect, it } from 'vitest'
import {
  FAR_MILES,
  HOME_TRACKS,
  HomeTrack,
  homeTrackName,
  isHomeTrack,
  readZip,
} from './homeTrack'

describe("a volunteer's home track and zip (user, 2027-01-02)", () => {
  it('offers Oak Mountain, the four nearest tracks, then another or none', () => {
    expect(HOME_TRACKS.map((track) => track.name)).toEqual([
      'Oak Mountain BMX, Pelham',
      'Fountain City BMX, Prattville',
      'Cobb County BMX, Powder Springs, GA',
      'Peachtree BMX, Peachtree City, GA',
      'Noonday BMX, Marietta, GA',
      'Another track, or none yet',
    ])
    expect(homeTrackName(HomeTrack.OAK_MOUNTAIN)).toBe('Oak Mountain BMX')
    expect(homeTrackName(HomeTrack.OTHER)).toBe('Another track, or none yet')
  })

  it('knows the tracks offered, and nothing else', () => {
    for (const { value } of HOME_TRACKS) expect(isHomeTrack(value)).toBe(true)
    expect(isHomeTrack('oak mountain')).toBe(false)
    expect(isHomeTrack(null)).toBe(false)
  })

  it('takes five digits, trimmed, and nothing else', () => {
    expect(readZip(' 35124 ')).toBe('35124')
    expect(readZip('35124-1234')).toBe('35124')
    expect(readZip('3512')).toBeNull()
    expect(readZip('351245')).toBeNull()
    expect(readZip('3512a')).toBeNull()
    expect(readZip(35124)).toBeNull()
  })

  it('calls over 100 miles far', () => {
    expect(FAR_MILES).toBe(100)
  })
})

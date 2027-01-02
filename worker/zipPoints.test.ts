import { describe, expect, it } from 'vitest'
import { TRACK_LOCATION } from '../shared/place'
import { milesFromTrack, zipPoint } from './zipPoints'
import { ZIP_POINTS, ZIP_RECORD } from './zipPoints.data'

describe("a zip code's place (user, 2027-01-02)", () => {
  it("finds a zip's centre point, to a thousandth of a degree", () => {
    // Pelham, beside the track.
    expect(zipPoint('35124')).toEqual({ latitude: 33.322, longitude: -86.742 })
    // The first on the list, and one south of the equator.
    expect(zipPoint('00601')).toEqual({ latitude: 18.181, longitude: -66.75 })
    expect(zipPoint('96799')).toEqual({
      latitude: -14.324,
      longitude: -170.751,
    })
    const last = ZIP_POINTS.slice(-ZIP_RECORD)
    expect(zipPoint(last.slice(0, 5))).not.toBeNull()
  })

  it("is null for a zip that isn't on the list, or isn't a zip", () => {
    expect(zipPoint('00000')).toBeNull()
    expect(zipPoint('99999')).toBeNull()
    // Between two on the list.
    expect(zipPoint('35100')).toBeNull()
    expect(zipPoint('3512')).toBeNull()
    expect(zipPoint('351244')).toBeNull()
    expect(zipPoint('abcde')).toBeNull()
  })

  it('says how many miles from the track, rounded', () => {
    expect(milesFromTrack('35124')).toBe(2)
    // Beverly Hills.
    expect(milesFromTrack('90210')).toBeGreaterThan(1700)
    expect(milesFromTrack('99999')).toBeNull()
  })

  it('keeps every record whole and in zip order', () => {
    expect(ZIP_POINTS.length % ZIP_RECORD).toBe(0)
    let last = ''
    for (let at = 0; at < ZIP_POINTS.length; at += ZIP_RECORD) {
      const record = ZIP_POINTS.slice(at, at + ZIP_RECORD)
      expect(record).toMatch(/^\d{5}[+-]\d{5}[+-]\d{6}$/)
      expect(record.slice(0, 5) > last).toBe(true)
      last = record.slice(0, 5)
    }
    expect(TRACK_LOCATION.latitude).toBeCloseTo(33.35, 2)
  })
})

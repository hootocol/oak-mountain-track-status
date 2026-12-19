import { describe, expect, it } from 'vitest'
import { isCameraNight, isFreshPhoto } from './cameras'

// December, so the track is 6 hours behind UTC.
const at = (utc: string) => new Date(utc)
/** 7:10 pm at the track on December 18, the evening's last photo. */
const EVENING = '2026-12-19T01:10:00.000Z'

describe('Whether a photo is new enough to show riders (D45)', () => {
  it('by day, up to 3 hours old', () => {
    const photo = '2026-12-18T19:00:00.000Z' // 1:00 pm
    expect(isFreshPhoto(photo, at('2026-12-18T22:00:00Z'))).toBe(true)
    expect(isFreshPhoto(photo, at('2026-12-18T22:01:00Z'))).toBe(false)
  })

  it("at night, the evening's last photos stay, as the cameras rest (user, 2026-12-18)", () => {
    expect(isFreshPhoto(EVENING, at('2026-12-19T05:30:00Z'))).toBe(true) // 11:30 pm
    expect(isFreshPhoto(EVENING, at('2026-12-19T07:00:00Z'))).toBe(true) // 1:00 am
    expect(isFreshPhoto(EVENING, at('2026-12-19T11:59:00Z'))).toBe(true) // 5:59 am
  })

  it('at night, only a photo still new when the cameras stopped at 8 pm', () => {
    // 4:59 pm: past 3 hours old by 8 pm.
    expect(
      isFreshPhoto('2026-12-18T22:59:00.000Z', at('2026-12-19T05:30:00Z')),
    ).toBe(false)
    expect(
      isFreshPhoto('2026-12-18T23:00:00.000Z', at('2026-12-19T05:30:00Z')),
    ).toBe(true)
    // The night before's last photo, a day on, before and after midnight.
    expect(
      isFreshPhoto('2026-12-18T01:10:00.000Z', at('2026-12-19T05:30:00Z')),
    ).toBe(false)
    expect(
      isFreshPhoto('2026-12-18T01:10:00.000Z', at('2026-12-19T07:00:00Z')),
    ).toBe(false)
  })

  it('from 6 am, by the hour again: the cameras are asked for new photos', () => {
    expect(isFreshPhoto(EVENING, at('2026-12-19T12:00:00Z'))).toBe(false)
  })
})

describe('Whether the cameras are resting for the night', () => {
  it('from 8 pm to 6 am, track time', () => {
    expect(isCameraNight(at('2026-12-19T01:59:00Z'))).toBe(false) // 7:59 pm
    expect(isCameraNight(at('2026-12-19T02:00:00Z'))).toBe(true) // 8:00 pm
    expect(isCameraNight(at('2026-12-19T11:59:00Z'))).toBe(true) // 5:59 am
    expect(isCameraNight(at('2026-12-19T12:00:00Z'))).toBe(false) // 6:00 am
  })
})

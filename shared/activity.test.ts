import { describe, expect, it } from 'vitest'
import { ACTIVITY_DAYS, activityDays } from './activity'

describe("the site's activity by day (user, 2026-12-14)", () => {
  it('counts releases and pull requests on each of the last 14 days, oldest first', () => {
    const days = activityDays(
      '2026-12-14',
      ['2026-12-14', '2026-12-14', '2026-12-10', '2026-11-30', '2026-11-01'],
      ['2026-12-14T18:00:00Z', '2026-12-01T18:00:00Z'],
    )
    expect(days).toHaveLength(ACTIVITY_DAYS)
    expect(days[0]).toEqual({ date: '2026-12-01', releases: 0, pulls: 1 })
    expect(days.at(-1)).toEqual({ date: '2026-12-14', releases: 2, pulls: 1 })
    expect(days.find((day) => day.date === '2026-12-10')?.releases).toBe(1)
    // Before the 14 days: not counted.
    expect(days.reduce((sum, day) => sum + day.releases, 0)).toBe(3)
  })

  it('counts a pull request on the day it was opened at the track, not in UTC', () => {
    // 5:30 am UTC on the 15th is 11:30 pm on the 14th in Pelham.
    const days = activityDays('2026-12-15', [], ['2026-12-15T05:30:00Z'])
    expect(days.find((day) => day.date === '2026-12-14')?.pulls).toBe(1)
    expect(days.at(-1)?.pulls).toBe(0)
  })
})

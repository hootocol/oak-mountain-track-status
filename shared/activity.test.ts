import { describe, expect, it } from 'vitest'
import {
  ACTIVITY_DAYS,
  Activity,
  activityDays,
  activityTotals,
} from './activity'

describe("the site's activity by day (user, 2026-12-14)", () => {
  it('counts releases and pull requests on each of the last 30 days, oldest first', () => {
    expect(ACTIVITY_DAYS).toBe(30)
    const days = activityDays(
      '2026-12-14',
      ['2026-12-14', '2026-12-14', '2026-12-10', '2026-11-15', '2026-11-14'],
      ['2026-12-14T18:00:00Z', '2026-11-15T18:00:00Z'],
    )
    expect(days).toHaveLength(ACTIVITY_DAYS)
    expect(days[0]).toEqual({ date: '2026-11-15', releases: 1, pulls: 1 })
    expect(days.at(-1)).toEqual({ date: '2026-12-14', releases: 2, pulls: 1 })
    expect(days.find((day) => day.date === '2026-12-10')?.releases).toBe(1)
    // Before the 30 days: not counted.
    expect(days.reduce((sum, day) => sum + day.releases, 0)).toBe(4)
  })

  it('counts a pull request on the day it was opened at the track, not in UTC', () => {
    // 5:30 am UTC on the 15th is 11:30 pm on the 14th in Pelham.
    const days = activityDays('2026-12-15', [], ['2026-12-15T05:30:00Z'])
    expect(days.find((day) => day.date === '2026-12-14')?.pulls).toBe(1)
    expect(days.at(-1)?.pulls).toBe(0)
  })

  it('adds up today, the last 7 days and the last 30 (user, 2026-12-15)', () => {
    const days = activityDays(
      '2026-12-14',
      // Today twice; the 8th, 7 days back counting today; the 7th, just before.
      ['2026-12-14', '2026-12-14', '2026-12-08', '2026-12-07', '2026-11-15'],
      ['2026-12-13T18:00:00Z'],
    )
    expect(activityTotals(days, Activity.RELEASES)).toEqual({
      today: 2,
      week: 3,
      month: 5,
    })
    expect(activityTotals(days, Activity.PULLS)).toEqual({
      today: 0,
      week: 1,
      month: 1,
    })
  })
})

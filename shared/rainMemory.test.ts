import { describe, expect, it } from 'vitest'
import {
  mostOf,
  readRemembered,
  runToRemember,
  withRemembered,
} from './rainMemory'

/** An hour stamp on a December day. */
const hour = (day: number, h: number) =>
  `2026-12-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00`

/** Open-Meteo's reply at 7:15 PM on Sunday, December 13, every hour from the 11th to the 17th. */
function reply(rainAt: Record<string, number> = {}) {
  const time: string[] = []
  for (let day = 11; day <= 17; day++)
    for (let h = 0; h < 24; h++) time.push(hour(day, h))
  return {
    current: { time: '2026-12-13T19:15' },
    hourly: {
      time,
      precipitation_best_match: time.map((t) => rainAt[t] ?? 0),
      precipitation_ecmwf_ifs025: time.map(() => 0),
      precipitation_probability_best_match: time.map(() => 10),
      temperature_2m_best_match: time.map(() => 60),
    },
  }
}

/** After every hour in `reply`, so all of them are past. */
const LATER = '2026-12-18T00:00'

describe('remembering recent forecasts (user, 2026-12-13)', () => {
  it('keeps the rain and its chance, yesterday through 2 days ahead', () => {
    const run = runToRemember(reply({ [hour(14, 1)]: 0.27 }))!
    expect(run.time[0]).toBe(hour(12, 0))
    expect(run.time.at(-1)).toBe(hour(15, 23))
    expect(run.time).toHaveLength(4 * 24)
    expect(Object.keys(run.hourly).sort()).toEqual([
      'precipitation_best_match',
      'precipitation_ecmwf_ifs025',
      'precipitation_probability_best_match',
    ])
    expect(
      run.hourly.precipitation_best_match[run.time.indexOf(hour(14, 1))],
    ).toBe(0.27)
  })

  it("remembers nothing from a reply it can't read", () => {
    expect(runToRemember({})).toBeNull()
    expect(runToRemember({ current: { time: 7 }, hourly: {} })).toBeNull()
  })

  it('takes the most rain and the highest chance any run gave each hour', () => {
    const earlier = runToRemember(reply({ [hour(14, 1)]: 0.27 }))!
    const later = runToRemember(reply({ [hour(14, 2)]: 0.05 }))!
    later.hourly.precipitation_probability_best_match[30] = 60
    const most = mostOf([earlier, later])!
    const at = (h: string) => most.time.indexOf(h)
    expect(most.hourly.precipitation_best_match[at(hour(14, 1))]).toBe(0.27)
    expect(most.hourly.precipitation_best_match[at(hour(14, 2))]).toBe(0.05)
    expect(most.hourly.precipitation_probability_best_match[30]).toBe(60)
    expect(mostOf([])).toBeNull()
  })

  it('reaches back over a day that rolled over between runs', () => {
    const before = runToRemember(reply({ [hour(12, 3)]: 0.4 }))!
    const now = runToRemember({
      ...reply(),
      current: { time: '2026-12-14T00:15' },
    })!
    const most = mostOf([before, now])!
    expect(most.time[0]).toBe(hour(12, 0))
    expect(most.time.at(-1)).toBe(hour(16, 23))
    expect(
      most.hourly.precipitation_best_match[most.time.indexOf(hour(12, 3))],
    ).toBe(0.4)
  })

  it("raises the forecast's hours to what was remembered, and no lower", () => {
    const fresh = reply({ [hour(14, 2)]: 0.5 })
    const memory = runToRemember(
      reply({ [hour(14, 1)]: 0.27, [hour(14, 2)]: 0.1 }),
    )
    const raised = withRemembered(
      fresh.hourly,
      memory,
      LATER,
    ) as typeof fresh.hourly
    const at = (h: string) => raised.time.indexOf(h)
    expect(raised.precipitation_best_match[at(hour(14, 1))]).toBe(0.27)
    expect(raised.precipitation_best_match[at(hour(14, 2))]).toBe(0.5)
    // What wasn't remembered is as forecast.
    expect(raised.temperature_2m_best_match).toEqual(
      fresh.hourly.temperature_2m_best_match,
    )
    // The forecast itself isn't changed.
    expect(fresh.hourly.precipitation_best_match[at(hour(14, 1))]).toBe(0)
  })

  it('fills an hour the forecast no longer has', () => {
    const fresh = reply()
    const i = fresh.hourly.time.indexOf(hour(14, 1))
    ;(fresh.hourly.precipitation_best_match as (number | null)[])[i] = null
    const raised = withRemembered(
      fresh.hourly,
      runToRemember(reply({ [hour(14, 1)]: 0.27 })),
      LATER,
    ) as typeof fresh.hourly
    expect(raised.precipitation_best_match[i]).toBe(0.27)
  })

  // Taking each hour's most from runs that disagreed on a storm's timing
  // counted its rain twice: 2.13 in for the newest forecast's 1.04 (user,
  // 2026-12-22). Hours ahead are the newest forecast's; only hours past
  // are raised.
  it('raises only the hours already past, leaving the hours ahead as forecast', () => {
    const fresh = reply({ [hour(14, 2)]: 0.1 })
    const memory = runToRemember(
      reply({ [hour(14, 1)]: 0.27, [hour(14, 2)]: 0.5, [hour(14, 3)]: 0.4 }),
    )
    const raised = withRemembered(
      fresh.hourly,
      memory,
      '2026-12-14T02:30',
    ) as typeof fresh.hourly
    const at = (h: string) => raised.time.indexOf(h)
    expect(raised.precipitation_best_match[at(hour(14, 1))]).toBe(0.27)
    // 2 AM's rain is the hour up to 2, so it's past at 2:30, and at 2:00.
    expect(
      (
        withRemembered(
          fresh.hourly,
          memory,
          '2026-12-14T02:00',
        ) as typeof fresh.hourly
      ).precipitation_best_match[at(hour(14, 2))],
    ).toBe(0.5)
    expect(raised.precipitation_best_match[at(hour(14, 2))]).toBe(0.5)
    expect(raised.precipitation_best_match[at(hour(14, 3))]).toBe(0)
  })

  it('reads a remembered run back, or nothing from one that is wrong', () => {
    const run = runToRemember(reply({ [hour(14, 1)]: 0.27 }))!
    expect(readRemembered(JSON.parse(JSON.stringify(run)))).toEqual(run)
    expect(readRemembered(null)).toBeNull()
    expect(readRemembered({ time: [hour(14, 1)] })).toBeNull()
    expect(
      readRemembered({ time: [hour(14, 1)], hourly: { precipitation: [] } }),
    ).toBeNull()
    expect(
      readRemembered({ time: [hour(14, 1)], hourly: { precipitation: ['a'] } }),
    ).toBeNull()
  })

  it('leaves the forecast as it is with nothing remembered', () => {
    const fresh = reply()
    expect(withRemembered(fresh.hourly, null, LATER)).toBe(fresh.hourly)
    expect(
      withRemembered(undefined, runToRemember(reply()), LATER),
    ).toBeUndefined()
  })
})

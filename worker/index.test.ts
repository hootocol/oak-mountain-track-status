import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteEnv } from './site'
import worker from './index'
import { fakeD1 } from './testing/fakeD1'
import { runAlerts } from './alerts'
import { runFenceWatch } from './fence'
import { EVERY_MINUTE_CRON } from './schedules'
import { runTrackDays } from './trackDays'

// The every-minute jobs, stood in for: only their order is tested here.
vi.mock('./alerts', () => ({ runAlerts: vi.fn() }))
vi.mock('./fence', () => ({ runFenceWatch: vi.fn() }))
vi.mock('./cameras', () => ({ runCameraReads: vi.fn(async () => {}) }))
vi.mock('./trackDays', () => ({ runTrackDays: vi.fn(async () => {}) }))
vi.mock('./rainMemory', () => ({ rememberForecast: vi.fn(async () => {}) }))
vi.mock('./measuredRain', () => ({ rememberMeasured: vi.fn(async () => {}) }))

let env: SiteEnv
let waited: Promise<unknown>[]
beforeEach(() => {
  env = { DB: fakeD1() } as unknown as SiteEnv
  waited = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

const run = async (cron: string, scheduledTime = Date.now()) => {
  worker.scheduled!({ cron, scheduledTime, noRetry: () => {} }, env, {
    waitUntil: (promise: Promise<unknown>) => waited.push(promise),
    passThroughOnException: () => {},
  } as unknown as ExecutionContext)
  await Promise.all(waited)
}

// The scheduled jobs' failures reach the admin page (user, 2026-12-16).
describe("the scheduled jobs' errors", () => {
  it('keeps a schedule it doesn’t know as an error', async () => {
    await run('7 7 7 7 *')
    const { results } = await env.DB.prepare(
      'SELECT what, reason FROM site_error',
    ).all()
    expect(results).toEqual([
      { what: 'Unknown schedule:', reason: '7 7 7 7 *' },
    ])
  })
})

// A fence alert goes the minute its clip is found, not the next (user,
// 2026-12-19); alerts are never sent by two runs at once.
describe('the every-minute run', () => {
  it('sends alerts again once the fence watch is done, never at the same time', async () => {
    const steps: string[] = []
    let sending = 0
    vi.mocked(runAlerts).mockImplementation(async () => {
      sending++
      steps.push(sending > 1 ? 'two sends at once' : 'alerts')
      await new Promise((resolve) => setTimeout(resolve, 5))
      sending--
    })
    vi.mocked(runFenceWatch).mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1))
      steps.push('fence')
    })
    await run(EVERY_MINUTE_CRON)
    expect(steps).toEqual(['alerts', 'fence', 'alerts'])
  })

  // A run started late in its minute still makes its quarter-hour look at
  // the rain (review, 2027-01-02).
  it('times the weather check by the minute the run was due', async () => {
    const due = Date.parse('2027-01-02T13:15:00Z')
    await run(EVERY_MINUTE_CRON, due)
    const [[, { now }]] = vi.mocked(runTrackDays).mock.calls
    expect(now!().getTime()).toBe(due)
  })
})

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SiteEnv } from './site'
import worker from './index'
import { fakeD1 } from './testing/fakeD1'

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

const run = async (cron: string) => {
  worker.scheduled!(
    { cron, scheduledTime: Date.now(), noRetry: () => {} },
    env,
    {
      waitUntil: (promise: Promise<unknown>) => waited.push(promise),
      passThroughOnException: () => {},
    } as unknown as ExecutionContext,
  )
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

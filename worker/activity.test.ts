import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ACTIVITY_DAYS,
  ACTIVITY_PATH,
  type SiteActivity,
} from '../shared/activity'
import { RELEASES } from '../shared/releases'
import { handle, type Env } from './api'
import type { GitHub } from './github'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// Noon at the track on Monday, December 14, 2026.
const NOW = new Date('2026-12-14T18:00:00Z')

let env: Env
let asked: string[]
const github = (pulls: () => Promise<string[]>): GitHub => ({
  file: async () => ({ url: 'https://github.com/example/issues/7' }),
  changes: async () => [],
  decide: async () => {
    throw new Error('not asked')
  },
  pullsOpened: async (since) => {
    asked.push(since)
    return pulls()
  },
})

beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  asked = []
})

afterEach(() => vi.restoreAllMocks())

const activity = async (helper: GitHub | undefined) =>
  (await (
    await handle(new Request(SITE + ACTIVITY_PATH), env, {
      now: () => NOW,
      weather: async () => null,
      github: helper,
    })
  ).json()) as SiteActivity

describe("the site's activity for the admin's Today (user, 2026-12-14)", () => {
  it('gives the last 14 days of releases and pull requests', async () => {
    const days = await activity(
      github(async () => ['2026-12-14T17:00:00Z', '2026-12-14T16:00:00Z']),
    )
    expect(days.pullsKnown).toBe(true)
    expect(days.days).toHaveLength(ACTIVITY_DAYS)
    expect(days.days[0].date).toBe('2026-12-01')
    expect(days.days.at(-1)).toEqual({
      date: '2026-12-14',
      releases: RELEASES.filter((release) => release.date === '2026-12-14')
        .length,
      pulls: 2,
    })
    // From the start of the first day in UTC, before it starts at the track.
    expect(asked).toEqual(['2026-12-01T00:00:00Z'])
  })

  it("gives the releases, and says the pull requests aren't known, when GitHub can't be asked", async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    for (const helper of [
      undefined,
      github(async () => {
        throw new Error('down')
      }),
    ]) {
      const days = await activity(helper)
      expect(days.pullsKnown).toBe(false)
      expect(days.days.every((day) => day.pulls === 0)).toBe(true)
      expect(days.days.some((day) => day.releases > 0)).toBe(true)
    }
    // Why GitHub couldn't be asked goes to the log, once it was tried.
    expect(warned).toHaveBeenCalledOnce()
    expect(String(warned.mock.calls[0])).toContain('down')
  })
})

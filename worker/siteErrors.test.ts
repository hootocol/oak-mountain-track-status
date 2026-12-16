import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ERROR_KEEP_DAYS,
  ERRORS_SHOWN,
  SITE_ERRORS_PATH,
  type SiteErrors,
} from '../shared/siteErrors'
import { ApiPath } from '../shared/apiPaths'
import { handle, type Env } from './api'
import { forgetOldErrors, noteError } from './siteErrors'
import { clearPath } from '../shared/siteErrors'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
const NOW = new Date('2026-12-16T18:00:30Z')
const minutesLater = (minutes: number) =>
  new Date(NOW.getTime() + minutes * 60_000)

let env: Env
let logged: unknown[][]
beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  logged = []
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    logged.push(args)
  })
})
afterEach(() => {
  vi.restoreAllMocks()
})

const call = (path: string, init: RequestInit = {}) =>
  handle(
    new Request(SITE + path, {
      ...init,
      headers: { Origin: SITE },
    }),
    env,
    { now: () => NOW, weather: async () => null },
  )
const errorsShown = async () =>
  ((await (await call(SITE_ERRORS_PATH)).json()) as SiteErrors).errors

describe("the site's errors, for the admin page (user, 2026-12-16)", () => {
  it('keeps each kind once, counted, with when it first and last happened', async () => {
    await noteError(
      env,
      "USA BMX's track list wasn't read:",
      new Error('503'),
      NOW,
    )
    await noteError(
      env,
      "USA BMX's track list wasn't read:",
      new Error('503'),
      minutesLater(5),
    )
    await noteError(
      env,
      'Weather check failed:',
      new Error('timeout'),
      minutesLater(1),
    )
    // The same kind with another reason (a new request id, another page):
    // still one line, with its newest reason (review, 2026-12-16).
    await noteError(
      env,
      "USA BMX's track list wasn't read:",
      new Error('502 req_123'),
      minutesLater(5),
    )
    expect(await errorsShown()).toEqual([
      {
        what: "USA BMX's track list wasn't read:",
        reason: '502 req_123',
        firstAt: '2026-12-16T18:00Z',
        lastAt: '2026-12-16T18:05Z',
        times: 3,
      },
      {
        what: 'Weather check failed:',
        reason: 'timeout',
        firstAt: '2026-12-16T18:01Z',
        lastAt: '2026-12-16T18:01Z',
        times: 1,
      },
    ])
  })

  it('still logs it, as before', async () => {
    await noteError(env, 'Weather check failed:', new Error('timeout'), NOW)
    expect(logged).toEqual([['Weather check failed:', 'timeout']])
  })

  it('keeps no phone numbers or emails, and no long reasons', async () => {
    await noteError(
      env,
      'No answer to a question:',
      new Error(`Call 205-555-0100 or a@b.com ${'x'.repeat(2000)}`),
      NOW,
    )
    const [shown] = await errorsShown()
    expect(shown.reason).toMatch(/^Call \[phone\] or \[email\] x/)
    expect(shown.reason.length).toBeLessThanOrEqual(500)
  })

  it('never throws, even for an error that has no words', async () => {
    await expect(
      noteError(env, 'Odd:', Object.create(null), NOW),
    ).resolves.toBeUndefined()
  })

  it('never throws, even when the error can’t be kept', async () => {
    const broken = {
      ...env,
      DB: {
        prepare: () => {
          throw new Error('D1 is down')
        },
      } as unknown as D1Database,
    }
    await expect(
      noteError(broken, 'Weather check failed:', new Error('timeout'), NOW),
    ).resolves.toBeUndefined()
    expect(logged).toContainEqual(['Weather check failed:', 'timeout'])
  })

  it(`forgets an error ${ERROR_KEEP_DAYS} days after it last happened`, async () => {
    await noteError(env, 'Old:', new Error('x'), NOW)
    await noteError(env, 'Recent:', new Error('x'), minutesLater(60 * 24 * 3))
    await forgetOldErrors(env, minutesLater(60 * 24 * ERROR_KEEP_DAYS + 1))
    expect((await errorsShown()).map(({ what }) => what)).toEqual(['Recent:'])
  })

  it('shows the newest ones, up to the most', async () => {
    for (let n = 0; n <= ERRORS_SHOWN; n++)
      await noteError(env, `Error ${n}:`, new Error('x'), minutesLater(n))
    const shown = await errorsShown()
    expect(shown).toHaveLength(ERRORS_SHOWN)
    expect(shown[0].what).toBe(`Error ${ERRORS_SHOWN}:`)
  })

  it('clears the ones the operator has seen, not ones since (review, 2026-12-16)', async () => {
    await noteError(env, 'Weather check failed:', new Error('timeout'), NOW)
    const [seen] = await errorsShown()
    await noteError(
      env,
      'Alerts weren’t sent:',
      new Error('x'),
      minutesLater(1),
    )
    const cleared = await call(clearPath(seen.lastAt), { method: 'DELETE' })
    expect(
      ((await cleared.json()) as SiteErrors).errors.map(({ what }) => what),
    ).toEqual(['Alerts weren’t sent:'])
  })

  it('clears nothing without the newest seen', async () => {
    await noteError(env, 'Weather check failed:', new Error('timeout'), NOW)
    expect((await call(SITE_ERRORS_PATH, { method: 'DELETE' })).status).toBe(
      400,
    )
    expect(
      (await call(clearPath('yesterday'), { method: 'DELETE' })).status,
    ).toBe(400)
    expect(await errorsShown()).toHaveLength(1)
  })

  it('is for the admin only', async () => {
    env.DEV_ADMIN_EMAIL = undefined
    expect((await call(SITE_ERRORS_PATH)).status).toBe(403)
    expect((await call(SITE_ERRORS_PATH, { method: 'DELETE' })).status).toBe(
      403,
    )
  })

  it('keeps a crash answering a request, and still fails it', async () => {
    const kept = fakeD1()
    env.DB = new Proxy(kept, {
      get: (db, key) =>
        key === 'prepare'
          ? (sql: string) => {
              if (sql.includes('site_error')) return db.prepare(sql)
              throw new Error('D1 is down')
            }
          : Reflect.get(db, key),
    })
    await expect(call(ApiPath.TRACK)).rejects.toThrow('D1 is down')
    const { results } = await kept
      .prepare('SELECT what, reason FROM site_error')
      .all()
    expect(results).toEqual([
      {
        what: `Something broke answering GET ${ApiPath.TRACK}:`,
        reason: 'D1 is down',
      },
    ])
  })
})

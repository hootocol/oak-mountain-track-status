import { beforeEach, describe, expect, it } from 'vitest'
import { ASK_PATH } from '../shared/ask'
import { MOTO_USE_PATH } from '../shared/motoUse'
import { Header } from '../shared/http'
import { VISIT_PATH } from '../shared/visits'
import { handle, type Deps, type Env } from './api'
import { forgetOldQuestions } from './questions'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// Noon at the track on Friday, December 18, 2026.
const NOON = new Date('2026-12-18T18:00:00Z')

let env: Env
let now: Date
const deps = (): Deps => ({
  now: () => now,
  ask: async () => 'Saturday, December 19.',
  weather: async () => null,
})

beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  now = NOON
})

/** Someone on their own phone: an address and a browser. */
const RIDER = { 'CF-Connecting-IP': '203.0.113.7', 'User-Agent': 'Phone' }
const SCRIPT = { 'CF-Connecting-IP': '198.51.100.9', 'User-Agent': 'curl/8' }

const ask = (
  question: string,
  who: Record<string, string>,
  fromSite: boolean,
) =>
  handle(
    new Request(SITE + ASK_PATH, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...who,
        // Every browser on the site adds its Origin; a careless script doesn't.
        ...(fromSite ? { Origin: SITE } : {}),
      },
      body: JSON.stringify({ question }),
    }),
    env,
    deps(),
  )

const visit = (who: Record<string, string>, phone?: string) =>
  handle(
    new Request(SITE + VISIT_PATH, {
      method: 'POST',
      headers: {
        ...who,
        Origin: SITE,
        ...(phone === undefined ? {} : { 'Content-Length': `${phone.length}` }),
      },
      body: phone,
    }),
    env,
    deps(),
  )

// oxlint-disable-next-line typescript/no-explicit-any
const use = async (): Promise<any> => {
  const response = await handle(new Request(SITE + MOTO_USE_PATH), env, deps())
  expect(response.status).toBe(200)
  return response.json()
}

const minute = (m: number) => new Date(NOON.getTime() + m * 60_000)

describe('who used Moto today, on the admin page (user, 2026-12-15)', () => {
  it('shows each person, most questions first, with their pace, site use and questions', async () => {
    await visit(RIDER)
    now = minute(0)
    expect((await ask('When is the next race?', RIDER, true)).status).toBe(200)
    for (const m of [1, 2]) {
      now = minute(m)
      await ask(`Question ${m}`, SCRIPT, false)
    }
    now = minute(3)
    await ask('Question 3', SCRIPT, false)

    const today = await use()
    expect(today.limits).toEqual({ visitor: 20, site: 300 })
    expect(today.siteAsks).toBe(4)
    expect(today.people).toEqual([
      {
        label: 'Person 1',
        asks: 3,
        questions: [
          {
            askedAt: '2026-12-18T18:01Z',
            question: 'Question 1',
            answer: 'Saturday, December 19.',
          },
          {
            askedAt: '2026-12-18T18:02Z',
            question: 'Question 2',
            answer: 'Saturday, December 19.',
          },
          {
            askedAt: '2026-12-18T18:03Z',
            question: 'Question 3',
            answer: 'Saturday, December 19.',
          },
        ],
        visits: 0,
        notFromSite: 3,
      },
      {
        label: 'Person 2',
        asks: 1,
        questions: [
          {
            askedAt: '2026-12-18T18:00Z',
            question: 'When is the next race?',
            answer: 'Saturday, December 19.',
          },
        ],
        visits: 1,
        notFromSite: 0,
      },
    ])
  })

  // Visits go by the phone's own number; an iPhone's address changes as it
  // comes and goes (user, 2026-12-22). Moto goes by the same number, so a
  // rider who opened the site isn't marked as never having opened it.
  it("counts a phone by its own number, matched to that phone's visits, at any address", async () => {
    const PHONE_ID = '0d7c1f0e-5a4b-4c3d-9e2f-1a2b3c4d5e6f'
    await visit(RIDER, PHONE_ID)
    const moved = {
      'CF-Connecting-IP': '2001:db8::7',
      'User-Agent': 'Phone',
      [Header.VISITOR_ID]: PHONE_ID,
    }
    await ask('When is the next race?', moved, true)
    await ask(
      'Is the track open?',
      { ...moved, 'CF-Connecting-IP': '192.0.2.4' },
      true,
    )
    const { people } = await use()
    expect(people).toHaveLength(1)
    expect(people[0]).toMatchObject({ asks: 2, visits: 1 })
  })

  it('goes by address and browser when what a phone sends is no number of its own', async () => {
    await ask('Q1', { ...RIDER, [Header.VISITOR_ID]: 'not a number' }, true)
    await ask('Q2', RIDER, true)
    expect((await use()).people).toHaveLength(1)
  })

  it('forgets whose questions were whose once the day is over (COPPA)', async () => {
    await ask('When is the next race?', RIDER, true)
    now = new Date('2026-12-19T18:00:00Z')
    await ask('Is the track open?', RIDER, true)
    const kept = await env.DB.prepare(
      'SELECT asked_date AS date, asker FROM question_asked ORDER BY id',
    ).all<{ date: string; asker: string | null }>()
    expect(kept.results.map((row) => [row.date, row.asker === null])).toEqual([
      ['2026-12-18', true],
      ['2026-12-19', false],
    ])
    expect((await use()).people).toHaveLength(1)
  })

  it('forgets them in the nightly tidy-up too, on a day nobody asks', async () => {
    await ask('When is the next race?', RIDER, true)
    await forgetOldQuestions(env, new Date('2026-12-19T06:00:00Z'))
    const kept = await env.DB.prepare('SELECT asker FROM question_asked').all<{
      asker: string | null
    }>()
    expect(kept.results).toEqual([{ asker: null }])
  })

  it('is for signed-in admins only', async () => {
    await ask('When is the next race?', RIDER, true)
    env = { ...env, DEV_ADMIN_EMAIL: undefined }
    const response = await handle(
      new Request(SITE + MOTO_USE_PATH),
      env,
      deps(),
    )
    expect(response.status).toBe(403)
    expect(await response.text()).not.toContain('next race')
  })
})

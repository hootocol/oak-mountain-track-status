import { beforeEach, describe, expect, it } from 'vitest'
import { RaceProblem } from '../shared/races'
import { TrackStatus } from '../shared/track'
import { ApiProblem, handle, type Env } from './api'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// Noon at the track on Friday, December 18, 2026.
const NOW = new Date('2026-12-18T18:00:00Z')

let env: Env

beforeEach(() => {
  // A local dev server signed in as the operator (see auth.ts).
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
})

function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const init: RequestInit = { method, headers: { ...headers } }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers = { 'Content-Type': 'application/json', ...headers }
  }
  return handle(new Request(SITE + path, init), env, { now: () => NOW })
}

// Test reads of the API's replies, checked by the assertions themselves.
// oxlint-disable-next-line typescript/no-explicit-any
async function json(response: Response | Promise<Response>): Promise<any> {
  return (await response).json()
}

const times = { practiceStart: '09:00', practiceEnd: '10:30' }

describe('the public track status', () => {
  it('has no status before the operator sets one', async () => {
    expect(await json(call('GET', '/api/track'))).toEqual({
      status: null,
      races: [],
    })
  })

  it('shows the last status set, and when', async () => {
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    expect((await json(call('GET', '/api/track'))).status).toEqual({
      status: TrackStatus.CLOSED_WET,
      changedAt: NOW.toISOString(),
    })
  })

  it('shows the latest status when there are several', async () => {
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    expect((await json(call('GET', '/api/track'))).status.status).toBe(
      TrackStatus.OPEN,
    )
  })

  it('lists races from today on, in date order', async () => {
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO race VALUES ('2026-12-12', '09:00', '10:30')",
      ),
      env.DB.prepare(
        "INSERT INTO race VALUES ('2027-01-09', '09:00', '10:30')",
      ),
      env.DB.prepare(
        "INSERT INTO race VALUES ('2026-12-18', '17:00', '18:00')",
      ),
    ])
    expect((await json(call('GET', '/api/track'))).races).toEqual([
      { date: '2026-12-18', practiceStart: '17:00', practiceEnd: '18:00' },
      { date: '2027-01-09', ...times },
    ])
  })

  it('keeps a log of closures', async () => {
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    expect(await json(call('GET', '/api/closures'))).toEqual({
      closures: [
        { reason: TrackStatus.CLOSED_WET, from: NOW.toISOString(), to: null },
      ],
    })
  })
})

describe('setting the status', () => {
  it('records who set it', async () => {
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    expect(
      await env.DB.prepare('SELECT changed_by FROM status_change').first(),
    ).toEqual({ changed_by: 'operator@example.com' })
  })

  it('takes only the three statuses', async () => {
    const response = await call('POST', '/admin/api/status', {
      status: 'practice_only',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: ApiProblem.STATUS })
  })
})

describe('scheduling races', () => {
  it('adds a race on each date picked, with the same times', async () => {
    const response = await call('POST', '/admin/api/races', {
      dates: ['2026-12-19', '2027-01-02'],
      ...times,
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      races: [
        { date: '2026-12-19', ...times },
        { date: '2027-01-02', ...times },
      ],
    })
  })

  it('changes the times of a race already on a date', async () => {
    await call('POST', '/admin/api/races', { dates: ['2026-12-19'], ...times })
    const { races } = await json(
      call('POST', '/admin/api/races', {
        dates: ['2026-12-19'],
        practiceStart: '08:30',
        practiceEnd: '10:00',
      }),
    )
    expect(races).toEqual([
      { date: '2026-12-19', practiceStart: '08:30', practiceEnd: '10:00' },
    ])
  })

  it('takes a race today but not one already past', async () => {
    expect(
      (
        await call('POST', '/admin/api/races', {
          dates: ['2026-12-18'],
          ...times,
        })
      ).status,
    ).toBe(200)
    const response = await call('POST', '/admin/api/races', {
      dates: ['2026-12-17'],
      ...times,
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: ApiProblem.PAST })
  })

  it("goes by the track's date late at night, not UTC's", async () => {
    // 11 pm at the track on December 18 is already December 19 in UTC.
    const lateNight = new Date('2026-12-19T05:00:00Z')
    const send = (method: string, path: string, body?: unknown) =>
      handle(
        new Request(SITE + path, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        env,
        { now: () => lateNight },
      )
    expect(
      (
        await send('POST', '/admin/api/races', {
          dates: ['2026-12-18'],
          ...times,
        })
      ).status,
    ).toBe(200)
    expect((await json(send('GET', '/api/track'))).races).toEqual([
      { date: '2026-12-18', ...times },
    ])
  })

  it('says what is wrong with the times, and adds nothing', async () => {
    const response = await call('POST', '/admin/api/races', {
      dates: ['2026-12-19'],
      practiceStart: '10:30',
      practiceEnd: '09:00',
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: RaceProblem.ORDER })
    expect((await json(call('GET', '/api/track'))).races).toEqual([])
  })

  it('needs real dates, at least one', async () => {
    for (const dates of [[], ['2026-02-30'], '2026-12-19', undefined]) {
      const response = await call('POST', '/admin/api/races', {
        dates,
        ...times,
      })
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: ApiProblem.DATES })
    }
  })

  it('removes a race', async () => {
    await call('POST', '/admin/api/races', {
      dates: ['2026-12-19', '2026-12-26'],
      ...times,
    })
    const response = await call('DELETE', '/admin/api/races/2026-12-19')
    expect(await response.json()).toEqual({
      races: [{ date: '2026-12-26', ...times }],
    })
  })

  it('says so when there is no race to remove', async () => {
    const response = await call('DELETE', '/admin/api/races/2026-12-19')
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({ error: ApiProblem.NO_RACE })
  })
})

describe('the admin API', () => {
  it('says who is signed in', async () => {
    expect(await json(call('GET', '/admin/api/me'))).toEqual({
      email: 'operator@example.com',
    })
  })

  it('refuses anyone not signed in, and changes nothing', async () => {
    env = { DB: env.DB }
    for (const [method, path, body] of [
      ['GET', '/admin/api/me'],
      ['POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET }],
      ['POST', '/admin/api/races', { dates: ['2026-12-19'], ...times }],
      ['DELETE', '/admin/api/races/2026-12-19'],
    ] as const) {
      const response = await call(method, path, body)
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ error: ApiProblem.SIGN_IN })
    }
    expect(await json(call('GET', '/api/track'))).toEqual({
      status: null,
      races: [],
    })
  })

  it('refuses changes sent from another site', async () => {
    const response = await call(
      'POST',
      '/admin/api/status',
      { status: TrackStatus.CLOSED_WET },
      { Origin: 'https://elsewhere.example' },
    )
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({ error: ApiProblem.ORIGIN })
    expect((await json(call('GET', '/api/track'))).status).toBeNull()
  })

  it('takes changes from its own pages', async () => {
    const response = await call(
      'POST',
      '/admin/api/status',
      { status: TrackStatus.CLOSED_WET },
      { Origin: SITE },
    )
    expect(response.status).toBe(200)
  })

  it('takes changes only as JSON', async () => {
    const response = await handle(
      new Request(SITE + '/admin/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ status: TrackStatus.CLOSED_WET }),
      }),
      env,
      { now: () => NOW },
    )
    expect(response.status).toBe(415)
    expect((await json(call('GET', '/api/track'))).status).toBeNull()
  })

  it('says so for JSON it cannot read', async () => {
    const response = await handle(
      new Request(SITE + '/admin/api/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{',
      }),
      env,
      { now: () => NOW },
    )
    expect(response.status).toBe(400)
  })
})

describe('routes', () => {
  it('answers 404 for an unknown route and 405 for a wrong method', async () => {
    expect((await call('GET', '/api/nope')).status).toBe(404)
    expect((await call('DELETE', '/api/track')).status).toBe(405)
    expect((await call('GET', '/admin/api/status')).status).toBe(405)
  })
})

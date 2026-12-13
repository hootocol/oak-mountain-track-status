import { beforeEach, describe, expect, it } from 'vitest'
import { PracticeProblem } from '../shared/practice'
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
      practice: null,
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
        "INSERT INTO race (race_date, practice_start, practice_end) VALUES ('2026-12-12', '09:00', '10:30')",
      ),
      env.DB.prepare(
        "INSERT INTO race (race_date, practice_start, practice_end) VALUES ('2027-01-09', '09:00', '10:30')",
      ),
      env.DB.prepare(
        "INSERT INTO race (race_date, practice_start, practice_end) VALUES ('2026-12-18', '17:00', '18:00')",
      ),
    ])
    expect((await json(call('GET', '/api/track'))).races).toEqual([
      {
        date: '2026-12-18',
        practiceStart: '17:00',
        practiceEnd: '18:00',
        clinic: null,
        name: null,
        fee: null,
      },
      { date: '2027-01-09', ...times, clinic: null, name: null, fee: null },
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

describe('announcing practice', () => {
  const tonight = { start: '17:00', end: '19:00' }

  it("announces today's practice, for the front page", async () => {
    const response = await call('POST', '/admin/api/practice', {
      isOn: true,
      ...tonight,
    })
    const practice = { date: '2026-12-18', ...tonight, isOn: true }
    expect(await response.json()).toEqual({ practice })
    expect((await json(call('GET', '/api/track'))).practice).toEqual(practice)
  })

  it('cancels it, keeping who said so', async () => {
    await call('POST', '/admin/api/practice', { isOn: true, ...tonight })
    await call('POST', '/admin/api/practice', { isOn: false, ...tonight })
    expect((await json(call('GET', '/api/track'))).practice.isOn).toBe(false)
    expect(
      await env.DB.prepare(
        'SELECT is_on, announced_at, announced_by FROM practice',
      ).first(),
    ).toEqual({
      is_on: 0,
      announced_at: NOW.toISOString(),
      announced_by: 'operator@example.com',
    })
  })

  it("takes back today's announcement, as if nothing was said", async () => {
    await env.DB.prepare(
      `INSERT INTO practice VALUES
       ('2026-12-15', '17:00', '19:00', 1, '2026-12-15T15:00:00Z', 'x')`,
    ).run()
    await call('POST', '/admin/api/practice', { isOn: true, ...tonight })
    const cleared = await call('DELETE', '/admin/api/practice')
    expect(cleared.status).toBe(200)
    expect(await cleared.json()).toEqual({ practice: null })
    expect((await json(call('GET', '/api/track'))).practice).toBeNull()
    // Other days' announcements stay.
    expect(
      await env.DB.prepare('SELECT practice_date FROM practice').all(),
    ).toMatchObject({ results: [{ practice_date: '2026-12-15' }] })
  })

  it("goes by the track's date late at night, not UTC's", async () => {
    // 9 pm at the track on December 18 is already December 19 in UTC.
    const lateNight = () => new Date('2026-12-19T03:00:00Z')
    const send = (method: string, path: string, body?: unknown) =>
      handle(
        new Request(SITE + path, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
        env,
        { now: lateNight },
      )
    const { practice } = await json(
      send('POST', '/admin/api/practice', { isOn: false, ...tonight }),
    )
    expect(practice.date).toBe('2026-12-18')
    expect((await json(send('GET', '/api/track'))).practice).toEqual(practice)
  })

  it("shows only today's practice", async () => {
    await env.DB.prepare(
      `INSERT INTO practice VALUES
       ('2026-12-15', '17:00', '19:00', 1, '2026-12-15T15:00:00Z', 'x')`,
    ).run()
    expect((await json(call('GET', '/api/track'))).practice).toBeNull()
  })

  it('needs on or off, and real times', async () => {
    const off = await call('POST', '/admin/api/practice', {
      isOn: 'yes',
      ...tonight,
    })
    expect(off.status).toBe(400)
    expect(await off.json()).toEqual({ error: ApiProblem.PRACTICE })
    const late = await call('POST', '/admin/api/practice', {
      isOn: true,
      start: '19:00',
      end: '17:00',
    })
    expect(late.status).toBe(400)
    expect(await late.json()).toEqual({ error: PracticeProblem.ORDER })
    expect((await json(call('GET', '/api/track'))).practice).toBeNull()
  })
})

describe('scheduling races', () => {
  it('adds a clinic before practice & registration', async () => {
    const clinic = { start: '08:00', end: '09:00' }
    const { races } = await json(
      call('POST', '/admin/api/races', {
        dates: ['2026-12-19'],
        ...times,
        clinic,
      }),
    )
    expect(races).toEqual([
      { date: '2026-12-19', ...times, clinic, name: null, fee: null },
    ])
    expect((await json(call('GET', '/api/track'))).races[0].clinic).toEqual(
      clinic,
    )
  })

  it('takes a race without a clinic again', async () => {
    const clinic = { start: '08:00', end: '09:00' }
    await call('POST', '/admin/api/races', {
      dates: ['2026-12-19'],
      ...times,
      clinic,
    })
    const { races } = await json(
      call('POST', '/admin/api/races', {
        dates: ['2026-12-19'],
        ...times,
        clinic: null,
        name: null,
        fee: null,
      }),
    )
    expect(races[0].clinic).toBeNull()
  })

  it("keeps a race's name and entry fee", async () => {
    const { races } = await json(
      call('POST', '/admin/api/races', {
        dates: ['2026-12-19'],
        ...times,
        name: 'Gold Cup',
        fee: 35,
      }),
    )
    expect(races[0]).toMatchObject({ name: 'Gold Cup', fee: 35 })
    const [race] = (await json(call('GET', '/api/track'))).races
    expect(race).toMatchObject({ name: 'Gold Cup', fee: 35 })
    const again = await json(
      call('POST', '/admin/api/races', { dates: ['2026-12-19'], ...times }),
    )
    expect(again.races[0]).toMatchObject({ name: null, fee: null })
  })

  it('keeps free entry as free, not as no fee', async () => {
    const { races } = await json(
      call('POST', '/admin/api/races', {
        dates: ['2026-12-19'],
        ...times,
        fee: 0,
      }),
    )
    expect(races[0].fee).toBe(0)
  })

  it('trims the name', async () => {
    const { races } = await json(
      call('POST', '/admin/api/races', {
        dates: ['2026-12-19'],
        ...times,
        name: '  Gold Cup ',
      }),
    )
    expect(races[0].name).toBe('Gold Cup')
  })

  it('says what is wrong with a name or fee, and adds nothing', async () => {
    for (const [details, problem] of [
      [{ name: ' ' }, RaceProblem.NAME],
      [{ fee: 10.5 }, RaceProblem.FEE],
      [{ fee: -5 }, RaceProblem.FEE],
    ] as const) {
      const response = await call('POST', '/admin/api/races', {
        dates: ['2026-12-19'],
        ...times,
        ...details,
      })
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: problem })
    }
    expect((await json(call('GET', '/api/track'))).races).toEqual([])
  })

  it('says what is wrong with the clinic, and adds nothing', async () => {
    const response = await call('POST', '/admin/api/races', {
      dates: ['2026-12-19'],
      ...times,
      clinic: { start: '08:30', end: '09:30' },
    })
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: RaceProblem.CLINIC_BEFORE })
    expect((await json(call('GET', '/api/track'))).races).toEqual([])
  })

  it('adds a race on each date picked, with the same times', async () => {
    const response = await call('POST', '/admin/api/races', {
      dates: ['2026-12-19', '2027-01-02'],
      ...times,
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      races: [
        { date: '2026-12-19', ...times, clinic: null, name: null, fee: null },
        { date: '2027-01-02', ...times, clinic: null, name: null, fee: null },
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
      {
        date: '2026-12-19',
        practiceStart: '08:30',
        practiceEnd: '10:00',
        clinic: null,
        name: null,
        fee: null,
      },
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
      { date: '2026-12-18', ...times, clinic: null, name: null, fee: null },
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
      races: [
        { date: '2026-12-26', ...times, clinic: null, name: null, fee: null },
      ],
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
      [
        'POST',
        '/admin/api/practice',
        { isOn: true, start: '17:00', end: '19:00' },
      ],
      ['DELETE', '/admin/api/races/2026-12-19'],
    ] as const) {
      const response = await call(method, path, body)
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ error: ApiProblem.SIGN_IN })
    }
    expect(await json(call('GET', '/api/track'))).toEqual({
      status: null,
      races: [],
      practice: null,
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

describe('the race calendar riders subscribe to', () => {
  const race = (date: string) =>
    env.DB.prepare(
      `INSERT INTO race (race_date, practice_start, practice_end) VALUES ('${date}', '09:00', '10:30')`,
    )

  it('has the races from a year back on, so past ones stay on calendars', async () => {
    await env.DB.batch([
      race('2025-12-17'),
      race('2025-12-18'),
      race('2027-01-09'),
    ])
    const response = await call('GET', '/calendar.ics')
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe(
      'text/calendar; charset=utf-8',
    )
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=300')
    const calendar = await response.text()
    expect(calendar).not.toContain('UID:race-2025-12-17@bmxtrackstatus.com')
    expect(calendar).toContain('UID:race-2025-12-18@bmxtrackstatus.com')
    expect(calendar).toContain('UID:race-2027-01-09@bmxtrackstatus.com')
    expect(calendar).toContain(`URL:${SITE}/schedule`)
  })

  it('gives one race, to add to a calendar once', async () => {
    await env.DB.batch([race('2027-01-09'), race('2027-01-23')])
    const response = await call('GET', '/calendar/2027-01-09.ics')
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe(
      'text/calendar; charset=utf-8',
    )
    expect(response.headers.get('Content-Disposition')).toBe(
      'attachment; filename="oak-mountain-bmx-race-2027-01-09.ics"',
    )
    const calendar = await response.text()
    expect(calendar.match(/BEGIN:VEVENT/g)).toHaveLength(1)
    expect(calendar).toContain('UID:race-2027-01-09@bmxtrackstatus.com')
  })

  it('says so when there is no race that day', async () => {
    // A race after the date asked for isn't that day's.
    await env.DB.batch([race('2027-01-09'), race('2027-01-23')])
    expect((await call('GET', '/calendar/2027-01-10.ics')).status).toBe(404)
    expect((await call('GET', '/calendar/soon.ics')).status).toBe(404)
  })

  it('answers a check before a download, as some calendars send', async () => {
    const response = await call('HEAD', '/calendar.ics')
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Type')).toBe(
      'text/calendar; charset=utf-8',
    )
  })

  it('only answers GET', async () => {
    expect((await call('POST', '/calendar.ics')).status).toBe(405)
    expect((await call('POST', '/calendar/2027-01-09.ics')).status).toBe(405)
  })
})

describe('routes', () => {
  it('answers 404 for an unknown route and 405 for a wrong method', async () => {
    expect((await call('GET', '/api/nope')).status).toBe(404)
    expect((await call('DELETE', '/api/track')).status).toBe(405)
    expect((await call('GET', '/admin/api/status')).status).toBe(405)
  })
})

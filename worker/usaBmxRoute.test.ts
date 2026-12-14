import { beforeEach, describe, expect, it } from 'vitest'
import {
  MOST_SENT,
  USA_BMX_RACES_PATH,
  UsaBmxProblem,
  type UsaBmxRace,
} from '../shared/usaBmxRequests'
import { handle, type Env } from './api'
import { fakeD1 } from './testing/fakeD1'
import { KeyRefused, WrongTrack, type UsaBmxAdmin } from './usaBmxAdmin'

// Sending the track's local races to USA BMX from the Races tab (user,
// 2026-12-14; PLAN D41).
const SITE = 'http://localhost:5173'
// Noon at the track on Monday, December 14, 2026.
const NOW = new Date('2026-12-14T18:00:00Z')

let env: Env
/** USA BMX's admin, as the tests start it. */
let onUsaBmx: Set<string>
let added: UsaBmxRace[]
let readFrom: string[]
let track: 'oak' | 'other'
let failOn: string | null
let usaBmx: UsaBmxAdmin | undefined

beforeEach(async () => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  onUsaBmx = new Set(['2027-03-06'])
  added = []
  readFrom = []
  track = 'oak'
  failOn = null
  usaBmx = {
    async checkTrack() {
      if (track !== 'oak') throw new WrongTrack()
    },
    async datesFrom(from) {
      readFrom.push(from)
      return new Set(onUsaBmx)
    },
    async addLocalRace(race) {
      if (race.date === failOn) throw new Error('USA BMX answered 500.')
      added.push(race)
      onUsaBmx.add(race.date)
    },
  }
  for (const [date, points, state] of [
    ['2026-12-12', 1, 'on'], // past
    ['2027-03-06', 1, 'on'], // already on USA BMX
    ['2027-03-13', 1, 'on'],
    ['2027-03-20', 1, 'cancelled'],
    ['2027-03-27', 1, 'on'],
    ['2027-05-22', 3, 'on'], // the Gold Cup: not a local race
  ] as const)
    await env.DB.prepare(
      `INSERT INTO race (race_date, practice_start, practice_end, points, state)
       VALUES (?, '12:00', '13:30', ?, ?)`,
    )
      .bind(date, points, state)
      .run()
})

const call = (body?: unknown) =>
  handle(
    new Request(
      SITE + USA_BMX_RACES_PATH,
      body === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: SITE },
            body: JSON.stringify(body),
          },
    ),
    env,
    { now: () => NOW, weather: async () => null, usaBmx },
  )
const errorOf = async (response: Response) =>
  ((await response.json()) as { error: string }).error

const MARCH_13 = {
  date: '2027-03-13',
  registrationStart: '12:00 PM',
  registrationEnd: '1:30 PM',
}

describe('the local races not on USA BMX yet', () => {
  it('lists each single-point race still on, ahead, that USA BMX lacks', async () => {
    const response = await call()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      missing: [MARCH_13, { ...MARCH_13, date: '2027-03-27' }],
    })
    expect(readFrom).toEqual(['2026-12-15'])
  })

  it("says sending isn't set up without the USA BMX key", async () => {
    usaBmx = undefined
    const response = await call()
    expect(response.status).toBe(503)
    expect(await errorOf(response)).toBe(UsaBmxProblem.NOT_SET_UP)
  })

  it("says so when USA BMX can't be reached", async () => {
    usaBmx!.datesFrom = async () => {
      throw new Error('timed out')
    }
    const response = await call()
    expect(response.status).toBe(502)
    expect(await errorOf(response)).toBe(UsaBmxProblem.UNREACHABLE)
  })

  it("says when USA BMX doesn't take the key", async () => {
    usaBmx!.datesFrom = async () => {
      throw new KeyRefused()
    }
    const response = await call()
    expect(response.status).toBe(502)
    expect(await errorOf(response)).toBe(UsaBmxProblem.KEY_REFUSED)
  })

  it('is for the signed-in admin only', async () => {
    env.DEV_ADMIN_EMAIL = undefined
    expect((await call()).status).toBe(403)
  })
})

describe('sending them', () => {
  it('sends the races picked that are still missing, and says which went', async () => {
    const response = await call({
      dates: ['2027-03-13', '2027-03-27', '2027-03-06', '2027-03-20'],
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      sent: ['2027-03-13', '2027-03-27'],
      failed: null,
    })
    expect(added).toEqual([MARCH_13, { ...MARCH_13, date: '2027-03-27' }])
  })

  it('sends only the ones picked', async () => {
    await call({ dates: ['2027-03-27'] })
    expect(added.map(({ date }) => date)).toEqual(['2027-03-27'])
  })

  it('stops at the first that fails, saying which, and keeps what went', async () => {
    failOn = '2027-03-13'
    expect(
      await (await call({ dates: ['2027-03-13', '2027-03-27'] })).json(),
    ).toEqual({ sent: [], failed: '2027-03-13' })
    failOn = '2027-03-27'
    expect(
      await (await call({ dates: ['2027-03-13', '2027-03-27'] })).json(),
    ).toEqual({ sent: ['2027-03-13'], failed: '2027-03-27' })
  })

  it("sends nothing when USA BMX's key isn't set to Oak Mountain", async () => {
    track = 'other'
    const response = await call({ dates: ['2027-03-13'] })
    expect(response.status).toBe(409)
    expect(await errorOf(response)).toBe(UsaBmxProblem.WRONG_TRACK)
    expect(added).toEqual([])
  })

  it('turns away a list that isn’t dates, is empty, or is too long', async () => {
    for (const dates of [
      undefined,
      [],
      ['next week'],
      [3],
      Array.from({ length: MOST_SENT + 1 }, () => '2027-03-13'),
    ]) {
      const response = await call({ dates })
      expect(response.status).toBe(400)
      expect(await errorOf(response)).toBe(UsaBmxProblem.BAD_DATES)
    }
    expect(added).toEqual([])
  })
})

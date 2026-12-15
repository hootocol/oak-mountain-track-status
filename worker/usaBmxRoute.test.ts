import { beforeEach, describe, expect, it } from 'vitest'
import {
  MOST_SENT,
  USA_BMX_CANCEL_PATH,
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
/** USA BMX's admin, as the tests start it: its races by date, with ids. */
let onUsaBmx: Map<string, number>
let added: UsaBmxRace[]
let cancelled: number[]
let readFrom: string[]
/** Which track USA BMX's key is set to, or that the key is turned away. */
let track: 'oak' | 'other' | 'refused'
let failOn: string | null
let usaBmx: UsaBmxAdmin | undefined

beforeEach(async () => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  onUsaBmx = new Map([
    ['2027-03-06', 106],
    // On USA BMX, not here: none that day, and one cancelled here.
    ['2027-04-03', 403],
    ['2027-03-20', 320],
    // Past: not for this.
    ['2026-12-12', 1212],
  ])
  added = []
  cancelled = []
  readFrom = []
  track = 'oak'
  failOn = null
  usaBmx = {
    async checkTrack() {
      if (track === 'refused') throw new KeyRefused()
      if (track !== 'oak') throw new WrongTrack()
    },
    async racesFrom(from) {
      readFrom.push(from)
      return [...onUsaBmx]
        .filter(([date]) => date >= from)
        .map(([date, id]) => ({ id, date }))
    },
    async addLocalRace(race) {
      if (race.date === failOn) throw new Error('USA BMX answered 500.')
      added.push(race)
      onUsaBmx.set(race.date, 1)
    },
    async cancelRace(id) {
      const date = [...onUsaBmx].find(([, has]) => has === id)?.[0]
      if (date === failOn) throw new Error('USA BMX answered 500.')
      cancelled.push(id)
      onUsaBmx.delete(date!)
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

const call = (body?: unknown, path: string = USA_BMX_RACES_PATH) =>
  handle(
    new Request(
      SITE + path,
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
      // And the other way (user, 2026-12-15): on USA BMX, ahead, with no
      // race still on here, whatever its points.
      extra: ['2027-03-20', '2027-04-03'],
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
    usaBmx!.racesFrom = async () => {
      throw new Error('timed out')
    }
    const response = await call()
    expect(response.status).toBe(502)
    expect(await errorOf(response)).toBe(UsaBmxProblem.UNREACHABLE)
  })

  it("says when USA BMX doesn't take the key", async () => {
    usaBmx!.racesFrom = async () => {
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

  it('says only which failed when USA BMX turns away one race, not the key', async () => {
    usaBmx!.cancelRace = async () => {
      throw new KeyRefused()
    }
    expect(
      await (await call({ dates: ['2027-04-03'] }, USA_BMX_CANCEL_PATH)).json(),
    ).toEqual({
      cancelled: [],
      failed: '2027-04-03',
    })
  })

  it("doesn't offer to cancel one it couldn't", async () => {
    usaBmx!.racesFrom = async () => [
      { id: null, date: '2027-04-03' },
      { id: 410, date: '2027-04-10' },
    ]
    const listed = (await (await call()).json()) as { extra: string[] }
    expect(listed.extra).toEqual(['2027-04-10'])
  })

  it('says when USA BMX turns the key away while sending', async () => {
    usaBmx!.addLocalRace = async () => {
      track = 'refused'
      throw new KeyRefused()
    }
    const response = await call({ dates: ['2027-03-13'] })
    expect(response.status).toBe(502)
    expect(await errorOf(response)).toBe(UsaBmxProblem.KEY_REFUSED)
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

describe('cancelling on USA BMX a race not here (user, 2026-12-15)', () => {
  const cancel = (dates: unknown) => call({ dates }, USA_BMX_CANCEL_PATH)

  it('cancels the races picked that USA BMX has and this calendar has not', async () => {
    const response = await cancel(['2027-04-03', '2027-03-20'])
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      cancelled: ['2027-03-20', '2027-04-03'],
      failed: null,
    })
    expect(cancelled).toEqual([320, 403])
  })

  it("never cancels one whose id USA BMX didn't give", async () => {
    usaBmx!.racesFrom = async () => [{ id: null, date: '2027-04-03' }]
    expect(await (await cancel(['2027-04-03'])).json()).toEqual({
      cancelled: [],
      failed: null,
    })
    expect(cancelled).toEqual([])
  })

  it('says when USA BMX turns the key away, not just which failed', async () => {
    usaBmx!.cancelRace = async () => {
      track = 'refused'
      throw new KeyRefused()
    }
    const response = await cancel(['2027-04-03'])
    expect(response.status).toBe(502)
    expect(await errorOf(response)).toBe(UsaBmxProblem.KEY_REFUSED)
  })

  it('cancels only by POST', async () => {
    const response = await handle(
      new Request(SITE + USA_BMX_CANCEL_PATH),
      env,
      { now: () => NOW, weather: async () => null, usaBmx },
    )
    expect(response.status).toBe(405)
  })

  it('never cancels the day a past race was postponed to', async () => {
    await env.DB.prepare(
      `INSERT INTO race (race_date, practice_start, practice_end, points, state, postponed_to)
       VALUES ('2026-12-05', '12:00', '13:30', 1, 'postponed', '2027-01-09')`,
    ).run()
    onUsaBmx.set('2027-01-09', 109)
    const listed = (await (await call()).json()) as { extra: string[] }
    expect(listed.extra).not.toContain('2027-01-09')
    expect(await (await cancel(['2027-01-09'])).json()).toEqual({
      cancelled: [],
      failed: null,
    })
    expect(cancelled).toEqual([])
  })

  it('never cancels one still on here, or one past', async () => {
    const response = await cancel(['2027-03-06', '2026-12-12', '2027-03-13'])
    expect(await response.json()).toEqual({ cancelled: [], failed: null })
    expect(cancelled).toEqual([])
  })

  it('stops at the first that fails, saying which', async () => {
    failOn = '2027-04-03'
    expect(await (await cancel(['2027-03-20', '2027-04-03'])).json()).toEqual({
      cancelled: ['2027-03-20'],
      failed: '2027-04-03',
    })
  })

  it("cancels nothing when USA BMX's key isn't set to Oak Mountain", async () => {
    track = 'other'
    const response = await cancel(['2027-04-03'])
    expect(response.status).toBe(409)
    expect(cancelled).toEqual([])
  })

  it('turns away a list that isn’t dates, and anyone but the admin', async () => {
    for (const dates of [undefined, [], ['soon']]) {
      const response = await cancel(dates)
      expect(response.status).toBe(400)
      expect(await errorOf(response)).toBe(UsaBmxProblem.BAD_CANCEL)
    }
    env.DEV_ADMIN_EMAIL = undefined
    expect((await cancel(['2027-04-03'])).status).toBe(403)
    expect(cancelled).toEqual([])
  })
})

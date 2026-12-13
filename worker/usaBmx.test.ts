import { beforeEach, describe, expect, it } from 'vitest'
import { EVENT_STATES } from '../shared/usaBmxEvents'
import type { Env } from './api'
import { fakeD1 } from './testing/fakeD1'
import {
  PAGES_PER_RUN,
  otherRaces,
  runEventReads,
  type FetchEventPage,
} from './usaBmx'

/** At the track (Central time, December), on a day. */
const at = (time: string, date = '2026-12-18') =>
  new Date(`${date}T${time}:00-06:00`)

const item = (id: number, state: string, date = '2026-12-19') => ({
  id,
  series_race_type: 'Local Race',
  name: 'Local Race',
  category: null,
  begins_on: `${date}T00:00:00.000Z`,
  ends_on: `${date}T00:00:00.000Z`,
  track_name: `Track ${id}`,
  track_city: 'Town',
  track_state_abbreviation: state,
  track_latitude: '34',
  track_longitude: '-85',
  br_signup_start_time: null,
  br_race_start_time: null,
  br_entry_fee: null,
})

let env: Env
/** Each state's races on the list, by state. */
let list: Record<string, ReturnType<typeof item>[]>
let asked: string[]
let failing: boolean

const fetchPage: FetchEventPage = async (state, page) => {
  asked.push(`${state} ${page}`)
  if (failing) throw new Error('USA BMX is down')
  const all = list[state] ?? []
  return {
    data: {
      items: all.slice((page - 1) * 5, page * 5),
      total_records: all.length,
    },
  }
}

const run = (when: Date) => runEventReads(env, { now: () => when, fetchPage })

/** Runs every minute from 1 AM until the reads stop. */
async function readAll(date = '2026-12-18') {
  for (let minute = 0; minute < 60; minute++)
    await run(at(`01:${String(minute).padStart(2, '0')}`, date))
}

const ids = async (date = '2026-12-18') =>
  (await otherRaces(env, date))?.events.map((event) => event.id) ?? null

beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  list = {}
  asked = []
  failing = false
})

describe("reading USA BMX's event list (user, 2026-12-13)", () => {
  it('reads each nearby state, every page, once a day in the small hours', async () => {
    list = {
      AL: [item(1, 'AL'), item(2, 'AL')],
      // 7 races: two pages.
      GA: [1, 2, 3, 4, 5, 6, 7].map((n) => item(100 + n, 'GA')),
    }
    await run(at('00:59'))
    expect(asked).toEqual([])
    await readAll()
    expect(asked).toEqual([
      'AL 1',
      'GA 1',
      'GA 2',
      ...EVENT_STATES.slice(2).map((state) => `${state} 1`),
    ])
    expect(await ids()).toEqual([1, 2, 101, 102, 103, 104, 105, 106, 107])
    expect((await otherRaces(env, '2026-12-18'))?.readOn).toBe('2026-12-18')
    // Read through today: no more until tomorrow.
    asked = []
    await run(at('03:00'))
    await run(at('12:00'))
    expect(asked).toEqual([])
  })

  it(`reads at most ${PAGES_PER_RUN} pages a run, and goes on where it left off`, async () => {
    list = { AL: Array.from({ length: 60 }, (_, n) => item(n + 1, 'AL')) }
    await run(at('01:00'))
    expect(asked).toHaveLength(PAGES_PER_RUN)
    await run(at('01:01'))
    expect(asked.slice(PAGES_PER_RUN, PAGES_PER_RUN + 1)).toEqual([
      `AL ${PAGES_PER_RUN + 1}`,
    ])
  })

  it("is null until it's been read through once", async () => {
    expect(await otherRaces(env, '2026-12-18')).toBeNull()
    list = { AL: [item(1, 'AL')] }
    await run(at('01:00'))
    expect(await otherRaces(env, '2026-12-18')).toBeNull()
  })

  it('drops a race once two reads in a row miss it: one miss may be pages shifting mid-read', async () => {
    const day = '2026-12-26'
    list = { AL: [item(1, 'AL', day), item(2, 'AL', day)] }
    await readAll('2026-12-18')
    list = { AL: [item(2, 'AL', day), item(3, 'AL', day)] }
    await readAll('2026-12-19')
    expect(await ids('2026-12-19')).toEqual([1, 2, 3])
    await readAll('2026-12-20')
    expect(await ids('2026-12-20')).toEqual([2, 3])
  })

  it('gives no past races, but keeps past Gold Cup races a year, so a moved one never falls back to its announced date', async () => {
    list = {
      TN: [
        { ...item(1, 'TN'), series_race_type: 'Gold Cup Qualifier' },
        item(2, 'TN'),
      ],
    }
    await readAll('2026-12-18')
    list = {}
    expect(await ids('2026-12-20')).toEqual([1])
    // The list stops showing races once they're past.
    list = { AL: [item(5, 'AL', '2027-12-30')] }
    await readAll('2026-12-20')
    await readAll('2026-12-21')
    expect(await ids('2026-12-21')).toEqual([1, 5])
    await readAll('2027-12-20')
    await readAll('2027-12-21')
    expect(await ids('2027-12-21')).toEqual([5])
  })

  it('keeps a two-day Gold Cup race on its second day, once the list stops showing it', async () => {
    list = {
      TN: [
        {
          ...item(1, 'TN', '2026-12-19'),
          series_race_type: 'Gold Cup Qualifier',
          ends_on: '2026-12-20T00:00:00.000Z',
        },
      ],
      AL: [item(5, 'AL', '2027-01-30')],
    }
    await readAll('2026-12-18')
    list = { AL: [item(5, 'AL', '2027-01-30')] }
    await readAll('2026-12-19')
    await readAll('2026-12-20')
    expect(await ids('2026-12-20')).toEqual([1, 5])
  })

  it('keeps the races it has when a read sees under half of them: the list may have broken, not emptied', async () => {
    const day = '2026-12-26'
    list = { AL: [1, 2, 3, 4, 5, 6].map((n) => item(n, 'AL', day)) }
    await readAll('2026-12-18')
    list = { AL: [item(1, 'AL', day), item(2, 'AL', day)] }
    await expect(readAll('2026-12-19')).rejects.toThrow(
      "USA BMX's event list showed 2 of 6 races",
    )
    expect(await ids('2026-12-19')).toEqual([1, 2, 3, 4, 5, 6])
    // Read through all the same: it doesn't try again all night.
    asked = []
    await run(at('03:00', '2026-12-19'))
    expect(asked).toEqual([])
  })

  it("stays well inside the free plan's 50 database queries a run", async () => {
    list = { AL: Array.from({ length: 60 }, (_, n) => item(n + 1, 'AL')) }
    let queries = 0
    const prepare = env.DB.prepare.bind(env.DB)
    env.DB.prepare = ((sql: string) => {
      queries++
      return prepare(sql)
    }) as typeof env.DB.prepare
    await run(at('01:00'))
    expect(asked).toHaveLength(PAGES_PER_RUN)
    expect(queries).toBeLessThanOrEqual(25)
  })

  it("keeps yesterday's races, and when they were read, while today's read fails", async () => {
    list = { AL: [item(1, 'AL', '2026-12-26')] }
    await readAll()
    failing = true
    await expect(run(at('01:00', '2026-12-19'))).rejects.toThrow(
      'USA BMX is down',
    )
    expect(await otherRaces(env, '2026-12-19')).toMatchObject({
      readOn: '2026-12-18',
      events: [{ id: 1 }],
    })
  })

  it("stops, and says so, when the list isn't the shape it was", async () => {
    await expect(
      runEventReads(env, {
        now: () => at('01:00'),
        fetchPage: async () => ({
          message: 'page_limit must not be greater than 5',
        }),
      }),
    ).rejects.toThrow("USA BMX's event list wasn't the shape it was")
  })

  it('keeps a race that changed, as the list has it now', async () => {
    list = { AL: [item(1, 'AL', '2026-12-26')] }
    await readAll()
    list = { AL: [item(1, 'AL', '2027-01-02')] }
    await readAll('2026-12-19')
    expect((await otherRaces(env, '2026-12-19'))?.events).toMatchObject([
      { id: 1, from: '2027-01-02', to: '2027-01-02', track: 'Track 1' },
    ])
  })
})

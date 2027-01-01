import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  OBSERVATIONS_PAGE,
  RAIN_STATIONS,
  type RainStation,
} from '../shared/measuredRain'
import { RAIN_MEMORY_PATH } from '../shared/rainMemory'
import { handle, type Env } from './api'
import {
  fetchStation as fetchStationLive,
  readMeasuredRain,
  rememberMeasured,
} from './measuredRain'
import { fakeD1 } from './testing/fakeD1'

/** Noon at the track on Monday, December 14 (UTC-6). */
const NOW = new Date('2026-12-14T18:00:00Z')
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000)

/** A station's report at a UTC time, with its last hour's rain in mm. */
const report = (timestamp: string, mm: number | null) => ({
  properties: {
    timestamp,
    rawMessage: 'KEET 141253Z AUTO',
    precipitationLastHour: { value: mm },
  },
})

let env: Env
let asked: { station: RainStation; since: Date }[]
let replies: Partial<Record<RainStation, unknown>>
const fetchStation = async (station: RainStation, since: Date) => {
  asked.push({ station, since })
  const reply = replies[station]
  if (reply instanceof Error) throw reply
  return reply
}
const askedOf = (station: RainStation) =>
  asked.filter((a) => a.station === station)

beforeEach(() => {
  env = { DB: fakeD1() } as unknown as Env
  asked = []
  replies = {
    // Alabaster: a little rain in the hour ending 1 PM UTC; Birmingham more.
    KEET: { features: [report('2026-12-14T12:53:00+00:00', 0.3)] },
    KBHM: {
      features: [
        report('2026-12-14T12:53:00+00:00', 1.27),
        report('2026-12-14T13:53:00+00:00', null),
      ],
    },
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('rain measured near the track (user, 2026-12-14)', () => {
  it("keeps both stations' hours, and gives each hour the higher", async () => {
    await rememberMeasured(env, NOW, fetchStation)
    expect(asked.map((a) => a.station)).toEqual([...RAIN_STATIONS])
    expect(await readMeasuredRain(env, NOW)).toEqual({
      time: ['2026-12-14T13:00Z', '2026-12-14T14:00Z'],
      inches: [0.05, 0],
    })
  })

  it('asks for the last 2 days at first, then from a little before the last read', async () => {
    await rememberMeasured(env, NOW, fetchStation)
    expect(asked[0].since).toEqual(minutes(-2 * 24 * 60))
    asked = []
    await rememberMeasured(env, minutes(15), fetchStation)
    expect(asked[0].since).toEqual(minutes(-120))
  })

  it('looks every 15 minutes, not every minute', async () => {
    await rememberMeasured(env, NOW, fetchStation)
    await rememberMeasured(env, minutes(14), fetchStation)
    expect(asked).toHaveLength(RAIN_STATIONS.length)
    await rememberMeasured(env, minutes(15), fetchStation)
    expect(asked).toHaveLength(2 * RAIN_STATIONS.length)
  })

  it("keeps the other station's hours when one can't be read", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    replies.KBHM = new Error('Down')
    await rememberMeasured(env, NOW, fetchStation)
    expect(await readMeasuredRain(env, NOW)).toEqual({
      time: ['2026-12-14T13:00Z'],
      inches: [0.012],
    })
  })

  // Review, 2026-12-14: a station down mustn't be asked every minute.
  it('tries a station that is down again in 15 minutes, not every minute', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    replies.KEET = new Error('Down')
    replies.KBHM = new Error('Down')
    await rememberMeasured(env, NOW, fetchStation)
    await rememberMeasured(env, minutes(1), fetchStation)
    expect(asked).toHaveLength(RAIN_STATIONS.length)
    await rememberMeasured(env, minutes(15), fetchStation)
    expect(asked).toHaveLength(2 * RAIN_STATIONS.length)
  })

  it('says nothing of a slow look the next makes up for, only of 2 hours unread (user, 2026-12-18)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const noted = async () =>
      (
        await env.DB.prepare('SELECT what FROM site_error').all<{
          what: string
        }>()
      ).results.map((row) => row.what)
    await rememberMeasured(env, NOW, fetchStation)
    replies.KBHM = new Error('The operation was aborted due to timeout')
    for (let m = 15; m <= 105; m += 15)
      await rememberMeasured(env, minutes(m), fetchStation)
    expect(await noted()).toEqual([])
    await rememberMeasured(env, minutes(120), fetchStation)
    expect(await noted()).toEqual(["KBHM's rain wasn't read:"])
  })

  it('says at once when a station has never been read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    replies.KEET = new Error('Down')
    await rememberMeasured(env, NOW, fetchStation)
    const { results } = await env.DB.prepare(
      'SELECT what FROM site_error',
    ).all<{
      what: string
    }>()
    expect(results.map((row) => row.what)).toEqual(["KEET's rain wasn't read:"])
  })

  it('catches a station up from its own last read once it answers again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await rememberMeasured(env, NOW, fetchStation)
    replies.KBHM = new Error('Down')
    for (let m = 15; m <= 180; m += 15)
      await rememberMeasured(env, minutes(m), fetchStation)
    replies.KBHM = { features: [] }
    await rememberMeasured(env, minutes(195), fetchStation)
    expect(askedOf('KBHM').at(-1)?.since).toEqual(minutes(-120))
    expect(askedOf('KEET').at(-1)?.since).toEqual(minutes(180 - 120))
  })

  // Review, 2026-12-14: a week at once is too much for the free plan.
  it('reaches back 2 days at most, even after a long time down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await rememberMeasured(env, NOW, fetchStation)
    replies.KEET = new Error('Down')
    await rememberMeasured(env, minutes(15), fetchStation)
    replies.KEET = { features: [] }
    const later = minutes(5 * 24 * 60)
    await rememberMeasured(env, later, fetchStation)
    expect(askedOf('KEET').at(-1)?.since).toEqual(
      new Date(later.getTime() - 2 * 24 * 3_600_000),
    )
  })

  it('waits its 15 minutes after a look cut short', async () => {
    // A look that never finishes, as when the Worker is stopped mid-way.
    let started = 0
    void rememberMeasured(env, NOW, () => {
      started++
      return new Promise(() => {})
    })
    await vi.waitFor(() => expect(started).toBe(RAIN_STATIONS.length))
    await rememberMeasured(env, minutes(1), fetchStation)
    expect(asked).toEqual([])
  })

  it('keeps an hour at its fullest when a later look sees less', async () => {
    await rememberMeasured(env, NOW, fetchStation)
    replies.KBHM = { features: [report('2026-12-14T12:53:00+00:00', 0)] }
    await rememberMeasured(env, minutes(15), fetchStation)
    expect((await readMeasuredRain(env, minutes(15)))?.inches[0]).toBe(0.05)
  })

  it('forgets hours older than 8 days', async () => {
    replies.KEET = { features: [report('2026-12-05T12:53:00+00:00', 2.54)] }
    replies.KBHM = { features: [] }
    await rememberMeasured(env, NOW, fetchStation)
    expect(await readMeasuredRain(env, NOW)).toBeNull()
  })

  it('gives the site what was measured, with the remembered runs', async () => {
    await rememberMeasured(env, NOW, fetchStation)
    const response = await handle(
      new Request(`http://localhost${RAIN_MEMORY_PATH}`),
      env,
      { now: () => NOW },
    )
    expect(await response.json()).toEqual({
      memory: null,
      measured: {
        time: ['2026-12-14T13:00Z', '2026-12-14T14:00Z'],
        inches: [0.05, 0],
      },
      weatherService: null,
    })
  })
})

describe("reading a station's pages", () => {
  const full = (at: Date) =>
    Array.from({ length: OBSERVATIONS_PAGE }, () => report(at.toISOString(), 0))

  it("reads full pages until there's no next one", async () => {
    const pages = [
      {
        features: full(minutes(-60)),
        pagination: { next: 'https://api.weather.gov/next-page' },
      },
      { features: [report('2026-12-10T12:53:00+00:00', 2.54)] },
    ]
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      return Response.json(pages[urls.length - 1])
    })
    expect(await fetchStationLive('KEET', minutes(-8 * 24 * 60))).toEqual({
      features: pages.flatMap((page) => page.features),
    })
    expect(urls[1]).toBe('https://api.weather.gov/next-page')
  })

  // Review, 2026-12-14: the page after the last is always empty.
  it("stops at a page that isn't full", async () => {
    let calls = 0
    vi.stubGlobal('fetch', async () => {
      calls++
      return Response.json({
        features: [report(minutes(-30).toISOString(), 0)],
        pagination: { next: 'https://api.weather.gov/again' },
      })
    })
    await fetchStationLive('KEET', minutes(-60))
    expect(calls).toBe(1)
  })

  it('stops once a full page reaches back to the time asked from', async () => {
    let calls = 0
    vi.stubGlobal('fetch', async () => {
      calls++
      return Response.json({
        features: full(minutes(-90)),
        pagination: { next: 'https://api.weather.gov/older' },
      })
    })
    await fetchStationLive('KEET', minutes(-60))
    expect(calls).toBe(1)
  })
})

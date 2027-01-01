import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Header } from '../shared/http'
import { SITE_USER_AGENT } from '../shared/place'
import { RAIN_MEMORY_PATH } from '../shared/rainMemory'
import { WEATHER_SERVICE_URL } from '../shared/weatherService'
import { handle, type Env } from './api'
import { fakeD1 } from './testing/fakeD1'
import {
  keepWeatherService,
  readWeatherService,
  weatherServiceReply,
} from './weatherService'

/** 9:15 AM at the track on Friday, January 1 (UTC-6). */
const NOW = new Date('2027-01-01T15:15:00Z')
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000)

/** The grid, with `mm` of rain from 6 to noon Monday, track time. */
const grid = (mm: number, updateTime = '2027-01-01T11:06:11+00:00') => ({
  properties: {
    updateTime,
    quantitativePrecipitation: {
      uom: 'wmoUnit:mm',
      values: [{ validTime: '2027-01-04T12:00:00+00:00/PT6H', value: mm }],
    },
    probabilityOfPrecipitation: {
      uom: 'wmoUnit:percent',
      values: [{ validTime: '2027-01-04T12:00:00+00:00/PT6H', value: 87 }],
    },
  },
})

let env: Env
let fetches: number
const service = (mm: number, updateTime?: string) => async () => {
  fetches++
  return grid(mm, updateTime)
}

beforeEach(() => {
  env = { DB: fakeD1() } as unknown as Env
  fetches = 0
})
afterEach(() => vi.unstubAllGlobals())

const rainAt = async (at: Date, hour = '2027-01-04T13:00Z') => {
  const run = await readWeatherService(env, at)
  return run && run.hourly.precipitation[run.time.indexOf(hour)]
}

describe("keeping the Weather Service's forecast (user, 2027-01-01)", () => {
  it('keeps the newest every 30 minutes, and only the newest', async () => {
    await keepWeatherService(env, NOW, service(15.24))
    await keepWeatherService(env, minutes(29), service(0))
    expect(fetches).toBe(1)
    expect(await rainAt(minutes(29))).toBe(0.1)
    await keepWeatherService(env, minutes(30), service(30.48))
    expect(fetches).toBe(2)
    expect(await rainAt(minutes(30))).toBe(0.2)
    const { results } = await env.DB.prepare(
      'SELECT fetched_at FROM weather_service_run',
    ).all()
    expect(results).toEqual([{ fetched_at: minutes(30).toISOString() }])
  })

  it("keeps the newer when it's sent an older copy, and asks again in 30 minutes", async () => {
    await keepWeatherService(env, NOW, service(15.24))
    await keepWeatherService(
      env,
      minutes(30),
      service(30.48, '2027-01-01T10:00:00+00:00'),
    )
    expect(await rainAt(minutes(31))).toBe(0.1)
    await keepWeatherService(env, minutes(31), service(30.48))
    expect(fetches).toBe(2)
  })

  it("keeps what it had when it can't be read, and tries again next minute", async () => {
    await keepWeatherService(env, NOW, service(15.24))
    await keepWeatherService(env, minutes(30), async () => null)
    await keepWeatherService(env, minutes(30), async () => ({ not: 'grid' }))
    expect(await rainAt(minutes(31))).toBe(0.1)
    await keepWeatherService(env, minutes(31), service(30.48))
    expect(await rainAt(minutes(31))).toBe(0.2)
  })

  it('uses none the forecasters last updated over 12 hours ago, nor one kept that long ago', async () => {
    // A grid left unupdated isn't kept.
    await keepWeatherService(env, NOW, service(15.24, '2026-12-31T15:00:00Z'))
    expect(await readWeatherService(env, NOW)).toBeNull()
    await keepWeatherService(env, minutes(1), service(15.24))
    expect(await rainAt(minutes(1))).toBe(0.1)
    // Updated 11:06 UTC: past 23:06 it's too old, however recently kept.
    expect(
      await readWeatherService(env, new Date('2027-01-01T23:07:00Z')),
    ).toBeNull()
  })

  it("skips a kept run it can't read", async () => {
    await env.DB.prepare(
      'INSERT INTO weather_service_run (fetched_at, run) VALUES (?, ?)',
    )
      .bind(NOW.toISOString(), '{not json')
      .run()
    expect(await readWeatherService(env, NOW)).toBeNull()
  })

  it('gives it to the site with what it remembers', async () => {
    await keepWeatherService(env, NOW, service(15.24))
    const response = await handle(
      new Request(`http://localhost${RAIN_MEMORY_PATH}`),
      env,
      { now: () => NOW },
    )
    const { weatherService } = (await response.json()) as {
      weatherService: { time: string[]; hourly: Record<string, number[]> }
    }
    expect(
      weatherService.hourly.precipitation_probability[
        weatherService.time.indexOf('2027-01-04T13:00Z')
      ],
    ).toBe(87)
  })

  it('asks the Weather Service, saying who it is', async () => {
    const fetched = vi.fn(async () => Response.json(grid(1)))
    vi.stubGlobal('fetch', fetched)
    expect(await weatherServiceReply()).toEqual(grid(1))
    expect(fetched).toHaveBeenCalledWith(
      WEATHER_SERVICE_URL,
      expect.objectContaining({
        headers: { [Header.USER_AGENT]: SITE_USER_AGENT },
      }),
    )
    vi.stubGlobal('fetch', async () => new Response('', { status: 503 }))
    expect(await weatherServiceReply()).toBeNull()
    vi.stubGlobal('fetch', async () => {
      throw new Error('offline')
    })
    expect(await weatherServiceReply()).toBeNull()
  })
})

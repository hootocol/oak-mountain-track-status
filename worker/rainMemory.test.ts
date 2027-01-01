import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RAIN_MEMORY_PATH } from '../shared/rainMemory'
import { forecast, handle, type Env } from './api'
import { readMemory, rememberForecast } from './rainMemory'
import { keepWeatherService } from './weatherService'
import { fakeD1 } from './testing/fakeD1'

/** 7:15 PM at the track on Sunday, December 13 (UTC-6). */
const NOW = new Date('2026-12-14T01:15:00Z')
const minutes = (n: number) => new Date(NOW.getTime() + n * 60_000)

/** Open-Meteo's reply, every hour from the 12th to the 15th, with rain at 1 AM Monday. */
function reply(rainAt1am: number) {
  const time: string[] = []
  for (let day = 12; day <= 15; day++)
    for (let h = 0; h < 24; h++)
      time.push(`2026-12-${day}T${String(h).padStart(2, '0')}:00`)
  const days = ['2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15']
  return {
    current: {
      time: '2026-12-13T19:15',
      temperature_2m: 58,
      weather_code: 3,
      wind_speed_10m: 5,
    },
    hourly: {
      time,
      precipitation: time.map((t) =>
        t === '2026-12-14T01:00' ? rainAt1am : 0,
      ),
      precipitation_probability: time.map((t) =>
        t === '2026-12-14T01:00' && rainAt1am ? 60 : 5,
      ),
    },
    daily: {
      time: days,
      weather_code: days.map(() => 3),
      temperature_2m_max: days.map(() => 65),
      temperature_2m_min: days.map(() => 45),
      precipitation_probability_max: days.map(() => 5),
      precipitation_sum: days.map(() => 0),
    },
  }
}

let env: Env
let fetches: number
const openMeteo = (rain: number) => async () => {
  fetches++
  return reply(rain)
}

beforeEach(() => {
  env = { DB: fakeD1() } as unknown as Env
  fetches = 0
})
afterEach(() => vi.unstubAllGlobals())

const rows = async () =>
  (
    await env.DB.prepare(
      'SELECT fetched_at FROM forecast_run ORDER BY fetched_at',
    ).all<{ fetched_at: string }>()
  ).results.map((r) => r.fetched_at)

describe('remembering forecast runs (user, 2026-12-13)', () => {
  it('keeps a run every 15 minutes', async () => {
    await rememberForecast(env, NOW, openMeteo(0.27))
    await rememberForecast(env, minutes(14), openMeteo(0))
    expect(fetches).toBe(1)
    await rememberForecast(env, minutes(15), openMeteo(0))
    expect(fetches).toBe(2)
    expect(await rows()).toEqual([NOW.toISOString(), minutes(15).toISOString()])
  })

  it('forgets runs older than 12 hours', async () => {
    await rememberForecast(env, minutes(-12 * 60 - 1), openMeteo(0.27))
    await rememberForecast(env, minutes(-60), openMeteo(0.1))
    await rememberForecast(env, NOW, openMeteo(0))
    expect(await rows()).toEqual([
      minutes(-60).toISOString(),
      NOW.toISOString(),
    ])
  })

  it("keeps nothing when the forecast can't be had, and tries again next minute", async () => {
    await rememberForecast(env, NOW, async () => null)
    expect(await rows()).toEqual([])
    await rememberForecast(env, minutes(1), openMeteo(0.27))
    expect(await rows()).toEqual([minutes(1).toISOString()])
  })

  it('remembers the most rain any recent run saw each hour', async () => {
    await rememberForecast(env, minutes(-60), openMeteo(0.27))
    await rememberForecast(env, NOW, openMeteo(0))
    const memory = (await readMemory(env, NOW))!
    const at = memory.time.indexOf('2026-12-14T01:00')
    expect(memory.hourly.precipitation[at]).toBe(0.27)
    expect(memory.hourly.precipitation_probability[at]).toBe(60)
    // Past 12 hours, it's forgotten.
    expect(await readMemory(env, minutes(12 * 60 - 59))).not.toBeNull()
    expect(
      (await readMemory(env, minutes(12 * 60 - 59)))!.hourly.precipitation[at],
    ).toBe(0)
    expect(await readMemory(env, minutes(12 * 60 + 1))).toBeNull()
  })

  it('keeps a run when the minute runs a second early', async () => {
    await rememberForecast(env, NOW, openMeteo(0))
    await rememberForecast(
      env,
      new Date(minutes(15).getTime() - 1000),
      openMeteo(0),
    )
    expect(fetches).toBe(2)
  })

  it("skips a remembered run it can't read, and keeps the rest", async () => {
    await rememberForecast(env, NOW, openMeteo(0.27))
    await env.DB.prepare(
      'INSERT INTO forecast_run (fetched_at, run) VALUES (?, ?)',
    )
      .bind(minutes(1).toISOString(), '{not json')
      .run()
    const memory = (await readMemory(env, minutes(2)))!
    expect(
      memory.hourly.precipitation[memory.time.indexOf('2026-12-14T01:00')],
    ).toBe(0.27)
  })

  it('gives the site what it remembers', async () => {
    await rememberForecast(env, NOW, openMeteo(0.27))
    const response = await handle(
      new Request(`http://localhost${RAIN_MEMORY_PATH}`),
      env,
      { now: () => NOW },
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const { memory } = (await response.json()) as {
      memory: { time: string[]; hourly: Record<string, number[]> }
    }
    expect(
      memory.hourly.precipitation[memory.time.indexOf('2026-12-14T01:00')],
    ).toBe(0.27)
    const none = await handle(
      new Request(`http://localhost${RAIN_MEMORY_PATH}`),
      { DB: fakeD1() } as unknown as Env,
      { now: () => NOW },
    )
    expect(await none.json()).toEqual({
      memory: null,
      measured: null,
      weatherService: null,
    })
  })

  it('gives Moto and the morning check the rain a newer run dropped, once its hour is past', async () => {
    await rememberForecast(env, minutes(-60), openMeteo(0.27))
    // The newest run, at 2:15 AM: 1 AM is past.
    const newest = reply(0)
    newest.current.time = '2026-12-14T02:15'
    vi.stubGlobal('fetch', async () => Response.json(newest))
    const weather = (await forecast(env, NOW))!
    expect(weather.rainDays.find((d) => d.date === '2026-12-14')).toMatchObject(
      { rain: 0.27, chance: 60 },
    )
  })

  it("gives Moto and the morning check the Weather Service's rain for the hours ahead (user, 2027-01-01)", async () => {
    // 12 to 1 AM Monday at the track: half an inch, at 90%.
    const hour = {
      validTime: '2026-12-14T06:00:00+00:00/PT1H',
    }
    await keepWeatherService(env, NOW, async () => ({
      properties: {
        updateTime: '2026-12-14T00:30:00+00:00',
        quantitativePrecipitation: {
          uom: 'wmoUnit:mm',
          values: [{ ...hour, value: 12.7 }],
        },
        probabilityOfPrecipitation: {
          uom: 'wmoUnit:percent',
          values: [{ ...hour, value: 90 }],
        },
      },
    }))
    vi.stubGlobal('fetch', async () => Response.json(reply(0)))
    const weather = (await forecast(env, NOW))!
    expect(weather.rainDays.find((d) => d.date === '2026-12-14')).toMatchObject(
      { rain: 0.5, chance: 90 },
    )
  })

  it('gives Moto and the morning check the rain measured nearby over the forecast (user, 2026-12-14)', async () => {
    await env.DB.prepare(
      `INSERT INTO measured_rain (station, hour, inches, fetched_at)
       VALUES ('KEET', '2026-12-14T07:00Z', 0.01, ?)`,
    )
      .bind(NOW.toISOString())
      .run()
    vi.stubGlobal('fetch', async () => Response.json(reply(0.27)))
    const weather = (await forecast(env, NOW))!
    expect(weather.rainDays.find((d) => d.date === '2026-12-14')?.rain).toBe(
      0.01,
    )
  })

  it("still reads the weather when what it remembers can't be read", async () => {
    const broken = {
      DB: {
        prepare: () => {
          throw new Error('no database')
        },
      },
    } as unknown as Env
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => Response.json(reply(0)))
    expect(
      (await forecast(broken, NOW))!.rainDays.find(
        (d) => d.date === '2026-12-14',
      ),
    ).toMatchObject({ rain: 0 })
  })
})

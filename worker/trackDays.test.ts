import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AdminAlertTopic, AlertTopic, PushPath } from '../shared/alerts'
import { toBase64Url } from '../shared/base64url'
import { OutlookKind, OutlookPath, PlannedForecast } from '../shared/outlook'
import { OpenChance } from '../shared/trackDrying'
import { TrackStatus } from '../shared/track'
import type { RainDay, RainFell, Weather } from '../shared/weather'
import { handle, type Env } from './api'
import { fakeD1 } from './testing/fakeD1'
import { WeatherAnswer, WeatherQuestion } from '../shared/weatherCheck'
import { runTrackDays } from './trackDays'

const SITE = 'http://localhost:5173'
/** Track time is UTC-6 in December: 6 AM at the track on Wed, Dec 16. */
const at = (clock: string, date = '2026-12-16') => {
  const [h, m] = clock.split(':').map(Number)
  return new Date(Date.UTC(2026, 11, Number(date.slice(8)), h + 6, m))
}
const TODAY = '2026-12-16'

let siteKey: JsonWebKey
const KEYS = { p256dh: '', auth: toBase64Url(new Uint8Array(16).fill(7)) }
const endpoint = (id: string) => `https://fcm.googleapis.com/fcm/send/${id}`

beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign'],
  )) as CryptoKeyPair
  siteKey = (await crypto.subtle.exportKey(
    'jwk',
    pair.privateKey,
  )) as JsonWebKey
  const browser = (await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  )) as CryptoKeyPair
  KEYS.p256dh = toBase64Url(
    new Uint8Array(
      (await crypto.subtle.exportKey('raw', browser.publicKey)) as ArrayBuffer,
    ),
  )
})

let env: Env
/** Rain by days from today; dry and mild otherwise. */
let rain: Record<number, Partial<RainDay>>
let fetched: number
let weatherFails: boolean
/** Rain measured today, as the weather gives it. */
let fell: RainFell | null

const dayFrom = (n: number) =>
  new Date(Date.parse(`${TODAY}T12:00:00Z`) + n * 86_400_000)
    .toISOString()
    .slice(0, 10)

const weather = async (): Promise<Weather | null> => {
  fetched++
  if (weatherFails) return null
  return {
    now: {
      temperature: 50,
      label: 'Clear',
      windMph: 2,
      sky: null,
      isDay: true,
      rainMeasured: false,
    },
    rainLast24h: 0,
    days: [],
    rainFell: fell,
    rainDays: Array.from({ length: 13 }, (_, i) => ({
      date: dayFrom(i - 7),
      rain: 0,
      high: 65,
      chance: 0,
      nightRain: 0,
      sunHours: 6,
      windMph: 8,
      evaporation: null,
      ...rain[i - 7],
    })),
  }
}

beforeEach(() => {
  env = {
    DB: fakeD1(),
    DEV_ADMIN_EMAIL: 'operator@example.com',
    VAPID_KEY: JSON.stringify(siteKey),
  }
  rain = {}
  fetched = 0
  weatherFails = false
  fell = null
})

const run = (when: Date) => runTrackDays(env, { now: () => when, weather })

const call = (
  method: string,
  path: string,
  body?: unknown,
  when = at('09:00'),
) =>
  handle(
    new Request(SITE + path, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
    env,
    { now: () => when, weather },
  )

// The card's reply, checked by the assertions themselves.
// oxlint-disable-next-line typescript/no-explicit-any
const card = async (): Promise<any> =>
  (await call('GET', '/admin/api/weather')).json()

const setStatus = (status: TrackStatus) =>
  call('POST', '/admin/api/status', { status }, at('05:00'))

const day = (date: string) =>
  env.DB.prepare('SELECT * FROM track_day WHERE day_date = ?')
    .bind(date)
    .first<Record<string, unknown>>()

const queued = async () =>
  (
    await env.DB.prepare(
      'SELECT tag, topic, message, send_after FROM push_alert WHERE topic = ? ORDER BY id',
    )
      .bind(AdminAlertTopic.WEATHER)
      .all<{
        tag: string
        topic: string
        message: string
        send_after: string
      }>()
  ).results.map((a) => ({ ...a, message: JSON.parse(a.message) }))

describe('the morning weather check (D32)', () => {
  it('waits until 6 AM at the track', async () => {
    await run(at('05:59'))
    expect(fetched).toBe(0)
    expect(await day(TODAY)).toBeNull()
  })

  it("keeps yesterday's rain and today's estimate, once a day", async () => {
    rain = { [-1]: { rain: 1, high: 61.4, nightRain: 0.05 } }
    await run(at('06:00'))
    expect(await day(dayFrom(-1))).toMatchObject({
      rain_in: 1,
      high_f: 61.4,
      night_rain_in: 0.05,
    })
    expect(await day(TODAY)).toMatchObject({
      chance: OpenChance.LIKELY_CLOSED,
      answer: null,
    })
    expect((await day(TODAY))?.why).toContain('1 in of rain')
    await run(at('06:01'))
    await run(at('11:30'))
    expect(fetched).toBe(1)
  })

  it("keeps yesterday's sunshine and wind, and fills them in for the week's days already kept", async () => {
    rain = {
      [-3]: { sunHours: 2.5, windMph: 9 },
      [-2]: { sunHours: 9.4, windMph: 21 },
      [-1]: { sunHours: 7, windMph: 14 },
    }
    // Kept before sunshine and wind were read: its rain stays as kept.
    await env.DB.prepare(
      'INSERT INTO track_day (day_date, rain_in, high_f) VALUES (?, 0.3, 70)',
    )
      .bind(dayFrom(-2))
      .run()
    await run(at('06:00'))
    expect(await day(dayFrom(-1))).toMatchObject({ sun_hours: 7, wind_mph: 14 })
    expect(await day(dayFrom(-2))).toMatchObject({
      rain_in: 0.3,
      sun_hours: 9.4,
      wind_mph: 21,
    })
    // Days not kept aren't started here: they'd look like days logged.
    expect(await day(dayFrom(-3))).toBeNull()
  })

  it("keeps a day's sunshine and wind when a later forecast doesn't give them", async () => {
    rain = { [-2]: { sunHours: null, windMph: null } }
    await env.DB.prepare(
      'INSERT INTO track_day (day_date, sun_hours, wind_mph) VALUES (?, 9.4, 21)',
    )
      .bind(dayFrom(-2))
      .run()
    await run(at('06:00'))
    expect(await day(dayFrom(-2))).toMatchObject({
      sun_hours: 9.4,
      wind_mph: 21,
    })
  })

  it('tries again next minute when the weather can’t be had', async () => {
    weatherFails = true
    await run(at('06:00'))
    expect(await day(TODAY)).toBeNull()
    weatherFails = false
    await run(at('06:01'))
    expect(await day(TODAY)).not.toBeNull()
  })

  it("alerts the admins when it's likely wet and not marked closed", async () => {
    await setStatus(TrackStatus.OPEN)
    rain = { [-1]: { rain: 1.5 } }
    await run(at('06:00'))
    const [alert] = await queued()
    expect(alert).toMatchObject({
      topic: AdminAlertTopic.WEATHER,
      tag: `admin-weather-${TODAY}`,
      send_after: at('06:00').toISOString(),
    })
    expect(alert.message.title).toBe('The track may be wet today')
    // The why is on the Today tab: the alert reads whole (user, 2026-12-31).
    expect(alert.message.body).toBe("It isn't marked closed for wet. Close it?")
    expect(alert.message.url).toBe('/admin')
  })

  it("logs a late morning check but doesn't alert after noon", async () => {
    await setStatus(TrackStatus.OPEN)
    rain = { [-1]: { rain: 1.5 } }
    await run(at('12:00'))
    expect(await day(TODAY)).not.toBeNull()
    // Only the look at tomorrow, still wet, is in time (user, 2027-01-02).
    expect((await queued()).map((a) => a.tag)).toEqual([
      `admin-weather-${dayFrom(1)}-ahead`,
    ])
  })

  it('never takes another day for today', async () => {
    rain = { [-1]: { rain: 1.5 } }
    const lateWeather = weather
    // A reply that starts tomorrow: nothing to say about today.
    await runTrackDays(env, {
      now: () => at('06:00'),
      weather: async () => {
        const w = (await lateWeather())!
        return { ...w, rainDays: w.rainDays.filter((d) => d.date > TODAY) }
      },
    })
    expect(await day(TODAY)).toMatchObject({ chance: null })
    expect(await queued()).toEqual([])
  })

  it("doesn't when it's already closed for wet", async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    rain = { [-1]: { rain: 1.5 } }
    await run(at('06:00'))
    expect(await queued()).toEqual([])
  })

  it('asks about reopening when it looks dry but is closed for wet', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(at('06:00'))
    const [alert] = await queued()
    expect(alert.message.title).toBe('The track may be dry today')
    expect(alert.message.body).toContain('Reopen it?')
  })

  it('says nothing when the weather and the track agree', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    expect(await queued()).toEqual([])
  })

  it('keeps the log without alerts until alerts are set up', async () => {
    delete env.VAPID_KEY
    rain = { [-1]: { rain: 1.5 } }
    await run(at('06:00'))
    expect(await day(TODAY)).not.toBeNull()
    expect(await queued()).toEqual([])
  })
})

describe('the noon heads-up about tomorrow (D32)', () => {
  it('warns the admins at noon when tomorrow looks wet, once', async () => {
    // Noon, not 7 PM: there's time to act on it (user, 2026-12-13).
    rain = { 1: { rain: 0.8, chance: 80 } }
    await run(at('06:00'))
    await run(at('11:59'))
    expect(await queued()).toEqual([])
    await run(at('12:00'))
    await run(at('12:01'))
    const alerts = await queued()
    expect(alerts).toHaveLength(1)
    expect(alerts[0].tag).toBe(`admin-weather-${dayFrom(1)}-ahead`)
    expect(alerts[0].message.title).toBe('Tomorrow may be wet')
    expect(alerts[0].message.body).toBe(
      'Likely closed tomorrow: an 80% chance of rain.',
    )
    expect(fetched).toBe(2)
  })

  // The gate is locked by hand, the day before: a closure in the app
  // alone doesn't stop riders who don't look (user, 2027-01-02).
  it('warns at noon when tomorrow could go either way, saying why', async () => {
    rain = { 1: { rain: 0.4, chance: 40 } }
    await run(at('12:00'))
    const alerts = await queued()
    expect(alerts).toHaveLength(1)
    expect(alerts[0].tag).toBe(`admin-weather-${dayFrom(1)}-ahead`)
    expect(alerts[0].message.title).toBe('Tomorrow could go either way')
    expect(alerts[0].message.body).toBe(
      'Could go either way tomorrow: a 40% chance of rain.',
    )
  })

  it('says when tomorrow will barely dry (user, 2027-01-02)', async () => {
    const gray = { sunHours: 0, windMph: 3, evaporation: 0.02 }
    rain = { [-1]: { rain: 0.8 }, 1: gray }
    await run(at('12:00'))
    const alerts = await queued()
    expect(alerts).toHaveLength(1)
    expect(alerts[0].message.body).toBe(
      'Could go either way tomorrow: wet from 0.8 in of rain, drying slowly.',
    )
  })

  it("doesn't warn of tomorrow when only the recent rain isn't known", async () => {
    rain = { [-2]: { rain: null } }
    await run(at('12:00'))
    expect(await queued()).toEqual([])
  })

  it('keeps the forecast riders see for tomorrow, to check it later (user, 2026-12-13)', async () => {
    rain = { 1: { rain: 0.8, chance: 80 } }
    await run(at('12:00'))
    expect(await day(dayFrom(1))).toMatchObject({
      ahead_forecast: OutlookKind.WET,
    })
  })

  it('keeps the forecast the operator set for tomorrow, in place of the weather', async () => {
    rain = { 1: { rain: 0.8, chance: 80 } }
    await call('POST', OutlookPath.ADMIN, {
      date: dayFrom(1),
      forecast: PlannedForecast.WORK,
    })
    await run(at('12:00'))
    expect(await day(dayFrom(1))).toMatchObject({
      ahead_forecast: OutlookKind.WORK,
    })
  })

  it('keeps likely open for a dry tomorrow', async () => {
    await run(at('12:00'))
    expect(await day(dayFrom(1))).toMatchObject({
      ahead_forecast: OutlookKind.OPEN,
    })
  })

  it('checks once even when tomorrow looks fine', async () => {
    await run(at('12:00'))
    await run(at('12:05'))
    expect(await queued()).toEqual([])
    expect(fetched).toBe(1)
  })

  it("doesn't wake anyone when the weather only comes back late", async () => {
    rain = { 1: { rain: 0.8, chance: 80 } }
    await run(at('20:00'))
    expect(await queued()).toEqual([])
    expect(await day(TODAY)).not.toBeNull()
  })
})

// Rain measured after the track was set open, that riders are told may
// have wet it (user, 2027-01-02): the operator hears, to lock the gate.
describe('telling the operator riders are told the track may be wet', () => {
  /** The showers kept so far: the hour each ended at the track, and inches. */
  let kept: [string, number][]
  beforeEach(() => {
    kept = []
  })
  /**
   * Rain in the hour ending `ends` at the track, kept at `keptAt` as the
   * stations' reads keep it, and given by the weather as today's.
   */
  async function shower(inches = 0.4, ends = '07:00', keptAt = '07:05') {
    const hour = at(ends).toISOString().slice(0, 13)
    await env.DB.prepare(
      `INSERT OR REPLACE INTO measured_rain (station, hour, inches, fetched_at)
       VALUES ('KEET', ?, ?, ?)`,
    )
      .bind(`${hour}:00Z`, inches, at(keptAt).toISOString())
      .run()
    kept = [...kept.filter(([e]) => e !== ends), [ends, inches]]
    const total =
      Math.round(kept.reduce((sum, [, n]) => sum + n, 0) * 100) / 100
    rain = { 0: { rain: total, fell: total } }
    fell = {
      inches: total,
      hours: kept
        .filter(([, n]) => n > 0)
        .map(([e, n]) => ({
          at: `${TODAY}T${e}`,
          began: new Date(at(e).getTime() - 3_600_000).toISOString(),
          inches: n,
        })),
    }
  }
  const wetAlerts = async () =>
    (await queued()).filter((a) => a.tag === `admin-weather-${TODAY}-wet`)
  const open = (clock: string) =>
    call('POST', '/admin/api/status', { status: TrackStatus.OPEN }, at(clock))

  it('alerts once, when the rain is kept', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    await shower()
    await run(at('07:06'))
    const [alert, ...more] = await wetAlerts()
    expect(more).toEqual([])
    expect(alert.message.title).toBe('Riders are told the track may be wet')
    expect(alert.message.body).toBe(
      'About 0.4 in fell near the track around 6 am. Close it, or set it Open again.',
    )
    expect(alert.message.url).toBe('/admin')
    expect((await day(TODAY))?.wet_at).toBe(at('07:06').toISOString())
    await shower(0.1, '08:00', '08:05')
    await run(at('08:06'))
    expect(await wetAlerts()).toHaveLength(1)
  })

  it('looks each time rain is kept, and only then', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    fetched = 0
    await run(at('07:15'))
    expect(fetched).toBe(0)
    // An hour measured dry.
    await shower(0)
    await run(at('07:16'))
    expect(fetched).toBe(0)
    // Too little to tell of, but looked at once.
    await shower(0.05, '08:00', '08:05')
    await run(at('08:06'))
    await run(at('08:07'))
    expect(fetched).toBe(1)
    await shower(0.05, '09:00', '09:05')
    await run(at('09:06'))
    expect(fetched).toBe(2)
  })

  // Riders aren't told on those (review): nor is the weather read.
  it("doesn't look when the track is closed, or on race day", async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(at('06:00'))
    await shower()
    fetched = 0
    await run(at('07:15'))
    expect(fetched).toBe(0)
    // Looked at all the same, so the track isn't read again each minute.
    expect((await day(TODAY))?.wet_looked_at).toBe(at('07:15').toISOString())
    await setStatus(TrackStatus.OPEN)
    await env.DB.prepare(
      "INSERT INTO race (race_date, practice_start, practice_end) VALUES (?, '09:00', '10:30')",
    )
      .bind(TODAY)
      .run()
    await shower(0.4, '08:00', '08:05')
    await run(at('08:06'))
    expect(fetched).toBe(0)
    expect(await wetAlerts()).toEqual([])
  })

  it('counts only rain since 7 PM the night before', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    await env.DB.prepare(
      `INSERT INTO measured_rain (station, hour, inches, fetched_at)
       VALUES ('KEET', ?, 0.4, ?)`,
    )
      // 7 PM the night before, ending: yesterday's.
      .bind('2026-12-16T01:00Z', at('07:05').toISOString())
      .run()
    fetched = 0
    await run(at('07:15'))
    expect(fetched).toBe(0)
  })

  it("doesn't once the track was set after the rain, nor for too little", async () => {
    await run(at('06:00'))
    await shower()
    await open('07:10')
    await run(at('07:15'))
    expect(await wetAlerts()).toEqual([])
    expect((await day(TODAY))?.wet_at).toBeNull()
    // Too little after it, though the day's is plenty.
    await shower(0.05, '09:00', '09:05')
    await run(at('09:06'))
    expect(await wetAlerts()).toEqual([])
  })

  // An hour's rain is kept when it ends, so an hour begun before the
  // operator said may be rain they judged (review, 2027-01-02).
  it("doesn't count an hour that began before the operator said", async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    await shower()
    await run(at('07:06'))
    await open('07:45')
    await shower(0.4, '08:00', '08:05')
    await run(at('08:06'))
    expect(await wetAlerts()).toHaveLength(1)
  })

  it('doesn\'t once the operator says "Leave it as it is today" after the rain', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    await shower()
    await call(
      'POST',
      '/admin/api/weather',
      { answer: WeatherAnswer.FINE },
      at('07:10'),
    )
    expect((await day(TODAY))?.fine_at).toBe(at('07:10').toISOString())
    await run(at('07:15'))
    expect(await wetAlerts()).toEqual([])
    // Another answer later doesn't take it back.
    await call(
      'POST',
      '/admin/api/weather',
      { answer: WeatherAnswer.CLOSED },
      at('07:20'),
    )
    expect((await day(TODAY))?.fine_at).toBe(at('07:10').toISOString())
  })

  it('alerts again for new rain after the operator set it open again', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    await shower()
    await run(at('07:06'))
    await open('07:40')
    await shower(0.4, '09:00', '09:05')
    await run(at('09:06'))
    const alerts = await wetAlerts()
    expect(alerts).toHaveLength(2)
    expect(alerts[1].message.body).toBe(
      'About 0.4 in fell near the track around 8 am. Close it, or set it Open again.',
    )
  })

  // The alert says it all (review, 2027-01-02): "Close it?" alone doesn't
  // say riders are told.
  it('tells the operator in place of the morning check asking to close it', async () => {
    await open('03:00')
    // Kept before the morning check, as an hour ending 5 AM is.
    await shower(0.4, '05:00', '05:05')
    await run(at('06:00'))
    expect((await queued()).map((a) => a.tag)).toEqual([
      `admin-weather-${TODAY}-wet`,
    ])
    expect((await day(TODAY))?.wet_at).toBe(at('06:00').toISOString())
  })

  // Evening practice runs to 8 PM; the hour ending 7 PM is kept at 7.
  it('tells the operator of rain to 7 PM, in time for evening practice', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    await shower(0.4, '19:00', '19:05')
    await run(at('19:06'))
    expect(await wetAlerts()).toHaveLength(1)
  })

  it('wakes no one after 8 PM', async () => {
    await setStatus(TrackStatus.OPEN)
    await run(at('06:00'))
    // Kept late.
    await shower(0.4, '19:00', '19:58')
    await run(at('20:00'))
    expect(await wetAlerts()).toEqual([])
  })
})

describe("the admin page's weather card (D32)", () => {
  it('gives the chances and asks when the weather and the track disagree', async () => {
    await setStatus(TrackStatus.OPEN)
    rain = { [-1]: { rain: 1.5 } }
    const shown = await card()
    expect(shown.chances[0]).toMatchObject({
      date: TODAY,
      chance: OpenChance.LIKELY_CLOSED,
    })
    expect(shown.question).toBe(WeatherQuestion.CLOSE)
    expect(shown.answer).toBeNull()
  })

  it("gives each day's weather from today on, for why the forecast says what it does", async () => {
    rain = { 2: { rain: 0.4, chance: 70, high: 48, sunHours: 2 } }
    const shown = await card()
    expect(shown.rainDays.map((d: { date: string }) => d.date)).toEqual(
      Array.from({ length: 6 }, (_, i) => dayFrom(i)),
    )
    expect(shown.rainDays[2]).toEqual({
      date: dayFrom(2),
      rain: 0.4,
      high: 48,
      chance: 70,
      nightRain: 0,
      sunHours: 2,
      windMph: 8,
      evaporation: null,
    })
  })

  it('asks about reopening when it looks dry but is closed for wet', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    const shown = await card()
    expect(shown.question).toBe(WeatherQuestion.REOPEN)
  })

  it('keeps the answer, and stops asking today', async () => {
    await setStatus(TrackStatus.OPEN)
    rain = { [-1]: { rain: 1.5 } }
    const answered = await call('POST', '/admin/api/weather', {
      answer: WeatherAnswer.FINE,
    })
    expect(answered.status).toBe(200)
    expect((await day(TODAY))?.answer).toBe(WeatherAnswer.FINE)
    const shown = await card()
    expect(shown.question).toBeNull()
    expect(shown.answer).toBe(WeatherAnswer.FINE)
  })

  it('takes only the answers it offers', async () => {
    const wrong = await call('POST', '/admin/api/weather', { answer: 'maybe' })
    expect(wrong.status).toBe(400)
  })

  it("says so when the weather can't be read", async () => {
    weatherFails = true
    const shown = await card()
    expect(shown).toMatchObject({ chances: [], rainDays: [], question: null })
  })
})

describe('admin alerts on the operator’s phone (D32)', () => {
  // true and false are how pages from before the bell ask (user, 2026-12-15).
  const adminAlerts = (id: string, on?: boolean | string[]) =>
    call('POST', '/admin/api/alerts', {
      endpoint: endpoint(id),
      keys: KEYS,
      ...(Array.isArray(on) ? { topics: on } : { on }),
    })
  const topics = async (id: string) =>
    (
      await env.DB.prepare(
        'SELECT topic FROM push_topic WHERE endpoint = ? ORDER BY topic',
      )
        .bind(endpoint(id))
        .all<{ topic: string }>()
    ).results.map((r) => r.topic)
  const rider = (id: string, chosen: string[]) =>
    handle(
      new Request(SITE + PushPath.SUBSCRIPTION, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: endpoint(id),
          keys: KEYS,
          topics: chosen,
        }),
      }),
      env,
      { now: () => at('09:00') },
    )

  const subscribed = async (id: string) =>
    (await env.DB.prepare(
      'SELECT 1 AS yes FROM push_subscription WHERE endpoint = ?',
    )
      .bind(endpoint(id))
      .first()) !== null

  it('forgets a phone once it has no alerts of either kind', async () => {
    await adminAlerts('a', true)
    await adminAlerts('a', false)
    expect(await subscribed('a')).toBe(false)
    await rider('b', [AlertTopic.TRACK])
    await rider('b', [])
    expect(await subscribed('b')).toBe(false)
    await rider('c', [AlertTopic.TRACK])
    await adminAlerts('c', true)
    await rider('c', [])
    expect(await subscribed('c')).toBe(true)
  })

  it('turns them on and off for a signed-in admin', async () => {
    const { WEATHER, FEEDBACK, CAMERAS, MOTO_LIMITS, NO_LEAD } = AdminAlertTopic
    expect(await (await adminAlerts('a')).json()).toEqual({
      on: false,
      topics: [],
    })
    expect(await (await adminAlerts('a', true)).json()).toEqual({
      on: true,
      topics: [WEATHER, FEEDBACK, CAMERAS, MOTO_LIMITS, NO_LEAD],
    })
    // As the database lists them.
    expect(await topics('a')).toEqual([
      WEATHER,
      CAMERAS,
      FEEDBACK,
      MOTO_LIMITS,
      NO_LEAD,
    ])
    expect(await (await adminAlerts('a', false)).json()).toEqual({
      on: false,
      topics: [],
    })
    expect(await topics('a')).toEqual([])
  })

  it('takes each kind on its own, from the bell (user, 2026-12-15)', async () => {
    const { WEATHER, FEEDBACK } = AdminAlertTopic
    expect(await (await adminAlerts('a', [FEEDBACK])).json()).toEqual({
      on: true,
      topics: [FEEDBACK],
    })
    expect(await topics('a')).toEqual([FEEDBACK])
    // In the bell's order, whatever order they came in.
    expect(await (await adminAlerts('a', [FEEDBACK, WEATHER])).json()).toEqual({
      on: true,
      topics: [WEATHER, FEEDBACK],
    })
    // Once each, however often it's asked for.
    expect(await (await adminAlerts('a', [WEATHER, WEATHER])).json()).toEqual({
      on: true,
      topics: [WEATHER],
    })
    expect(await (await adminAlerts('a', [])).json()).toEqual({
      on: false,
      topics: [],
    })
    expect(await subscribed('a')).toBe(false)
  })

  it("takes only the admin's own kinds, changing nothing otherwise", async () => {
    const { WEATHER } = AdminAlertTopic
    await adminAlerts('a', [WEATHER])
    for (const asked of [
      [AlertTopic.TRACK],
      [WEATHER, AlertTopic.TRACK],
      ['nope'],
      'admin',
      // Their races' drop-outs need a name on People: only those lead races.
      [AdminAlertTopic.DROP_OUTS],
    ]) {
      const answer = await call('POST', '/admin/api/alerts', {
        endpoint: endpoint('a'),
        keys: KEYS,
        topics: asked,
      })
      expect(answer.status).toBe(400)
    }
    expect(await topics('a')).toEqual([WEATHER])
  })

  it("keeps a phone's rider alerts and admin alerts apart", async () => {
    await rider('a', [AlertTopic.TRACK])
    await adminAlerts('a', [AdminAlertTopic.WEATHER])
    await rider('a', [AlertTopic.RACES])
    expect(await topics('a')).toEqual([
      AdminAlertTopic.WEATHER,
      AlertTopic.RACES,
    ])
    // Turning rider alerts off leaves the admin's.
    await rider('a', [])
    expect(await topics('a')).toEqual([AdminAlertTopic.WEATHER])
    await adminAlerts('a', false)
    await rider('a', [AlertTopic.TRACK])
    expect(await topics('a')).toEqual([AlertTopic.TRACK])
    // And turning admin alerts off leaves the rider's.
    await adminAlerts('a', true)
    await adminAlerts('a', false)
    expect(await topics('a')).toEqual([AlertTopic.TRACK])
  })

  it("never lets a rider's browser pick admin alerts", async () => {
    for (const kind of Object.values(AdminAlertTopic)) {
      const asked = await rider('b', [kind])
      expect(asked.status).toBe(400)
    }
    expect(await topics('b')).toEqual([])
  })

  it('needs a real subscription', async () => {
    const bad = await call('POST', '/admin/api/alerts', {
      endpoint: 'https://example.com/push/1',
      keys: KEYS,
      on: true,
    })
    expect(bad.status).toBe(400)
  })

  it('is for signed-in admins only', async () => {
    delete env.DEV_ADMIN_EMAIL
    expect((await adminAlerts('a', true)).status).toBe(403)
    expect((await call('GET', '/admin/api/weather')).status).toBe(403)
  })
})

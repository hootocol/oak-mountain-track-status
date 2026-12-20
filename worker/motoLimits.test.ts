import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AdminAlertTopic, AlertTag } from '../shared/alerts'
import { ASK_PATH } from '../shared/ask'
import { Method } from '../shared/http'
import {
  MOTO_LIMITS_PATH,
  MOTO_LIMIT_TIMES,
  MOTO_USE_PAGE,
  MOTO_USE_PATH,
  MotoLimitProblem,
  type MotoUse,
} from '../shared/motoUse'
import { handle, type Deps, type Env } from './api'
import { ASK_LIMITS } from './motoLimits'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// Noon at the track on Friday, December 18, 2026.
const NOW = new Date('2026-12-18T18:00:00Z')
const TOMORROW = new Date('2026-12-19T18:00:00Z')

let siteKey: JsonWebKey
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
})

let env: Env
let now: Date
const deps = (): Deps => ({
  now: () => now,
  ask: async () => 'Saturday, December 19.',
  weather: async () => null,
})

beforeEach(() => {
  env = {
    DB: fakeD1(),
    DEV_ADMIN_EMAIL: 'operator@example.com',
    VAPID_KEY: JSON.stringify(siteKey),
  }
  now = NOW
})

const ask = (ip = '203.0.113.7') =>
  handle(
    new Request(SITE + ASK_PATH, {
      method: Method.POST,
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify({ question: 'When is the next race?' }),
    }),
    env,
    deps(),
  )

const setLimits = (limits: unknown) =>
  handle(
    new Request(SITE + MOTO_LIMITS_PATH, {
      method: Method.POST,
      headers: { 'Content-Type': 'application/json', Origin: SITE },
      body: JSON.stringify(limits),
    }),
    env,
    deps(),
  )

const limitsNow = async () => {
  const use = (await (
    await handle(new Request(SITE + MOTO_USE_PATH), env, deps())
  ).json()) as MotoUse
  return { limits: use.limits, usual: use.usual }
}

const alerts = async () =>
  (
    await env.DB.prepare(
      'SELECT tag, topic, message FROM push_alert ORDER BY id',
    ).all<{ tag: string; topic: string; message: string }>()
  ).results.map((row) => ({ ...row, message: JSON.parse(row.message) }))

/** Asks `times` questions from one phone. */
const askTimes = async (times: number, ip?: string) => {
  for (let i = 0; i < times; i++) expect((await ask(ip)).status).toBe(200)
}

// The operator sets the usual limits from now on (user, 2026-12-15).
describe("Moto's limits from now on", () => {
  const raised = { visitor: 30, site: 400 }

  it('keeps them tomorrow too', async () => {
    const set = await setLimits({ ...raised, fromNowOn: true })
    expect(set.status).toBe(200)
    expect(await set.json()).toEqual({ limits: raised, usual: raised })
    now = TOMORROW
    expect(await limitsNow()).toEqual({ limits: raised, usual: raised })
    await askTimes(raised.visitor)
    expect((await ask()).status).toBe(429)
  })

  it("replaces a raise for today, and today's raise can't go under them", async () => {
    await setLimits({ visitor: 50, site: 500 })
    await setLimits({ ...raised, fromNowOn: true })
    expect((await limitsNow()).limits).toEqual(raised)
    const under = await setLimits({ visitor: raised.visitor - 1, site: 500 })
    expect(under.status).toBe(400)
    expect(await under.json()).toEqual({ error: MotoLimitProblem.LIMIT })
  })

  it("goes back to the site's own when set to them", async () => {
    await setLimits({ ...raised, fromNowOn: true })
    await setLimits({ ...ASK_LIMITS, fromNowOn: true })
    now = TOMORROW
    expect(await limitsNow()).toEqual({ limits: ASK_LIMITS, usual: ASK_LIMITS })
  })

  it("refuses ones under the site's own, or past five times them", async () => {
    for (const limits of [
      { visitor: ASK_LIMITS.visitor - 1, site: ASK_LIMITS.site },
      {
        visitor: ASK_LIMITS.visitor * MOTO_LIMIT_TIMES + 1,
        site: ASK_LIMITS.site,
      },
    ]) {
      const refused = await setLimits({ ...limits, fromNowOn: true })
      expect(refused.status).toBe(400)
    }
    expect((await limitsNow()).usual).toEqual(ASK_LIMITS)
  })
})

// An admin alert at 90%, at most one of each a day (user, 2026-12-15).
describe('alerts near the limits', () => {
  const personNear = Math.ceil(ASK_LIMITS.visitor * 0.9)

  it('alerts the admins when one person reaches 90% of theirs, once a day', async () => {
    await askTimes(personNear - 1)
    expect(await alerts()).toEqual([])
    await askTimes(1)
    expect(await alerts()).toEqual([
      {
        tag: AlertTag.motoPerson(),
        topic: AdminAlertTopic.MOTO_LIMITS,
        message: {
          title: 'Someone is near their Moto limit',
          body: `One person has asked ${personNear} of their ${ASK_LIMITS.visitor} questions today.`,
          url: MOTO_USE_PAGE,
          tag: AlertTag.motoPerson(),
        },
      },
    ])
    // Another person, and the same one again: no second alert today.
    await askTimes(personNear, '198.51.100.1')
    await askTimes(1)
    expect(await alerts()).toHaveLength(1)
    // Tomorrow, one again.
    now = TOMORROW
    await askTimes(personNear, '198.51.100.2')
    expect(await alerts()).toHaveLength(2)
  })

  it("goes by a person's raised limit", async () => {
    await setLimits({ visitor: 30, site: ASK_LIMITS.site })
    await askTimes(personNear)
    expect(await alerts()).toEqual([])
    await askTimes(27 - personNear)
    expect((await alerts())[0].message.body).toBe(
      'One person has asked 27 of their 30 questions today.',
    )
  })

  it('alerts the admins when the site reaches 90% of its limit, once a day', async () => {
    const siteNear = Math.ceil(ASK_LIMITS.site * 0.9)
    // Each phone stops short of its own alert.
    const each = personNear - 1
    let asked = 0
    for (let phone = 0; asked < siteNear - 1; phone++) {
      const times = Math.min(each, siteNear - 1 - asked)
      await askTimes(times, `10.0.2.${phone}`)
      asked += times
    }
    expect(await alerts()).toEqual([])
    await askTimes(1, '10.0.3.1')
    expect(await alerts()).toEqual([
      {
        tag: AlertTag.motoSite(),
        topic: AdminAlertTopic.MOTO_LIMITS,
        message: {
          title: "Moto is near today's limit",
          body: `${siteNear} of today's ${ASK_LIMITS.site} answers are used.`,
          url: MOTO_USE_PAGE,
          tag: AlertTag.motoSite(),
        },
      },
    ])
    await askTimes(2, '10.0.3.2')
    expect(await alerts()).toHaveLength(1)
  })

  it('sends none without alerts set up', async () => {
    delete env.VAPID_KEY
    await askTimes(personNear)
    expect(await alerts()).toEqual([])
  })
})

import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AdminAlertTopic, AlertTag } from '../shared/alerts'
import {
  FEEDBACK_ADMIN_PATH,
  FEEDBACK_LIMITS,
  FEEDBACK_PAGE,
  FEEDBACK_PATH,
  FeedbackKind,
  FeedbackProblem,
} from '../shared/feedback'
import { handle, type Deps, type Env } from './api'
import { forgetOldFeedback } from './feedback'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// Noon at the track on Friday, December 18, 2026.
const NOW = new Date('2026-12-18T18:00:00Z')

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
const deps = (): Deps => ({ now: () => now, weather: async () => null })

beforeEach(() => {
  env = {
    DB: fakeD1(),
    DEV_ADMIN_EMAIL: 'operator@example.com',
    VAPID_KEY: JSON.stringify(siteKey),
  }
  now = NOW
})

const send = (body: unknown, ip = '203.0.113.7') =>
  handle(
    new Request(SITE + FEEDBACK_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': ip },
      body: JSON.stringify(body),
    }),
    env,
    deps(),
  )

// The log, checked by the assertions themselves.
// oxlint-disable-next-line typescript/no-explicit-any
const log = async (): Promise<any> => {
  const response = await handle(
    new Request(SITE + FEEDBACK_ADMIN_PATH),
    env,
    deps(),
  )
  expect(response.status).toBe(200)
  return response.json()
}

const alerts = async () =>
  (
    await env.DB.prepare(
      'SELECT tag, topic, message, send_after FROM push_alert ORDER BY id',
    ).all<{ tag: string; topic: string; message: string; send_after: string }>()
  ).results.map((row) => ({ ...row, message: JSON.parse(row.message) }))

describe('feedback about the site (user, 2026-12-13)', () => {
  it('keeps what a rider sends, its kind and page, newest first, for the admin page', async () => {
    expect(
      (
        await send({
          message: '  More race photos please ',
          kind: FeedbackKind.IDEA,
          page: '/schedule',
        })
      ).status,
    ).toBe(200)
    now = new Date('2026-12-19T15:00:42.123Z')
    await send({ message: 'Love the forecast' })
    expect(await log()).toEqual({
      total: 2,
      notes: [
        {
          sentAt: '2026-12-19T15:00Z',
          kind: null,
          message: 'Love the forecast',
          page: null,
        },
        {
          sentAt: '2026-12-18T18:00Z',
          kind: FeedbackKind.IDEA,
          message: 'More race photos please',
          page: '/schedule',
        },
      ],
    })
  })

  it('alerts the admins 10 minutes on, to the minute, and the alert opens the Feedback page', async () => {
    now = new Date('2026-12-18T18:00:42.123Z')
    await send({ message: 'The calendar is hard to read on my phone' })
    expect(await alerts()).toEqual([
      {
        tag: AlertTag.feedback(),
        // Its own kind, ticked on its own under the bell (user, 2026-12-15).
        topic: AdminAlertTopic.FEEDBACK,
        send_after: '2026-12-18T18:10:00.000Z',
        message: {
          title: 'New feedback about the site',
          body: 'The calendar is hard to read on my phone',
          url: FEEDBACK_PAGE,
          tag: AlertTag.feedback(),
        },
      },
    ])
  })

  it("sends one alert for a burst: each note waits for the first one's time, and only the newest goes", async () => {
    await send({ message: 'First' })
    now = new Date('2026-12-18T18:07:00Z')
    await send({ message: 'Second' }, '198.51.100.1')
    expect((await alerts()).map((alert) => alert.send_after)).toEqual([
      '2026-12-18T18:10:00.000Z',
      '2026-12-18T18:10:00.000Z',
    ])
  })

  it("queues no alert when alerts aren't set up", async () => {
    delete env.VAPID_KEY
    expect((await send({ message: 'Hi' })).status).toBe(200)
    expect(await alerts()).toEqual([])
    expect((await log()).total).toBe(1)
  })

  it("shortens a long one in the alert, and takes phone numbers and emails out, but the track's", async () => {
    await send({
      message: `Call me at 205-555-0123 or me@example.com, or the track at 205-586-2863. ${'x'.repeat(200)}`,
    })
    const [note] = (await log()).notes
    expect(note.message).toMatch(
      /^Call me at \[phone\] or \[email\], or the track at 205-586-2863\./,
    )
    const [alert] = await alerts()
    // Short enough to read whole on a lock screen (user, 2026-12-31).
    expect(Array.from(alert.message.body)).toHaveLength(80)
    expect(alert.message.body).toMatch(/…$/)
    expect(alert.message.body).not.toContain('205-555-0123')
  })

  it('never cuts a character in half to shorten it', async () => {
    await send({ message: '🏁'.repeat(150) })
    const [alert] = await alerts()
    expect(alert.message.body).toBe(`${'🏁'.repeat(79)}…`)
  })

  it("turns away feedback that's empty, too long or of a kind that isn't offered", async () => {
    for (const [body, problem] of [
      [{ message: '  ' }, FeedbackProblem.EMPTY],
      [{ message: 'a'.repeat(1001) }, FeedbackProblem.LONG],
      [{ message: 'Hi', kind: 'rant' }, FeedbackProblem.KIND],
    ] as const) {
      const response = await send(body)
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: problem })
    }
    expect((await log()).total).toBe(0)
  })

  it("keeps the page only when it's one of the site's own, never a made-up path or an address", async () => {
    for (const page of [
      'https://example.com/x?y=1',
      '/sam-jones-age-9',
      '/admin',
      42,
      '/closures',
    ])
      await send({ message: 'Hi', page }, `198.51.100.${String(page).length}`)
    expect((await log()).notes.map((n: { page: unknown }) => n.page)).toEqual([
      '/closures',
      null,
      null,
      null,
      null,
    ])
  })

  it(`takes ${FEEDBACK_LIMITS.visitor} a day from one phone, so nobody can flood the alerts`, async () => {
    for (let n = 0; n < FEEDBACK_LIMITS.visitor; n++)
      expect((await send({ message: `Idea ${n}` })).status).toBe(200)
    const response = await send({ message: 'One more' })
    expect(response.status).toBe(429)
    expect(await response.json()).toEqual({
      error: FeedbackProblem.VISITOR_LIMIT,
    })
    // Another phone still can.
    expect((await send({ message: 'Mine' }, '198.51.100.1')).status).toBe(200)
  })

  it('keeps feedback a year, and the nightly clean-up deletes it after, sent or not', async () => {
    await send({ message: 'Old idea' })
    const kept = async () =>
      (
        await env.DB.prepare('SELECT COUNT(*) AS n FROM feedback').first<{
          n: number
        }>()
      )?.n
    // Its 365th day, the last it's kept.
    now = new Date('2027-12-17T18:00:00Z')
    await forgetOldFeedback(env, now)
    expect(await kept()).toBe(1)
    expect((await log()).total).toBe(1)
    // The day after: not shown even before the clean-up runs, then deleted.
    now = new Date('2027-12-18T18:00:00Z')
    expect(await log()).toEqual({ total: 0, notes: [] })
    await forgetOldFeedback(env, now)
    expect(await kept()).toBe(0)
  })
})

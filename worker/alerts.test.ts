import { WHATS_NEW_URL } from '../shared/releases'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { RacePoints } from '../shared/races'
import {
  ALERT_BODY_MAX,
  ALERT_TITLE_MAX,
  AlertTopic,
  PushPath,
  PushProblem,
  practiceAlert,
  practiceTakenBackAlert,
  raceChangeAlert,
  raceDayAlert,
  releaseAlert,
  trackAlert,
  type Alert,
} from '../shared/alerts'
import { toBase64Url } from '../shared/base64url'
import { RELEASES, type Release } from '../shared/releases'
import { RaceState, TrackStatus, type Race } from '../shared/track'
import { ALERTS_PER_RUN, runAlerts } from './alerts'
import { ApiProblem, handle, type Env } from './api'
import { fakeD1, migration } from './testing/fakeD1'
import { publicKeyOf, type PushTarget } from './webPush'

const SITE = 'http://localhost:5173'
// Noon at the track on Friday, December 18, 2026.
const NOW = new Date('2026-12-18T18:00:00Z')
const minutesLater = (minutes: number) =>
  new Date(NOW.getTime() + minutes * 60_000)

/** Where a browser takes alerts: a made-up address at Chrome's push service. */
const endpoint = (id: string) => `https://fcm.googleapis.com/fcm/send/${id}`
/** A browser's keys: a real P-256 point, as the site checks. */
const KEYS = { p256dh: '', auth: toBase64Url(new Uint8Array(16).fill(7)) }
/** 65 bytes that look like a key but aren't a point on the curve. */
const NOT_A_KEY = toBase64Url(
  Uint8Array.from({ length: 65 }, (_, i) => (i ? i : 4)),
)

let siteKey: JsonWebKey
let env: Env
/** What went out: to whom, and the alert. */
let sent: (Alert & { to: string })[]
/** What each push service answers; 201 (taken) unless set. */
let answers: Map<string, number | 'no answer'>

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

beforeEach(() => {
  env = {
    DB: fakeD1(),
    DEV_ADMIN_EMAIL: 'operator@example.com',
    VAPID_KEY: JSON.stringify(siteKey),
  }
  sent = []
  answers = new Map()
})

function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const init: RequestInit = { method, headers }
  if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers = { 'Content-Type': 'application/json', ...headers }
  }
  return handle(new Request(SITE + path, init), env, { now: () => NOW })
}

/** The scheduled job, at `at`. */
/** Delivers to the made-up push services, answering as set in `answers`. */
const recordingPush = async (target: PushTarget, message: string) => {
  sent.push({ to: target.endpoint, ...JSON.parse(message) })
  const answer = answers.get(target.endpoint) ?? 201
  if (answer === 'no answer') throw new Error('timed out')
  return answer
}

/** The scheduled job, at `at`. */
const run = (at: Date, push = recordingPush) =>
  runAlerts(env, { now: () => at, push })

/** Made-up releases, newest last here: two adding something new, one only fixes. */
const OLDER: Release = {
  version: '9.0.0',
  date: '2026-12-13',
  title: 'Ride more',
  newThings: [{ what: 'A new thing', how: 'Tap it' }],
}
const NEWER: Release = { ...OLDER, version: '9.1.0', title: 'Ride even more' }
const FIXES: Release = {
  version: '9.1.1',
  date: '2026-12-13',
  title: 'Tidier',
  fixed: [{ what: 'A fix' }],
}

/** `days` days after NOW, at the same time of day. */
const daysLater = (days: number) => minutesLater(days * 24 * 60)
/** A time at the track in December (6 hours behind UTC). */
const atTrack = (date: string, time: string) => {
  const [h, m] = time.split(':').map(Number)
  return new Date(Date.parse(`${date}T00:00:00Z`) + ((h + 6) * 60 + m) * 60_000)
}

/** The scheduled job, at `at`, with these releases live (newest first). */
const runWith = (at: Date, releases: readonly Release[]) =>
  runAlerts(env, { now: () => at, push: recordingPush, releases })

const doneAlerts = async () =>
  (
    await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM push_alert WHERE is_done = 1',
    ).first<{ n: number }>()
  )?.n

const subscribe = (id: string, topics: string[]) =>
  call('POST', PushPath.SUBSCRIPTION, {
    endpoint: endpoint(id),
    keys: KEYS,
    topics,
  })

const topicsOf = async (id: string) => {
  const reply = await call('POST', PushPath.TOPICS, { endpoint: endpoint(id) })
  return ((await reply.json()) as { topics: string[] }).topics
}

const RACE: Race = {
  date: '2026-12-19',
  practiceStart: '09:00',
  practiceEnd: '10:30',
  clinic: null,
  name: null,
  fee: null,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
}

const addRace = () =>
  call('POST', '/admin/api/races', {
    dates: [RACE.date],
    practiceStart: RACE.practiceStart,
    practiceEnd: RACE.practiceEnd,
  })

describe('subscribing to alerts', () => {
  it("gives browsers the site's public key, once the site has one", async () => {
    expect(await (await call('GET', PushPath.KEY)).json()).toEqual({
      key: publicKeyOf(siteKey),
    })
    delete env.VAPID_KEY
    const response = await call('GET', PushPath.KEY)
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: PushProblem.NOT_SET_UP })
  })

  it('subscribes, changes topics and stops, given the browser’s address', async () => {
    const reply = await subscribe('a', [AlertTopic.TRACK])
    expect(reply.status).toBe(200)
    expect(await reply.json()).toEqual({ topics: [AlertTopic.TRACK] })
    expect(await topicsOf('a')).toEqual([AlertTopic.TRACK])

    await subscribe('a', [AlertTopic.RACES, AlertTopic.PRACTICE])
    expect(await topicsOf('a')).toEqual([AlertTopic.PRACTICE, AlertTopic.RACES])

    await subscribe('a', [])
    expect(await topicsOf('a')).toEqual([])
    const left = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM push_subscription',
    ).first<{ n: number }>()
    expect(left?.n).toBe(0)
    // Nobody else's address, nothing known.
    expect(await topicsOf('b')).toEqual([])
  })

  it('takes subscriptions only from this site, for real push services', async () => {
    const elsewhere = await call(
      'POST',
      PushPath.SUBSCRIPTION,
      { endpoint: endpoint('a'), keys: KEYS, topics: [AlertTopic.TRACK] },
      { Origin: 'https://elsewhere.example' },
    )
    expect(elsewhere.status).toBe(403)
    expect(await elsewhere.json()).toEqual({ error: ApiProblem.ORIGIN })

    const relay = await call('POST', PushPath.SUBSCRIPTION, {
      endpoint: 'https://victim.example/inbox',
      keys: KEYS,
      topics: [AlertTopic.TRACK],
    })
    expect(relay.status).toBe(400)
    expect(await relay.json()).toEqual({ error: PushProblem.SERVICE })

    const notAKey = await call('POST', PushPath.SUBSCRIPTION, {
      endpoint: endpoint('a'),
      keys: { ...KEYS, p256dh: NOT_A_KEY },
      topics: [AlertTopic.TRACK],
    })
    expect(notAKey.status).toBe(400)
    expect(await notAKey.json()).toEqual({ error: PushProblem.SUBSCRIPTION })

    expect((await call('GET', PushPath.SUBSCRIPTION)).status).toBe(405)
    expect((await call('GET', PushPath.TOPICS)).status).toBe(405)
    expect((await call('POST', PushPath.KEY, {})).status).toBe(405)
    const left = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM push_subscription',
    ).first<{ n: number }>()
    expect(left?.n).toBe(0)
  })
})

describe('sending alerts', () => {
  it('alerts those who asked, two minutes after a change', async () => {
    await subscribe('a', [AlertTopic.TRACK])
    await subscribe('b', [AlertTopic.PRACTICE])
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })

    await run(minutesLater(1))
    expect(sent).toEqual([])
    await run(minutesLater(2))
    expect(sent).toEqual([
      { to: endpoint('a'), ...trackAlert(TrackStatus.CLOSED_WET) },
    ])
    await run(minutesLater(3))
    expect(sent).toHaveLength(1)
  })

  it('sends nothing for a change undone before it goes, and one alert for several', async () => {
    await subscribe('a', [AlertTopic.TRACK])
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await call('POST', '/admin/api/status', {
      status: TrackStatus.CLOSED_TRACK_WORK,
    })
    await run(minutesLater(2))
    expect(sent).toEqual([
      { to: endpoint('a'), ...trackAlert(TrackStatus.CLOSED_TRACK_WORK) },
    ])

    sent = []
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    await call('POST', '/admin/api/status', {
      status: TrackStatus.CLOSED_TRACK_WORK,
    })
    await run(minutesLater(5))
    expect(sent).toEqual([])
  })

  it("says the track is closed when there's no practice and it is", async () => {
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await subscribe('a', [AlertTopic.PRACTICE])
    await call('POST', '/admin/api/practice', {
      isOn: false,
      start: '17:00',
      end: '19:00',
    })
    await run(minutesLater(2))
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ body: "The track is closed. It's wet." })
  })

  // Practice off first, then closed before its alert went (review,
  // 2026-12-22): the waiting alert says closed, not open for riding.
  it('rewrites a waiting no-practice alert when the track closes', async () => {
    await subscribe('a', [AlertTopic.PRACTICE])
    await call('POST', '/admin/api/practice', {
      isOn: false,
      start: '17:00',
      end: '19:00',
    })
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(minutesLater(2))
    const practiceSent = () => sent.filter((one) => one.to === endpoint('a'))
    expect(practiceSent()).toEqual([
      expect.objectContaining({ body: "The track is closed. It's wet." }),
    ])
  })

  // Fixing the reason of the closure going on now (review, 2026-12-30).
  it('gives alerts still waiting the fixed reason, and sends none for a fix after they went', async () => {
    await subscribe('a', [AlertTopic.TRACK, AlertTopic.PRACTICE])
    await call('POST', '/admin/api/practice', {
      isOn: false,
      start: '17:00',
      end: '19:00',
    })
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    const fix = (reason: string) =>
      call('POST', '/admin/api/closures/1', {
        reason,
        from: NOW.toISOString(),
        to: null,
      })
    expect((await fix(TrackStatus.CLOSED_TRACK_WORK)).status).toBe(200)
    await run(minutesLater(2))
    expect(sent.map((one) => one.body).sort()).toEqual(
      [
        trackAlert(TrackStatus.CLOSED_TRACK_WORK).body,
        practiceAlert(
          { date: '2026-12-18', start: '17:00', end: '19:00', isOn: false },
          TrackStatus.CLOSED_TRACK_WORK,
        ).body,
      ].sort(),
    )
    // Once they've gone, a fix is a correction: nothing more is sent.
    expect((await fix(TrackStatus.CLOSED_WET)).status).toBe(200)
    await run(minutesLater(10))
    expect(sent).toHaveLength(2)
  })

  it('rewrites it back when the track opens again before it goes', async () => {
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await subscribe('a', [AlertTopic.PRACTICE])
    await call('POST', '/admin/api/practice', {
      isOn: false,
      start: '17:00',
      end: '19:00',
    })
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    await run(minutesLater(2))
    expect(sent.filter((one) => one.to === endpoint('a'))).toEqual([
      expect.objectContaining({ body: 'The track is still open for riding.' }),
    ])
  })

  it('alerts about practice, unless the announcement is taken back', async () => {
    await subscribe('a', [AlertTopic.PRACTICE])
    const practice = { isOn: true, start: '17:00', end: '19:00' }
    await call('POST', '/admin/api/practice', practice)
    await call('DELETE', '/admin/api/practice')
    await run(minutesLater(2))
    expect(sent).toEqual([])

    await call('POST', '/admin/api/practice', practice)
    await run(minutesLater(2))
    expect(sent).toEqual([
      {
        to: endpoint('a'),
        ...practiceAlert({ date: '2026-12-18', ...practice }, null),
      },
    ])
  })

  it('alerts about a race postponed or cancelled, unless it’s back on in time', async () => {
    await addRace()
    await subscribe('a', [AlertTopic.RACES])
    const state = (body: object) =>
      call('POST', `/admin/api/races/${RACE.date}/state`, body)
    await state({ state: RaceState.CANCELLED })
    await state({ state: RaceState.ON })
    await run(minutesLater(2))
    expect(sent).toEqual([])

    await state({ state: RaceState.POSTPONED })
    await run(minutesLater(2))
    // Then the new date, once it's known.
    await state({ state: RaceState.POSTPONED, postponedTo: '2027-01-09' })
    await run(minutesLater(4))
    expect(sent.map((s) => s.body)).toEqual([
      raceChangeAlert({ ...RACE, state: RaceState.POSTPONED }).body,
      raceChangeAlert({
        ...RACE,
        state: RaceState.POSTPONED,
        postponedTo: '2027-01-09',
      }).body,
    ])
    expect(sent[0].to).toBe(endpoint('a'))
  })

  it('cuts any alert too long for a lock screen as it goes, wherever it came from (user, 2026-12-31)', async () => {
    await subscribe('a', [AlertTopic.TRACK])
    const long = {
      title: 'T'.repeat(60),
      body: '🏁'.repeat(120),
      url: '/x',
      tag: 't',
    }
    const short = { title: 'Short', body: 'Fits.', url: '/y', tag: 's' }
    for (const message of [long, short])
      await env.DB.prepare(
        `INSERT INTO push_alert (tag, topic, was, message, send_after)
         VALUES (?, ?, '', ?, ?)`,
      )
        .bind(
          message.tag,
          AlertTopic.TRACK,
          JSON.stringify(message),
          NOW.toISOString(),
        )
        .run()
    await run(NOW)
    expect(sent).toEqual([
      {
        to: endpoint('a'),
        title: `${'T'.repeat(ALERT_TITLE_MAX - 1)}…`,
        body: `${'🏁'.repeat(ALERT_BODY_MAX - 1)}…`,
        url: '/x',
        tag: 't',
      },
      { to: endpoint('a'), ...short },
    ])
  })

  it('alerts riders who asked when a release goes live, once (user, 2026-12-13)', async () => {
    await subscribe('a', [AlertTopic.WHATS_NEW])
    await subscribe('b', [AlertTopic.TRACK])
    await runWith(NOW, [NEWER])
    expect(sent).toEqual([{ to: endpoint('a'), ...releaseAlert(NEWER) }])
    // Never again for that release, even after its alert is long forgotten.
    sent = []
    await env.DB.prepare('DELETE FROM push_alert').run()
    await runWith(minutesLater(1), [NEWER])
    await runWith(minutesLater(60 * 24 * 40), [NEWER])
    expect(sent).toEqual([])
  })

  it('alerts only for a release that adds something new (user, 2026-12-13)', async () => {
    await subscribe('a', [AlertTopic.WHATS_NEW])
    await runWith(NOW, [FIXES])
    expect(sent).toEqual([])
    await runWith(NOW, [NEWER, OLDER])
    // A day later, a fixes-only release on top: no alert for it.
    await runWith(daysLater(1), [FIXES, NEWER, OLDER])
    expect(sent).toEqual([{ to: endpoint('a'), ...releaseAlert(NEWER) }])
  })

  it('alerts at most once a day: a second release waits for the next (user, 2026-12-13)', async () => {
    await subscribe('a', [AlertTopic.WHATS_NEW])
    const next: Release = { ...NEWER, version: '9.2.0', title: 'Even more' }
    await runWith(NOW, [NEWER, OLDER])
    await runWith(minutesLater(60), [next, NEWER, OLDER])
    // 11:59 pm: still the same day at the track.
    await runWith(minutesLater(719), [next, NEWER, OLDER])
    expect(sent.map((s) => s.body)).toEqual([releaseAlert(NEWER).body])
    // The next morning, from 9 am: the newest release with something new,
    // even with a fixes-only release on top by then.
    await runWith(atTrack('2026-12-19', '08:59'), [FIXES, next, NEWER, OLDER])
    await runWith(atTrack('2026-12-19', '09:00'), [FIXES, next, NEWER, OLDER])
    await runWith(atTrack('2026-12-19', '09:01'), [FIXES, next, NEWER, OLDER])
    expect(sent.map((s) => s.body)).toEqual([
      releaseAlert(NEWER).body,
      releaseAlert(next).body,
    ])
  })

  it('never alerts about a release at night: 9 am to 8 pm only', async () => {
    await subscribe('a', [AlertTopic.WHATS_NEW])
    await runWith(atTrack('2026-12-18', '20:00'), [NEWER])
    await runWith(atTrack('2026-12-19', '06:30'), [NEWER])
    expect(sent).toEqual([])
    await runWith(atTrack('2026-12-19', '09:00'), [NEWER])
    expect(sent.map((s) => s.body)).toEqual([releaseAlert(NEWER).body])
  })

  it('alerts for each newer release, but not again after a roll back', async () => {
    await subscribe('a', [AlertTopic.WHATS_NEW])
    await runWith(NOW, [OLDER])
    await runWith(daysLater(1), [NEWER, OLDER])
    // Rolled back to the older release, then forward again.
    await runWith(daysLater(2), [OLDER])
    await runWith(daysLater(3), [NEWER, OLDER])
    expect(sent.map((s) => s.body)).toEqual([
      releaseAlert(OLDER).body,
      releaseAlert(NEWER).body,
    ])
  })

  it("still sends other alerts when the release can't be checked", async () => {
    await subscribe('a', [AlertTopic.TRACK])
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await env.DB.prepare('DROP TABLE release_alert').run()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await run(minutesLater(2))
    expect(sent).toEqual([
      { to: endpoint('a'), ...trackAlert(TrackStatus.CLOSED_WET) },
    ])
    vi.restoreAllMocks()
  })

  it('says what the new thing is, not just the title (user, 2026-12-14)', () => {
    const alert = releaseAlert({
      ...NEWER,
      title: 'Points on the schedule',
      newThings: [{ what: 'See what every race is worth.', how: 'Open it' }],
    })
    expect(alert.body).toBe('See what every race is worth.')
  })

  it('says there is more when a release brings several new things', () => {
    const alert = releaseAlert({
      ...NEWER,
      newThings: [
        { what: 'See what every race is worth', how: 'Open it' },
        { what: 'Another', how: 'Tap it' },
      ],
    })
    expect(alert.body).toBe('See what every race is worth. Tap for more.')
  })

  it("says a release's own alert line when it has one (user, 2026-12-31)", () => {
    const alert = releaseAlert({
      ...NEWER,
      alert: 'See what every race is worth',
      newThings: [
        {
          what: 'A long first line that would not fit on a lock screen',
          how: 'Open it',
        },
      ],
    })
    expect(alert.body).toBe('See what every race is worth.')
  })

  // Tapped, it opens the site with the release notes showing, whole (user,
  // 2026-12-17).
  it('opens the release notes when tapped', () => {
    expect(releaseAlert(NEWER).url).toBe(WHATS_NEW_URL)
  })

  it('ticks "Something new" for phones that had alerts on before it (user, 2026-12-13)', async () => {
    const db = fakeD1({ before: '0014' })
    env.DB = db
    await subscribe('a', [AlertTopic.TRACK])
    await subscribe('b', [AlertTopic.RACES, AlertTopic.WHATS_NEW])
    db.exec(migration('0014_whats_new_for_everyone.sql'))
    expect(await topicsOf('a')).toEqual([
      AlertTopic.TRACK,
      AlertTopic.WHATS_NEW,
    ])
    expect(await topicsOf('b')).toEqual([
      AlertTopic.RACES,
      AlertTopic.WHATS_NEW,
    ])
  })

  it('reminds riders on race day at 7:30 am for a 9 am practice, once', async () => {
    await addRace()
    await subscribe('a', [AlertTopic.RACE_DAY])
    await subscribe('b', [AlertTopic.TRACK])
    // 7:29 and 7:30 am at the track, Saturday, December 19.
    await run(new Date('2026-12-19T13:29:00Z'))
    expect(sent).toEqual([])
    await run(new Date('2026-12-19T13:30:00Z'))
    await run(new Date('2026-12-19T13:31:00Z'))
    expect(sent).toEqual([{ to: endpoint('a'), ...raceDayAlert(RACE) }])
    // Not after practice & registration ends.
    sent = []
    await env.DB.prepare('DELETE FROM push_alert').run()
    await run(new Date('2026-12-19T16:30:00Z'))
    expect(sent).toEqual([])
  })

  it('sends no race-day reminder for a race that’s off, or a closed track', async () => {
    await addRace()
    await subscribe('a', [AlertTopic.RACE_DAY])
    await call('POST', `/admin/api/races/${RACE.date}/state`, {
      state: RaceState.CANCELLED,
    })
    await run(new Date('2026-12-19T13:30:00Z'))
    expect(sent.filter((s) => s.tag.startsWith('race-day'))).toEqual([])

    await call('POST', `/admin/api/races/${RACE.date}/state`, {
      state: RaceState.ON,
    })
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(new Date('2026-12-19T13:35:00Z'))
    expect(sent.filter((s) => s.tag.startsWith('race-day'))).toEqual([])
    // Open again, the reminder goes: the check above wasn't too early.
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    await run(new Date('2026-12-19T13:40:00Z'))
    expect(sent.filter((s) => s.tag.startsWith('race-day'))).toHaveLength(1)
  })

  it('reminds riders 3 hours before a later practice', async () => {
    await call('POST', '/admin/api/races', {
      dates: [RACE.date],
      practiceStart: '12:00',
      practiceEnd: '13:30',
    })
    await subscribe('a', [AlertTopic.RACE_DAY])
    // 8:59 and 9:00 am at the track.
    await run(new Date('2026-12-19T14:59:00Z'))
    expect(sent).toEqual([])
    await run(new Date('2026-12-19T15:00:00Z'))
    expect(sent.map((s) => s.tag)).toEqual(['race-day-2026-12-19'])
  })

  const subscribeMany = async (count: number) => {
    for (let i = 0; i < count; i++) {
      await subscribe(`r${String(i).padStart(2, '0')}`, [AlertTopic.TRACK])
    }
  }

  it('sends in parts, 10 at a time, so each run stays within its limits', async () => {
    await subscribeMany(25)
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(minutesLater(2))
    expect(sent).toHaveLength(10)
    await run(minutesLater(3))
    await run(minutesLater(4))
    expect(sent).toHaveLength(25)
    expect(new Set(sent.map((s) => s.to)).size).toBe(25)
    await run(minutesLater(5))
    expect(sent).toHaveLength(25)
  })

  it('never sends a part twice, even when a run is cut off', async () => {
    await subscribeMany(25)
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    // A run stopped while its part is still going out...
    const cutOff = run(minutesLater(2), () => new Promise<number>(() => {}))
    await new Promise((done) => setTimeout(done, 50))
    // ...and the next run goes on from after that part.
    await run(minutesLater(3))
    expect(sent.map((s) => s.to)).toEqual(
      Array.from({ length: 10 }, (_, i) => endpoint(`r${10 + i}`)),
    )
    void cutOff
  })

  it('stops an older alert part-way when a newer one about the same thing comes', async () => {
    await subscribeMany(25)
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(minutesLater(2))
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    for (const minute of [3, 4, 5, 6]) await run(minutesLater(minute))
    const said = (title: string) => sent.filter((s) => s.title === title)
    expect(said(trackAlert(TrackStatus.CLOSED_WET).title)).toHaveLength(10)
    expect(said(trackAlert(TrackStatus.OPEN).title)).toHaveLength(25)
  })

  it('keeps an older alert going when the newer one is undone in time', async () => {
    await subscribeMany(25)
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(minutesLater(2))
    // A slip of the finger, put right within the 2 minutes.
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    for (const minute of [3, 4, 5]) await run(minutesLater(minute))
    expect(sent.map((s) => s.title)).toEqual(
      Array(25).fill(trackAlert(TrackStatus.CLOSED_WET).title),
    )
  })

  it("doesn't take back a practice alert nobody got", async () => {
    await call('POST', '/admin/api/practice', {
      isOn: true,
      start: '17:00',
      end: '19:00',
    })
    await run(minutesLater(2))
    await subscribe('a', [AlertTopic.PRACTICE])
    await call('DELETE', '/admin/api/practice')
    await run(minutesLater(4))
    expect(sent).toEqual([])
  })

  it('takes back a practice alert that already went', async () => {
    await subscribe('a', [AlertTopic.PRACTICE])
    await call('POST', '/admin/api/practice', {
      isOn: true,
      start: '17:00',
      end: '19:00',
    })
    await run(minutesLater(2))
    await call('DELETE', '/admin/api/practice')
    await run(minutesLater(4))
    expect(sent.map((s) => s.title)).toEqual([
      'Practice is on tonight',
      practiceTakenBackAlert('2026-12-18').title,
    ])
    expect(sent[1]).toEqual({
      to: endpoint('a'),
      ...practiceTakenBackAlert('2026-12-18'),
    })
  })

  it('finishes alerts nobody asked for, at most ALERTS_PER_RUN a run', async () => {
    // The release that would alert already announced, so only the races'
    // alerts are counted.
    await env.DB.prepare(
      "INSERT INTO release_alert (version, queued_at) VALUES (?, '')",
    )
      .bind(RELEASES.find((r) => r.newThings)!.version)
      .run()
    const dates = Array.from(
      { length: 12 },
      (_, i) =>
        `2027-0${1 + Math.floor(i / 4)}-${String(10 + (i % 4)).padStart(2, '0')}`,
    )
    await call('POST', '/admin/api/races', {
      dates,
      practiceStart: '09:00',
      practiceEnd: '10:30',
    })
    for (const date of dates) {
      await call('POST', `/admin/api/races/${date}/state`, {
        state: RaceState.CANCELLED,
      })
    }
    await run(minutesLater(2))
    expect(await doneAlerts()).toBe(ALERTS_PER_RUN)
    await run(minutesLater(3))
    expect(await doneAlerts()).toBe(Math.min(12, 2 * ALERTS_PER_RUN))
  })

  it('forgets a browser its push service turns away, but not one having trouble', async () => {
    const gone = [400, 401, 403, 404, 410]
    const trouble = [429, 500, 503, 'no answer'] as const
    for (const answer of [...gone, ...trouble]) {
      await subscribe(String(answer), [AlertTopic.TRACK])
      answers.set(endpoint(String(answer)), answer)
    }
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(minutesLater(2))
    expect(sent).toHaveLength(gone.length + trouble.length)
    for (const answer of gone) {
      expect(await topicsOf(String(answer))).toEqual([])
    }
    for (const answer of trouble) {
      expect(await topicsOf(String(answer))).toEqual([AlertTopic.TRACK])
    }
  })

  it('keeps one subscription per browser, however its address is written', async () => {
    await call('POST', PushPath.SUBSCRIPTION, {
      endpoint: 'https://FCM.googleapis.com:443/fcm/send/a',
      keys: KEYS,
      topics: [AlertTopic.TRACK],
    })
    expect(await topicsOf('a')).toEqual([AlertTopic.TRACK])
    await subscribe('a', [])
    expect(await topicsOf('a')).toEqual([])
  })

  it('queues and sends nothing until the site has its key', async () => {
    delete env.VAPID_KEY
    await subscribe('a', [AlertTopic.TRACK])
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(minutesLater(2))
    env.VAPID_KEY = JSON.stringify(siteKey)
    await run(minutesLater(3))
    expect(sent).toEqual([])
  })

  it('delivers by fetch: signed once per push service, never waiting forever', async () => {
    await subscribe('a', [AlertTopic.TRACK])
    await subscribe('b', [AlertTopic.TRACK])
    const requests: Request[] = []
    const signals: (AbortSignal | undefined)[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (request: Request, init?: RequestInit) => {
        requests.push(request)
        signals.push(init?.signal ?? undefined)
        return new Response(null, { status: 201 })
      }),
    )
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await runAlerts(env, { now: () => minutesLater(2) })
    vi.unstubAllGlobals()

    // Sent all at once, so in no set order: one to each phone.
    expect(requests.map((r) => r.url).sort()).toEqual(
      [endpoint('a'), endpoint('b')].sort(),
    )
    const [first, second] = requests.map((r) => r.headers.get('Authorization'))
    expect(first).toMatch(/^vapid t=/)
    expect(second).toBe(first)
    expect(signals.every((signal) => signal instanceof AbortSignal)).toBe(true)
  })

  it("forgets nobody when the site's own key can't sign", async () => {
    await subscribe('a', [AlertTopic.TRACK])
    // A key that reads as one, but for the wrong curve.
    env.VAPID_KEY = JSON.stringify({ ...siteKey, crv: 'P-384' })
    const fetching = vi.fn(async () => new Response(null, { status: 201 }))
    vi.stubGlobal('fetch', fetching)
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await runAlerts(env, { now: () => minutesLater(2) })
    vi.unstubAllGlobals()
    expect(fetching).not.toHaveBeenCalled()
    expect(await topicsOf('a')).toEqual([AlertTopic.TRACK])
  })

  it('keeps an older alert going while the newer one waits its 2 minutes', async () => {
    await subscribeMany(25)
    await call('POST', '/admin/api/status', { status: TrackStatus.CLOSED_WET })
    await run(minutesLater(2))
    await call('POST', '/admin/api/status', { status: TrackStatus.OPEN })
    // The newer one isn't due until later.
    await env.DB.prepare(
      'UPDATE push_alert SET send_after = ? WHERE id = (SELECT MAX(id) FROM push_alert)',
    )
      .bind(minutesLater(10).toISOString())
      .run()
    await run(minutesLater(3))
    expect(sent.map((s) => s.title)).toEqual(
      Array(20).fill(trackAlert(TrackStatus.CLOSED_WET).title),
    )
  })
})

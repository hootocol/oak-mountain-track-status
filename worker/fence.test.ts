import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AlertTopic } from '../shared/alerts'
import { TrackStatus } from '../shared/track'
import type { Env } from './api'
import { SignInRefused, type Blink, type BlinkClip } from './blink'
import { FENCE_CLIP_DAYS } from '../shared/fence'
import { runFenceWatch } from './fence'
import { fakeD1 } from './testing/fakeD1'

// 3:10 PM track time.
const NOW = new Date('2026-12-18T21:10:00Z')
const MINUTE = 60_000
const later = (minutes: number) => new Date(NOW.getTime() + minutes * MINUTE)

let siteKey: JsonWebKey
beforeAll(async () => {
  const pair = (await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  )) as CryptoKeyPair
  siteKey = (await crypto.subtle.exportKey(
    'jwk',
    pair.privateKey,
  )) as JsonWebKey
})

const clip = (
  id: number,
  createdAt: Date,
  over: Partial<BlinkClip> = {},
): BlinkClip => ({
  id: String(id),
  cameraId: 11,
  camera: 'Gate',
  createdAt: createdAt.toISOString(),
  source: 'cv_motion',
  address: `/api/v2/accounts/99/media/clip/${id}.mp4`,
  deleted: false,
  partial: false,
  ...over,
})

/** Blink, listing what the test gives it, and what it was asked. */
function fakeBlink() {
  const asked = { since: [] as string[], refreshes: 0 }
  const state = {
    clips: [] as BlinkClip[],
    refuseOnce: false,
    refuseRenewal: false,
  }
  const unused = async (): Promise<never> => {
    throw new Error('not used')
  }
  const client: Blink = {
    signIn: unused,
    finishSignIn: unused,
    browserSignIn: unused,
    finishBrowserSignIn: unused,
    cameras: unused,
    photo: unused,
    notifications: unused,
    setNotifications: unused,
    clip: unused,
    clipListing: unused,
    askForPhoto: unused,
    async refresh(tokens) {
      asked.refreshes++
      if (state.refuseRenewal) throw new SignInRefused('no')
      return { ...tokens, accessToken: 'access-2' }
    },
    async clips(_tokens, since) {
      asked.since.push(since)
      if (state.refuseOnce) {
        state.refuseOnce = false
        throw new SignInRefused('no')
      }
      // Like Blink's list of clips changed since: an old clip comes again
      // whenever Blink changes it (watched, say), so every one is listed.
      return state.clips
    },
  }
  return { client, asked, state }
}

let env: Env
let blink: ReturnType<typeof fakeBlink>

const run = (at: Date) => runFenceWatch(env, { blink: blink.client, now: at })
const setStatus = (status: TrackStatus, at = NOW) =>
  env.DB.prepare(
    "INSERT INTO status_change (status, changed_at, changed_by) VALUES (?, ?, 'op')",
  )
    .bind(status, at.toISOString())
    .run()
const pick = (id: number, name: string) =>
  env.DB.prepare(
    `INSERT INTO camera (id, network_id, name, seen_at, is_fence_alert)
     VALUES (?, 5, ?, ?, 1)`,
  )
    .bind(id, name, NOW.toISOString())
    .run()
const alerts = async () =>
  (
    await env.DB.prepare(
      'SELECT topic, tag, message FROM push_alert ORDER BY id',
    ).all<{ topic: string; tag: string; message: string }>()
  ).results
const kept = async () =>
  (
    await env.DB.prepare(
      'SELECT id, camera_name, recorded_at FROM fence_clip ORDER BY id',
    ).all<{ id: number; camera_name: string; recorded_at: string }>()
  ).results

const partials = async () =>
  (
    await env.DB.prepare('SELECT is_partial FROM fence_clip ORDER BY id').all<{
      is_partial: number
    }>()
  ).results.map((row) => row.is_partial)

beforeEach(async () => {
  env = { DB: fakeD1(), VAPID_KEY: JSON.stringify(siteKey) }
  blink = fakeBlink()
  await env.DB.prepare(
    `INSERT INTO blink_account (id, hardware_id, access_token, refresh_token,
       expires_at, account_id, region)
     VALUES (1, 'hw', 'access-1', 'refresh-1', ?, 99, 'u011')`,
  )
    .bind(later(240).toISOString())
    .run()
  await pick(11, 'Gate')
  await env.DB.prepare(
    `INSERT INTO camera (id, network_id, name, seen_at) VALUES (12, 5, 'First half', ?)`,
  )
    .bind(NOW.toISOString())
    .run()
})

describe('Watching for someone at the locked track (D47)', () => {
  it("asks Blink nothing while they're off", async () => {
    await setStatus(TrackStatus.OPEN)
    await run(NOW)
    expect(blink.asked.since).toEqual([])
  })

  it('alerts once for a motion clip from a picked camera, recorded since they came on', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [
      clip(1, later(-5)),
      clip(2, later(1)),
      clip(3, later(1), { cameraId: 12, camera: 'First half' }),
      clip(4, later(1), { source: 'liveview' }),
      clip(5, later(1), { deleted: true }),
    ]
    await run(later(2))
    expect(await kept()).toEqual([
      { id: 2, camera_name: 'Gate', recorded_at: later(1).toISOString() },
    ])
    const sent = await alerts()
    expect(sent).toHaveLength(1)
    expect(sent[0].topic).toBe(AlertTopic.FENCE)
    const message = JSON.parse(sent[0].message)
    expect(message.title).toBe("Someone's at the track")
    expect(message.body).toBe(
      // Short enough to read whole on a phone (user, 2026-12-18).
      'Gate camera, 3:11 pm, track closed. Tap to watch.',
    )
    expect(message.url).toBe('/?fence-clip=2')
    // The next minute: the same clip doesn't alert again.
    await run(later(3))
    expect(await alerts()).toHaveLength(1)
  })

  // Blink's photo montages alerted as motion (user, 2026-12-22).
  it('never keeps or alerts for a snapshot montage, and notes a kind it does not know', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [
      clip(6, later(1), { source: 'snapshot' }),
      clip(7, later(1), { source: 'doorbell_press' }),
    ]
    await run(later(2))
    expect(await kept()).toEqual([])
    expect(await alerts()).toEqual([])
    const noted = await env.DB.prepare(
      'SELECT what, reason FROM site_error',
    ).all<{
      what: string
      reason: string
    }>()
    expect(noted.results).toEqual([
      {
        what: "A Blink clip of a kind the site doesn't know wasn't taken as motion:",
        reason: 'doorbell_press',
      },
    ])
    // Blink lists it again for half an hour: noted once, not every minute.
    await run(later(3))
    await run(later(4))
    const times = await env.DB.prepare('SELECT times FROM site_error').first<{
      times: number
    }>()
    expect(times?.times).toBe(1)
  })

  it("doesn't note a clip from a camera that isn't picked, or from before it was", async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [
      clip(8, later(1), {
        source: 'doorbell_press',
        cameraId: 12,
        camera: 'First half',
      }),
      clip(9, later(-5), { source: 'doorbell_press' }),
    ]
    await run(later(2))
    expect(
      (await env.DB.prepare('SELECT what FROM site_error').all()).results,
    ).toEqual([])
  })

  // A clip still uploading may not play yet (user, 2026-12-19).
  it('waits for Blink to have the whole clip before it alerts', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(2, later(1), { partial: true })]
    await run(later(2))
    expect(await kept()).toEqual([])
    expect(await alerts()).toEqual([])
    // Whole the next minute: kept, and it alerts.
    blink.state.clips = [clip(2, later(1))]
    await run(later(3))
    expect(await kept()).toHaveLength(1)
    expect(await alerts()).toHaveLength(1)
    expect(await partials()).toEqual([0])
  })

  it('alerts anyway for a clip still not whole 3 minutes after it was recorded', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(2, later(1), { partial: true })]
    await run(later(3.5))
    expect(await alerts()).toEqual([])
    await run(later(4))
    expect(await kept()).toHaveLength(1)
    expect(await alerts()).toHaveLength(1)
    // Marked, so its video isn't kept at the edge cut short.
    expect(await partials()).toEqual([1])
  })

  it("matches a clip to its camera by name when Blink's number for it is another (user, 2026-12-18)", async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [
      clip(6, later(1), { cameraId: 987654 }),
      clip(7, later(1), { cameraId: null }),
      // Neither its number nor its name is a picked camera's.
      clip(8, later(1), { cameraId: 987654, camera: 'First half' }),
    ]
    await run(later(2))
    expect((await kept()).map((c) => c.id)).toEqual([6, 7])
    expect(await alerts()).toHaveLength(1)
  })

  it("never credits an unticked camera's clip to a ticked camera of the same name", async () => {
    // A second camera called Gate, not ticked.
    await env.DB.prepare(
      `INSERT INTO camera (id, network_id, name, seen_at) VALUES (13, 5, 'Gate', ?)`,
    )
      .bind(NOW.toISOString())
      .run()
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [
      // Its own number: the unticked Gate's.
      clip(6, later(1), { cameraId: 13 }),
      // An unknown number, and a name two cameras have: can't tell which.
      clip(7, later(1), { cameraId: 987654 }),
    ]
    await run(later(2))
    expect(await kept()).toEqual([])
    expect(await alerts()).toEqual([])
  })

  it("keeps and alerts with Blink's clip number exactly, too long for a JavaScript number", async () => {
    const BIG = '1739213827381239812'
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [{ ...clip(1, later(1)), id: BIG }]
    await run(later(2))
    // Listed again a minute on, with the 12-hour hold out of the way: still
    // the same clip, so no second alert.
    await env.DB.prepare(
      'UPDATE fence_setting SET alerted_at = NULL WHERE id = 1',
    ).run()
    await run(later(3))
    const sent = await alerts()
    expect(sent).toHaveLength(1)
    expect(JSON.parse(sent[0].message).url).toBe(`/?fence-clip=${BIG}`)
    const stored = await env.DB.prepare(
      'SELECT CAST(id AS TEXT) AS id FROM fence_clip',
    ).all<{ id: string }>()
    expect(stored.results).toEqual([{ id: BIG }])
  })

  it('never alerts again for a clip Blink lists again later', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(2, later(1))]
    await run(later(2))
    // Watched in the Blink app an hour on, it's listed as changed.
    await run(later(60))
    await run(later(61))
    expect(await alerts()).toHaveLength(1)
    expect((await kept()).map((c) => c.id)).toEqual([2])
  })

  it('never alerts for clips from before a camera was picked', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await env.DB.prepare('UPDATE camera SET is_fence_alert = 0').run()
    await run(NOW)
    blink.state.clips = [clip(3, later(1)), clip(4, later(29))]
    await run(later(30))
    // Picked at the gate, as the admin page picks it: its own walk-up
    // clip a minute before doesn't alert.
    await env.DB.prepare(
      'UPDATE camera SET is_fence_alert = 1, fence_since = ?',
    )
      .bind(later(30).toISOString())
      .run()
    blink.state.clips.push(clip(5, later(31)))
    await run(later(32))
    expect((await kept()).map((c) => c.id)).toEqual([5])
  })

  it('keeps the Blink sign-in renewed while off, so clips still play', async () => {
    await setStatus(TrackStatus.OPEN)
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(later(2).toISOString())
      .run()
    await run(NOW)
    expect(blink.asked.refreshes).toBe(1)
    expect(blink.asked.since).toEqual([])
  })

  it('alerts the next minute when keeping the clip failed after the claim', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(32, later(1))]
    const db = env.DB
    let failing = true
    env = {
      ...env,
      DB: new Proxy(db, {
        get(target, key) {
          if (key === 'batch' && failing)
            return async () => {
              failing = false
              throw new Error('Network connection lost.')
            }
          const value = Reflect.get(target, key)
          return typeof value === 'function' ? value.bind(target) : value
        },
      }),
    }
    await expect(run(later(2))).rejects.toThrow('Network connection lost.')
    await run(later(3))
    expect(await alerts()).toHaveLength(1)
  })

  it('keeps the sign-in renewed with alerts on and no camera picked', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await env.DB.prepare('UPDATE camera SET is_fence_alert = 0').run()
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(later(2).toISOString())
      .run()
    await run(NOW)
    expect(blink.asked.refreshes).toBe(1)
  })

  it('tries renewing only every 5 minutes, and a refused one ends quietly', async () => {
    await setStatus(TrackStatus.OPEN)
    await env.DB.prepare('UPDATE blink_account SET expires_at = ?')
      .bind(later(-60).toISOString())
      .run()
    blink.state.refuseRenewal = true
    // 3:10 and 3:11 pm: one try, at 3:10.
    await run(NOW)
    await run(later(1))
    expect(blink.asked.refreshes).toBe(1)
  })

  it("starts no 12-hour hold where alerts can't be sent", async () => {
    delete env.VAPID_KEY
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(33, later(1))]
    await run(later(2))
    const row = await env.DB.prepare(
      'SELECT alerted_at FROM fence_setting',
    ).first<{ alerted_at: string | null }>()
    expect(row?.alerted_at).toBeNull()
  })

  it('sends one alert when two reads overlap', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(30, later(1))]
    // Another read, started a moment before, sends its alert while this one
    // is still reading Blink: this one's claim then finds it taken.
    const db = env.DB
    let racing = true
    env = {
      ...env,
      DB: new Proxy(db, {
        get(target, key) {
          if (key !== 'prepare') return Reflect.get(target, key)
          return (sql: string) => {
            if (racing && sql.includes('SET alerted_at')) {
              racing = false
              return {
                bind: (...values: unknown[]) => ({
                  run: async () => {
                    await db
                      .prepare('UPDATE fence_setting SET alerted_at = ?')
                      .bind(later(2).toISOString())
                      .run()
                    return db
                      .prepare(sql)
                      .bind(...values)
                      .run()
                  },
                }),
              }
            }
            return target.prepare(sql)
          }
        },
      }),
    }
    await run(later(2))
    expect(await alerts()).toEqual([])
    expect((await kept()).map((c) => c.id)).toEqual([30])
  })

  it(`never keeps a clip older than ${FENCE_CLIP_DAYS} days, after a week unread`, async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    const weekAgo = later(-8 * 24 * 60)
    await env.DB.prepare(
      'UPDATE fence_setting SET on_since = ?, checked_at = ?',
    )
      .bind(weekAgo.toISOString(), weekAgo.toISOString())
      .run()
    blink.state.clips = [clip(31, later(-7.5 * 24 * 60))]
    await run(NOW)
    expect(await kept()).toEqual([])
  })

  it('reads only back to a little before the last read, not the whole time on', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    await run(later(60))
    await run(later(61))
    expect(blink.asked.since).toEqual([
      NOW.toISOString(),
      NOW.toISOString(),
      later(30).toISOString(),
    ])
  })

  it('sends one alert a minute however many clips came, for the newest', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(6, later(1)), clip(7, later(2))]
    await run(later(3))
    expect((await kept()).map((c) => c.id)).toEqual([6, 7])
    const sent = await alerts()
    expect(sent).toHaveLength(1)
    expect(JSON.parse(sent[0].message).url).toBe('/?fence-clip=7')
  })

  it('sends at most one alert in 12 hours, keeping every clip (user, 2026-12-18)', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(20, later(1))]
    await run(later(2))
    blink.state.clips = [clip(20, later(1)), clip(21, later(60))]
    await run(later(61))
    blink.state.clips.push(clip(22, later(12 * 60 - 1)))
    await run(later(12 * 60))
    expect((await kept()).map((c) => c.id)).toEqual([20, 21, 22])
    expect(await alerts()).toHaveLength(1)
    // 12 hours after the alert, the next clip alerts again.
    blink.state.clips.push(clip(23, later(12 * 60 + 2)))
    await run(later(12 * 60 + 3))
    const sent = await alerts()
    expect(sent).toHaveLength(2)
    expect(JSON.parse(sent[1].message).url).toBe('/?fence-clip=23')
  })

  it('says after hours for the nightly span', async () => {
    await setStatus(TrackStatus.OPEN)
    await env.DB.prepare('UPDATE fence_setting SET is_nightly = 1').run()
    // 11 PM, then a clip a minute on.
    const night = new Date('2026-12-19T05:00:00Z')
    await run(night)
    blink.state.clips = [clip(8, new Date(night.getTime() + MINUTE))]
    await run(new Date(night.getTime() + 2 * MINUTE))
    expect(JSON.parse((await alerts())[0].message).body).toContain(
      'after hours',
    )
  })

  it('forgets when they came on once off, so clips from before never count', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    await setStatus(TrackStatus.OPEN, later(10))
    await run(later(10))
    blink.state.clips = [clip(9, later(15))]
    await setStatus(TrackStatus.CLOSED_WET, later(20))
    await run(later(20))
    expect(await kept()).toEqual([])
    expect(await alerts()).toEqual([])
  })

  it('asks Blink nothing with no camera picked, or signed out', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await env.DB.prepare('UPDATE camera SET is_fence_alert = 0').run()
    await run(NOW)
    expect(blink.asked.since).toEqual([])
    await env.DB.prepare('UPDATE camera SET is_fence_alert = 1').run()
    await env.DB.prepare('UPDATE blink_account SET access_token = NULL').run()
    await run(later(1))
    expect(blink.asked.since).toEqual([])
  })

  it('renews once when Blink ends a token early', async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    blink.state.refuseOnce = true
    await run(NOW)
    expect(blink.asked.refreshes).toBe(1)
    expect(blink.asked.since).toHaveLength(2)
  })

  it(`keeps clips ${FENCE_CLIP_DAYS} days, then deletes them`, async () => {
    await setStatus(TrackStatus.CLOSED_WET)
    await run(NOW)
    blink.state.clips = [clip(10, later(1))]
    await run(later(2))
    await run(later(FENCE_CLIP_DAYS * 24 * 60 - 1))
    expect(await kept()).toHaveLength(1)
    // Blink still lists it: deleted here, it doesn't come back or alert.
    await run(later(FENCE_CLIP_DAYS * 24 * 60 + 2))
    expect(await kept()).toEqual([])
    await run(later(FENCE_CLIP_DAYS * 24 * 60 + 3))
    expect(await kept()).toEqual([])
    expect(await alerts()).toHaveLength(1)
  })
})

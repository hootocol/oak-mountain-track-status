import { beforeEach, describe, expect, it } from 'vitest'
import {
  ACCURACY_PATH,
  Happened,
  type AccuracyReply,
} from '../shared/forecastAccuracy'
import { OutlookKind } from '../shared/outlook'
import { TrackStatus } from '../shared/track'
import { OpenChance } from '../shared/trackDrying'
import { handle, type Env } from './api'
import { fakeD1 } from './testing/fakeD1'

const SITE = 'http://localhost:5173'
// Noon at the track on Friday, December 18, 2026.
const NOW = new Date('2026-12-18T18:00:00Z')

let env: Env
beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
})

const get = () =>
  handle(new Request(SITE + ACCURACY_PATH), env, {
    now: () => NOW,
    weather: async () => null,
  })

const dayRow = (date: string, ahead: string | null, chance: string | null) =>
  env.DB.prepare(
    'INSERT INTO track_day (day_date, ahead_forecast, chance) VALUES (?, ?, ?)',
  )
    .bind(date, ahead, chance)
    .run()

/** A status change at a time at the track (6 hours behind UTC). */
const changed = (status: TrackStatus, date: string, hour: number) =>
  env.DB.prepare(
    'INSERT INTO status_change (status, changed_at, changed_by) VALUES (?, ?, ?)',
  )
    .bind(
      status,
      new Date(
        Date.parse(`${date}T00:00:00Z`) + (hour + 6) * 3_600_000,
      ).toISOString(),
      'operator@example.com',
    )
    .run()

describe('forecast accuracy for the admin (user, 2026-12-13)', () => {
  it('gives each past day its forecasts and what happened', async () => {
    await changed(TrackStatus.OPEN, '2026-11-01', 8)
    await changed(TrackStatus.CLOSED_WET, '2026-12-16', 14)
    await changed(TrackStatus.OPEN, '2026-12-17', 9)
    await dayRow('2026-12-15', OutlookKind.OPEN, OpenChance.LIKELY_OPEN)
    await dayRow('2026-12-16', OutlookKind.OPEN, OpenChance.UNSURE)
    await dayRow('2026-12-17', OutlookKind.WET, null)
    // Today isn't over, and tomorrow hasn't happened.
    await dayRow('2026-12-18', OutlookKind.WET, OpenChance.LIKELY_CLOSED)
    await dayRow('2026-12-19', OutlookKind.WORK, null)
    const response = await get()
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    const reply = (await response.json()) as AccuracyReply
    expect(reply.days).toEqual([
      {
        date: '2026-12-15',
        dayBefore: OutlookKind.OPEN,
        morning: OutlookKind.OPEN,
        happened: Happened.OPEN,
      },
      {
        date: '2026-12-16',
        dayBefore: OutlookKind.OPEN,
        morning: OutlookKind.UNSURE,
        happened: Happened.WET,
      },
      {
        date: '2026-12-17',
        dayBefore: OutlookKind.WET,
        morning: null,
        happened: Happened.WET,
      },
    ])
  })

  it('goes back a year, no further', async () => {
    await changed(TrackStatus.OPEN, '2025-11-01', 8)
    await dayRow('2025-12-17', OutlookKind.OPEN, null)
    await dayRow('2025-12-18', OutlookKind.OPEN, null)
    const reply = (await (await get()).json()) as AccuracyReply
    expect(reply.days.map((d) => d.date)).toEqual(['2025-12-18'])
    expect(reply.days[0].happened).toBe(Happened.OPEN)
  })

  it('leaves out days with no forecast', async () => {
    await changed(TrackStatus.OPEN, '2026-12-01', 8)
    await dayRow('2026-12-10', null, null)
    expect(((await (await get()).json()) as AccuracyReply).days).toEqual([])
  })

  it('is for signed-in admins only', async () => {
    env = { ...env, DEV_ADMIN_EMAIL: undefined }
    expect((await get()).status).toBe(403)
  })

  it('only reads', async () => {
    const response = await handle(
      new Request(SITE + ACCURACY_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: SITE },
        body: '{}',
      }),
      env,
      { now: () => NOW, weather: async () => null },
    )
    expect(response.status).toBe(405)
  })
})

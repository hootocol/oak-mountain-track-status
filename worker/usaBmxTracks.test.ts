import { beforeEach, describe, expect, it } from 'vitest'
import { US_TRACKS } from '../shared/usTracks'
import type { Env } from './api'
import { fakeD1 } from './testing/fakeD1'
import {
  READ_EVERY_DAYS,
  TRACK_LIST_URL,
  knownTracks,
  runTrackListRead,
  type FetchTrackList,
} from './usaBmxTracks'

/** USA BMX's list, as it gives it: strings for where each is. */
const listed = (
  name: string,
  more: Record<string, unknown> = {},
): Record<string, unknown> => ({
  name,
  city: 'Hoover',
  state_abbreviation: 'AL',
  country: 'USA',
  // Four miles from Oak Mountain: another track.
  latitude: '33.4',
  longitude: '-86.81',
  active: true,
  ...more,
})

/** Enough tracks for a real list: a broken one is short. */
const MANY = Array.from({ length: 150 }, (_, n) =>
  listed(`Track ${String(n).padStart(3, '0')} BMX`, {
    city: `Town ${n}`,
    state_abbreviation: 'GA',
    latitude: String(32 + n / 100),
    longitude: String(-84 - n / 100),
  }),
)

let env: Env
let answer: unknown
let asked: string[]

const fetchList: FetchTrackList = async (url) => {
  asked.push(url)
  if (answer instanceof Error) throw answer
  return answer
}

/** A run at 2 AM at the track on the day. */
const run = (day: string) =>
  runTrackListRead(env, {
    now: () => new Date(`${day}T08:00:00Z`),
    fetchList,
  })

const names = async () => (await knownTracks(env)).map(([, , name]) => name)

beforeEach(() => {
  env = { DB: fakeD1(), DEV_ADMIN_EMAIL: 'operator@example.com' }
  answer = { data: [listed('Oak Mountain BMX'), ...MANY] }
  asked = []
})

// The list was read once, by hand; tracks open, close and move, and nobody
// will remember to ask for it again (user, 2026-12-16).
describe("reading USA BMX's track list each week", () => {
  it('keeps every US track that is open and placed, as the site lists them', async () => {
    answer = {
      data: [
        listed('Oak Mountain BMX'),
        listed('Closed BMX', { active: false }),
        listed('Abroad BMX', { country: 'CANADA' }),
        listed('Florida State Series', { latitude: null, longitude: null }),
        listed('Membership - Black Mountain BMX'),
        listed('USABMX - TEST'),
        // USA BMX's own office listing, which isn't a track.
        listed('USA BMX', { city: 'tulsa', state_abbreviation: 'OK' }),
        ...MANY,
      ],
    }
    await run('2026-12-20')
    expect(asked).toEqual([TRACK_LIST_URL])
    const tracks = await knownTracks(env)
    expect(tracks).toContainEqual([
      'AL',
      'Pelham',
      'Oak Mountain BMX',
      33.3502,
      -86.7269,
    ])
    expect(tracks.map(([, , name]) => name)).not.toEqual(
      expect.arrayContaining(['Closed BMX']),
    )
    for (const gone of [
      'Closed BMX',
      'Abroad BMX',
      'Florida State Series',
      'Membership - Black Mountain BMX',
      'USABMX - TEST',
      'USA BMX',
    ])
      expect(await names()).not.toContain(gone)
    expect(tracks).toHaveLength(151)
  })

  it('reads once a week, not every run', async () => {
    await run('2026-12-20')
    await run('2026-12-21')
    await run(`2026-12-${20 + READ_EVERY_DAYS - 1}`)
    expect(asked).toHaveLength(1)
    // A track gone from the list goes.
    answer = { data: [listed('New BMX'), ...MANY.slice(1)] }
    await run(`2026-12-${20 + READ_EVERY_DAYS}`)
    expect(asked).toHaveLength(2)
    expect(await names()).toContain('New BMX')
    expect(await names()).not.toContain('Track 000 BMX')
  })

  it('keeps the last list when a read fails, and tries again the next day, not every run', async () => {
    await run('2026-12-20')
    answer = new Error('USA BMX is down')
    await expect(run('2026-12-27')).rejects.toThrow()
    await run('2026-12-27')
    expect(asked).toHaveLength(2)
    expect(await names()).toContain('Oak Mountain BMX')
    answer = { data: [listed('Back BMX'), ...MANY] }
    await run('2026-12-28')
    expect(await names()).toContain('Back BMX')
  })

  it('keeps the last list when the new one is under half of it, likely broken', async () => {
    const more = MANY.map((track) => ({ ...track, name: `More ${track.name}` }))
    answer = { data: [...MANY, ...more] }
    await run('2026-12-20')
    // Over the fewest a list can have, but under half the last.
    answer = { data: MANY.slice(0, 140) }
    await expect(run('2026-12-27')).rejects.toThrow(/kept/)
    // And Oak Mountain.
    expect(await knownTracks(env)).toHaveLength(301)
  })

  it('keeps nothing too short to be the country’s tracks, on the first read too', async () => {
    answer = { data: MANY.slice(0, 70) }
    await expect(run('2026-12-20')).rejects.toThrow(/kept/)
    expect(await knownTracks(env)).toBe(US_TRACKS)
  })

  it("keeps nothing that isn't the list's shape", async () => {
    answer = { errors: ['no'] }
    await expect(run('2026-12-20')).rejects.toThrow()
    expect(await knownTracks(env)).toBe(US_TRACKS)
  })

  it('keeps Oak Mountain as the site knows it, whatever the list calls it or says', async () => {
    answer = {
      data: [
        listed('Oak Mountain BMX Raceway', {
          city: 'Pelham',
          latitude: '33.3501',
          longitude: '-86.7268',
        }),
        ...MANY,
      ],
    }
    await run('2026-12-20')
    expect(await names()).toContain('Oak Mountain BMX')
    expect(await names()).not.toContain('Oak Mountain BMX Raceway')
    answer = { data: [listed('Oak Mountain BMX', { active: false }), ...MANY] }
    await run('2026-12-27')
    expect(await names()).toContain('Oak Mountain BMX')
  })

  it('puts each name and town on one line', async () => {
    answer = {
      data: [listed('Line\nBreak  BMX', { city: 'Some\r\nTown' }), ...MANY],
    }
    await run('2026-12-20')
    expect(await knownTracks(env)).toContainEqual([
      'AL',
      'Some Town',
      'Line Break BMX',
      33.4,
      -86.81,
    ])
  })

  it('uses the list kept in the code when the database can’t be read', async () => {
    const broken = {
      ...env,
      DB: {
        prepare: () => {
          throw new Error('D1 is down')
        },
      } as unknown as D1Database,
    }
    expect(await knownTracks(broken)).toBe(US_TRACKS)
  })

  it('uses the list kept in the code until a read gets through', async () => {
    expect(await knownTracks(env)).toBe(US_TRACKS)
  })
})

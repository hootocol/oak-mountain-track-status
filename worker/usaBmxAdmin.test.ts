import { describe, expect, it } from 'vitest'
import {
  ADD_SINGLE_EVENT_FLOW,
  LOCAL_RACE_EVENT,
  OAK_MOUNTAIN_TRACK,
  KeyRefused,
  USA_BMX_ADMIN,
  WrongTrack,
  usaBmxAdmin,
} from './usaBmxAdmin'

interface Sent {
  method: string
  url: URL
  auth: string | null
  body: unknown
}

/** USA BMX's admin, answering each `METHOD /path` as given. */
function usaBmx(replies: Record<string, () => Response>) {
  const sent: Sent[] = []
  const fetcher = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input))
    const method = init.method ?? 'GET'
    sent.push({
      method,
      url,
      auth: new Headers(init.headers).get('Authorization'),
      body: init.body === undefined ? undefined : JSON.parse(String(init.body)),
    })
    const answer = replies[`${method} ${url.pathname}`]
    return answer ? answer() : new Response('no', { status: 404 })
  }
  return { sent, client: usaBmxAdmin('the-key', fetcher as typeof fetch) }
}

describe("USA BMX's track-operator admin (user, 2026-12-14)", () => {
  it('reads the races Oak Mountain already has, from a day on, with the key', async () => {
    const { sent, client } = usaBmx({
      'GET /items/bmx_races': () =>
        Response.json({
          data: [
            { id: 11, begins_on: '2027-03-06', status: 'ACTIVE' },
            { id: 12, begins_on: '2027-03-13', status: 'ACTIVE' },
            // Cancelled there isn't on USA BMX (user, 2026-12-15).
            { id: 13, begins_on: '2027-03-20', status: 'CANCELLED' },
          ],
        }),
    })
    expect(await client.racesFrom('2026-12-15')).toEqual([
      { id: 11, date: '2027-03-06' },
      { id: 12, date: '2027-03-13' },
    ])
    const [{ url, auth }] = sent
    expect(url.origin).toBe(USA_BMX_ADMIN)
    expect(auth).toBe('Bearer the-key')
    expect(url.searchParams.get('filter[bmx_track_id][_eq]')).toBe(
      String(OAK_MOUNTAIN_TRACK),
    )
    expect(url.searchParams.get('filter[begins_on][_gte]')).toBe('2026-12-15')
    expect(url.searchParams.get('fields')).toBe('id,begins_on,status')
  })

  it('cancels a race the only way a track can: its status set to Cancelled (user, 2026-12-15)', async () => {
    const { sent, client } = usaBmx({
      'PATCH /items/bmx_races/12': () => Response.json({ data: { id: 12 } }),
    })
    await client.cancelRace(12)
    expect(sent).toEqual([
      {
        method: 'PATCH',
        url: new URL(`${USA_BMX_ADMIN}/items/bmx_races/12`),
        auth: 'Bearer the-key',
        body: { status: 'CANCELLED' },
      },
    ])
  })

  it('adds a local race as the Add Single Event form does, with no fees', async () => {
    const { sent, client } = usaBmx({
      // A flow with nothing to say back answers with no body.
      [`POST /flows/trigger/${ADD_SINGLE_EVENT_FLOW}`]: () =>
        new Response(null, { status: 204 }),
    })
    await client.addLocalRace({
      date: '2027-03-20',
      registrationStart: '12:00 PM',
      registrationEnd: '1:30 PM',
    })
    expect(sent[0].auth).toBe('Bearer the-key')
    expect(sent[0].body).toEqual({
      event_type: LOCAL_RACE_EVENT,
      begins_on: '2027-03-20',
      registration_start_time: '12:00 PM',
      registration_end_time: '1:30 PM',
      collection: 'bmx_races',
    })
  })

  it('checks the key is set to Oak Mountain, where the form puts its races', async () => {
    // As USA BMX has the operator's account (2026-12-14): no current track
    // picked, and linked to Oak Mountain alone as its contact.
    const at = (current: unknown, linked: unknown[]) =>
      usaBmx({
        'GET /users/me': () =>
          Response.json({
            data: {
              current_track: current,
              bmx_tracks_contacts: linked.map((track) => ({
                bmx_tracks_id: track,
              })),
            },
          }),
      }).client.checkTrack()
    await expect(at(null, [OAK_MOUNTAIN_TRACK])).resolves.toBeUndefined()
    await expect(at(OAK_MOUNTAIN_TRACK, [12, 551])).resolves.toBeUndefined()
    await expect(
      at(String(OAK_MOUNTAIN_TRACK), [OAK_MOUNTAIN_TRACK]),
    ).resolves.toBeUndefined()
    // Another track picked, or more than one and none picked, or none.
    await expect(at(12, [OAK_MOUNTAIN_TRACK])).rejects.toBeInstanceOf(
      WrongTrack,
    )
    await expect(at(null, [OAK_MOUNTAIN_TRACK, 12])).rejects.toBeInstanceOf(
      WrongTrack,
    )
    await expect(at(null, [12])).rejects.toBeInstanceOf(WrongTrack)
    await expect(at(null, [])).rejects.toBeInstanceOf(WrongTrack)
  })

  it('asks for the account’s track and its linked tracks', async () => {
    const { sent, client } = usaBmx({
      'GET /users/me': () =>
        Response.json({
          data: {
            current_track: null,
            bmx_tracks_contacts: [{ bmx_tracks_id: OAK_MOUNTAIN_TRACK }],
          },
        }),
    })
    await client.checkTrack()
    expect(sent[0].url.searchParams.get('fields')).toBe(
      'current_track,bmx_tracks_contacts.bmx_tracks_id',
    )
  })

  it('fails loudly when USA BMX says no', async () => {
    const { client } = usaBmx({})
    await expect(client.racesFrom('2026-12-15')).rejects.toThrow('404')
    await expect(client.cancelRace(12)).rejects.toThrow('404')
    await expect(
      client.addLocalRace({
        date: '2027-03-20',
        registrationStart: '12:00 PM',
        registrationEnd: '1:30 PM',
      }),
    ).rejects.toThrow('404')
    await expect(client.checkTrack()).rejects.toThrow('404')
  })

  it('reads a date given with a time as that day', async () => {
    const { client } = usaBmx({
      'GET /items/bmx_races': () =>
        Response.json({
          data: [
            { id: 1, begins_on: '2027-03-06T00:00:00' },
            { id: 2, begins_on: '2027-03-13' },
            { id: 3, begins_on: null },
            // An id given as text is still its number; one without a
            // usable id is still on USA BMX, just not one to cancel.
            { id: '4', begins_on: '2027-03-27' },
            { id: 'five', begins_on: '2027-04-03' },
            // Too big to be its number exactly.
            { id: '9007199254740993', begins_on: '2027-04-10' },
          ],
        }),
    })
    expect(await client.racesFrom('2026-12-15')).toEqual([
      { id: 1, date: '2027-03-06' },
      { id: 2, date: '2027-03-13' },
      { id: 4, date: '2027-03-27' },
      { id: null, date: '2027-04-03' },
      { id: null, date: '2027-04-10' },
    ])
  })

  it("says when USA BMX doesn't take the key", async () => {
    for (const status of [401, 403]) {
      const { client } = usaBmx({
        'GET /users/me': () => Response.json({ errors: [] }, { status }),
      })
      await expect(client.checkTrack()).rejects.toBeInstanceOf(KeyRefused)
    }
  })

  it("doesn't take an answer without its dates as none", async () => {
    const { client } = usaBmx({
      'GET /items/bmx_races': () => Response.json({ errors: [] }),
    })
    await expect(client.racesFrom('2026-12-15')).rejects.toThrow()
  })
})

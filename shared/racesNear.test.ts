import { describe, expect, it } from 'vitest'
import { NATIONALS_2027 } from './bmxTracks'
import { TRACK_LOCATION } from './place'
import { RacePoints } from './races'
import {
  MAX_HOURS,
  nearFrom,
  racesNear,
  roughDrive,
  type Near,
} from './racesNear'
import { RaceState, type Race } from './track'
import { US_TRACKS } from './usTracks'
import { milesApart, type BmxEvent, type OtherRaces } from './usaBmxEvents'

const NASHVILLE = { latitude: 36.1627, longitude: -86.7816 }
const LOUISVILLE = { latitude: 38.2527, longitude: -85.7585 }
const ATLANTA = { latitude: 33.749, longitude: -84.388 }
const TODAY = '2026-12-16'

const race = (date: string, more: Partial<Race> = {}): Race => ({
  date,
  practiceStart: '12:00',
  practiceEnd: '13:30',
  clinic: null,
  name: null,
  fee: 10,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
  ...more,
})

const event = (more: Partial<BmxEvent> = {}): BmxEvent => ({
  id: 1,
  kind: 'Local Race',
  name: 'Local Race',
  from: '2027-03-13',
  to: '2027-03-13',
  track: 'Shelby Farms BMX',
  city: 'Memphis',
  state: 'TN',
  latitude: 35.134,
  longitude: -89.8484,
  signup: null,
  racing: null,
  fee: null,
  ...more,
})

const MARCH: Near = {
  place: 'Nashville, TN',
  ...NASHVILLE,
  hours: 5,
  from: '2027-03-01',
  to: '2027-03-31',
}

const near = (
  more: Partial<Near> = {},
  races: Race[] = [],
  otherRaces: OtherRaces | null = { readOn: TODAY, events: [] },
) => racesNear({ ...MARCH, ...more }, { races, otherRaces })

/** The track lines, in order, by name. */
const tracksIn = (text: string) =>
  text
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2, line.indexOf(',')))

// Moto guessed which tracks were in a drive from a town, and left out ones
// well inside it (user, 2026-12-16): the site works it out instead.
describe('a rough drive between two places', () => {
  it('comes out near the real drives, by road', () => {
    // Pelham to Nashville is about 3 hours; to Louisville about 5½; to
    // Atlanta about 2.
    const hours = (to: typeof NASHVILLE) => roughDrive(TRACK_LOCATION, to).hours
    expect(hours(NASHVILLE)).toBeGreaterThan(2.7)
    expect(hours(NASHVILLE)).toBeLessThan(3.5)
    expect(hours(LOUISVILLE)).toBeGreaterThan(5)
    expect(hours(LOUISVILLE)).toBeLessThan(6.5)
    expect(hours(ATLANTA)).toBeGreaterThan(1.8)
    expect(hours(ATLANTA)).toBeLessThan(2.6)
  })

  it('is longer by road than in a straight line', () => {
    const drive = roughDrive(TRACK_LOCATION, NASHVILLE)
    expect(drive.miles).toBeGreaterThan(milesApart(TRACK_LOCATION, NASHVILLE))
  })
})

describe('where every track is', () => {
  it('has a spot in the US for every track, but USA BMX’s own listing', () => {
    for (const [state, , name, latitude, longitude] of US_TRACKS) {
      if (name === 'USA BMX') continue
      expect(latitude, `${name}, ${state}`).toBeGreaterThan(18)
      expect(latitude, `${name}, ${state}`).toBeLessThan(72)
      expect(longitude, `${name}, ${state}`).toBeGreaterThan(-170)
      expect(longitude, `${name}, ${state}`).toBeLessThan(-65)
    }
  })

  it('puts Oak Mountain where the site does', () => {
    const [, , , latitude, longitude] = US_TRACKS.find(
      ([, , name]) => name === 'Oak Mountain BMX',
    )!
    expect(
      milesApart(TRACK_LOCATION, {
        latitude: latitude!,
        longitude: longitude!,
      }),
    ).toBeLessThan(1)
  })

  it('puts each national at its track, or its arena’s town', () => {
    const derby = NATIONALS_2027.find((n) => n.track === 'Derby City BMX')!
    expect(milesApart(derby, LOUISVILLE)).toBeLessThan(15)
    const tulsa = { latitude: 36.154, longitude: -95.993 }
    for (const national of NATIONALS_2027.filter((n) =>
      n.where.startsWith('Tulsa'),
    ))
      expect(milesApart(national, tulsa)).toBeLessThan(15)
  })
})

describe('the tracks within a drive of a town', () => {
  it('gives every track inside it, nearest first, whatever state it’s in', () => {
    const tracks = tracksIn(near())
    expect(tracks[0]).toBe('Music City BMX Association')
    for (const inside of [
      'Oak Mountain BMX',
      'Derby City BMX',
      'Bradley BMX',
      'Shelby Farms BMX',
      'Burdette Park BMX',
    ])
      expect(tracks).toContain(inside)
    expect(tracks.indexOf('Bradley BMX')).toBeLessThan(
      tracks.indexOf('Oak Mountain BMX'),
    )
  })

  it('leaves out tracks past it', () => {
    const tracks = tracksIn(near({ hours: 2 }))
    expect(tracks).toContain('Music City BMX Association')
    expect(tracks).not.toContain('Oak Mountain BMX')
    expect(tracks).not.toContain('Black Mountain BMX')
  })

  it('gives each track’s town, state and rough drive', () => {
    expect(near()).toMatch(
      /- Oak Mountain BMX, Pelham, AL: about \d+ miles, about [\d.]+ hours/,
    )
  })

  it('never places USA BMX’s own listing, which isn’t a track', () => {
    expect(tracksIn(near({ ...LOUISVILLE, hours: MAX_HOURS }))).not.toContain(
      'USA BMX',
    )
  })

  it('says when no track is within the drive', () => {
    expect(near({ latitude: 25.0, longitude: -125.0, hours: 1 })).toMatch(
      /No USA BMX track is within/,
    )
  })

  it('uses the track list it is given, as last read', () => {
    const text = racesNear(MARCH, {
      races: [],
      otherRaces: { readOn: TODAY, events: [] },
      tracks: [['TN', 'Nashville', 'Brand New BMX', 36.17, -86.79]],
    })
    expect(tracksIn(text)).toEqual(['Brand New BMX'])
  })
})

/** A track's line and its races, up to the next track. */
const trackPart = (text: string, name: string) => {
  const from = text.indexOf(`- ${name},`)
  const next = text.indexOf('\n- ', from + 1)
  return from < 0 ? '' : text.slice(from, next < 0 ? undefined : next)
}

describe('the races at them, in the dates asked', () => {
  it('gives Oak Mountain’s own races from its schedule', () => {
    const text = near({}, [
      race('2027-03-06', { name: '2027 Kick-off' }),
      race('2027-03-20'),
      race('2027-04-03'),
      race('2027-03-13', { state: RaceState.CANCELLED }),
    ])
    const ours = trackPart(text, 'Oak Mountain BMX')
    expect(ours).toContain('2027 Kick-off, single point: Saturday, March 6')
    expect(ours).toContain('Local race, single point: Saturday, March 20')
    expect(text).not.toContain('April 3')
    expect(text).not.toContain('March 13')
  })

  it('says how far ahead Oak Mountain’s schedule is posted, when the dates go past it', () => {
    const races = [race('2027-03-06'), race('2027-03-27')]
    expect(
      trackPart(near({ to: '2027-03-27' }, races), 'Oak Mountain BMX'),
    ).not.toMatch(/posted through/)
    expect(
      trackPart(near({ to: '2027-04-30' }, races), 'Oak Mountain BMX'),
    ).toMatch(/posted through Saturday, March 27/)
  })

  it('gives other tracks’ races from USA BMX’s event list, single point ones too, a line a kind', () => {
    const text = near({}, [], {
      readOn: TODAY,
      events: [
        event(),
        event({ id: 2, from: '2027-02-27', to: '2027-02-27' }),
        event({ id: 4, from: '2027-03-16', to: '2027-03-16' }),
        event({
          id: 3,
          kind: 'State Race',
          name: 'State Race',
          from: '2027-03-20',
          to: '2027-03-21',
        }),
      ],
    })
    const shelby = trackPart(text, 'Shelby Farms BMX')
    expect(shelby).toContain(
      'Local Race, single point: Saturday, March 13; Tuesday, March 16',
    )
    expect(shelby).toContain(
      'State Race, double or triple points: Saturday, March 20 to Sunday, March 21',
    )
    expect(text).not.toContain('February 27')
  })

  it('gives only multi-point races over a long span, and says so', () => {
    const text = near({ from: '2027-03-01', to: '2027-06-30' }, [], {
      readOn: TODAY,
      events: [
        event(),
        event({
          id: 3,
          kind: 'State Race',
          name: 'State Race',
          from: '2027-05-01',
          to: '2027-05-01',
        }),
      ],
    })
    expect(text).toContain('State Race')
    expect(text).not.toContain('Local Race')
    expect(text).toMatch(/multi-point races only/)
  })

  it('doesn’t give Oak Mountain’s races twice, from the event list too', () => {
    const text = near({}, [race('2027-03-06')], {
      readOn: TODAY,
      events: [
        event({
          track: 'Oak Mountain BMX',
          city: 'Pelham',
          state: 'AL',
          from: '2027-03-06',
          to: '2027-03-06',
          latitude: 33.3502,
          longitude: -86.7269,
        }),
      ],
    })
    expect(text.match(/single point: Saturday, March 6/gi)).toHaveLength(1)
  })

  it('says a track has nothing posted in the dates, rather than leave it out', () => {
    expect(trackPart(near(), 'Derby City BMX')).toMatch(
      /nothing posted on the lists in those dates/,
    )
  })

  it('gives a Gold Cup qualifier the event list doesn’t have yet, on its announced day', () => {
    const july = { from: '2027-07-01', to: '2027-07-31' }
    expect(trackPart(near(july), 'Bradley BMX')).toContain(
      'Southeast Gold Cup qualifier, triple points (the announced date): Saturday, July 17',
    )
  })

  it('leaves the announced day out once the event list has the qualifier, on any day', () => {
    const bradley = trackPart(
      near({ from: '2027-07-01', to: '2027-07-31' }, [], {
        readOn: TODAY,
        events: [
          event({
            track: 'Bradley BMX',
            city: 'Cleveland',
            state: 'TN',
            kind: 'Gold Cup Qualifier',
            name: 'Gold Cup Qualifier',
            from: '2027-08-07',
            to: '2027-08-07',
            latitude: 35.17,
            longitude: -84.87,
          }),
          event({
            track: 'Bradley BMX',
            city: 'Cleveland',
            state: 'TN',
            from: '2027-07-17',
            to: '2027-07-17',
            latitude: 35.17,
            longitude: -84.87,
          }),
        ],
      }),
      'Bradley BMX',
    )
    expect(bradley).not.toContain('announced')
    expect(bradley).toContain('Local Race, single point: Saturday, July 17')
  })

  it('says a track has no multi-point races, over a long span, rather than nothing', () => {
    const text = near({ from: '2027-03-01', to: '2027-06-30' })
    expect(trackPart(text, 'Derby City BMX')).toMatch(
      /no multi-point races posted/,
    )
    expect(trackPart(text, 'Derby City BMX')).not.toMatch(/nothing posted/)
  })

  it('adds no track for a Gold Cup outside the dates at a place not on the list', () => {
    const text = near({}, [], {
      readOn: TODAY,
      events: [
        event({
          track: 'Gold Cup Arena',
          city: 'Franklin',
          kind: 'Gold Cup Qualifier',
          name: 'Gold Cup Qualifier',
          from: '2027-06-05',
          to: '2027-06-05',
          latitude: 35.925,
          longitude: -86.869,
        }),
      ],
    })
    expect(text).not.toContain('Gold Cup Arena')
  })

  it('still gives a track’s announced qualifier when only the Finals are on the list there', () => {
    const bradley = trackPart(
      near({ from: '2027-07-01', to: '2027-07-31' }, [], {
        readOn: TODAY,
        events: [
          event({
            track: 'Bradley BMX',
            city: 'Cleveland',
            state: 'TN',
            kind: 'Gold Cup Finals',
            name: 'Gold Cup Finals',
            from: '2027-10-01',
            to: '2027-10-03',
            latitude: 35.17,
            longitude: -84.87,
          }),
        ],
      }),
      'Bradley BMX',
    )
    expect(bradley).toContain('(the announced date): Saturday, July 17')
  })

  it('gives a race at a track not on the site’s list under its own name', () => {
    const text = near({}, [], {
      readOn: TODAY,
      events: [
        event({
          track: 'Brand New BMX',
          city: 'Franklin',
          latitude: 35.925,
          longitude: -86.869,
        }),
      ],
    })
    expect(trackPart(text, 'Brand New BMX')).toContain(
      'Local Race, single point: Saturday, March 13',
    )
  })

  it('puts a race at the track of its own name, before one named alike', () => {
    const text = near({ latitude: 40.56, longitude: -111.98, hours: 1 }, [], {
      readOn: TODAY,
      events: [
        event({
          track: 'Rad Canyon BMX Indoor',
          city: 'South Jordan',
          state: 'UT',
          latitude: null,
          longitude: null,
        }),
      ],
    })
    expect(trackPart(text, 'Rad Canyon BMX Indoor')).toContain('March 13')
    expect(trackPart(text, 'Rad Canyon BMX')).not.toContain('March 13')
  })

  it('puts a race known only by where it is at the nearest track', () => {
    const text = near({ latitude: 40.6, longitude: -112.3, hours: 1 }, [], {
      readOn: TODAY,
      events: [
        event({
          track: 'Deseret Peak Arena',
          city: 'Tooele',
          state: 'UT',
          latitude: 40.5735,
          longitude: -112.3794,
        }),
      ],
    })
    expect(trackPart(text, 'Deseret Peak Indoor BMX')).toContain('March 13')
    expect(trackPart(text, 'Deseret Peak BMX')).not.toContain('March 13')
  })

  it('gives the nationals within the drive in the dates', () => {
    const text = near({ from: '2027-10-01', to: '2027-10-31' })
    expect(text).toContain('Derby City Nationals')
    expect(near()).not.toContain('Derby City Nationals')
  })

  it('says which tracks’ races the site doesn’t have, rather than none', () => {
    const text = near()
    expect(trackPart(text, 'Burdette Park BMX')).toMatch(
      /races aren't on this site's lists/,
    )
    expect(trackPart(text, 'Bradley BMX')).not.toMatch(
      /races aren't on this site's lists/,
    )
    expect(text).toMatch(/never say they have none/)
  })

  it('says when USA BMX’s event list hasn’t been read', () => {
    const text = near({}, [race('2027-03-06')], null)
    expect(text).toMatch(/event list hasn't been read/)
    expect(trackPart(text, 'Bradley BMX')).not.toMatch(/nothing posted/)
    expect(trackPart(text, 'Oak Mountain BMX')).toContain('March 6')
  })
})

describe('what Moto asks for', () => {
  const asked = (input: unknown) => nearFrom(input, TODAY)
  const NASH = { place: 'Nashville', latitude: 36.16, longitude: -86.78 }

  it('takes a place, where it is, a drive and dates', () => {
    expect(
      asked({
        ...NASH,
        place: 'Nashville, TN',
        hours: 5,
        from: '2027-03-01',
        to: '2027-03-31',
      }),
    ).toEqual({
      place: 'Nashville, TN',
      latitude: 36.16,
      longitude: -86.78,
      hours: 5,
      from: '2027-03-01',
      to: '2027-03-31',
    })
  })

  it('looks a month ahead from today when no dates are given', () => {
    expect(asked({ ...NASH, hours: 5 })).toMatchObject({
      from: TODAY,
      to: '2027-01-15',
    })
  })

  it('refuses what it can’t measure', () => {
    for (const wrong of [
      null,
      { place: 'Nashville', hours: 5 },
      { ...NASH, latitude: 'x', hours: 5 },
      { ...NASH, hours: 0 },
      { ...NASH, hours: MAX_HOURS + 1 },
      { ...NASH, hours: '5' },
      { ...NASH, latitude: 96, hours: 5 },
      { ...NASH, hours: 5, from: 'March' },
      { ...NASH, hours: 5, from: '2027-04-01', to: '2027-03-01' },
      // Past dates: a model may take "March" for last March.
      { ...NASH, hours: 5, from: '2026-03-01', to: '2026-03-31' },
      { ...NASH, hours: 5, from: '2027-01-01', to: '2099-12-31' },
      // Years ahead: nothing would be posted.
      { ...NASH, hours: 5, from: '2030-03-01', to: '2030-03-31' },
    ])
      expect(typeof asked(wrong), JSON.stringify(wrong)).toBe('string')
  })

  it('keeps drives to a day’s worth', () => {
    expect(MAX_HOURS).toBe(8)
  })
})

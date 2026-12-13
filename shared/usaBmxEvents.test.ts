import { describe, expect, it } from 'vitest'
import { TRACK_LOCATION } from './place'
import {
  EVENT_PAGE_SIZE,
  eventPageUrl,
  isMultiPoint,
  pointsWords,
  milesApart,
  otherRaceLines,
  parseEventPage,
  sameTrack,
  type BmxEvent,
} from './usaBmxEvents'

/** One race as USA BMX's event list gives it (only the fields read). */
const item = (more: Record<string, unknown> = {}) => ({
  id: 700001,
  series_race_type: 'Earned Double',
  name: 'Earned DOUBLE POINTS',
  category: null,
  begins_on: '2026-12-19T00:00:00.000Z',
  ends_on: '2026-12-19T00:00:00.000Z',
  track_name: 'Noonday BMX',
  track_city: 'Marietta',
  track_state_abbreviation: 'GA',
  track_latitude: '34.0',
  track_longitude: '-84.6',
  br_signup_start_time: '9:00 AM',
  br_race_start_time: 'approx 11:00 AM',
  br_entry_fee: '$20',
  is_temporary_track: false,
  temporary_track_name: null,
  temporary_track_city: null,
  temporary_track_state: null,
  temporary_track_latitude: null,
  temporary_track_longitude: null,
  ...more,
})

const page = (items: unknown[], total = items.length) => ({
  data: { items, total_records: total },
})

const event = (more: Partial<BmxEvent> = {}): BmxEvent => ({
  id: 1,
  kind: 'Local Race',
  name: 'Local Race',
  from: '2026-12-19',
  to: '2026-12-19',
  track: 'Noonday BMX',
  city: 'Marietta',
  state: 'GA',
  latitude: 34.0,
  longitude: -84.6,
  signup: '9:00 AM',
  racing: '11:00 AM',
  fee: null,
  ...more,
})

describe("USA BMX's event list", () => {
  it("reads one state's upcoming races a page at a time, 5 to a page, the most it gives", () => {
    expect(EVENT_PAGE_SIZE).toBe(5)
    expect(eventPageUrl('AL', 3)).toBe(
      'https://www.usabmx.com/api/backend/events/event-list?filter_list=upcoming&event_state_code=AL&page_number=3&page_limit=5',
    )
  })

  it('reads a race: its kind, name, days, track, town, map spot, times and fee', () => {
    expect(parseEventPage(page([item()], 12))).toEqual({
      total: 12,
      items: 1,
      events: [
        {
          id: 700001,
          kind: 'Earned Double',
          name: 'Earned DOUBLE POINTS',
          from: '2026-12-19',
          to: '2026-12-19',
          track: 'Noonday BMX',
          city: 'Marietta',
          state: 'GA',
          latitude: 34,
          longitude: -84.6,
          signup: '9:00 AM',
          racing: 'approx 11:00 AM',
          fee: '$20',
        },
      ],
    })
  })

  it('calls a national a National, at a temporary venue when it has one', () => {
    const [national] = parseEventPage(
      page([
        item({
          series_race_type: null,
          category: 'NATIONAL',
          name: 'Blue Ridge Nationals',
          begins_on: '2027-01-29T00:00:00.000Z',
          ends_on: '2027-01-31T00:00:00.000Z',
          track_name: null,
          track_city: null,
          track_state_abbreviation: null,
          track_latitude: null,
          track_longitude: null,
          is_temporary_track: true,
          temporary_track_name: 'Virginia Horse Center',
          temporary_track_city: 'Lexington',
          temporary_track_state: 'VA',
          temporary_track_latitude: '37.8',
          temporary_track_longitude: '-79.4',
        }),
      ]),
    )!.events
    expect(national).toMatchObject({
      kind: 'National',
      from: '2027-01-29',
      to: '2027-01-31',
      track: 'Virginia Horse Center',
      city: 'Lexington',
      state: 'VA',
      latitude: 37.8,
      longitude: -79.4,
    })
  })

  it("leaves out registration days, races with no track, and what it can't read, but counts them as read", () => {
    const read = parseEventPage(
      page([
        item({ series_race_type: 'BMX Registration Day', name: 'Reg Day' }),
        item({ track_name: null }),
        item({ begins_on: 'soon' }),
        item({ series_race_type: null }),
        item({ id: 'x' }),
        'nonsense',
      ]),
    )!
    expect(read.events).toEqual([])
    expect(read.items).toBe(6)
  })

  it("leaves blanks out: a fee, time or spot that isn't given is null", () => {
    const [race] = parseEventPage(
      page([
        item({
          br_entry_fee: ' ',
          br_signup_start_time: null,
          track_latitude: null,
          track_longitude: 'east',
          track_city: '',
        }),
      ]),
    )!.events
    expect(race).toMatchObject({
      fee: null,
      signup: null,
      latitude: null,
      longitude: null,
      city: null,
    })
  })

  it("is null when the list isn't the shape it was, so a change is noticed", () => {
    expect(parseEventPage(null)).toBeNull()
    expect(parseEventPage({ data: {} })).toBeNull()
    expect(
      parseEventPage({ data: { items: [], total_records: 'many' } }),
    ).toBeNull()
    expect(parseEventPage({ code: 400, message: 'page_limit' })).toBeNull()
  })
})

describe('multi-point races', () => {
  it('are the nationals, Gold Cup and state races and doubles; locals, Warnicke and Race For Life singles are single point', () => {
    for (const kind of [
      'National',
      'Gold Cup Qualifier',
      'Gold Cup Qualifier / State Race',
      'State Race',
      'Earned Double',
      'Warnicke Double',
      'Race For Life Double',
      'State Final',
    ])
      expect(isMultiPoint(kind), kind).toBe(true)
    for (const kind of [
      'Local Race',
      'Warnicke',
      'Race For Life',
      'Olympic Day',
    ])
      expect(isMultiPoint(kind), kind).toBe(false)
  })
})

describe("a race's points (user, 2026-12-13)", () => {
  it('follows the kind of race', () => {
    expect(pointsWords('Local Race', 'Local Race')).toBe('single point')
    expect(pointsWords('Warnicke', 'Warnicke')).toBe('single point')
    expect(pointsWords('Race For Life', 'Race for Life')).toBe('single point')
    expect(pointsWords('Earned Double', 'Earned Double')).toBe('double points')
    expect(pointsWords('Warnicke Double', 'Warnicke')).toBe('double points')
    expect(pointsWords('Gold Cup Qualifier', 'Gold Cup Qualifier')).toBe(
      'triple points',
    )
    expect(
      pointsWords(
        'Gold Cup Qualifier / State Race',
        'Gold Cup/State Championship QUALIFIER TRIPLE POINTS',
      ),
    ).toBe('triple points')
    expect(
      pointsWords('State Final', '2027 Florida State Championship - Final'),
    ).toBe('triple points')
    // Friday is a double point pre-race (user, 2026-12-13).
    expect(pointsWords('Gold Cup Finals', 'Southeast Gold Cup Finals')).toBe(
      'a double point pre-race on Friday, then quadruple points Saturday and Sunday',
    )
    expect(pointsWords('National', 'Sunshine State Nationals')).toBe(
      'a national',
    )
    expect(
      pointsWords(
        'Gold Cup Qualifier',
        'Gold Cup Qualifier - qualify for the Gold Cup Finals',
      ),
    ).toBe('triple points')
  })

  it("gives a state qualifier's double or triple from its name, when the track wrote it", () => {
    expect(
      pointsWords('State Race', 'State Championship QUALIFIER DOUBL POINTS'),
    ).toBe('double points')
    expect(
      pointsWords('State Race', 'State Championship QUALIFIER TRIPLE POINTS'),
    ).toBe('triple points')
    expect(pointsWords('State Race', 'State Qualifier')).toBe(
      'double or triple points',
    )
  })
})

describe('the same track under two names', () => {
  it("matches the way the Gold Cup schedule and the event list write a track's name", () => {
    expect(sameTrack('Rock Island Indoor', 'Rock Island Indoor BMX')).toBe(true)
    expect(sameTrack('Mag Ridge BMX Park', 'Mag Ridge BMX')).toBe(true)
    expect(sameTrack('Tampa BMX Raceway, Inc.', 'Tampa BMX')).toBe(true)
    expect(sameTrack('Noonday BMX', 'Noonday BMX')).toBe(true)
    expect(sameTrack('Lexington BMX', 'Rock Hill BMX Supercross Track')).toBe(
      false,
    )
    expect(sameTrack('Capital City BMX', 'Capitol City BMX')).toBe(false)
  })
})

describe('miles apart', () => {
  it('is the straight line, in miles', () => {
    // Oak Mountain to downtown Nashville: about 195 miles straight.
    const miles = milesApart(TRACK_LOCATION, {
      latitude: 36.1627,
      longitude: -86.7816,
    })
    expect(miles).toBeGreaterThan(190)
    expect(miles).toBeLessThan(200)
    expect(milesApart(TRACK_LOCATION, TRACK_LOCATION)).toBe(0)
  })
})

describe('the other races, for Moto', () => {
  const lines = (events: BmxEvent[]) =>
    otherRaceLines({ readOn: '2026-12-18', events }, '2026-12-18').join('\n')

  it('says where the list is from, when it was read, and that the miles are straight lines', () => {
    const text = lines([])
    expect(text).toContain("USA BMX's event list (usabmx.com)")
    expect(text).toContain('read Friday, December 18, 2026')
    expect(text).toMatch(/straight line/i)
    expect(text).toMatch(/Oak Mountain's own races are above/)
  })

  it("says single point races later than 3 weeks aren't in it, so Moto never says there are none", () => {
    expect(lines([])).toContain(
      "Single point races after Thursday, January 7, 2027 aren't in this list: for those, point to the Find Events page on usabmx.com, and never say there are none.",
    )
  })

  it('gives every multi-point race still to come, and the single point races of the next 3 weeks', () => {
    const text = lines([
      event({
        id: 1,
        kind: 'Local Race',
        from: '2027-01-07',
        to: '2027-01-07',
      }),
      event({
        id: 2,
        kind: 'Local Race',
        from: '2027-01-08',
        to: '2027-01-08',
      }),
      event({
        id: 3,
        kind: 'State Race',
        from: '2027-06-05',
        to: '2027-06-05',
      }),
      event({
        id: 4,
        kind: 'Earned Double',
        from: '2026-12-17',
        to: '2026-12-17',
      }),
      event({ id: 5, kind: 'Warnicke', from: '2026-12-18', to: '2026-12-18' }),
    ])
    expect(text).toContain('Thursday, January 7, 2027')
    expect(text).not.toContain('January 8, 2027')
    expect(text).toContain('Saturday, June 5, 2027')
    expect(text).not.toContain('December 17')
    expect(text).toContain('Friday, December 18, 2026')
  })

  it("gives each race's day, kind and points, track, town, miles, times and fee", () => {
    expect(
      lines([
        event({
          kind: 'Earned Double',
          name: 'Earned DOUBLE POINTS',
          fee: '$20',
        }),
      ]),
    ).toContain(
      '- Saturday, December 19, 2026: Earned Double, double points (Earned DOUBLE POINTS): Noonday BMX, Marietta, GA, 130 miles in a straight line; sign-up 9:00 AM, racing 11:00 AM; entry $20',
    )
    expect(
      lines([
        event({
          name: 'Local Race',
          from: '2027-01-01',
          to: '2027-01-03',
          latitude: null,
          signup: null,
          racing: null,
          city: null,
        }),
      ]),
    ).toContain(
      '- Friday, January 1, 2027 to Sunday, January 3, 2027: Local Race, single point: Noonday BMX, GA',
    )
  })

  it('puts them in date order, nearest first on a day', () => {
    const text = lines([
      event({ id: 1, track: 'Far BMX', latitude: 30, longitude: -81 }),
      event({ id: 2, track: 'Near BMX', latitude: 33.5, longitude: -86.8 }),
      event({
        id: 3,
        track: 'Early BMX',
        from: '2026-12-18',
        to: '2026-12-18',
      }),
    ])
    expect(text.indexOf('Early BMX')).toBeLessThan(text.indexOf('Near BMX'))
    expect(text.indexOf('Near BMX')).toBeLessThan(text.indexOf('Far BMX'))
  })

  it("leaves Oak Mountain out: its races come from the track's own schedule", () => {
    expect(lines([event({ track: 'Oak Mountain BMX' })])).not.toContain(
      'Oak Mountain BMX,',
    )
  })

  it("says so when the list hasn't been read", () => {
    expect(otherRaceLines(null, '2026-12-18')).toEqual([
      "Other tracks' races: USA BMX's event list hasn't been read yet. For races at other tracks, point to the Find Events page on usabmx.com.",
    ])
  })
})

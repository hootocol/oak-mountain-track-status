import { describe, expect, it } from 'vitest'
import { MAX_HOURS } from '../shared/racesNear'
import { RacePoints } from '../shared/races'
import { RaceState } from '../shared/track'
import { NEAR_LOOKUP, lookUpRacesNear } from './racesNearLookup'

const TODAY = '2026-12-16'

// Moto picked tracks within a drive from memory and left some out (user,
// 2026-12-16): it's offered a lookup that measures instead.
describe('the lookup of tracks and races within a drive', () => {
  it('is offered to Moto for every drive question, from any town', () => {
    const { description, input_schema } = NEAR_LOOKUP.tool
    expect(NEAR_LOOKUP.tool.name).toBe('find_races_near')
    expect(description).toMatch(/never pick tracks from memory/i)
    expect(description).toMatch(/Oak Mountain itself/)
    expect(input_schema.required).toEqual([
      'place',
      'latitude',
      'longitude',
      'hours',
    ])
    expect(input_schema.properties.hours.maximum).toBe(MAX_HOURS)
  })

  it('answers from the site’s own races', async () => {
    const text = await lookUpRacesNear(
      {
        place: 'Nashville, TN',
        latitude: 36.1627,
        longitude: -86.7816,
        hours: 5,
        from: '2027-03-01',
        to: '2027-03-31',
      },
      TODAY,
      {
        races: [
          {
            date: '2027-03-06',
            practiceStart: '12:00',
            practiceEnd: '13:30',
            clinic: null,
            name: null,
            fee: 10,
            points: RacePoints.SINGLE,
            state: RaceState.ON,
            postponedTo: null,
            makeupFor: null,
          },
        ],
        otherRaces: { readOn: TODAY, events: [] },
      },
    )
    expect(text).toContain('- Oak Mountain BMX, Pelham, AL')
    expect(text).toContain('Local race, single point: Saturday, March 6')
  })

  it('tells Moto what to fix when it asks wrongly', async () => {
    expect(
      await lookUpRacesNear({ place: 'Nashville' }, TODAY, {
        races: [],
        otherRaces: null,
      }),
    ).toMatch(/latitude and longitude/)
  })
})

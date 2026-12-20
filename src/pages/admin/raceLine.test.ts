import { describe, expect, it } from 'vitest'
import { RacePoints } from '../../../shared/races'
import { RaceState } from '../../../shared/track'
import { raceLine } from './raceLine'

describe('a race at a glance', () => {
  const race = {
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

  it('gives practice, the points, and the entry fee when there is one', () => {
    expect(raceLine(race)).toBe('Practice 9:00 am to 10:30 am · Single point')
    expect(raceLine({ ...race, fee: 35, points: RacePoints.TRIPLE })).toBe(
      'Practice 9:00 am to 10:30 am · Triple points · Entry $35',
    )
    // From a server rolled back to before points: no empty part.
    expect(raceLine({ ...race, fee: 35, points: undefined as never })).toBe(
      'Practice 9:00 am to 10:30 am · Entry $35',
    )
  })
})

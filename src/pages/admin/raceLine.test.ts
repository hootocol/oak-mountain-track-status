import { describe, expect, it } from 'vitest'
import { RacePoints } from '../../../shared/races'
import { RaceState } from '../../../shared/track'
import { nextRaceWhen, raceLine } from './raceLine'

describe('when the next race is', () => {
  it('counts days for the next two weeks, then weeks', () => {
    expect(nextRaceWhen('2026-12-12', '2026-12-12')).toBe('Race today')
    expect(nextRaceWhen('2026-12-12', '2026-12-13')).toBe('Next race tomorrow')
    expect(nextRaceWhen('2026-12-12', '2026-12-14')).toBe('Next race in 2 days')
    expect(nextRaceWhen('2026-12-12', '2026-12-25')).toBe(
      'Next race in 13 days',
    )
    expect(nextRaceWhen('2026-12-12', '2026-12-26')).toBe(
      'Next race in 2 weeks',
    )
    // Over the spring clock change, still whole days.
    expect(nextRaceWhen('2027-03-06', '2027-03-20')).toBe(
      'Next race in 2 weeks',
    )
    expect(nextRaceWhen('2026-12-12', '2027-03-06')).toBe(
      'Next race in 12 weeks',
    )
  })
})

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

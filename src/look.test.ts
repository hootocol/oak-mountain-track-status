import { describe, expect, it } from 'vitest'
import { RacePoints } from '../shared/races'
import { RaceState, TrackStatus, TrackView } from '../shared/track'
import { Rider, Tone, heroLook } from './look'

const RACE = {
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
const PRACTICE = { date: '2026-12-19', start: '17:00', end: '19:00' }

describe('the top of the front page', () => {
  it('lets the rider down when the track is closed', () => {
    expect(
      heroLook({ kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET }),
    ).toEqual({ tone: TrackStatus.CLOSED_WET, rider: Rider.LET_DOWN })
    expect(
      heroLook({
        kind: TrackView.CLOSED,
        reason: TrackStatus.CLOSED_TRACK_WORK,
      }),
    ).toEqual({ tone: TrackStatus.CLOSED_TRACK_WORK, rider: Rider.DIG })
  })

  it('puts the rider at the gate on race day', () => {
    expect(heroLook({ kind: TrackView.RACE_DAY, race: RACE })).toEqual({
      tone: Tone.RACE,
      rider: Rider.GATE,
    })
  })

  it('has the rider in the air when the track is open, or for practice', () => {
    expect(heroLook({ kind: TrackView.OPEN }).rider).toBe(Rider.JUMP)
    expect(
      heroLook({
        kind: TrackView.PRACTICE,
        practice: { ...PRACTICE, isOn: true },
      }),
    ).toEqual({ tone: Tone.RACE, rider: Rider.JUMP })
    expect(
      heroLook({
        kind: TrackView.NO_PRACTICE,
        practice: { ...PRACTICE, isOn: false },
      }),
    ).toEqual({ tone: Tone.OPEN, rider: Rider.JUMP })
  })
})

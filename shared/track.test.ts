import { describe, expect, it } from 'vitest'
import { closureLog } from './closures'
import { nextRacePost, statusPost } from './facebook'
import { RaceProblem, raceTimesProblem } from './races'
import { TrackStatus, TrackView, isTrackStatus, trackView } from './track'

const race = {
  date: '2026-12-19',
  practiceStart: '09:00',
  practiceEnd: '10:30',
}
const URL = 'https://example.org'

describe('what the front page shows', () => {
  it('shows the status the operator set', () => {
    expect(trackView(TrackStatus.OPEN, [], '2026-12-18')).toEqual({
      kind: TrackView.OPEN,
    })
    expect(trackView(TrackStatus.CLOSED_WET, [], '2026-12-18')).toEqual({
      kind: TrackView.CLOSED,
      reason: TrackStatus.CLOSED_WET,
    })
    expect(trackView(TrackStatus.CLOSED_TRACK_WORK, [], '2026-12-18')).toEqual({
      kind: TrackView.CLOSED,
      reason: TrackStatus.CLOSED_TRACK_WORK,
    })
  })

  it('is open before the operator has ever set a status', () => {
    expect(trackView(null, [], '2026-12-18').kind).toBe(TrackView.OPEN)
  })

  it("turns an open track into race day on a race's date", () => {
    expect(trackView(TrackStatus.OPEN, [race], '2026-12-19')).toEqual({
      kind: TrackView.RACE_DAY,
      race,
    })
    expect(trackView(TrackStatus.OPEN, [race], '2026-12-18').kind).toBe(
      TrackView.OPEN,
    )
  })

  it('keeps a closure on a race day', () => {
    expect(trackView(TrackStatus.CLOSED_WET, [race], '2026-12-19').kind).toBe(
      TrackView.CLOSED,
    )
  })

  it('knows the statuses', () => {
    expect(isTrackStatus('closed_wet')).toBe(true)
    expect(isTrackStatus('practice_only')).toBe(false)
    expect(isTrackStatus(undefined)).toBe(false)
  })
})

describe('race times', () => {
  it('needs practice & registration to start before it ends', () => {
    expect(raceTimesProblem('09:00', '10:30')).toBeNull()
    expect(raceTimesProblem('10:30', '10:30')).toBe(RaceProblem.ORDER)
    expect(raceTimesProblem('11:00', '10:30')).toBe(RaceProblem.ORDER)
  })

  it('needs real times', () => {
    expect(raceTimesProblem('9', '10:30')).toBe(RaceProblem.TIME)
    expect(raceTimesProblem('09:00', undefined)).toBe(RaceProblem.TIME)
  })
})

describe('the closure log', () => {
  const at = (day: number, hour: number) =>
    `2026-12-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:00:00Z`

  it('runs each closure from when it was set until the track opened', () => {
    expect(
      closureLog([
        { status: TrackStatus.CLOSED_WET, changedAt: at(1, 12) },
        { status: TrackStatus.OPEN, changedAt: at(3, 15) },
        { status: TrackStatus.CLOSED_TRACK_WORK, changedAt: at(8, 14) },
        { status: TrackStatus.OPEN, changedAt: at(8, 20) },
      ]),
    ).toEqual([
      { reason: TrackStatus.CLOSED_TRACK_WORK, from: at(8, 14), to: at(8, 20) },
      { reason: TrackStatus.CLOSED_WET, from: at(1, 12), to: at(3, 15) },
    ])
  })

  it('counts setting the same closure again as the same closure', () => {
    expect(
      closureLog([
        { status: TrackStatus.CLOSED_WET, changedAt: at(1, 12) },
        { status: TrackStatus.CLOSED_WET, changedAt: at(2, 13) },
        { status: TrackStatus.OPEN, changedAt: at(3, 15) },
        { status: TrackStatus.OPEN, changedAt: at(4, 15) },
      ]),
    ).toEqual([
      { reason: TrackStatus.CLOSED_WET, from: at(1, 12), to: at(3, 15) },
    ])
  })

  it('starts a new closure when the reason changes', () => {
    expect(
      closureLog([
        { status: TrackStatus.CLOSED_WET, changedAt: at(1, 12) },
        { status: TrackStatus.CLOSED_TRACK_WORK, changedAt: at(2, 13) },
      ]),
    ).toEqual([
      { reason: TrackStatus.CLOSED_TRACK_WORK, from: at(2, 13), to: null },
      { reason: TrackStatus.CLOSED_WET, from: at(1, 12), to: at(2, 13) },
    ])
  })
})

describe('posts for Facebook', () => {
  it('says the track is open', () => {
    expect(statusPost({ kind: TrackView.OPEN }, URL)).toBe(
      'The Oak Mountain BMX track is open. Come ride!\n\nTrack status: https://example.org',
    )
  })

  it('says why the track is closed, and to check back', () => {
    expect(
      statusPost(
        { kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET },
        URL,
      ),
    ).toBe(
      'The Oak Mountain BMX track is closed: the track is wet. Check back for updates.\n\nTrack status: https://example.org',
    )
    expect(
      statusPost(
        { kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_TRACK_WORK },
        URL,
      ),
    ).toBe(
      'The Oak Mountain BMX track is closed for track work. Check back for updates.\n\nTrack status: https://example.org',
    )
  })

  it('gets excited on race day', () => {
    expect(statusPost({ kind: TrackView.RACE_DAY, race }, URL)).toBe(
      "It's RACE DAY at Oak Mountain BMX! 🏁\n\nPractice & registration 9:00 am to 10:30 am. Racing starts right after!\n\nTrack status: https://example.org",
    )
  })

  it('announces the next race', () => {
    expect(nextRacePost(race, URL)).toBe(
      'Next race at Oak Mountain BMX: Saturday, December 19! 🏁\n\nPractice & registration 9:00 am to 10:30 am. Racing starts right after.\n\nTrack status: https://example.org',
    )
  })
})

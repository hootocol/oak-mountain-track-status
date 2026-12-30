import { describe, expect, it } from 'vitest'
import { closureLog } from './closures'
import { nextRacePost, statusPost } from './facebook'
import { PracticeProblem, practiceTimesProblem } from './practice'
import {
  RaceProblem,
  entryPhrase,
  isMakeup,
  makeupNote,
  raceDetailsProblem,
  raceName,
  raceOff,
  raceTimesProblem,
  RACE_POINT_CHOICES,
  RacePoints,
  pointsPhrase,
} from './races'
import type { Practice, Race } from './track'
import {
  RaceState,
  TrackStatus,
  TrackView,
  isTrackStatus,
  nextRace,
  trackView,
} from './track'

const race: Race = {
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
const goldCup: Race = {
  ...race,
  name: 'Gold Cup',
  fee: 35,
  points: RacePoints.TRIPLE,
}
const withClinic: Race = { ...race, clinic: { start: '08:00', end: '09:00' } }
const practice: Practice = {
  date: '2026-12-15',
  start: '17:00',
  end: '19:00',
  isOn: true,
}
const cancelled: Practice = { ...practice, isOn: false }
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

  it("doesn't make a postponed or cancelled race a race day", () => {
    for (const state of [RaceState.POSTPONED, RaceState.CANCELLED]) {
      expect(
        trackView(TrackStatus.OPEN, [{ ...race, state }], '2026-12-19').kind,
      ).toBe(TrackView.OPEN)
    }
  })

  it('keeps a closure on a race day', () => {
    expect(trackView(TrackStatus.CLOSED_WET, [race], '2026-12-19').kind).toBe(
      TrackView.CLOSED,
    )
  })

  it("shows practice on the day it's announced", () => {
    expect(trackView(TrackStatus.OPEN, [], '2026-12-15', practice)).toEqual({
      kind: TrackView.PRACTICE,
      practice,
    })
    expect(trackView(null, [], '2026-12-15', cancelled)).toEqual({
      kind: TrackView.NO_PRACTICE,
      practice: cancelled,
    })
  })

  it('goes back to open once practice is over', () => {
    expect(
      trackView(TrackStatus.OPEN, [], '2026-12-15', practice, '18:59').kind,
    ).toBe(TrackView.PRACTICE)
    expect(
      trackView(TrackStatus.OPEN, [], '2026-12-15', practice, '19:00').kind,
    ).toBe(TrackView.OPEN)
    expect(
      trackView(TrackStatus.OPEN, [], '2026-12-15', cancelled, '19:30').kind,
    ).toBe(TrackView.OPEN)
  })

  it('forgets a practice announced for another day', () => {
    expect(trackView(TrackStatus.OPEN, [], '2026-12-16', practice).kind).toBe(
      TrackView.OPEN,
    )
  })

  // Closed with practice off, the front page said nothing of practice
  // (user, 2026-12-22).
  it("says there's no practice on a closed track, until practice would have ended", () => {
    expect(
      trackView(TrackStatus.CLOSED_WET, [], '2026-12-15', cancelled, '18:00'),
    ).toEqual({
      kind: TrackView.CLOSED,
      reason: TrackStatus.CLOSED_WET,
      noPractice: cancelled,
    })
    expect(
      trackView(TrackStatus.CLOSED_WET, [], '2026-12-15', cancelled, '19:30'),
    ).toEqual({ kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET })
    expect(
      trackView(TrackStatus.CLOSED_WET, [], '2026-12-16', cancelled, '18:00'),
    ).toEqual({ kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET })
    // Practice on with the track closed: the closure alone, as before.
    expect(
      trackView(TrackStatus.CLOSED_WET, [], '2026-12-15', practice, '18:00'),
    ).toEqual({ kind: TrackView.CLOSED, reason: TrackStatus.CLOSED_WET })
  })

  it('keeps a closure, and race day, over practice', () => {
    expect(
      trackView(TrackStatus.CLOSED_WET, [], '2026-12-15', practice).kind,
    ).toBe(TrackView.CLOSED)
    expect(
      trackView(
        TrackStatus.OPEN,
        [{ ...race, date: '2026-12-15' }],
        '2026-12-15',
        practice,
      ).kind,
    ).toBe(TrackView.RACE_DAY)
  })

  it('knows the statuses', () => {
    expect(isTrackStatus('closed_wet')).toBe(true)
    expect(isTrackStatus('practice_only')).toBe(false)
    expect(isTrackStatus(undefined)).toBe(false)
  })
})

describe("a race's name and fee", () => {
  it('takes a name, a fee in whole dollars, or neither', () => {
    expect(raceDetailsProblem(null, null)).toBeNull()
    expect(raceDetailsProblem('Gold Cup', 35)).toBeNull()
    expect(raceDetailsProblem(undefined, undefined)).toBeNull()
    expect(raceDetailsProblem('BMX Registration Day', 0)).toBeNull()
  })

  it('refuses an empty or very long name', () => {
    expect(raceDetailsProblem('  ', null)).toBe(RaceProblem.NAME)
    expect(raceDetailsProblem('x'.repeat(61), null)).toBe(RaceProblem.NAME)
    expect(raceDetailsProblem(7, null)).toBe(RaceProblem.NAME)
  })

  it('refuses a fee that is not whole dollars', () => {
    expect(raceDetailsProblem(null, -1)).toBe(RaceProblem.FEE)
    expect(raceDetailsProblem(null, 10.5)).toBe(RaceProblem.FEE)
    expect(raceDetailsProblem(null, '10')).toBe(RaceProblem.FEE)
    expect(raceDetailsProblem(null, 1001)).toBe(RaceProblem.FEE)
  })

  it("takes a race's points: single, double or triple (user, 2026-12-13)", () => {
    for (const points of Object.values(RacePoints))
      expect(raceDetailsProblem(null, null, points)).toBeNull()
    // Left out by an older page: single, like a local race.
    expect(raceDetailsProblem(null, null, undefined)).toBeNull()
    for (const points of [0, 4, 1.5, '2', null])
      expect(raceDetailsProblem(null, null, points)).toBe(RaceProblem.POINTS)
  })

  it('says how many points a race is worth', () => {
    expect(RACE_POINT_CHOICES.map(({ points }) => points)).toEqual([1, 2, 3])
    expect(
      RACE_POINT_CHOICES.map(({ points }) => pointsPhrase(points)),
    ).toEqual(['Single point', 'Double points', 'Triple points'])
  })

  it('says what entry costs', () => {
    expect(entryPhrase(35)).toBe('Entry $35')
    expect(entryPhrase(0)).toBe('Free entry')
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

  it('takes a clinic that ends by the time practice & registration starts', () => {
    expect(
      raceTimesProblem('09:00', '10:30', { start: '08:00', end: '09:00' }),
    ).toBeNull()
    expect(raceTimesProblem('09:00', '10:30', null)).toBeNull()
    expect(raceTimesProblem('09:00', '10:30', undefined)).toBeNull()
    expect(
      raceTimesProblem('09:00', '10:30', { start: '08:00', end: '09:15' }),
    ).toBe(RaceProblem.CLINIC_BEFORE)
  })

  it("needs a clinic's times, in order", () => {
    expect(
      raceTimesProblem('09:00', '10:30', { start: '', end: '08:30' }),
    ).toBe(RaceProblem.CLINIC_TIME)
    expect(raceTimesProblem('09:00', '10:30', '08:00')).toBe(
      RaceProblem.CLINIC_TIME,
    )
    expect(
      raceTimesProblem('09:00', '10:30', { start: '08:30', end: '08:30' }),
    ).toBe(RaceProblem.CLINIC_ORDER)
  })
})

describe('practice times', () => {
  it('needs real times, starting before they end', () => {
    expect(practiceTimesProblem('17:00', '19:00')).toBeNull()
    expect(practiceTimesProblem('5pm', '19:00')).toBe(PracticeProblem.TIME)
    expect(practiceTimesProblem('19:00', '17:00')).toBe(PracticeProblem.ORDER)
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
      "It's RACE DAY at Oak Mountain BMX! 🏁\n\nPractice & registration 9:00 am to 10:30 am. Racing starts right after! Single point.\n\nTrack status: https://example.org",
    )
  })

  it('puts the free clinic first, and invites new riders', () => {
    expect(
      statusPost({ kind: TrackView.RACE_DAY, race: withClinic }, URL),
    ).toBe(
      "It's RACE DAY at Oak Mountain BMX! 🏁\n\nFree clinic with Coach Donna 8:00 am to 9:00 am. Practice & registration 9:00 am to 10:30 am. Racing starts right after! Single point.\n\nNew riders: come to the free clinic, then race the same day. Your first single point race is free, and loaner bikes and helmets are free at practice, races and clinics. Wear long sleeves, long pants and closed-toed shoes every time you ride, for safety. They're required at races and other sanctioned events. Gloves are recommended, not required: they help avoid hand injuries in a fall.\n\nTrack status: https://example.org",
    )
    expect(nextRacePost(withClinic, URL)).toBe(
      "Next race at Oak Mountain BMX: Saturday, December 19! 🏁\n\nFree clinic with Coach Donna 8:00 am to 9:00 am. Practice & registration 9:00 am to 10:30 am. Racing starts right after. Single point.\n\nNew riders: come to the free clinic, then race the same day. Your first single point race is free, and loaner bikes and helmets are free at practice, races and clinics. Wear long sleeves, long pants and closed-toed shoes every time you ride, for safety. They're required at races and other sanctioned events. Gloves are recommended, not required: they help avoid hand injuries in a fall.\n\nTrack status: https://example.org",
    )
  })

  it("announces practice, and says when there's none", () => {
    expect(statusPost({ kind: TrackView.PRACTICE, practice }, URL)).toBe(
      'Practice is ON tonight at Oak Mountain BMX! 🚴\n\n5:00 pm to 7:00 pm. See you at the track!\n\nTrack status: https://example.org',
    )
    expect(
      statusPost({ kind: TrackView.NO_PRACTICE, practice: cancelled }, URL),
    ).toBe(
      'No practice tonight at Oak Mountain BMX. The track is still open for riding.\n\nTrack status: https://example.org',
    )
  })

  it('says today for a practice in the day', () => {
    expect(
      statusPost(
        {
          kind: TrackView.PRACTICE,
          practice: { ...practice, start: '10:00', end: '12:00' },
        },
        URL,
      ),
    ).toMatch(/^Practice is ON today at/)
  })

  it("names the race and says its points and what entry costs, when they're set", () => {
    expect(nextRacePost(goldCup, URL)).toBe(
      'Next race at Oak Mountain BMX: Gold Cup, Saturday, December 19! 🏁\n\nPractice & registration 9:00 am to 10:30 am. Racing starts right after. Triple points. Entry $35.\n\nTrack status: https://example.org',
    )
    expect(statusPost({ kind: TrackView.RACE_DAY, race: goldCup }, URL)).toBe(
      "It's RACE DAY at Oak Mountain BMX: Gold Cup! 🏁\n\nPractice & registration 9:00 am to 10:30 am. Racing starts right after! Triple points. Entry $35.\n\nTrack status: https://example.org",
    )
  })

  it('says a makeup race is one, in posts (D42)', () => {
    const makeup = { ...race, makeupFor: '2026-12-12' }
    expect(nextRacePost(makeup, URL)).toContain(
      'Next race at Oak Mountain BMX: Makeup race, Saturday, December 19! 🏁\n\nMakeup for the race on Saturday, December 12. Practice',
    )
    expect(
      statusPost({ kind: TrackView.RACE_DAY, race: makeup }, URL),
    ).toContain(
      "It's RACE DAY at Oak Mountain BMX: Makeup race! 🏁\n\nMakeup for the race on Saturday, December 12. Practice",
    )
  })

  it('announces the next race', () => {
    expect(nextRacePost(race, URL)).toBe(
      'Next race at Oak Mountain BMX: Saturday, December 19! 🏁\n\nPractice & registration 9:00 am to 10:30 am. Racing starts right after. Single point.\n\nTrack status: https://example.org',
    )
  })
})

describe('races that are off', () => {
  const off = { ...race, state: RaceState.CANCELLED }
  const later = { ...race, date: '2027-01-09' }

  it('finds the next race that is on, from a date', () => {
    expect(nextRace([off, later], '2026-12-12')).toBe(later)
    expect(nextRace([race, later], '2026-12-19')).toBe(race)
    expect(nextRace([race, later], '2026-12-20')).toBe(later)
    expect(nextRace([off], '2026-12-12')).toBeUndefined()
  })

  it('says why a race is off, and where a postponed one went', () => {
    expect(raceOff(race)).toBeNull()
    expect(raceOff(off)).toBe('Cancelled')
    expect(raceOff({ ...race, state: RaceState.POSTPONED })).toBe(
      'Postponed, new date to come',
    )
    expect(
      raceOff({
        ...race,
        state: RaceState.POSTPONED,
        postponedTo: '2027-01-09',
      }),
    ).toBe('Postponed to Saturday, January 9')
  })

  it('names a makeup as one, wherever a race is named (user, 2026-12-15; D42)', () => {
    const makeup = { ...race, makeupFor: '2026-12-12' }
    expect(raceName(race)).toBeNull()
    expect(raceName({ ...race, name: 'Gold Cup' })).toBe('Gold Cup')
    expect(raceName(makeup)).toBe('Makeup race')
    expect(raceName({ ...makeup, name: 'Gold Cup' })).toBe('Gold Cup makeup')
  })

  it('takes a race from a server rolled back to before makeups as no makeup (review, 2026-12-15)', () => {
    const { makeupFor: _gone, ...old } = race
    const fromOldServer = old as Race
    expect(isMakeup(fromOldServer)).toBe(false)
    expect(raceName(fromOldServer)).toBeNull()
    expect(makeupNote(fromOldServer)).toBeNull()
    expect(isMakeup({ ...race, makeupFor: '2026-12-12' })).toBe(true)
  })

  it('says which race a makeup makes up', () => {
    expect(makeupNote(race)).toBeNull()
    expect(makeupNote({ ...race, makeupFor: '2026-12-12' })).toBe(
      'Makeup for the race on Saturday, December 12',
    )
  })
})

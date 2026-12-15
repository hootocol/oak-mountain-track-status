import { describe, expect, it } from 'vitest'
import { RacePoints } from './races'
import { RaceState, type Race } from './track'
import { MOST_SENT, notHere, toSend, usaBmxClock } from './usaBmxRequests'

const race = (date: string, change: Partial<Race> = {}): Race => ({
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
  ...change,
})

describe('usaBmxClock', () => {
  it.each([
    ['12:00', '12:00 PM'],
    ['13:30', '1:30 PM'],
    ['17:00', '5:00 PM'],
    ['09:05', '9:05 AM'],
    ['00:15', '12:15 AM'],
  ])('writes %s as USA BMX does: %s', (time, words) => {
    expect(usaBmxClock(time)).toBe(words)
  })
})

describe('toSend (user, 2026-12-14)', () => {
  const today = '2026-12-14'

  it('is each single-point race still on, after today, not on USA BMX yet, registration as its practice', () => {
    expect(
      toSend(
        [
          race('2026-12-14'),
          race('2027-03-06'),
          race('2027-03-13'),
          race('2027-05-22', { points: RacePoints.TRIPLE, name: 'Gold Cup' }),
          race('2027-05-23', { points: RacePoints.DOUBLE }),
          race('2027-06-05', { practiceStart: '17:00', practiceEnd: '18:30' }),
          race('2027-06-19', { state: RaceState.CANCELLED }),
          race('2027-06-26', { state: RaceState.POSTPONED }),
        ],
        new Set(['2027-03-06']),
        today,
      ),
    ).toEqual([
      {
        date: '2027-03-13',
        registrationStart: '12:00 PM',
        registrationEnd: '1:30 PM',
      },
      {
        date: '2027-06-05',
        registrationStart: '5:00 PM',
        registrationEnd: '6:30 PM',
      },
    ])
  })

  it("never sends a makeup race: USA BMX keeps the race it's for (user, 2026-12-15)", () => {
    expect(
      toSend(
        [
          // A makeup, known by its own link, even with the race it's for
          // long past (D42).
          race('2027-03-07', { makeupFor: '2026-11-07' }),
          race('2027-03-13'),
          // Postponed to a day another race happens to be on: that one goes.
          race('2027-03-20', {
            state: RaceState.POSTPONED,
            postponedTo: '2027-03-27',
          }),
          race('2027-03-27'),
        ],
        new Set(),
        today,
      ).map(({ date }) => date),
    ).toEqual(['2027-03-13', '2027-03-27'])
  })

  it('is nothing when every race is there', () => {
    expect(
      toSend([race('2027-03-06')], new Set(['2027-03-06']), today),
    ).toEqual([])
  })

  it('sends no more than a tap can carry', () => {
    expect(MOST_SENT).toBeGreaterThanOrEqual(31)
    expect(MOST_SENT).toBeLessThanOrEqual(45)
  })
})

describe('notHere (user, 2026-12-15)', () => {
  const today = '2026-12-14'

  it('is each date USA BMX has a race on, after today, with no race on here that day, in order', () => {
    expect(
      notHere(
        [
          race('2027-03-06'),
          // Any points: a Gold Cup here is a race here.
          race('2027-05-22', { points: RacePoints.TRIPLE }),
          race('2027-06-19', { state: RaceState.CANCELLED }),
          // Postponed: that day and its makeup are both still here, so
          // USA BMX's race for it stays (user, 2026-12-15).
          race('2027-06-26', {
            state: RaceState.POSTPONED,
            postponedTo: '2027-07-03',
          }),
          race('2027-07-10', { state: RaceState.POSTPONED }),
        ],
        new Set([
          '2026-12-12',
          '2026-12-14',
          '2027-07-03',
          '2027-07-10',
          '2027-06-26',
          '2027-06-19',
          '2027-05-22',
          '2027-04-03',
          '2027-03-06',
        ]),
        today,
      ),
    ).toEqual(['2027-04-03', '2027-06-19'])
  })
})

// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RacePoints } from '../../shared/races'
import { ClinicKind, RaceState, type Race } from '../../shared/track'
import { UpcomingRaces } from './UpcomingRaces'

const race = (date: string, points: RacePoints | undefined): Race => ({
  date,
  practiceStart: '12:00',
  practiceEnd: '13:30',
  clinics: [],
  name: null,
  fee: null,
  points: points as RacePoints,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
})

describe('the races coming up', () => {
  it('leaves out the points line for a race without points, as from a server before points', () => {
    const { container } = render(
      <UpcomingRaces
        races={[
          race('2027-03-06', RacePoints.SINGLE),
          race('2027-03-13', undefined),
        ]}
        today="2027-03-01"
      />,
    )
    const later = container.querySelector<HTMLElement>('.next-race__later')!
    expect(
      [...later.querySelectorAll('.next-race__times')].map(
        (line) => line.textContent,
      ),
    ).toEqual([
      'P/RPractice & registration 12:00 pm to 1:30 pm',
      'Racing 1:30 pm',
    ])
  })

  it("shows no clinic on a later race that's off", () => {
    const { container } = render(
      <UpcomingRaces
        races={[
          race('2027-03-06', RacePoints.SINGLE),
          {
            ...race('2027-03-13', RacePoints.SINGLE),
            state: RaceState.CANCELLED,
            clinics: [
              {
                kind: ClinicKind.STRIDER,
                start: '11:00',
                end: '12:00',
                coach: null,
              },
            ],
          },
        ]}
        today="2027-03-01"
      />,
    )
    const later = container.querySelector<HTMLElement>('.next-race__later')!
    expect(later.querySelector('.next-race__name')?.textContent).toBe(
      'Local race',
    )
    expect(later.querySelector('.race-off')).not.toBeNull()
  })

  it('puts a clinic on the race name line (user, 2026-12-31)', () => {
    const { container } = render(
      <UpcomingRaces
        races={[
          race('2027-03-06', RacePoints.SINGLE),
          {
            ...race('2027-03-13', RacePoints.SINGLE),
            clinics: [
              {
                kind: ClinicKind.STRIDER,
                start: '11:00',
                end: '12:00',
                coach: null,
              },
            ],
          },
        ]}
        today="2027-03-01"
      />,
    )
    const later = container.querySelector<HTMLElement>('.next-race__later')!
    expect(later.querySelector('.next-race__name')?.textContent).toBe(
      'Local race Strider clinic ',
    )
    expect(
      [...later.querySelectorAll('.next-race__times')].map(
        (line) => line.textContent,
      ),
    ).toEqual([
      'P/RPractice & registration 12:00 pm to 1:30 pm',
      'Racing 1:30 pm',
    ])
  })
})

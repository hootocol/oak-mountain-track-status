// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RacePoints } from '../../shared/races'
import { RaceState, type Race } from '../../shared/track'
import { UpcomingRaces } from './UpcomingRaces'

const race = (date: string, points: RacePoints | undefined): Race => ({
  date,
  practiceStart: '12:00',
  practiceEnd: '13:30',
  clinic: null,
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
})

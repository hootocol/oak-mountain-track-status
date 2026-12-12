// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { vi } from 'vitest'
import { TrackStatus } from '../../shared/track'
import { fakeSite } from '../test/fakeApi'
import { ClosuresPage } from './ClosuresPage'
import { FindTrackPage } from './FindTrackPage'

afterEach(() => vi.unstubAllGlobals())

describe('finding the track', () => {
  it('gives directions to the BMX track by name, not the pump track', () => {
    render(<FindTrackPage />)
    expect(
      screen.getByRole('link', { name: 'Get directions' }),
    ).toHaveAttribute(
      'href',
      'https://www.google.com/maps/dir/?api=1&destination=Oak%20Mountain%20BMX%20Track%2C%20Pelham%2C%20AL',
    )
    expect(
      screen.getByTitle('Map of the track in Oak Mountain State Park'),
    ).toHaveAttribute(
      'src',
      'https://maps.google.com/maps?q=Oak%20Mountain%20BMX%20Track%2C%20Pelham%2C%20AL&z=14&output=embed',
    )
    expect(screen.getByRole('list', { name: 'Directions' })).toHaveTextContent(
      'Tranquility Road',
    )
  })
})

describe('the closure log', () => {
  it('lists each closure, how long it lasted, and one still going', async () => {
    fakeSite({
      closures: [
        {
          reason: TrackStatus.CLOSED_TRACK_WORK,
          from: '2026-12-08T14:00:00Z',
          to: null,
        },
        {
          reason: TrackStatus.CLOSED_WET,
          from: '2026-12-01T12:00:00Z',
          to: '2026-12-03T15:00:00Z',
        },
      ],
    })
    render(<ClosuresPage />)
    const items = await within(
      await screen.findByRole('list', { name: 'Closures' }),
    ).findAllByRole('listitem')
    expect(items[0]).toHaveTextContent('Track work')
    expect(items[0]).toHaveTextContent('Still closed')
    expect(items[1]).toHaveTextContent('Wet track')
    expect(items[1]).toHaveTextContent('Closed 2 days 3 hours')
    expect(items[1]).toHaveTextContent('Tue, Dec 1, 2026, 6:00 am')
  })

  it('says when there have been none', async () => {
    fakeSite()
    render(<ClosuresPage />)
    expect(await screen.findByText('No closures yet.')).toBeInTheDocument()
  })
})

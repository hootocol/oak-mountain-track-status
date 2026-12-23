// @vitest-environment jsdom
import { render, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Holiday, type HolidayLook } from '../../shared/holidays'
import { HolidayArt, holidayArt, useDrawing } from '../holidayArt'
import { Path } from '../navigation'
import { HolidayScene, HolidaySky } from './HolidayScene'

const look = (holiday: Holiday, more: Partial<HolidayLook> = {}) => ({
  holiday,
  halfStaff: false,
  dark: false,
  ...more,
})

/** The drawing shown, once it has loaded. */
async function drawn(container: HTMLElement) {
  await waitFor(() =>
    expect(container.querySelector('.holiday svg')).not.toBeNull(),
  )
  return container.querySelector('.holiday svg')!
}

describe('the holiday picture at the top of the front page (user, 2026-12-14)', () => {
  it('shows nothing on an ordinary day', () => {
    const { container } = render(<HolidayScene look={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('darkens the sky on Christmas Eve, hidden from screen readers', async () => {
    const { container } = render(
      <HolidayScene look={look(Holiday.CHRISTMAS_EVE)} />,
    )
    expect(await drawn(container)).toHaveAttribute(
      'data-art',
      HolidayArt.CHRISTMAS_EVE,
    )
    const layer = container.querySelector('.holiday')!
    expect(layer).toHaveAttribute('data-holiday', Holiday.CHRISTMAS_EVE)
    expect(layer).toHaveAttribute('aria-hidden', 'true')
  })

  it('has every drawing it can ask for, Santa too', async () => {
    function Probe({ art }: { art: HolidayArt }) {
      const svg = useDrawing(art)
      return svg ? <div dangerouslySetInnerHTML={{ __html: svg }} /> : null
    }
    for (const art of Object.values(HolidayArt)) {
      const { container, unmount } = render(<Probe art={art} />)
      await waitFor(() =>
        expect(container.querySelector('svg')).toHaveAttribute('data-art', art),
      )
      unmount()
    }
  })

  it('has a drawing for every holiday', async () => {
    for (const holiday of Object.values(Holiday)) {
      const { container, unmount } = render(
        <HolidayScene look={look(holiday)} />,
      )
      const art = await drawn(container)
      expect(art).toHaveAttribute('data-art', holidayArt(look(holiday)))
      unmount()
    }
  })

  it('walks Easter weekend: the cross, the sealed tomb, then the stone rolled away', async () => {
    expect(holidayArt(look(Holiday.GOOD_FRIDAY))).toBe(HolidayArt.GOOD_FRIDAY)
    expect(holidayArt(look(Holiday.HOLY_SATURDAY))).toBe(
      HolidayArt.HOLY_SATURDAY,
    )
    const { container } = render(<HolidayScene look={look(Holiday.EASTER)} />)
    const art = await drawn(container)
    expect(art.querySelector('[data-part="stone"]')).toHaveClass('hol-roll')
  })

  it('flies the flag at half-staff on Memorial Day morning, and at the top otherwise', () => {
    expect(holidayArt(look(Holiday.MEMORIAL_DAY, { halfStaff: true }))).toBe(
      HolidayArt.FLAG_HALF_STAFF,
    )
    expect(holidayArt(look(Holiday.MEMORIAL_DAY))).toBe(
      HolidayArt.FLAG_FULL_STAFF,
    )
    expect(holidayArt(look(Holiday.VETERANS_DAY))).toBe(
      HolidayArt.FLAG_FULL_STAFF,
    )
  })

  it('adds fireworks to the Fourth of July flag after dark', () => {
    expect(holidayArt(look(Holiday.FOURTH_OF_JULY))).toBe(
      HolidayArt.FOURTH_OF_JULY,
    )
    expect(holidayArt(look(Holiday.FOURTH_OF_JULY, { dark: true }))).toBe(
      HolidayArt.FOURTH_OF_JULY_NIGHT,
    )
  })

  it('swaps the drawing when the holiday changes, without showing the old one', async () => {
    const { container, rerender } = render(
      <HolidayScene look={look(Holiday.MEMORIAL_DAY, { halfStaff: true })} />,
    )
    expect(await drawn(container)).toHaveAttribute(
      'data-art',
      HolidayArt.FLAG_HALF_STAFF,
    )
    rerender(<HolidayScene look={look(Holiday.MEMORIAL_DAY)} />)
    // Noon: the half-staff flag is gone at once, before the new one loads.
    expect(container.querySelector('.holiday')).toBeNull()
    await waitFor(() =>
      expect(container.querySelector('.holiday svg')).toHaveAttribute(
        'data-art',
        HolidayArt.FLAG_FULL_STAFF,
      ),
    )
  })
})

describe('Santa across the top of the page on Christmas Eve (user, 2026-12-14)', () => {
  afterEach(() => {
    vi.useRealTimers()
  })
  /** The track's clock, given as UTC: Central time is six hours behind in December. */
  const at = (utc: string) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(utc))
  }

  it('flies Santa and his red-nosed reindeer over the front page from noon (user, 2026-12-23)', async () => {
    at('2026-12-24T18:00:00Z')
    const { container } = render(<HolidaySky path={Path.HOME} />)
    await waitFor(() =>
      expect(container.querySelector('[data-part="santa"]')).not.toBeNull(),
    )
    expect(container.querySelector('.holiday-sky')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
    expect(container.querySelector('[data-part="nose"]')).not.toBeNull()
  })

  it('waits until noon', async () => {
    at('2026-12-24T17:59:00Z')
    const { container } = render(<HolidaySky path={Path.HOME} />)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container).toBeEmptyDOMElement()
  })

  it('stays on the front page', async () => {
    at('2026-12-24T23:00:00Z')
    const { container } = render(<HolidaySky path={Path.SCHEDULE} />)
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(container).toBeEmptyDOMElement()
  })
})

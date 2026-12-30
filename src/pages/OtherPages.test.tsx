// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { vi } from 'vitest'
import { TrackStatus } from '../../shared/track'
import { fakeSite } from '../test/fakeApi'
import { CONTACT } from '../../shared/contact'
import { FEEDBACK_KEEP_DAYS } from '../../shared/feedback'
import { QUESTION_KEEP_DAYS } from '../../shared/questionLog'
import { ClosuresPage } from './ClosuresPage'
import { PrivacyPage } from './PrivacyPage'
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

// What the site keeps, and why: COPPA's notice (user, 2026-12-22).
describe('the privacy page', () => {
  it('says how long questions and feedback are kept, from what the site does', () => {
    render(<PrivacyPage />)
    const page = screen.getByRole('article', { name: 'Privacy' })
    expect(page).toHaveTextContent(
      `keeps questions and answers for ${QUESTION_KEEP_DAYS} days`,
    )
    expect(page).toHaveTextContent(`Kept for ${FEEDBACK_KEEP_DAYS} days`)
    expect(page).toHaveTextContent('There are no accounts and no ads.')
  })

  // Each outside service a visitor's words or address go to is named
  // (review, 2026-12-22); Talk to Moto is gone, so no voice is mentioned.
  it('names the outside services, and only what the site still does', () => {
    render(<PrivacyPage />)
    const page = screen.getByRole('article', { name: 'Privacy' })
    expect(page).toHaveTextContent('Open-Meteo')
    expect(page).toHaveTextContent('Google map')
    expect(page).toHaveTextContent('runs on Cloudflare')
    expect(page).toHaveTextContent(
      'A moto sheet photo you send goes to Anthropic',
    )
    expect(page).not.toHaveTextContent(/voice|recording/i)
  })

  it("gives parents the track's number to call", () => {
    render(<PrivacyPage />)
    expect(screen.getByRole('link', { name: CONTACT.phone })).toHaveAttribute(
      'href',
      CONTACT.phoneLink,
    )
  })
})

describe('the closure log (user, 2026-12-30)', () => {
  const WET = TrackStatus.CLOSED_WET
  const WORK = TrackStatus.CLOSED_TRACK_WORK
  const LOG = [
    // Since 8:00 am Tuesday, December 29, still going on.
    { id: 4, reason: WORK, from: '2026-12-29T14:00:00Z', to: null },
    {
      id: 2,
      reason: WET,
      from: '2026-12-22T21:05:00Z',
      to: '2026-12-26T15:57:00Z',
    },
    {
      id: 1,
      reason: WET,
      from: '2026-11-14T13:38:00Z',
      to: '2026-11-14T15:03:00Z',
    },
  ]
  const SINCE = '2026-11-10T15:00:00Z'

  beforeEach(() => {
    // 10 am at the track, Wednesday, December 30.
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-30T16:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  const calendar = () => screen.findByRole('region', { name: 'Month by month' })
  const dayButton = (name: string) =>
    screen.getByRole('button', { name: new RegExp(`^${name}`) })

  it('lists each closure in a line, by the month it began', async () => {
    fakeSite({ closures: LOG, since: SINCE })
    render(<ClosuresPage />)
    const december = within(
      await screen.findByRole('list', { name: 'December 2026' }),
    ).getAllByRole('listitem')
    expect(december[0]).toHaveTextContent('Track work')
    expect(december[0]).toHaveTextContent('Since Tue, Dec 29, 8:00 am')
    expect(december[0]).toHaveTextContent('Still closed')
    expect(december[1]).toHaveTextContent('Wet track')
    expect(december[1]).toHaveTextContent(
      'Tue, Dec 22, 3:05 pm to Sat, Dec 26, 9:57 am',
    )
    expect(december[1]).toHaveTextContent('3 days 18 hours')
    const november = within(
      screen.getByRole('list', { name: 'November 2026' }),
    ).getAllByRole('listitem')
    expect(november).toHaveLength(1)
    expect(november[0]).toHaveTextContent('Sat, Nov 14, 7:38 am to 9:03 am')
    expect(november[0]).toHaveTextContent('1 hour')
  })

  it('shows this month on a calendar: closed all day, part of the day, or open', async () => {
    fakeSite({ closures: LOG, since: SINCE })
    render(<ClosuresPage />)
    const month = await calendar()
    expect(within(month).getByText('December 2026')).toBeVisible()
    expect(
      dayButton('Wednesday, Dec 23: closed all day, wet track'),
    ).toHaveClass('cal__day--all', 'cal__day--closed_wet')
    expect(
      dayButton('Tuesday, Dec 22: closed part of the day, wet track'),
    ).toHaveClass('cal__day--part', 'cal__day--closed_wet')
    expect(dayButton('Sunday, Dec 27: open')).toHaveClass('cal__day--open')
    expect(
      dayButton('Tuesday, Dec 29: closed all day, track work'),
    ).toHaveClass('cal__day--all', 'cal__day--closed_track_work')
    // Today is the last day shown.
    expect(dayButton('Wednesday, Dec 30')).toBeVisible()
    expect(within(month).queryByRole('button', { name: /Dec 31/ })).toBeNull()
    expect(month).toHaveTextContent(
      '5 days closed all day, 2 closed part of the day',
    )
  })

  it('says what happened on a day when it is tapped', async () => {
    fakeSite({ closures: LOG, since: SINCE })
    const user = userEvent.setup()
    render(<ClosuresPage />)
    await calendar()
    const day = dayButton('Wednesday, Dec 23')
    await user.click(day)
    expect(day).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByText(
        'Wednesday, Dec 23: closed all day, wet track (closed Tue, Dec 22 at 3:05 pm, reopened Sat, Dec 26 at 9:57 am).',
      ),
    ).toBeVisible()
  })

  it('goes back through the months by arrow or swipe, as far back as the log', async () => {
    fakeSite({ closures: LOG, since: SINCE })
    const user = userEvent.setup()
    render(<ClosuresPage />)
    const month = await calendar()
    expect(
      within(month).getByRole('button', { name: 'January 2027' }),
    ).toBeDisabled()
    await user.click(
      within(month).getByRole('button', { name: 'November 2026' }),
    )
    expect(
      within(month).getByText('November 2026', { selector: '.cal__name' }),
    ).toBeVisible()
    expect(
      dayButton('Saturday, Nov 14: closed part of the day, wet track'),
    ).toBeVisible()
    expect(dayButton('Monday, Nov 9: before the log began')).toHaveClass(
      'cal__day--none',
    )
    // The log began in November: no going further back.
    expect(
      within(month).getByRole('button', { name: 'October 2026' }),
    ).toBeDisabled()
    // A swipe to the left goes on a month, to the right back one.
    const grid = within(month).getByRole('group', { name: 'November 2026' })
    fireEvent.touchStart(grid, {
      changedTouches: [{ clientX: 300, clientY: 10 }],
    })
    fireEvent.touchEnd(grid, {
      changedTouches: [{ clientX: 120, clientY: 20 }],
    })
    expect(
      within(month).getByText('December 2026', { selector: '.cal__name' }),
    ).toBeVisible()
    const back = within(month).getByRole('group', { name: 'December 2026' })
    fireEvent.touchStart(back, {
      changedTouches: [{ clientX: 100, clientY: 10 }],
    })
    fireEvent.touchEnd(back, {
      changedTouches: [{ clientX: 280, clientY: 15 }],
    })
    expect(
      within(month).getByText('November 2026', { selector: '.cal__name' }),
    ).toBeVisible()
    // Started on the month's name, a swipe is the calendar's too (review,
    // 2026-12-30).
    const name = within(month).getByText('November 2026', {
      selector: '.cal__name',
    })
    fireEvent.touchStart(name, {
      changedTouches: [{ clientX: 300, clientY: 10 }],
    })
    fireEvent.touchEnd(name, {
      changedTouches: [{ clientX: 120, clientY: 20 }],
    })
    expect(
      within(month).getByText('December 2026', { selector: '.cal__name' }),
    ).toBeVisible()
    expect(month.querySelector('.cal')).toHaveAttribute('data-own-swipe')
    const december = within(month).getByRole('group', {
      name: 'December 2026',
    })
    fireEvent.touchStart(december, {
      changedTouches: [{ clientX: 100, clientY: 10 }],
    })
    fireEvent.touchEnd(december, {
      changedTouches: [{ clientX: 280, clientY: 15 }],
    })
    // A scroll down the page isn't a swipe.
    const page = within(month).getByRole('group', { name: 'November 2026' })
    // Leaning left, toward December, but mostly down.
    fireEvent.touchStart(page, {
      changedTouches: [{ clientX: 180, clientY: 10 }],
    })
    fireEvent.touchEnd(page, {
      changedTouches: [{ clientX: 100, clientY: 300 }],
    })
    expect(
      within(month).getByText('November 2026', { selector: '.cal__name' }),
    ).toBeVisible()
  })

  it('says when there have been none', async () => {
    fakeSite()
    render(<ClosuresPage />)
    expect(await screen.findByText('No closures yet.')).toBeInTheDocument()
  })
})

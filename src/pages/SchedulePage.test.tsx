// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newClinic } from '../../shared/clinics'
import { ClinicKind, RaceState } from '../../shared/track'
import { DIRECTIONS } from '../directions'
import { fakeSite } from '../test/fakeApi'
import { MEMBERSHIP_NOTE, RacePoints } from '../../shared/races'
import { CLINIC_DATES, Path } from '../navigation'
import { SchedulePage } from './SchedulePage'

const CLINIC_DAY = 'Free clinic, all riders welcome'
import { ScheduleWords } from './scheduleWords'

// 10:00 am at the track on Saturday, December 12, 2026.
const NOW = new Date('2026-12-12T16:00:00Z')
const RACE = {
  practiceStart: '09:00',
  practiceEnd: '10:30',
  clinics: [],
  name: null,
  fee: null,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
}
const CLINIC = [newClinic(ClinicKind.CLINIC, '08:00', '09:00')]
const RACES = [
  { date: '2026-12-19', ...RACE, clinics: CLINIC },
  { date: '2027-01-09', ...RACE, practiceStart: '12:00', practiceEnd: '13:30' },
]

beforeEach(() => {
  // A clean phone: no status remembered from another test.
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  history.replaceState(null, '', '/')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function showCalendar() {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Calendar' }))
  return user
}

describe('the race schedule', () => {
  it('lists every race under its month, with its times', async () => {
    fakeSite({ races: RACES })
    render(<SchedulePage />)
    const december = await screen.findByRole('list', {
      name: 'Races in December 2026',
    })
    const [first] = within(december).getAllByRole('listitem')
    expect(first).toHaveTextContent('Saturday, December 19')
    expect(first).toHaveTextContent('Free clinic')
    expect(first).toHaveTextContent(
      '8:00 amFree clinic with Coach DonnaUntil 9:00 am',
    )
    expect(
      screen.getByRole('list', { name: 'Races in January 2027' }),
    ).toHaveTextContent('12:00 pmPractice & registrationUntil 1:30 pm')
  })

  it('marks a clinic day plainly: a band across the race, and its time picked out', async () => {
    fakeSite({ races: RACES })
    render(<SchedulePage />)
    const december = await screen.findByRole('list', {
      name: 'Races in December 2026',
    })
    const [clinicDay] = within(december).getAllByRole('listitem')
    expect(clinicDay).toHaveClass('race-card--clinic')
    expect(within(clinicDay).getByText(CLINIC_DAY)).toBeInTheDocument()
    const times = within(clinicDay).getByRole('list', { name: 'Times' })
    const [clinic, practice] = within(times).getAllByRole('listitem')
    expect(clinic).toHaveTextContent('Free clinic with Coach Donna')
    expect(clinic).toHaveClass('slots__slot--clinic')
    expect(practice).not.toHaveClass('slots__slot--clinic')
    // A race without one has neither.
    const january = screen.getByRole('list', { name: 'Races in January 2027' })
    const [plain] = within(january).getAllByRole('listitem')
    expect(plain).not.toHaveClass('race-card--clinic')
    expect(within(plain).queryByText(CLINIC_DAY)).toBeNull()
  })

  it('marks a day with both kinds of clinic, each in its time (D54)', async () => {
    fakeSite({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          practiceStart: '12:00',
          practiceEnd: '13:30',
          clinics: [
            newClinic(ClinicKind.STRIDER, '10:30', '11:00'),
            newClinic(ClinicKind.CLINIC, '11:00', '12:00'),
          ],
        },
      ],
    })
    render(<SchedulePage />)
    const december = await screen.findByRole('list', {
      name: 'Races in December 2026',
    })
    const [day] = within(december).getAllByRole('listitem')
    expect(day).toHaveClass('race-card--clinic')
    expect(
      within(day).getByText(
        'Free clinic and strider clinic, all riders welcome',
      ),
    ).toBeInTheDocument()
    const times = within(day).getByRole('list', { name: 'Times' })
    const [strider, clinic, practice] = within(times).getAllByRole('listitem')
    expect(strider).toHaveTextContent(
      '10:30 amFree strider clinicUntil 11:00 am',
    )
    expect(clinic).toHaveTextContent(
      '11:00 amFree clinic with Coach DonnaUntil 12:00 pm',
    )
    expect(strider).toHaveClass('slots__slot--clinic')
    expect(clinic).toHaveClass('slots__slot--clinic')
    expect(practice).not.toHaveClass('slots__slot--clinic')

    await showCalendar()
    expect(
      screen.getByRole('button', {
        name: 'Saturday, December 19, race with a free clinic and strider clinic',
      }),
    ).toBeInTheDocument()
    // The key's mark covers either kind.
    expect(document.querySelector('.month__key-clinic')).toHaveTextContent(
      /^Free clinics first$/,
    )
  })

  it('names a strider clinic alone as one (D54)', async () => {
    fakeSite({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          clinics: [newClinic(ClinicKind.STRIDER, '08:00', '09:00')],
        },
      ],
    })
    render(<SchedulePage />)
    const december = await screen.findByRole('list', {
      name: 'Races in December 2026',
    })
    const [day] = within(december).getAllByRole('listitem')
    expect(
      within(day).getByText('Free strider clinic, all riders welcome'),
    ).toBeInTheDocument()
    expect(day).not.toHaveTextContent('Coach Donna')
  })

  it("names the races and says what entry costs, when they're set", async () => {
    fakeSite({
      races: [
        { date: '2026-12-19', ...RACE, name: 'Gold Cup', fee: 35 },
        { date: '2026-12-26', ...RACE, fee: 0 },
      ],
    })
    render(<SchedulePage />)
    const [goldCup, local] = (
      await screen.findByRole('list', { name: 'Races in December 2026' })
    ).children
    expect(goldCup).toHaveTextContent('Gold Cup')
    // Marked, and the mark explained under the races.
    expect(goldCup).toHaveTextContent('Entry $35*')
    expect(local).toHaveTextContent('Free entry*')
    expect(screen.getByText(MEMBERSHIP_NOTE).parentElement).toHaveTextContent(
      '* Your first single point race is free. After that, a USA BMX membership is required.',
    )

    const user = await showCalendar()
    await user.click(
      screen.getByRole('button', {
        name: 'Saturday, December 19, race: Gold Cup',
      }),
    )
    const details = screen.getByRole('dialog', { name: 'Gold Cup' })
    expect(details).toHaveTextContent('Entry $35*')
    expect(within(details).getByText(MEMBERSHIP_NOTE)).toBeInTheDocument()
  })

  it("says each race's points, in the list and the race's details (user, 2026-12-13)", async () => {
    fakeSite({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          name: 'Gold Cup',
          fee: 35,
          points: RacePoints.TRIPLE,
        },
        { date: '2026-12-26', ...RACE },
        {
          date: '2027-01-09',
          ...RACE,
          name: 'Race For Life',
          points: RacePoints.DOUBLE,
          state: RaceState.CANCELLED,
        },
      ],
    })
    render(<SchedulePage />)
    const [goldCup, local] = (
      await screen.findByRole('list', { name: 'Races in December 2026' })
    ).children
    expect(goldCup).toHaveTextContent('Gold CupTriple points · Entry $35*')
    expect(local).toHaveTextContent('Single point')
    // A race that's off says why, not its points.
    const [off] = (
      await screen.findByRole('list', { name: 'Races in January 2027' })
    ).children
    expect(off).toHaveTextContent('Race For Life')
    expect(off).not.toHaveTextContent('Double points')

    const user = await showCalendar()
    await user.click(
      screen.getByRole('button', {
        name: 'Saturday, December 19, race: Gold Cup',
      }),
    )
    expect(screen.getByRole('dialog', { name: 'Gold Cup' })).toHaveTextContent(
      'Triple points',
    )
  })

  it('calls a race with no name a local race (user, 2026-12-15)', async () => {
    fakeSite({ races: RACES })
    render(<SchedulePage />)
    const december = await screen.findByRole('list', {
      name: 'Races in December 2026',
    })
    expect(within(december).getByText('Local race')).toHaveClass(
      'race-card__name',
    )
  })

  it('says which races are off, in the list and on the month', async () => {
    fakeSite({
      races: [
        { ...RACES[0], name: 'Gold Cup', fee: 35, state: RaceState.CANCELLED },
        {
          ...RACES[1],
          state: RaceState.POSTPONED,
          postponedTo: null,
          makeupFor: null,
        },
      ],
    })
    render(<SchedulePage />)
    const december = await screen.findByRole('list', {
      name: 'Races in December 2026',
    })
    expect(december).toHaveTextContent('Cancelled')
    // Its name still, but no entry fee for a race that isn't happening.
    expect(december).toHaveTextContent('Gold Cup')
    expect(december).not.toHaveTextContent('Entry')
    expect(december).not.toHaveTextContent('Free clinic with Coach Donna')
    expect(
      screen.getByRole('list', { name: 'Races in January 2027' }),
    ).toHaveTextContent('Postponed, new date to come')
    // A postponed race's plate is shaded, so it stands out (user, 2026-12-15).
    const plateOf = (list: string) =>
      screen
        .getByRole('list', { name: list })
        .querySelector('.plate') as HTMLElement
    expect(plateOf('Races in January 2027')).toHaveClass('plate--postponed')
    expect(plateOf('Races in December 2026')).not.toHaveClass(
      'plate--postponed',
    )
    const user = await showCalendar()
    await user.click(
      screen.getByRole('button', {
        name: 'Saturday, December 19, race: Gold Cup with a free clinic (cancelled)',
      }),
    )
    const details = screen.getByRole('dialog', { name: 'Gold Cup' })
    expect(details).toHaveTextContent('Cancelled')
    expect(
      within(details).queryByRole('link', { name: 'Add to my calendar' }),
    ).toBeNull()
  })

  it('says a makeup race is one, in the list, on the month and in its details (user, 2026-12-15; D42)', async () => {
    fakeSite({
      races: [
        {
          ...RACES[0],
          state: RaceState.POSTPONED,
          postponedTo: '2027-01-09',
        },
        { ...RACES[1], makeupFor: '2026-12-19' },
      ],
    })
    render(<SchedulePage />)
    const january = await screen.findByRole('list', {
      name: 'Races in January 2027',
    })
    expect(january).toHaveTextContent('Makeup race')
    expect(january).toHaveTextContent(
      'Makeup for the race on Saturday, December 19',
    )
    const user = await showCalendar()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    const day = screen.getByRole('button', {
      name: 'Saturday, January 9, makeup race',
    })
    // The word on the day itself, where there's room for one.
    expect(day).toHaveTextContent('Makeup')
    await user.click(day)
    const details = screen.getByRole('dialog', { name: 'Makeup race' })
    expect(details).toHaveTextContent(
      'Makeup for the race on Saturday, December 19',
    )
  })

  it('shows a month at a time, and a race day opens its times', async () => {
    fakeSite({ races: RACES })
    render(<SchedulePage />)
    await screen.findByRole('list', { name: 'Races in December 2026' })
    const user = await showCalendar()
    expect(screen.getByRole('button', { name: 'Calendar' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(
      screen.getByRole('heading', { name: 'December 2026' }),
    ).toBeInTheDocument()
    // Only race days are buttons.
    expect(screen.queryByRole('button', { name: /December 18/ })).toBeNull()
    await user.click(
      screen.getByRole('button', {
        name: 'Saturday, December 19, race with a free clinic',
      }),
    )
    const details = screen.getByRole('dialog', { name: 'Race day' })
    expect(details).toHaveTextContent('Saturday, December 19')
    expect(details).toHaveTextContent(
      '8:00 amFree clinic with Coach DonnaUntil 9:00 am',
    )
    expect(details).toHaveTextContent('Your first single point race is free')
    expect(
      within(details).getByRole('link', { name: 'Add to my calendar' }),
    ).toHaveAttribute('href', '/calendar/2026-12-19.ics')
    expect(
      within(details).getByRole('link', { name: 'Directions to the track' }),
    ).toHaveAttribute('href', DIRECTIONS)
  })

  it('closes the details, back on the day that opened them', async () => {
    fakeSite({ races: RACES })
    render(<SchedulePage />)
    await screen.findByRole('list', { name: 'Races in December 2026' })
    const user = await showCalendar()
    const day = screen.getByRole('button', { name: /December 19, race/ })
    await user.click(day)
    expect(screen.getByRole('button', { name: 'Close' })).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(day).toHaveFocus()

    await user.click(day)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('keeps the page behind the details out of reach while they are open', async () => {
    fakeSite({ races: RACES })
    const { container } = render(<SchedulePage />)
    await screen.findByRole('list', { name: 'Races in December 2026' })
    const user = await showCalendar()
    await user.click(screen.getByRole('button', { name: /December 19, race/ }))
    const details = screen.getByRole('dialog', { name: 'Race day' })
    // The page can't be tabbed to or read out behind the sheet.
    expect(container).toHaveAttribute('inert')
    expect(container).not.toContainElement(details)
    await user.keyboard('{Escape}')
    expect(container).not.toHaveAttribute('inert')
  })

  it('steps through the months, but not back before this one', async () => {
    fakeSite({ races: RACES })
    render(<SchedulePage />)
    await screen.findByRole('list', { name: 'Races in December 2026' })
    const user = await showCalendar()
    expect(
      screen.getByRole('button', { name: 'Previous month' }),
    ).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(
      screen.getByRole('heading', { name: 'January 2027' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Saturday, January 9, race' }),
    ).toBeInTheDocument()
  })

  it('subscribes a phone to the races', async () => {
    fakeSite({ races: RACES })
    render(<SchedulePage />)
    const subscribe = await screen.findByRole('region', {
      name: 'Add races to your calendar',
    })
    const feed = `webcal://${window.location.host}/calendar.ics`
    expect(
      within(subscribe).getByRole('link', { name: 'iPhone or Mac' }),
    ).toHaveAttribute('href', feed)
    expect(
      within(subscribe).getByRole('link', { name: 'Google Calendar' }),
    ).toHaveAttribute(
      'href',
      `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(feed)}`,
    )
  })

  it('shows only clinic days when opened from "See the clinic dates" (user, 2026-12-16)', async () => {
    fakeSite({ races: RACES })
    history.pushState(null, '', CLINIC_DATES)
    render(<SchedulePage />)
    const only = screen.getByRole('button', { name: ScheduleWords.CLINICS })
    expect(only).toHaveAttribute('aria-pressed', 'true')
    expect(
      await screen.findByRole('list', { name: 'Races in December 2026' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('list', { name: 'Races in January 2027' }),
    ).toBeNull()
    // Off again: every race, and a reload of the page shows them all too.
    await userEvent.click(only)
    expect(only).toHaveAttribute('aria-pressed', 'false')
    expect(
      screen.getByRole('list', { name: 'Races in January 2027' }),
    ).toBeInTheDocument()
    expect(window.location.pathname + window.location.search).toBe(
      Path.SCHEDULE,
    )
  })

  it('shows every race when opened any other way, and can show clinic days only', async () => {
    fakeSite({ races: RACES })
    history.pushState(null, '', Path.SCHEDULE)
    render(<SchedulePage />)
    expect(
      await screen.findByRole('list', { name: 'Races in January 2027' }),
    ).toBeInTheDocument()
    const only = screen.getByRole('button', { name: ScheduleWords.CLINICS })
    expect(only).toHaveAttribute('aria-pressed', 'false')
    await userEvent.click(only)
    expect(
      screen.queryByRole('list', { name: 'Races in January 2027' }),
    ).toBeNull()
  })

  it('shows clinic days only on the month too', async () => {
    fakeSite({ races: RACES })
    history.pushState(null, '', CLINIC_DATES)
    render(<SchedulePage />)
    await screen.findByRole('list', { name: 'Races in December 2026' })
    const user = await showCalendar()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(
      screen.queryByRole('button', { name: 'Saturday, January 9, race' }),
    ).toBeNull()
  })

  it('says when no clinic is scheduled, with the way back to every race', async () => {
    fakeSite({ races: [RACES[1]] })
    history.pushState(null, '', CLINIC_DATES)
    render(<SchedulePage />)
    expect(await screen.findByText(ScheduleWords.NO_CLINICS)).toBeVisible()
    await userEvent.click(
      screen.getByRole('button', { name: ScheduleWords.CLINICS }),
    )
    expect(
      screen.getByRole('list', { name: 'Races in January 2027' }),
    ).toBeInTheDocument()
  })

  it('says when no races are scheduled', async () => {
    fakeSite()
    render(<SchedulePage />)
    expect(
      await screen.findByText('No races on the schedule yet.'),
    ).toBeInTheDocument()
  })
})

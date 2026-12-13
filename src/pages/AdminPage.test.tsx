// @vitest-environment jsdom
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PracticeProblem } from '../../shared/practice'
import { RaceProblem } from '../../shared/races'
import { TrackStatus } from '../../shared/track'
import { fakeSite, type FakeSite } from '../test/fakeApi'
import { AdminPage } from './AdminPage'

// 8:00 am at the track on Friday, December 11, 2026.
const NOW = new Date('2026-12-11T14:00:00Z')
const RACE = {
  practiceStart: '09:00',
  practiceEnd: '10:30',
  clinic: null,
  name: null,
  fee: null,
}

let site: FakeSite

/** A time field in the "Practice & registration" group for new races. */
const newRaceTime = (label: 'Starts' | 'Ends') =>
  within(
    screen.getByRole('group', { name: 'Practice & registration' }),
  ).getByLabelText(label)

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function open(start: Partial<FakeSite> = {}) {
  site = fakeSite(start)
  const user = userEvent.setup()
  render(<AdminPage />)
  await screen.findByText(/Signed in as operator@example.com/)
  return user
}

const day = (name: RegExp) => screen.getByRole('button', { name })

describe('setting the status', () => {
  it('closes the track for a wet track in one tap', async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-10T14:00:00Z' },
    })
    await user.click(screen.getByRole('button', { name: /Closed – wet track/ }))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/status',
      body: { status: TrackStatus.CLOSED_WET },
    })
    expect(
      await screen.findByText('Saved: Closed – wet track, today at 8:00 am.'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: /Closed – wet track/ }),
    ).toHaveAttribute('aria-pressed', 'true')
  })

  it('refreshes the time when the current status is set again', async () => {
    const user = await open({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-10T14:00:00Z',
      },
    })
    const wet = screen.getByRole('button', { name: /Closed – wet track/ })
    expect(wet).toHaveTextContent(
      'Set yesterday at 8:00 am. Tap to say it still is.',
    )
    await user.click(wet)
    expect(
      await screen.findByText(/Saved: Closed – wet track/),
    ).toBeInTheDocument()
    expect(wet).toHaveTextContent('Set today at 8:00 am.')
  })

  it("says what went wrong when it can't save", async () => {
    const user = await open()
    site.failNext.set('/admin/api/status', 'Sign in to the admin page first.')
    await user.click(screen.getByRole('button', { name: /^Open/ }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in to the admin page first.',
    )
  })
})

describe('scheduling races', () => {
  it('adds a race on a tapped date, with the times set above', async () => {
    const user = await open()
    await user.type(newRaceTime('Starts'), '0900')
    await user.type(newRaceTime('Ends'), '1030')
    await user.click(day(/^Saturday, December 19/))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: { dates: ['2026-12-19'], ...RACE },
    })
    await waitFor(() =>
      expect(day(/^Saturday, December 19/)).toHaveAttribute(
        'aria-pressed',
        'true',
      ),
    )
  })

  it('starts from the times of the races already scheduled', async () => {
    await open({
      races: [
        {
          date: '2026-12-12',
          practiceStart: '08:30',
          practiceEnd: '10:00',
          clinic: null,
          name: null,
          fee: null,
        },
      ],
    })
    expect(newRaceTime('Starts')).toHaveValue('08:30')
    expect(newRaceTime('Ends')).toHaveValue('10:00')
  })

  it('removes a race by tapping its date again', async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    await user.click(day(/^Saturday, December 19/))
    expect(site.calls).toContainEqual({
      method: 'DELETE',
      path: '/admin/api/races/2026-12-19',
      body: undefined,
    })
    await waitFor(() =>
      expect(day(/^Saturday, December 19/)).toHaveAttribute(
        'aria-pressed',
        'false',
      ),
    )
  })

  it('puts back a removed race with Undo', async () => {
    const user = await open({
      // The first race sets the default times; the removed one has its own.
      races: [
        { date: '2026-12-12', ...RACE },
        {
          date: '2026-12-19',
          practiceStart: '08:30',
          practiceEnd: '10:00',
          clinic: { start: '07:30', end: '08:30' },
          name: 'Gold Cup',
          fee: 35,
        },
      ],
    })
    await user.click(day(/^Saturday, December 19/))
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(site.calls.at(-1)).toEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: {
        dates: ['2026-12-19'],
        practiceStart: '08:30',
        practiceEnd: '10:00',
        clinic: { start: '07:30', end: '08:30' },
        name: 'Gold Cup',
        fee: 35,
      },
    })
    expect(
      await screen.findByText('Put back the race on Saturday, December 19.'),
    ).toBeInTheDocument()
  })

  it('counts the races it added', async () => {
    const user = await open({
      races: [
        { date: '2026-12-12', ...RACE },
        { date: '2026-12-19', ...RACE },
      ],
    })
    const everySaturday = screen.getByRole('button', {
      name: 'Add a race every Saturday in December',
    })
    await user.click(everySaturday)
    expect(
      await screen.findByText('Added 1 race in December.'),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    await user.click(
      screen.getByRole('button', {
        name: 'Add a race every Saturday in January',
      }),
    )
    expect(
      await screen.findByText('Added 5 races in January.'),
    ).toBeInTheDocument()
  })

  it('needs the times before adding a race', async () => {
    const user = await open()
    await user.click(day(/^Saturday, December 19/))
    expect(screen.getByRole('alert')).toHaveTextContent(RaceProblem.TIME)
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it("adds every Saturday left in the month, and doesn't touch past days", async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    expect(day(/^Saturday, December 5/)).toBeDisabled()
    await user.click(
      screen.getByRole('button', {
        name: 'Add a race every Saturday in December',
      }),
    )
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: { dates: ['2026-12-12', '2026-12-26'], ...RACE },
    })
  })

  it('moves on to the next month', async () => {
    const user = await open()
    await user.click(screen.getByRole('button', { name: 'Next month' }))
    expect(
      screen.getByRole('heading', { name: 'January 2027' }),
    ).toBeInTheDocument()
    expect(day(/^Saturday, January 2$/)).toBeEnabled()
  })

  it('changes the times of one race', async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    const row = within(
      screen.getByRole('listitem', { name: 'Saturday, December 19' }),
    )
    const starts = row.getByLabelText('Starts')
    await user.clear(starts)
    await user.type(starts, '0800')
    await user.click(row.getByRole('button', { name: 'Save' }))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: {
        dates: ['2026-12-19'],
        practiceStart: '08:00',
        practiceEnd: '10:30',
        clinic: null,
        name: null,
        fee: null,
      },
    })
  })

  it('adds a clinic to a race', async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    const row = within(
      screen.getByRole('listitem', { name: 'Saturday, December 19' }),
    )
    await user.type(row.getByLabelText('Clinic starts'), '0800')
    await user.type(row.getByLabelText('Clinic ends'), '0900')
    await user.click(row.getByRole('button', { name: 'Save' }))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/races',
      body: {
        dates: ['2026-12-19'],
        ...RACE,
        clinic: { start: '08:00', end: '09:00' },
      },
    })
    expect(
      await screen.findByText('Saved the race on Saturday, December 19.'),
    ).toBeInTheDocument()
  })

  it('takes a clinic off a race when both its times are cleared', async () => {
    const user = await open({
      races: [
        {
          date: '2026-12-19',
          ...RACE,
          clinic: { start: '08:00', end: '09:00' },
        },
      ],
    })
    const row = within(
      screen.getByRole('listitem', { name: 'Saturday, December 19' }),
    )
    await user.clear(row.getByLabelText('Clinic starts'))
    await user.clear(row.getByLabelText('Clinic ends'))
    await user.click(row.getByRole('button', { name: 'Save' }))
    expect(site.calls.at(-1)?.body).toEqual({
      dates: ['2026-12-19'],
      ...RACE,
      clinic: null,
      name: null,
      fee: null,
    })
  })

  it('names a race and sets what entry costs', async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    const row = within(
      screen.getByRole('listitem', { name: 'Saturday, December 19' }),
    )
    await user.type(row.getByLabelText('Race name'), '  Gold Cup ')
    await user.type(row.getByLabelText('Entry fee ($)'), '35')
    await user.click(row.getByRole('button', { name: 'Save' }))
    expect(site.calls.at(-1)?.body).toEqual({
      dates: ['2026-12-19'],
      ...RACE,
      name: 'Gold Cup',
      fee: 35,
    })
  })

  it("shows a race's name and fee, and clears them", async () => {
    const user = await open({
      races: [{ date: '2026-12-19', ...RACE, name: 'Gold Cup', fee: 0 }],
    })
    const row = within(
      screen.getByRole('listitem', { name: 'Saturday, December 19' }),
    )
    expect(row.getByLabelText('Race name')).toHaveValue('Gold Cup')
    expect(row.getByLabelText('Entry fee ($)')).toHaveValue('0')
    await user.clear(row.getByLabelText('Race name'))
    await user.clear(row.getByLabelText('Entry fee ($)'))
    await user.click(row.getByRole('button', { name: 'Save' }))
    expect(site.calls.at(-1)?.body).toEqual({
      dates: ['2026-12-19'],
      ...RACE,
    })
  })

  it('needs the fee in whole dollars', async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    const row = within(
      screen.getByRole('listitem', { name: 'Saturday, December 19' }),
    )
    const fee = row.getByLabelText('Entry fee ($)')
    for (const typo of ['10.5', '$35', 'abc']) {
      await user.clear(fee)
      await user.type(fee, typo)
      await user.click(row.getByRole('button', { name: 'Save' }))
      expect(screen.getByRole('alert')).toHaveTextContent(RaceProblem.FEE)
    }
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
    expect(fee).toHaveAccessibleDescription(
      'Whole dollars; 0 for free entry. Leave empty if not set.',
    )
  })

  it('needs both clinic times', async () => {
    const user = await open({ races: [{ date: '2026-12-19', ...RACE }] })
    const row = within(
      screen.getByRole('listitem', { name: 'Saturday, December 19' }),
    )
    await user.type(row.getByLabelText('Clinic starts'), '0800')
    await user.click(row.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert')).toHaveTextContent(RaceProblem.CLINIC_TIME)
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })
})

describe('practice', () => {
  const practiceTime = (label: 'Starts' | 'Ends') =>
    within(
      screen.getByRole('group', { name: 'Practice times' }),
    ).getByLabelText(label)

  it("announces today's practice at the usual times", async () => {
    const user = await open()
    expect(screen.getByText('Not announced yet today.')).toBeInTheDocument()
    expect(practiceTime('Starts')).toHaveValue('17:00')
    expect(practiceTime('Ends')).toHaveValue('19:00')
    await user.click(screen.getByRole('button', { name: 'Practice is on' }))
    expect(site.calls).toContainEqual({
      method: 'POST',
      path: '/admin/api/practice',
      body: { isOn: true, start: '17:00', end: '19:00' },
    })
    expect(
      await screen.findByText(
        'Saved. Practice is on tonight, 5:00 pm to 7:00 pm.',
      ),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Practice is on tonight, 5:00 pm to 7:00 pm.'),
    ).toBeInTheDocument()
    expect(
      (
        screen.getByLabelText(
          'Post about the track status',
        ) as HTMLTextAreaElement
      ).value,
    ).toMatch(/^Practice is ON tonight/)
  })

  it('cancels it', async () => {
    const user = await open({
      practice: {
        date: '2026-12-11',
        start: '17:30',
        end: '19:00',
        isOn: true,
      },
    })
    expect(practiceTime('Starts')).toHaveValue('17:30')
    await user.click(screen.getByRole('button', { name: 'No practice' }))
    expect(site.calls.at(-1)?.body).toEqual({
      isOn: false,
      start: '17:30',
      end: '19:00',
    })
    expect(
      await screen.findByText('Saved. No practice tonight.'),
    ).toBeInTheDocument()
    expect(screen.getByText('No practice tonight.')).toBeInTheDocument()
  })

  it('takes back what was said today, as if nothing was', async () => {
    const user = await open({
      practice: {
        date: '2026-12-11',
        start: '17:00',
        end: '19:00',
        isOn: false,
      },
    })
    await user.click(screen.getByRole('button', { name: 'Say nothing today' }))
    expect(site.calls.at(-1)).toEqual({
      method: 'DELETE',
      path: '/admin/api/practice',
    })
    expect(
      await screen.findByText(
        "Cleared. The front page doesn't mention practice today.",
      ),
    ).toBeInTheDocument()
    expect(screen.getByText('Not announced yet today.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'No practice' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(
      screen.queryByRole('button', { name: 'Say nothing today' }),
    ).toBeNull()
  })

  it('has nothing to take back before practice is announced', async () => {
    await open()
    expect(
      screen.queryByRole('button', { name: 'Say nothing today' }),
    ).toBeNull()
  })

  it('says the closure still shows when practice is on', async () => {
    const user = await open({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-11T13:00:00Z',
      },
    })
    await user.click(screen.getByRole('button', { name: 'Practice is on' }))
    expect(
      await screen.findByText(
        'Saved. Practice is on tonight, 5:00 pm to 7:00 pm. The track is set to closed, so the front page shows that: set it to Open to show practice.',
      ),
    ).toBeInTheDocument()
  })

  it('needs the practice times in order', async () => {
    const user = await open()
    await user.clear(practiceTime('Ends'))
    await user.type(practiceTime('Ends'), '1600')
    await user.click(screen.getByRole('button', { name: 'Practice is on' }))
    expect(screen.getByRole('alert')).toHaveTextContent(PracticeProblem.ORDER)
    expect(site.calls.some((c) => c.method === 'POST')).toBe(false)
  })
})

describe('staying in step', () => {
  it("doesn't let a reload that started before a change undo it on screen", async () => {
    const user = await open({
      status: { status: TrackStatus.OPEN, changedAt: '2026-12-10T14:00:00Z' },
    })
    let release = () => {}
    site.holdTrack = new Promise((resolve) => (release = resolve))
    // The phone wakes up: a reload starts, seeing the track open.
    Object.defineProperty(document, 'visibilityState', {
      value: 'visible',
      configurable: true,
    })
    document.dispatchEvent(new Event('visibilitychange'))
    const wet = screen.getByRole('button', { name: /Closed – wet track/ })
    site.holdTrack = null
    await user.click(wet)
    await waitFor(() => expect(wet).toHaveAttribute('aria-pressed', 'true'))
    release()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(wet).toHaveAttribute('aria-pressed', 'true')
  })

  it('offers to reload when the sign-in has run out', async () => {
    site = fakeSite()
    site.failNext.set('/admin/api/me', 'Sign in to the admin page first.')
    render(<AdminPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign in to the admin page first.',
    )
    expect(
      screen.getByRole('button', { name: 'Reload the page' }),
    ).toBeInTheDocument()
  })

  it('offers to reload when a change fails on the way to the site', async () => {
    const user = await open()
    site.failNext.set('/admin/api/status', 'Sign in to the admin page first.')
    await user.click(screen.getByRole('button', { name: /^Open/ }))
    expect(
      await screen.findByRole('button', { name: 'Reload the page' }),
    ).toBeInTheDocument()
  })
})

describe('posts for Facebook', () => {
  it('writes the current status and the next race, ready to copy', async () => {
    const writeText = vi.fn(async () => {})
    const user = await open({
      status: {
        status: TrackStatus.CLOSED_WET,
        changedAt: '2026-12-11T13:00:00Z',
      },
      races: [{ date: '2026-12-19', ...RACE }],
    })
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const statusPost = screen.getByLabelText('Post about the track status')
    expect(statusPost).toHaveValue(
      `The Oak Mountain BMX track is closed: the track is wet. Check back for updates.\n\nTrack status: ${location.origin}`,
    )
    expect(
      (screen.getByLabelText('Post about the next race') as HTMLTextAreaElement)
        .value,
    ).toContain('Next race at Oak Mountain BMX: Saturday, December 19!')
    await user.click(
      screen.getByRole('button', { name: 'Copy the status post' }),
    )
    expect(writeText).toHaveBeenCalledWith(
      (statusPost as HTMLTextAreaElement).value,
    )
    expect(
      await screen.findByText('Copied. Paste it into Facebook.'),
    ).toBeInTheDocument()
  })

  it("announces the race after today's in the next-race post", async () => {
    await open({
      races: [
        { date: '2026-12-11', ...RACE },
        { date: '2026-12-19', ...RACE },
      ],
    })
    expect(
      (screen.getByLabelText('Post about the next race') as HTMLTextAreaElement)
        .value,
    ).toContain('Saturday, December 19!')
  })
})

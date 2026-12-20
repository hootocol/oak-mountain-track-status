// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ACTIVITY_DAYS,
  ACTIVITY_PATH,
  CHART_DAYS,
  type SiteActivity,
} from '../../../shared/activity'
import { addDays } from '../../../shared/trackTime'
import { ActivityChart } from './ActivityChart'
import { ActivityWords } from './activityWords'

let activity: SiteActivity
beforeEach(() => {
  activity = {
    // Nov 15 to Dec 14. Releases: 4 on Dec 14, 1 on Dec 11, 2 on Dec 9 and
    // 3 on Nov 20; pull requests: 3 on Dec 14 and 1 on Nov 16.
    days: Array.from({ length: ACTIVITY_DAYS }, (_, i) => ({
      date: addDays('2026-11-15', i),
      releases: [0, 0, 0, 0, 0, 3, ...Array(18).fill(0), 2, 0, 1, 0, 0, 4][i],
      pulls: i === 29 ? 3 : i === 1 ? 1 : 0,
    })),
    pullsKnown: true,
  }
  vi.stubGlobal('fetch', async (path: string) => {
    expect(path).toBe(ACTIVITY_PATH)
    return Response.json(activity)
  })
})
afterEach(() => vi.unstubAllGlobals())

/** The chart's numbers, as its table gives them to a screen reader. */
const rows = async () =>
  within(await screen.findByRole('table'))
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      [...row.querySelectorAll('th, td')].map((cell) => cell.textContent),
    )
const pick = () => screen.getByRole('switch', { name: ActivityWords.PICK })
/** The totals above the chart, each as its label and number. */
const totals = () =>
  [...document.querySelectorAll('.totals__item')].map((total) => [
    total.querySelector('dt')!.textContent,
    total.querySelector('dd')!.textContent,
  ])

describe('the activity chart on Today (user, 2026-12-14)', () => {
  it('shows releases a day over the last 14 days, the newest last', async () => {
    render(<ActivityChart />)
    expect(
      screen.getByRole('heading', { name: ActivityWords.HEADING }),
    ).toBeInTheDocument()
    const shown = await rows()
    expect(shown).toHaveLength(CHART_DAYS)
    expect(shown[0]).toEqual(['Dec 1', '0'])
    expect(shown.at(-1)).toEqual(['Dec 14', '4'])
    expect(pick()).toHaveAttribute('aria-checked', 'false')
    expect(
      screen.getByRole('img', { name: /releases a day/i }),
    ).toBeInTheDocument()
  })

  it('counts today, the last 7 days and the last 30 above the chart (user, 2026-12-15)', async () => {
    render(<ActivityChart />)
    await rows()
    expect(totals()).toEqual([
      [ActivityWords.TODAY, '4'],
      [ActivityWords.WEEK, '7'],
      [ActivityWords.MONTH, '10'],
    ])
    expect(
      document
        .querySelector('.totals')!
        .compareDocumentPosition(screen.getByRole('img')) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    await userEvent.click(pick())
    expect(totals().map(([, count]) => count)).toEqual(['3', '3', '4'])
  })

  it('switches to pull requests with the slider below the chart', async () => {
    render(<ActivityChart />)
    await rows()
    await userEvent.click(pick())
    expect(pick()).toHaveAttribute('aria-checked', 'true')
    expect((await rows()).at(-1)).toEqual(['Dec 14', '3'])
    expect(
      screen.getByRole('img', { name: /pull requests a day/i }),
    ).toBeInTheDocument()
    // Below the chart.
    expect(
      screen.getByRole('img').compareDocumentPosition(pick()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('reads out the day tapped or pointed at, and keeps it once the finger lifts', async () => {
    render(<ActivityChart />)
    await rows()
    // Nothing read out until a day is picked: the totals say it.
    expect(screen.queryByText(/^Dec \d+: /)).toBeNull()
    const chart = screen.getByRole('img')
    // The chart drawn 320 wide, as its own drawing is.
    chart.getBoundingClientRect = () => ({ left: 0, width: 320 }) as DOMRect
    // Dec 11 is the 11th of 14 days across the plot, 26 to 302.
    const dec11 = 26 + (10 * (302 - 26)) / 13
    fireEvent.pointerDown(chart, { clientX: dec11, pointerType: 'touch' })
    expect(screen.getByText('Dec 11: 1 release')).toBeInTheDocument()
    // Sliding the finger along moves the day.
    fireEvent.pointerMove(chart, { clientX: 26, pointerType: 'touch' })
    expect(screen.getByText('Dec 1: 0 releases')).toBeInTheDocument()
    fireEvent.pointerLeave(chart, { pointerType: 'touch' })
    expect(screen.getByText('Dec 1: 0 releases')).toBeInTheDocument()
    // A mouse leaving lets the day go.
    fireEvent.pointerLeave(chart, { pointerType: 'mouse' })
    expect(screen.queryByText(/^Dec \d+: /)).toBeNull()
  })

  it("says so when GitHub couldn't be asked, rather than showing no pull requests", async () => {
    activity.pullsKnown = false
    render(<ActivityChart />)
    await rows()
    await userEvent.click(pick())
    expect(screen.getByText(ActivityWords.NO_PULLS)).toBeInTheDocument()
    expect(screen.queryByRole('img')).toBeNull()
  })
})

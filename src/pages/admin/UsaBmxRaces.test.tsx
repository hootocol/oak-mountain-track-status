// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RacePoints } from '../../../shared/races'
import { RaceState, type Race } from '../../../shared/track'
import {
  USA_BMX_CANCEL_PATH,
  USA_BMX_RACES_PATH,
  UsaBmxProblem,
  type UsaBmxRace,
} from '../../../shared/usaBmxRequests'
import { UsaBmxRaces } from './UsaBmxRaces'
import { UsaBmxProgress, UsaBmxWords } from './usaBmxWords'

// The track's races against USA BMX's, both ways (user, 2026-12-14 and
// 2026-12-15; PLAN D41).
const race = (date: string): Race => ({
  date,
  practiceStart: '12:00',
  practiceEnd: '13:30',
  clinic: null,
  name: null,
  fee: null,
  points: RacePoints.SINGLE,
  state: RaceState.ON,
  postponedTo: null,
  makeupFor: null,
})
const asSent = (date: string): UsaBmxRace => ({
  date,
  registrationStart: '12:00 PM',
  registrationEnd: '1:30 PM',
})

/** USA BMX, as the site's API answers for it. */
let missing: UsaBmxRace[]
let extra: string[]
let problem: string | null
let failOn: string | null
let posted: { path: string; dates: string[] }[]
let gets: number
/** While set, the next answer waits for it. */
let hold: Promise<void> | null

const waitIfHeld = async () => {
  const waiting = hold
  hold = null
  if (waiting) await waiting
}

beforeEach(() => {
  missing = [asSent('2027-03-13'), asSent('2027-03-27')]
  extra = ['2027-04-03']
  problem = null
  failOn = null
  posted = []
  gets = 0
  hold = null
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    if (problem) return Response.json({ error: problem }, { status: 503 })
    if (init.method === 'POST') {
      const { dates } = JSON.parse(String(init.body)) as { dates: string[] }
      posted.push({ path, dates })
      await waitIfHeld()
      const [date] = dates
      const cancelling = path === USA_BMX_CANCEL_PATH
      if (date === failOn) {
        return Response.json(
          cancelling
            ? { cancelled: [], failed: date }
            : { sent: [], failed: date },
        )
      }
      if (cancelling) {
        extra = extra.filter((d) => d !== date)
        return Response.json({ cancelled: [date], failed: null })
      }
      missing = missing.filter((r) => r.date !== date)
      return Response.json({ sent: [date], failed: null })
    }
    expect(path).toBe(USA_BMX_RACES_PATH)
    gets += 1
    const answer = { missing, extra }
    await waitIfHeld()
    return Response.json(answer)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const card = () =>
  within(screen.getByRole('region', { name: UsaBmxWords.HEADING }))
const pane = () =>
  within(screen.getByRole('dialog', { name: UsaBmxWords.HEADING }))
const openPane = async () =>
  userEvent.click(
    await card().findByRole('button', { name: UsaBmxWords.missing(2) }),
  )
const listed = (title: string) =>
  within(pane().getByRole('list', { name: title }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)
const sendAll = () =>
  userEvent.click(pane().getByRole('button', { name: UsaBmxWords.send(2) }))
const cancelIt = async () => {
  await userEvent.click(
    pane().getByRole('button', { name: UsaBmxWords.CANCEL }),
  )
  await userEvent.click(
    pane().getByRole('button', { name: UsaBmxWords.YES_CANCEL }),
  )
}

describe('the card (user, 2026-12-15)', () => {
  it('counts the races each way, each count opening the pane', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    expect(
      await card().findByRole('button', { name: UsaBmxWords.missing(2) }),
    ).toHaveAttribute('aria-haspopup', 'dialog')
    await userEvent.click(
      card().getByRole('button', { name: UsaBmxWords.extra(1) }),
    )
    expect(listed(UsaBmxWords.EXTRA_TITLE)).toEqual([
      `Saturday, April 3${UsaBmxWords.CANCEL}`,
    ])
  })

  it('shows only the counts there are, and no dates', async () => {
    extra = []
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await card().findByRole('button', { name: UsaBmxWords.missing(2) })
    expect(card().getAllByRole('button')).toHaveLength(1)
    expect(card().queryByRole('list')).toBeNull()
  })

  it('says so when they match', async () => {
    missing = []
    extra = []
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    expect(await card().findByText(UsaBmxWords.ALL_THERE)).toBeTruthy()
  })

  it("says why it can't look, such as the key not being set", async () => {
    problem = UsaBmxProblem.NOT_SET_UP
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    expect(await screen.findByText(UsaBmxProblem.NOT_SET_UP)).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('looks again when the schedule changes, not on every refresh', async () => {
    const { rerender } = render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await card().findByRole('button', { name: UsaBmxWords.missing(2) })
    expect(gets).toBe(1)
    rerender(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await new Promise((done) => setTimeout(done, 20))
    expect(gets).toBe(1)
    missing = [...missing, asSent('2027-04-10')]
    rerender(<UsaBmxRaces races={[race('2027-03-13'), race('2027-04-10')]} />)
    expect(
      await card().findByRole('button', { name: UsaBmxWords.missing(3) }),
    ).toBeTruthy()
  })

  it("doesn't let a slow, older look cover a newer one", async () => {
    let answer = () => {}
    hold = new Promise((done) => (answer = done))
    const { rerender } = render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    // The first look waits; the schedule changes, and the second answers.
    missing = [asSent('2027-03-13')]
    rerender(<UsaBmxRaces races={[race('2027-03-27')]} />)
    expect(
      await card().findByRole('button', { name: UsaBmxWords.missing(1) }),
    ).toBeTruthy()
    answer()
    await new Promise((done) => setTimeout(done, 20))
    expect(
      card().queryByRole('button', { name: UsaBmxWords.missing(2) }),
    ).toBeNull()
  })
})

describe('the pane (user, 2026-12-15)', () => {
  it('sends the races one at a time, keeping each on the list as it goes', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    await sendAll()
    expect(await pane().findAllByText(UsaBmxProgress.SENT)).toHaveLength(2)
    expect(posted).toEqual([
      { path: USA_BMX_RACES_PATH, dates: ['2027-03-13'] },
      { path: USA_BMX_RACES_PATH, dates: ['2027-03-27'] },
    ])
    expect(listed(UsaBmxWords.MISSING_TITLE)).toEqual([
      `Saturday, March 13${UsaBmxProgress.SENT}`,
      `Saturday, March 27${UsaBmxProgress.SENT}`,
    ])
    // Looked at again: nothing left to send.
    expect(await card().findByText(UsaBmxWords.extra(1))).toBeTruthy()
    expect(pane().queryByRole('button', { name: /^Send/ })).toBeNull()
  })

  it('shows each one going before it has gone', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    let answer = () => {}
    hold = new Promise((done) => (answer = done))
    await sendAll()
    expect(listed(UsaBmxWords.MISSING_TITLE)).toEqual([
      `Saturday, March 13${UsaBmxProgress.SENDING}`,
      'Saturday, March 27',
    ])
    answer()
    await pane().findAllByText(UsaBmxProgress.SENT)
  })

  it('stops at the one that fails, saying so', async () => {
    failOn = '2027-03-13'
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    await sendAll()
    expect(await pane().findByText(UsaBmxProgress.SEND_FAILED)).toBeTruthy()
    expect(posted).toHaveLength(1)
  })

  it('says what went wrong, such as the wrong track, keeping the pane open', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    problem = UsaBmxProblem.WRONG_TRACK
    await sendAll()
    // The look after fails too: the card says so, the pane stays.
    expect(await card().findByText(UsaBmxProblem.WRONG_TRACK)).toBeTruthy()
    expect(
      within(pane().getByRole('status')).getByText(UsaBmxProblem.WRONG_TRACK),
    ).toBeTruthy()
    expect(listed(UsaBmxWords.MISSING_TITLE)).toEqual([
      `Saturday, March 13${UsaBmxProgress.SEND_FAILED}`,
      'Saturday, March 27',
    ])
  })

  it('sends each once on two taps while the first is on its way', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    const button = pane().getByRole('button', { name: UsaBmxWords.send(2) })
    let answer = () => {}
    hold = new Promise((done) => (answer = done))
    fireEvent.click(button)
    fireEvent.click(button)
    answer()
    expect(await pane().findAllByText(UsaBmxProgress.SENT)).toHaveLength(2)
    expect(posted.map(({ dates }) => dates[0])).toEqual([
      '2027-03-13',
      '2027-03-27',
    ])
  })

  it('cancels on USA BMX only once asked again, and keeps it on Keep it', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    await userEvent.click(
      pane().getByRole('button', { name: UsaBmxWords.CANCEL }),
    )
    expect(
      pane().getByText(UsaBmxWords.confirmCancel('2027-04-03')),
    ).toBeTruthy()
    await userEvent.click(
      pane().getByRole('button', { name: UsaBmxWords.KEEP }),
    )
    expect(posted).toEqual([])
    await cancelIt()
    expect(await pane().findByText(UsaBmxProgress.CANCELLED)).toBeTruthy()
    expect(posted).toEqual([
      { path: USA_BMX_CANCEL_PATH, dates: ['2027-04-03'] },
    ])
    expect(listed(UsaBmxWords.EXTRA_TITLE)).toEqual([
      `Saturday, April 3${UsaBmxProgress.CANCELLED}`,
    ])
  })

  it("says when a cancel doesn't go", async () => {
    failOn = '2027-04-03'
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    await cancelIt()
    expect(await pane().findByText(UsaBmxProgress.CANCEL_FAILED)).toBeTruthy()
  })

  it('moves focus to the yes, and back to the button on Keep it', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    const cancelButton = pane().getByRole('button', {
      name: UsaBmxWords.CANCEL,
    })
    await userEvent.click(cancelButton)
    expect(
      pane().getByRole('button', { name: UsaBmxWords.YES_CANCEL }),
    ).toHaveFocus()
    await userEvent.click(
      pane().getByRole('button', { name: UsaBmxWords.KEEP }),
    )
    expect(
      pane().getByRole('button', { name: UsaBmxWords.CANCEL }),
    ).toHaveFocus()
  })

  it("doesn't move focus to the yes again when the page redraws", async () => {
    const { rerender } = render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    await userEvent.click(
      pane().getByRole('button', { name: UsaBmxWords.CANCEL }),
    )
    await userEvent.tab()
    const keep = pane().getByRole('button', { name: UsaBmxWords.KEEP })
    expect(keep).toHaveFocus()
    // As the page does each minute: the same races, a new list.
    rerender(<UsaBmxRaces races={[race('2027-03-13')]} />)
    expect(keep).toHaveFocus()
    expect(posted).toEqual([])
  })

  it('puts focus on the card on closing, once the count tapped has gone', async () => {
    missing = []
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await userEvent.click(
      await card().findByRole('button', { name: UsaBmxWords.extra(1) }),
    )
    await cancelIt()
    await card().findByText(UsaBmxWords.ALL_THERE)
    await userEvent.click(pane().getByRole('button', { name: 'Close' }))
    expect(
      screen.getByRole('heading', { name: UsaBmxWords.HEADING }),
    ).toHaveFocus()
  })

  it('stops sending when the pane is closed', async () => {
    render(<UsaBmxRaces races={[race('2027-03-13')]} />)
    await openPane()
    let answer = () => {}
    hold = new Promise((done) => (answer = done))
    await sendAll()
    await userEvent.click(pane().getByRole('button', { name: 'Close' }))
    answer()
    await new Promise((done) => setTimeout(done, 30))
    expect(posted.map(({ dates }) => dates[0])).toEqual(['2027-03-13'])
  })
})

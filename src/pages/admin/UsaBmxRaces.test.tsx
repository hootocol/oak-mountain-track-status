// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RacePoints } from '../../../shared/races'
import { RaceState, type Race } from '../../../shared/track'
import {
  MOST_SENT,
  USA_BMX_RACES_PATH,
  UsaBmxProblem,
  type UsaBmxRace,
} from '../../../shared/usaBmxRequests'
import { messageOf } from '../../api'
import type { AdminTools } from './tools'
import { UsaBmxRaces, UsaBmxWords } from './UsaBmxRaces'

// Sending the track's local races to USA BMX (user, 2026-12-14; PLAN D41).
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
})
const asSent = (date: string): UsaBmxRace => ({
  date,
  registrationStart: '12:00 PM',
  registrationEnd: '1:30 PM',
})

/** USA BMX, as the site's API answers for it. */
let missing: UsaBmxRace[]
let problem: string | null
let failOn: string | null
let sent: string[][]
let gets: number
/** While set, the next look waits for it. */
let hold: Promise<void> | null

beforeEach(() => {
  missing = [asSent('2027-03-13'), asSent('2027-03-27')]
  problem = null
  failOn = null
  sent = []
  gets = 0
  hold = null
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    expect(path).toBe(USA_BMX_RACES_PATH)
    if (problem) return Response.json({ error: problem }, { status: 503 })
    if (init.method === 'POST') {
      const { dates } = JSON.parse(String(init.body)) as { dates: string[] }
      sent.push(dates)
      const waiting = hold
      hold = null
      if (waiting) await waiting
      const went: string[] = []
      for (const date of dates) {
        if (date === failOn) return Response.json({ sent: went, failed: date })
        went.push(date)
        missing = missing.filter((r) => r.date !== date)
      }
      return Response.json({ sent: went, failed: null })
    }
    gets += 1
    const answer = { missing }
    const waiting = hold
    hold = null
    if (waiting) await waiting
    return Response.json(answer)
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

/** The card, with the page's message line, as the Races tab has it. */
function Races({ races = [race('2027-03-13')] }: { races?: Race[] }) {
  const [said, setSaid] = useState('')
  const [busy, setBusy] = useState(false)
  const change: AdminTools['change'] = async (work) => {
    setBusy(true)
    try {
      setSaid((await work()).text)
      return true
    } catch (error) {
      setSaid(messageOf(error))
      return false
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <p role="status">{said}</p>
      <UsaBmxRaces races={races} tools={{ busy, change }} />
    </>
  )
}

const card = () => screen.getByRole('region', { name: UsaBmxWords.HEADING })
const sendButton = () =>
  screen.findByRole('button', { name: UsaBmxWords.send(2) })

describe('sending local races to USA BMX (user, 2026-12-14)', () => {
  it("lists the races USA BMX doesn't have yet, by date", async () => {
    render(<Races />)
    expect(await screen.findByText(UsaBmxWords.missing(2))).toBeTruthy()
    const dates = within(card()).getByRole('list')
    expect(dates.textContent).toContain('March 13')
    expect(dates.textContent).toContain('March 27')
  })

  it('sends them all with one tap, then says every race is there', async () => {
    render(<Races />)
    await userEvent.click(await sendButton())
    expect(sent).toEqual([['2027-03-13', '2027-03-27']])
    expect(await screen.findByText(UsaBmxWords.sent(2))).toBeTruthy()
    expect(await screen.findByText(UsaBmxWords.ALL_THERE)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Send/ })).toBeNull()
  })

  it('says which race failed, keeping the ones that went', async () => {
    failOn = '2027-03-27'
    render(<Races />)
    await userEvent.click(await sendButton())
    expect(
      await screen.findByText(
        `${UsaBmxWords.sent(1)} ${UsaBmxWords.failed('2027-03-27')}`,
      ),
    ).toBeTruthy()
    // What's left to send, looked at again.
    expect(
      await screen.findByRole('button', { name: UsaBmxWords.send(1) }),
    ).toBeTruthy()
  })

  it("says why it can't, such as the key not being set", async () => {
    problem = UsaBmxProblem.NOT_SET_UP
    render(<Races />)
    expect(await screen.findByText(UsaBmxProblem.NOT_SET_UP)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Send/ })).toBeNull()
  })

  it('shows what went wrong sending, such as the wrong track', async () => {
    render(<Races />)
    const button = await sendButton()
    problem = UsaBmxProblem.WRONG_TRACK
    await userEvent.click(button)
    expect(
      await within(screen.getByRole('status')).findByText(
        UsaBmxProblem.WRONG_TRACK,
      ),
    ).toBeTruthy()
  })

  it('looks again when the schedule changes, not on every refresh', async () => {
    const { rerender } = render(<Races />)
    await sendButton()
    expect(gets).toBe(1)
    rerender(<Races races={[race('2027-03-13')]} />)
    await new Promise((done) => setTimeout(done, 20))
    expect(gets).toBe(1)
    missing = [...missing, asSent('2027-04-03')]
    rerender(<Races races={[race('2027-03-13'), race('2027-04-03')]} />)
    expect(
      await screen.findByRole('button', { name: UsaBmxWords.send(3) }),
    ).toBeTruthy()
  })

  it('sends once on a double tap', async () => {
    render(<Races />)
    const button = await sendButton()
    await userEvent.dblClick(button)
    await screen.findByText(UsaBmxWords.sent(2))
    expect(sent).toHaveLength(1)
  })

  it("doesn't let a slow, older look cover a newer one", async () => {
    let answer = () => {}
    hold = new Promise((done) => (answer = done))
    const { rerender } = render(<Races />)
    // The first look waits; the schedule changes, and the second answers.
    missing = [asSent('2027-03-13')]
    rerender(<Races races={[race('2027-03-27')]} />)
    expect(
      await screen.findByRole('button', { name: UsaBmxWords.send(1) }),
    ).toBeTruthy()
    answer()
    await new Promise((done) => setTimeout(done, 20))
    expect(
      screen.queryByRole('button', { name: UsaBmxWords.send(2) }),
    ).toBeNull()
  })

  it('sends once on two taps while the first is on its way', async () => {
    render(<Races />)
    const button = await sendButton()
    let answer = () => {}
    hold = new Promise((done) => (answer = done))
    fireEvent.click(button)
    fireEvent.click(button)
    answer()
    await screen.findByText(UsaBmxWords.sent(2))
    expect(sent).toHaveLength(1)
  })

  it('sends the most one tap can, leaving the rest for the next', async () => {
    missing = Array.from({ length: MOST_SENT + 1 }, (_, n) =>
      asSent(
        `2027-${String(Math.floor(n / 28) + 3).padStart(2, '0')}-${String((n % 28) + 1).padStart(2, '0')}`,
      ),
    )
    render(<Races />)
    await userEvent.click(
      await screen.findByRole('button', { name: UsaBmxWords.send(MOST_SENT) }),
    )
    expect(sent[0]).toHaveLength(MOST_SENT)
    expect(
      await screen.findByRole('button', { name: UsaBmxWords.send(1) }),
    ).toBeTruthy()
  })
})

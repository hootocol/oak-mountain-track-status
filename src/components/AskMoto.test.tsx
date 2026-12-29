// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MOTO_MET_KEY } from '../ask'
import { AskMoto } from './AskMoto'
import {
  MOTO_EVERY_MS as HI_EVERY_MS,
  HI_FIRST_MS,
  HI_SHOW_MS,
} from './bubbles'
import { AskWords, MOTO_LINES } from './askWords'
import {
  MOVE_AFTER_MS,
  MOVE_MS,
  MotoMove,
  TURN_AFTER_MS,
  nextMove,
} from './useAlive'

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const hello = () => screen.queryByRole('button', { name: AskWords.HELLO })
const moto = () => screen.getByRole('button', { name: AskWords.BUTTON })

describe('announcing Moto', () => {
  it('introduces Moto to a rider who has never opened it', () => {
    render(<AskMoto />)
    expect(hello()).toBeInTheDocument()
  })

  it('opens the pane from the announcement, and never announces again', async () => {
    const { unmount } = render(<AskMoto />)
    await userEvent.click(hello()!)
    expect(
      screen.getByRole('dialog', { name: AskWords.HEADING }),
    ).toBeInTheDocument()
    expect(hello()).toBeNull()
    unmount()
    render(<AskMoto />)
    expect(hello()).toBeNull()
  })

  it('slides up from the corner with a handle to drag it down by (user, 2026-12-14)', async () => {
    // Moto sits in the bottom corner of the screen.
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(
      new DOMRect(300, window.innerHeight - 80, 60, 60),
    )
    render(<AskMoto />)
    await userEvent.click(moto())
    expect(
      screen
        .getByRole('dialog', { name: AskWords.HEADING })
        .querySelector('.sheet__handle'),
    ).not.toBeNull()
    expect(document.querySelector('.sheet')).toHaveClass('sheet--bottom')
  })

  it('stops announcing once Moto is opened from its own button', async () => {
    const { unmount } = render(<AskMoto />)
    await userEvent.click(moto())
    unmount()
    render(<AskMoto />)
    expect(hello()).toBeNull()
  })

  it('closes when a link in it goes to another page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({
          answer: 'Braden is 5th.',
          riderPoints: {
            path: '/rider-points?name=beebe',
            rider: 'Braden Beebe',
          },
        }),
      ),
    )
    render(<AskMoto />)
    await userEvent.click(moto())
    await userEvent.type(
      screen.getByRole('textbox', { name: AskWords.LABEL }),
      'Where is Braden Beebe?',
    )
    await userEvent.click(screen.getByRole('button', { name: AskWords.ASK }))
    await userEvent.click(
      await screen.findByRole('link', { name: "See Braden Beebe's points" }),
    )
    expect(window.location.pathname + window.location.search).toBe(
      '/rider-points?name=beebe',
    )
    expect(screen.queryByRole('dialog')).toBeNull()
    window.history.replaceState(null, '', '/')
  })

  it('can be hidden without opening Moto', async () => {
    const { unmount } = render(<AskMoto />)
    await userEvent.click(
      screen.getByRole('button', { name: AskWords.HELLO_HIDE }),
    )
    expect(hello()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()
    render(<AskMoto />)
    expect(hello()).toBeNull()
  })

  it('says nothing to a rider who has already met Moto', () => {
    localStorage.setItem(MOTO_MET_KEY, '1')
    render(<AskMoto />)
    expect(hello()).toBeNull()
  })
})

describe('saying hi now and then', () => {
  const hi = () => screen.queryByText(AskWords.HI)
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
  const met = () => localStorage.setItem(MOTO_MET_KEY, '1')

  /** What Moto's bubble says, if it's up. */
  const said = () => document.querySelector('.moto-hi')?.textContent ?? null

  it('says hi a little after the page opens, then something else every so often', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    expect(said()).toBeNull()
    wait(HI_FIRST_MS)
    expect(hi()).toBeInTheDocument()
    wait(HI_SHOW_MS)
    expect(said()).toBeNull()
    wait(HI_EVERY_MS - HI_SHOW_MS - 1)
    expect(said()).toBeNull()
    wait(1)
    expect(MOTO_LINES).toContain(said())
  })

  it('says what it can help with, a different line each time, all before any again (user, 2026-12-13)', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    wait(HI_FIRST_MS)
    expect(said()).toBe(AskWords.HI)
    const lines: (string | null)[] = []
    for (const _ of MOTO_LINES) {
      wait(HI_EVERY_MS)
      lines.push(said())
    }
    expect(new Set(lines)).toEqual(new Set(MOTO_LINES))
  })

  it('fits its bubble to the words it says (user, 2026-12-16)', () => {
    vi.useFakeTimers()
    met()
    // jsdom lays nothing out: the words are given a width to measure.
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({ width: 120 }) as DOMRect,
    })
    try {
      render(<AskMoto />)
      wait(HI_FIRST_MS)
      const bubble = document.querySelector<HTMLElement>('.moto-hi')!
      expect(bubble.style.width).toMatch(/^\d+px$/)
    } finally {
      delete (Range.prototype as Partial<Range>).getBoundingClientRect
    }
  })

  it("doesn't bring up Barry Nobles in its bubbles (user, 2026-12-13)", () => {
    expect(MOTO_LINES.filter((line) => /barry|nobles/i.test(line))).toEqual([])
  })

  it('says a line every 10 seconds, so riders see more than the hi (user, 2026-12-13)', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    wait(HI_FIRST_MS + HI_SHOW_MS)
    wait(10_000 - HI_SHOW_MS - 1)
    expect(said()).toBeNull()
    wait(1)
    expect(MOTO_LINES).toContain(said())
  })

  it('names what riders asked for among its lines (user, 2026-12-13)', () => {
    expect(MOTO_LINES).toEqual(
      expect.arrayContaining([
        'Ask me anything about BMX!',
        'I can help plan your season!',
        'I can tell you where the next Gold Cup race is!',
        'I can clarify USA BMX rules!',
      ]),
    )
  })

  it('invites riders to ask about points and standings (user, 2026-12-16)', () => {
    expect(MOTO_LINES).toContain("Ask me any rider's points and standings!")
  })

  it('offers to find races near where a family is going (user, 2026-12-16)', () => {
    expect(MOTO_LINES).toContain(
      "Tell me where and when you're going, and I'll find races nearby!",
    )
  })

  it("invites riders to ask about another track's schedule (user, 2026-12-13)", () => {
    expect(MOTO_LINES).toContain("Ask me about another track's schedule!")
  })

  it('has plenty of different lines, so repeats are rare (user, 2026-12-13)', () => {
    expect(MOTO_LINES.length).toBeGreaterThanOrEqual(15)
    expect(new Set(MOTO_LINES).size).toBe(MOTO_LINES.length)
  })

  it('leaves bike size and tires out of its lines (user, 2026-12-13)', () => {
    for (const line of MOTO_LINES)
      expect(line).not.toMatch(/bike size|size BMX bike|tires/i)
  })

  it('keeps its hi up 7 seconds, long enough to read (user, 2026-12-13)', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    wait(HI_FIRST_MS + 6_999)
    expect(hi()).toBeInTheDocument()
    wait(1)
    expect(hi()).toBeNull()
  })

  it("doesn't say hi while Moto's pane is open", () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    act(() => moto().click())
    // Each moment it would have said hi, on any schedule.
    for (const at of [HI_FIRST_MS, HI_EVERY_MS - HI_FIRST_MS, HI_FIRST_MS]) {
      wait(at)
      expect(hi()).toBeNull()
    }
  })

  it('stops saying hi when the pane opens', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    wait(HI_FIRST_MS)
    expect(hi()).toBeInTheDocument()
    act(() => moto().click())
    expect(hi()).toBeNull()
  })

  it('waits a good while after the pane is closed', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    act(() => moto().click())
    act(() => screen.getByRole('button', { name: 'Close' }).click())
    wait(HI_FIRST_MS)
    expect(hi()).toBeNull()
    wait(HI_EVERY_MS - HI_FIRST_MS)
    expect(hi()).toBeInTheDocument()
  })

  it("doesn't talk over the hello to a new rider", () => {
    vi.useFakeTimers()
    render(<AskMoto />)
    wait(HI_FIRST_MS + HI_EVERY_MS)
    expect(hi()).toBeNull()
  })

  it('waits a good while after the hello is hidden', () => {
    vi.useFakeTimers()
    render(<AskMoto />)
    act(() => screen.getByRole('button', { name: AskWords.HELLO_HIDE }).click())
    wait(HI_FIRST_MS)
    expect(hi()).toBeNull()
    wait(HI_EVERY_MS - HI_FIRST_MS)
    expect(hi()).toBeInTheDocument()
  })

  it("doesn't say hi while the page is out of sight", () => {
    vi.useFakeTimers()
    met()
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    render(<AskMoto />)
    wait(HI_FIRST_MS + HI_EVERY_MS)
    expect(hi()).toBeNull()
  })

  it('is left out for screen readers, which have the Moto button', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    wait(HI_FIRST_MS)
    expect(hi()!.closest('[aria-hidden="true"]')).not.toBeNull()
  })
})

describe('looking alive (user, 2026-12-13)', () => {
  const turn = () => moto().style.getPropertyValue('--turn')

  it('turns side to side now and then, and back', () => {
    vi.useFakeTimers()
    localStorage.setItem(MOTO_MET_KEY, '1')
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.9)
    render(<AskMoto />)
    expect(turn()).toBe('0')
    act(() => vi.advanceTimersByTime(TURN_AFTER_MS.MAX))
    expect(turn()).toBe('0.8')
    // Facing aside, it comes back to the front about half the time.
    random.mockReturnValue(0.2)
    act(() => vi.advanceTimersByTime(TURN_AFTER_MS.MAX))
    expect(turn()).toBe('0')
    // A short wait this time, so only one more turn.
    const shortWait =
      TURN_AFTER_MS.MIN + 0.2 * (TURN_AFTER_MS.MAX - TURN_AFTER_MS.MIN)
    act(() => vi.advanceTimersByTime(shortWait))
    expect(turn()).toBe('-0.6')
  })

  it('waits a while between turns', () => {
    vi.useFakeTimers()
    localStorage.setItem(MOTO_MET_KEY, '1')
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
    render(<AskMoto />)
    act(() => vi.advanceTimersByTime(TURN_AFTER_MS.MIN - 1))
    expect(turn()).toBe('0')
  })

  const move = () => moto().dataset.move

  it('makes a move now and then, never the same twice running, resting between', () => {
    vi.useFakeTimers()
    localStorage.setItem(MOTO_MET_KEY, '1')
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
    render(<AskMoto />)
    expect(move()).toBeUndefined()
    act(() => vi.advanceTimersByTime(MOVE_AFTER_MS.MAX))
    const first = move() as MotoMove
    expect(first).toBe(nextMove(null, 0.9))
    act(() => vi.advanceTimersByTime(MOVE_MS[first]))
    expect(move()).toBeUndefined()
    act(() => vi.advanceTimersByTime(MOVE_AFTER_MS.MAX))
    expect(move()).toBe(nextMove(first, 0.9))
    expect(move()).not.toBe(first)
  })

  it('picks every move, hopping included, and never the one just made', () => {
    const moves = Object.values(MotoMove)
    expect(moves).toContain(MotoMove.HOP)
    for (const last of [null, ...moves]) {
      const picked = new Set(
        [0, 0.17, 0.34, 0.5, 0.67, 0.84, 0.999].map((r) => nextMove(last, r)),
      )
      expect(picked.has(last as MotoMove)).toBe(false)
      expect(picked.size).toBe(last === null ? moves.length : moves.length - 1)
    }
  })

  it('holds still for a rider whose phone asks for less motion', () => {
    vi.useFakeTimers()
    localStorage.setItem(MOTO_MET_KEY, '1')
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
    }))
    vi.spyOn(Math, 'random').mockReturnValue(0.9)
    render(<AskMoto />)
    act(() => vi.advanceTimersByTime(TURN_AFTER_MS.MAX * 3))
    expect(turn()).toBe('0')
    act(() => vi.advanceTimersByTime(MOVE_AFTER_MS.MAX * 3))
    expect(move()).toBeUndefined()
    vi.unstubAllGlobals()
  })
})

// Start over, as a text app's compose button does (user, 2026-12-17), shown
// as round arrows, not the compose icon that read as "edit" (user,
// 2026-12-17).
describe('a new conversation', () => {
  const pane = () => screen.getByRole('dialog', { name: AskWords.HEADING })
  const newOne = () =>
    within(pane()).queryByRole('button', { name: AskWords.START_OVER })
  const box = () => screen.getByRole('textbox', { name: AskWords.LABEL })

  async function askNextRace() {
    await userEvent.type(box(), 'Next race?')
    await userEvent.click(screen.getByRole('button', { name: AskWords.ASK }))
    await screen.findByText('Saturday.')
  }

  it('is offered beside Close once there is a conversation, and starts over', async () => {
    const fetch = vi.fn(async () => Response.json({ answer: 'Saturday.' }))
    vi.stubGlobal('fetch', fetch)
    render(<AskMoto />)
    await userEvent.click(moto())
    expect(newOne()).toBeNull()
    await askNextRace()
    // An icon, named on hover too, for a mouse.
    expect(newOne()!.textContent).toBe('')
    expect(newOne()!.querySelector('svg')).not.toBeNull()
    expect(newOne()).toHaveAttribute('title', AskWords.START_OVER)
    await userEvent.click(newOne()!)
    expect(screen.queryByText('Saturday.')).not.toBeInTheDocument()
    expect(
      screen.getByRole('list', { name: AskWords.IDEAS }),
    ).toBeInTheDocument()
    expect(box()).toHaveFocus()
    expect(newOne()).toBeNull()
    // Moto starts afresh too: nothing earlier goes with the next question.
    await askNextRace()
    const [, init] = fetch.mock.calls[1] as unknown as [string, RequestInit]
    expect(JSON.parse(init.body as string).history).toEqual([])
  })

  it('stays gone once Moto is closed and opened again', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ answer: 'Saturday.' })),
    )
    render(<AskMoto />)
    await userEvent.click(moto())
    await askNextRace()
    await userEvent.click(newOne()!)
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await userEvent.click(moto())
    expect(screen.queryByText('Saturday.')).not.toBeInTheDocument()
  })

  it("isn't offered while Moto is answering", async () => {
    let finish: (reply: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>((done) => (finish = done))),
    )
    render(<AskMoto />)
    await userEvent.click(moto())
    await userEvent.type(box(), 'Next race?')
    await userEvent.click(screen.getByRole('button', { name: AskWords.ASK }))
    expect(newOne()).toBeNull()
    await act(async () => finish(Response.json({ answer: 'Saturday.' })))
    await screen.findByText('Saturday.')
    expect(newOne()).not.toBeNull()
  })
})

// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MOTO_MET_KEY } from '../ask'
import { AskMoto } from './AskMoto'
import {
  BUBBLE_EVERY_MS as HI_EVERY_MS,
  HI_FIRST_MS,
  HI_SHOW_MS,
} from './bubbles'
import { AskWords } from './askWords'

afterEach(() => {
  localStorage.clear()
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

  it('stops announcing once Moto is opened from its own button', async () => {
    const { unmount } = render(<AskMoto />)
    await userEvent.click(moto())
    unmount()
    render(<AskMoto />)
    expect(hello()).toBeNull()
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

  it('says hi a little after the page opens, then again every so often', () => {
    vi.useFakeTimers()
    met()
    render(<AskMoto />)
    expect(hi()).toBeNull()
    wait(HI_FIRST_MS)
    expect(hi()).toBeInTheDocument()
    wait(HI_SHOW_MS)
    expect(hi()).toBeNull()
    wait(HI_EVERY_MS - HI_SHOW_MS - 1)
    expect(hi()).toBeNull()
    wait(1)
    expect(hi()).toBeInTheDocument()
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

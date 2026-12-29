// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { QuestionWheel } from './QuestionWheel'

const QUESTIONS = ['First?', 'Second?', 'Third?', 'Fourth?']

function wheel(start = 1) {
  const onAsk = vi.fn()
  render(
    <QuestionWheel
      label="Things to ask"
      hint="Flick it."
      questions={QUESTIONS}
      start={start}
      onAsk={onAsk}
    />,
  )
  return onAsk
}

const chosen = () =>
  screen
    .getAllByRole('button')
    .filter((b) => b.getAttribute('aria-current') === 'true')
    .map((b) => b.textContent)

describe('the wheel of questions (user, 2026-12-29)', () => {
  it('shows every question, the one it starts on in the middle', () => {
    wheel(2)
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(
      QUESTIONS,
    )
    expect(chosen()).toEqual(['Third?'])
    expect(
      screen.getByRole('list', { name: 'Things to ask' }),
    ).toHaveAccessibleDescription('Flick it.')
  })

  it('asks the one in the middle when it is tapped', async () => {
    const onAsk = wheel(1)
    await userEvent.click(screen.getByRole('button', { name: 'Second?' }))
    expect(onAsk).toHaveBeenCalledWith('Second?')
  })

  it('turns to the one above or below when it is tapped, without asking', async () => {
    const onAsk = wheel(1)
    await userEvent.click(screen.getByRole('button', { name: 'Third?' }))
    expect(onAsk).not.toHaveBeenCalled()
    expect(chosen()).toEqual(['Third?'])
    await userEvent.click(screen.getByRole('button', { name: 'Third?' }))
    expect(onAsk).toHaveBeenCalledWith('Third?')
  })

  it('turns with the arrow keys, and stops at the ends', async () => {
    wheel(0)
    const first = screen.getByRole('button', { name: 'First?' })
    first.focus()
    await userEvent.keyboard('{ArrowDown}')
    expect(chosen()).toEqual(['Second?'])
    expect(screen.getByRole('button', { name: 'Second?' })).toHaveFocus()
    await userEvent.keyboard('{End}{ArrowDown}')
    expect(chosen()).toEqual(['Fourth?'])
    await userEvent.keyboard('{Home}{ArrowUp}')
    expect(chosen()).toEqual(['First?'])
  })

  // While the wheel turns smoothly to a key's question, the rows it passes
  // aren't chosen, so a quick second press goes on from the first (review,
  // 2026-12-29).
  it('keeps the question a key turned to while the wheel is still turning', async () => {
    wheel(0)
    const list = screen.getByRole('list', { name: 'Things to ask' })
    for (const row of list.querySelectorAll('li'))
      Object.defineProperty(row, 'getBoundingClientRect', {
        value: () => ({ height: 50 }),
      })
    screen.getByRole('button', { name: 'First?' }).focus()
    await userEvent.keyboard('{ArrowDown}')
    // Partway there, the middle is still the first row.
    list.scrollTop = 10
    fireEvent.scroll(list)
    await new Promise((done) => requestAnimationFrame(() => done(null)))
    expect(chosen()).toEqual(['Second?'])
    await userEvent.keyboard('{ArrowDown}')
    expect(chosen()).toEqual(['Third?'])
    // Once it gets there, flicking chooses again.
    list.scrollTop = 100
    fireEvent.scroll(list)
    await new Promise((done) => requestAnimationFrame(() => done(null)))
    list.scrollTop = 150
    fireEvent.scroll(list)
    await vi.waitFor(() => expect(chosen()).toEqual(['Fourth?']))
  })

  it('chooses where a flick during a turn left the wheel, once the turn gives up', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    onTestFinished(() => {
      vi.useRealTimers()
    })
    wheel(0)
    const list = screen.getByRole('list', { name: 'Things to ask' })
    for (const row of list.querySelectorAll('li'))
      Object.defineProperty(row, 'getBoundingClientRect', {
        value: () => ({ height: 50 }),
      })
    fireEvent.click(screen.getByRole('button', { name: 'Second?' }))
    expect(chosen()).toEqual(['Second?'])
    // Flicked on to the last before the turn got to the second.
    list.scrollTop = 150
    fireEvent.scroll(list)
    await act(() => vi.advanceTimersByTimeAsync(1500))
    expect(chosen()).toEqual(['Fourth?'])
  })

  it('can be reached with one tab: only the middle one takes focus', () => {
    wheel(1)
    const tabbable = screen
      .getAllByRole('button')
      .filter((b) => b.tabIndex === 0)
      .map((b) => b.textContent)
    expect(tabbable).toEqual(['Second?'])
  })

  it('chooses the one flicked into the middle', async () => {
    wheel(0)
    const list = screen.getByRole('list', { name: 'Things to ask' })
    // jsdom has no layout: give each row a height and scroll by two rows.
    for (const row of list.querySelectorAll('li'))
      Object.defineProperty(row, 'getBoundingClientRect', {
        value: () => ({ height: 50 }),
      })
    list.scrollTop = 100
    fireEvent.scroll(list)
    await vi.waitFor(() => expect(chosen()).toEqual(['Third?']))
  })
})

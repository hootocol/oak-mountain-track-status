// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DRAG_CLOSE_PX, Sheet } from './Sheet'

const open = (y: number) =>
  render(
    <Sheet heading="Ask Moto" revealFrom={{ x: 300, y }} onClose={() => {}}>
      <p>Hi</p>
    </Sheet>,
  )
const sheet = () => screen.getByRole('dialog').closest('.sheet')!

describe('a sheet revealed from a point', () => {
  it('rises from the bottom when opened from low on the screen, as Moto in the corner is (user, 2026-12-13)', () => {
    open(window.innerHeight - 40)
    expect(sheet()).toHaveClass('sheet--reveal', 'sheet--rise')
  })

  it('drops from the top when opened from high on the screen, as the bell is', () => {
    open(30)
    expect(sheet()).toHaveClass('sheet--reveal')
    expect(sheet()).not.toHaveClass('sheet--rise')
  })
})

describe("a sheet's handle (user, 2026-12-14)", () => {
  const withHandle = (onClose: () => void) =>
    render(
      <Sheet heading="Ask Moto" onClose={onClose}>
        <p>Hi</p>
      </Sheet>,
    )
  const handle = () => document.querySelector('.sheet__handle')!
  const drag = (to: number) => {
    fireEvent.pointerDown(handle(), { pointerId: 1, clientY: 100 })
    fireEvent.pointerMove(handle(), { pointerId: 1, clientY: 100 + to })
    fireEvent.pointerUp(handle(), { pointerId: 1, clientY: 100 + to })
  }

  it('closes the sheet when dragged down far enough', async () => {
    const onClose = vi.fn()
    withHandle(onClose)
    drag(DRAG_CLOSE_PX + 1)
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce())
  })

  it('springs back from a short drag', async () => {
    const onClose = vi.fn()
    withHandle(onClose)
    drag(DRAG_CLOSE_PX - 10)
    await new Promise((done) => setTimeout(done, 300))
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog').style.transform.includes('px')).toBe(
      false,
    )
  })

  it('follows the finger down, not up', () => {
    withHandle(() => {})
    fireEvent.pointerDown(handle(), { pointerId: 1, clientY: 100 })
    fireEvent.pointerMove(handle(), { pointerId: 1, clientY: 140 })
    expect(screen.getByRole('dialog').style.transform).toBe('translateY(40px)')
    fireEvent.pointerMove(handle(), { pointerId: 1, clientY: 60 })
    expect(screen.getByRole('dialog').style.transform).toBe('translateY(0px)')
  })

  it('is on every pane that slides up from the bottom, and screen readers skip it (user, 2026-12-15)', () => {
    const races = withHandle(() => {})
    expect(sheet()).toHaveClass('sheet--bottom')
    expect(handle()).toHaveAttribute('aria-hidden', 'true')
    races.unmount()
    // Moto, from the corner.
    const moto = open(window.innerHeight - 40)
    expect(sheet()).toHaveClass('sheet--bottom')
    expect(handle()).not.toBeNull()
    moto.unmount()
  })

  it("isn't on a pane that drops from the top, as the bell's does", () => {
    open(30)
    expect(sheet()).not.toHaveClass('sheet--bottom')
    expect(handle()).toBeNull()
  })
})

describe("a sheet's own action", () => {
  it('sits beside Close, before it', () => {
    render(
      <Sheet
        heading="Ask Moto"
        action={<button type="button">New</button>}
        onClose={() => {}}
      >
        <p>Hi</p>
      </Sheet>,
    )
    const action = screen.getByRole('button', { name: 'New' })
    const close = screen.getByRole('button', { name: 'Close' })
    expect(action.closest('.sheet__head')).toBe(close.closest('.sheet__head'))
    expect(
      action.compareDocumentPosition(close) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

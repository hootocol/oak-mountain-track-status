// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOCKED_CLASS } from './lockPage'
import { SheetWords } from './sheetWords'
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

// Every pane's Close an icon, not a word (user, 2026-12-17).
describe("a sheet's Close", () => {
  it('is an X, named Close for screen readers and on hover', async () => {
    const onClose = vi.fn()
    render(
      <Sheet heading="Ask Moto" onClose={onClose}>
        <p>Hi</p>
      </Sheet>,
    )
    const close = screen.getByRole('button', { name: SheetWords.CLOSE })
    expect(close.textContent).toBe('')
    expect(close.querySelector('svg')).not.toBeNull()
    expect(close).toHaveAttribute('title', SheetWords.CLOSE)
    fireEvent.click(close)
    expect(onClose).toHaveBeenCalledTimes(1)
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

// An iPhone's keyboard shrinks what's in view and scrolls it, past the
// bottom of a sheet set to the whole screen, so the page behind showed
// between the pane and the keyboard (user, 2026-12-17).
describe('a sheet with the keyboard up', () => {
  /** What's in view: the screen less the keyboard, and where it's scrolled to. */
  function fakeView(view: {
    height: number
    offsetTop: number
    scale: number
  }) {
    const shown = Object.assign(new EventTarget(), view)
    vi.stubGlobal('visualViewport', shown)
    return shown
  }
  const placed = () => {
    const style = (sheet() as HTMLElement).style
    return {
      top: style.getPropertyValue('--view-top'),
      height: style.getPropertyValue('--view-height'),
    }
  }

  afterEach(() => vi.unstubAllGlobals())

  /** A pane with a box to type in, as Moto's, opened and typed into. */
  const openTyping = () => {
    const shown = render(
      <Sheet
        heading="Ask Moto"
        revealFrom={{ x: 300, y: 800 }}
        onClose={() => {}}
      >
        <input aria-label="Question" />
        <button type="button">Ask</button>
      </Sheet>,
    )
    act(() => screen.getByLabelText('Question').focus())
    return shown
  }

  it('covers just what is in view, and follows it as the keyboard comes and goes', () => {
    const shown = fakeView({ height: 844, offsetTop: 0, scale: 1 })
    openTyping()
    expect(placed()).toEqual({ top: '0px', height: '844px' })
    expect(sheet()).toHaveClass('sheet--typing')
    Object.assign(shown, { height: 420, offsetTop: 250 })
    act(() => {
      shown.dispatchEvent(new Event('resize'))
    })
    expect(placed()).toEqual({ top: '250px', height: '420px' })
    Object.assign(shown, { offsetTop: 300 })
    act(() => {
      shown.dispatchEvent(new Event('scroll'))
    })
    expect(placed()).toEqual({ top: '300px', height: '420px' })
  })

  // The photos' pane stopped short of the bottom of an iPhone with no
  // keyboard up, white below it (user, 2026-12-18): a phone can say less is
  // in view than is. With nothing to type, there's no keyboard to fit above.
  it('stays the whole screen when nothing is being typed, whatever the phone says is in view', () => {
    fakeView({ height: 654, offsetTop: 0, scale: 1 })
    open(30)
    expect(placed()).toEqual({ top: '', height: '' })
    expect(sheet()).not.toHaveClass('sheet--typing')
  })

  it('goes back to the whole screen when the typing stops', () => {
    fakeView({ height: 420, offsetTop: 250, scale: 1 })
    openTyping()
    expect(placed()).toEqual({ top: '250px', height: '420px' })
    act(() => screen.getByRole('button', { name: 'Ask' }).focus())
    expect(placed()).toEqual({ top: '', height: '' })
    expect(sheet()).not.toHaveClass('sheet--typing')
  })

  it('stays the whole screen while zoomed in, so it never shrinks to the zoomed part', () => {
    fakeView({ height: 300, offsetTop: 100, scale: 2.5 })
    openTyping()
    expect(placed()).toEqual({ top: '', height: '' })
  })

  // The page showed through an iPhone's see-through keyboard (user,
  // 2026-12-17): it's held still while a pane is open.
  it('holds the page still while open, and lets it go on closing', () => {
    const shown = open(800)
    expect(document.documentElement).toHaveClass(LOCKED_CLASS)
    shown.unmount()
    expect(document.documentElement).not.toHaveClass(LOCKED_CLASS)
  })
})

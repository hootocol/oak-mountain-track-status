// @vitest-environment jsdom
import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EDGE_PX, SWIPE_MIN_PX, swipedTo, useSwipeTabs } from './swipeTabs'

// Swiping left and right moves between the bottom bar's tabs, on the rider
// pages and the admin pages (user, 2026-12-14).
const TABS = ['/', '/schedule', '/find', '/closures']

describe('which tab a swipe goes to', () => {
  it('goes to the next tab on a swipe left, the one before on a swipe right', () => {
    expect(swipedTo(TABS, '/schedule', -80, 5)).toBe('/find')
    expect(swipedTo(TABS, '/schedule', 80, 5)).toBe('/')
  })

  it("doesn't go past the first or last tab", () => {
    expect(swipedTo(TABS, '/', 80, 0)).toBeNull()
    expect(swipedTo(TABS, '/closures', -80, 0)).toBeNull()
  })

  it('needs a long enough swipe, mostly sideways', () => {
    expect(swipedTo(TABS, '/', -(SWIPE_MIN_PX - 1), 0)).toBeNull()
    expect(swipedTo(TABS, '/', -SWIPE_MIN_PX, 0)).toBe('/schedule')
    // A scroll down the page that drifts sideways.
    expect(swipedTo(TABS, '/', -80, 50)).toBeNull()
    expect(swipedTo(TABS, '/', -80, 39)).toBe('/schedule')
  })

  it('does nothing on a page that isn’t one of the tabs', () => {
    expect(swipedTo(TABS, '/nowhere', -80, 0)).toBeNull()
  })
})

function Page({ children }: { children?: React.ReactNode }) {
  useSwipeTabs(TABS, window.location.pathname)
  return <div data-testid="page">{children}</div>
}

/** A swipe on `target`, from x to x + dx. */
function swipe(target: Element, x: number, dx: number, dy = 0) {
  fireEvent.touchStart(target, {
    touches: [{ clientX: x, clientY: 300 }],
  })
  fireEvent.touchEnd(target, {
    changedTouches: [{ clientX: x + dx, clientY: 300 + dy }],
  })
}

describe('swiping on the page', () => {
  beforeEach(() => {
    window.history.pushState(null, '', '/schedule')
    Object.defineProperty(window, 'innerWidth', {
      value: 400,
      configurable: true,
    })
  })
  afterEach(() => window.history.pushState(null, '', '/'))

  it('moves to the next tab', () => {
    const { getByTestId } = render(<Page />)
    swipe(getByTestId('page'), 300, -100)
    expect(window.location.pathname).toBe('/find')
  })

  it('leaves the screen edges to the phone’s own back and forward', () => {
    const { getByTestId } = render(<Page />)
    swipe(getByTestId('page'), EDGE_PX - 1, 100)
    swipe(getByTestId('page'), 400 - EDGE_PX + 1, -100)
    expect(window.location.pathname).toBe('/schedule')
  })

  it('leaves alone a swipe in a text box, or on anything that scrolls sideways', () => {
    const { getByTestId, getByLabelText } = render(
      <Page>
        <input aria-label="Name" />
        <div data-testid="wide" style={{ overflowX: 'auto' }}>
          <p data-testid="inside">Slots</p>
        </div>
        <div data-testid="narrow" style={{ overflowX: 'auto' }}>
          <p data-testid="fits">Fits</p>
        </div>
      </Page>,
    )
    const wide = getByTestId('wide')
    Object.defineProperty(wide, 'scrollWidth', { value: 900 })
    Object.defineProperty(wide, 'clientWidth', { value: 300 })
    swipe(getByLabelText('Name'), 300, -100)
    swipe(getByTestId('inside'), 300, -100)
    expect(window.location.pathname).toBe('/schedule')
    // Something that could scroll but has nothing to: a swipe there counts.
    swipe(getByTestId('fits'), 300, -100)
    expect(window.location.pathname).toBe('/find')
  })

  it('leaves alone any swipe while a sheet is open, on its dimmed backdrop too', () => {
    const { getByTestId, getByRole, rerender } = render(
      <Page>
        <div data-testid="scrim" />
        <div role="dialog" aria-modal="true">
          <p>Moto</p>
        </div>
      </Page>,
    )
    swipe(getByRole('dialog'), 300, -100)
    swipe(getByTestId('scrim'), 300, -100)
    expect(window.location.pathname).toBe('/schedule')
    rerender(
      <Page>
        <div data-testid="scrim" />
      </Page>,
    )
    swipe(getByTestId('scrim'), 300, -100)
    expect(window.location.pathname).toBe('/find')
  })

  it('leaves alone a drag across a zoomed-in page', () => {
    const { getByTestId } = render(<Page />)
    Object.defineProperty(window, 'visualViewport', {
      value: { scale: 2 },
      configurable: true,
    })
    try {
      swipe(getByTestId('page'), 300, -100)
      expect(window.location.pathname).toBe('/schedule')
    } finally {
      Object.defineProperty(window, 'visualViewport', {
        value: undefined,
        configurable: true,
      })
    }
    swipe(getByTestId('page'), 300, -100)
    expect(window.location.pathname).toBe('/find')
  })

  it('counts a swipe on something wider than the screen that doesn’t scroll', () => {
    const { getByTestId } = render(
      <Page>
        <div data-testid="clipped" style={{ overflowX: 'hidden' }}>
          <p data-testid="in">Photo</p>
        </div>
      </Page>,
    )
    const clipped = getByTestId('clipped')
    Object.defineProperty(clipped, 'scrollWidth', { value: 900 })
    Object.defineProperty(clipped, 'clientWidth', { value: 300 })
    swipe(getByTestId('in'), 300, -100)
    expect(window.location.pathname).toBe('/find')
  })

  it('leaves alone a swipe made while choosing text, or with two fingers', () => {
    const { getByTestId } = render(<Page>words to choose</Page>)
    const page = getByTestId('page')
    window.getSelection()?.selectAllChildren(page)
    swipe(page, 300, -100)
    window.getSelection()?.removeAllRanges()
    fireEvent.touchStart(page, {
      touches: [
        { clientX: 300, clientY: 300 },
        { clientX: 200, clientY: 300 },
      ],
    })
    fireEvent.touchEnd(page, {
      changedTouches: [{ clientX: 200, clientY: 300 }],
    })
    expect(window.location.pathname).toBe('/schedule')
  })

  it('stops listening once the page is gone', () => {
    const { getByTestId, unmount } = render(<Page />)
    const page = getByTestId('page')
    unmount()
    document.body.appendChild(page)
    swipe(page, 300, -100)
    expect(window.location.pathname).toBe('/schedule')
    page.remove()
  })
})

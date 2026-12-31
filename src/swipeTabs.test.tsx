// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useEffect, type ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { navigate, usePath } from './navigation'
import { SwipePages } from './SwipePages'
import {
  COMMIT_SHARE,
  EDGE_PX,
  OWN_SWIPE,
  SLIDE_MS,
  SWIPE_MIN_PX,
  landsOn,
  swipeOffset,
} from './swipeTabs'

// Swiping left and right moves between the bottom bar's tabs, on the rider
// pages and the admin pages (user, 2026-12-14): the page slides with the
// finger, showing the page it goes to, and at the first or last tab it
// slides halfway, showing Moto peeking out from behind it and waving.
const TABS = ['/', '/schedule', '/find', '/closures']
const WIDTH = 400

describe('how far the page slides', () => {
  it('follows the finger toward a page', () => {
    expect(swipeOffset(-150, true, WIDTH)).toBe(-150)
    expect(swipeOffset(90, true, WIDTH)).toBe(90)
  })

  it('at the first or last tab, gives less than the finger, at most half way', () => {
    expect(Math.abs(swipeOffset(-100, false, WIDTH))).toBeLessThan(100)
    expect(swipeOffset(-100, false, WIDTH)).toBeLessThan(0)
    expect(swipeOffset(100, false, WIDTH)).toBeGreaterThan(0)
    expect(swipeOffset(-1000, false, WIDTH)).toBe(-WIDTH / 2)
    expect(swipeOffset(1000, false, WIDTH)).toBe(WIDTH / 2)
  })
})

describe('which tab a swipe lands on', () => {
  const far = COMMIT_SHARE * WIDTH

  it('the next on a swipe left, the one before on a swipe right', () => {
    expect(landsOn(TABS, '/schedule', -far, 1000, WIDTH)).toBe('/find')
    expect(landsOn(TABS, '/schedule', far, 1000, WIDTH)).toBe('/')
  })

  it('needs a slow drag to go far enough, or a quick flick', () => {
    expect(landsOn(TABS, '/', -(far - 1), 1000, WIDTH)).toBeNull()
    expect(landsOn(TABS, '/', -SWIPE_MIN_PX, 100, WIDTH)).toBe('/schedule')
    expect(landsOn(TABS, '/', -(SWIPE_MIN_PX - 1), 100, WIDTH)).toBeNull()
  })

  it("doesn't go past the first or last tab, or from a page not among them", () => {
    expect(landsOn(TABS, '/', 300, 100, WIDTH)).toBeNull()
    expect(landsOn(TABS, '/closures', -300, 100, WIDTH)).toBeNull()
    expect(landsOn(TABS, '/nowhere', -300, 100, WIDTH)).toBeNull()
  })
})

/** How often each page was drawn anew. */
let drawn: Map<string, number>

function Probe({ path, children }: { path: string; children?: ReactNode }) {
  useEffect(() => {
    drawn.set(path, (drawn.get(path) ?? 0) + 1)
  }, [path])
  return (
    <div data-testid={`page ${path}`}>
      <p>Page {path}</p>
      {children}
    </div>
  )
}

/** The tabs, with `children` on the page shown. */
function Pages({ children }: { children?: ReactNode }) {
  const current = usePath()
  return (
    <SwipePages
      tabs={TABS}
      current={current}
      render={(path) => (
        <Probe path={path}>{path === current ? children : null}</Probe>
      )}
    />
  )
}

const deck = () => document.querySelector('.swipe') as HTMLElement
const track = () => document.querySelector('.swipe__track') as HTMLElement
const shown = (path: string) => screen.queryByText(`Page ${path}`) !== null

const touch = (x: number, y: number) => [{ clientX: x, clientY: y }]
const down = (x: number, target: Element = deck(), y = 300) =>
  fireEvent.touchStart(target, { touches: touch(x, y) })
/** A finger's move; false when it stopped the page scrolling. */
const move = (x: number, target: Element = deck(), y = 300) =>
  fireEvent.touchMove(target, { touches: touch(x, y), cancelable: true })
const up = (x: number, target: Element = deck(), y = 300) =>
  fireEvent.touchEnd(target, { changedTouches: touch(x, y) })
/** A quick swipe on `target`, from x to x + dx. */
function swipe(target: Element, x: number, dx: number) {
  down(x, target)
  move(x + dx / 2, target)
  move(x + dx, target)
  up(x + dx, target)
}
/**
 * Past the slide: long enough to show nothing moved on. The page's own
 * timer fires first, but the page it then draws comes later, so a test of
 * what's drawn waits with `slidBack` instead.
 */
const settled = () => new Promise((done) => setTimeout(done, SLIDE_MS + 50))
/** Waits until the page has slid back, with nothing drawn beside it. */
const slidBack = () =>
  vi.waitFor(() => {
    expect(track().style.transform).toBe('')
    expect(shown('/find')).toBe(false)
  })

describe('swiping on the page', () => {
  let now: number
  beforeEach(() => {
    drawn = new Map()
    now = 0
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    window.history.pushState(null, '', '/schedule')
    Object.defineProperty(window, 'innerWidth', {
      value: WIDTH,
      configurable: true,
    })
  })
  afterEach(() => {
    cleanup()
    vi.restoreAllMocks()
    window.history.pushState(null, '', '/')
  })

  it('slides the page with the finger, the pages either side beside it', () => {
    render(<Pages />)
    expect(shown('/find')).toBe(false)
    down(300)
    move(250)
    expect(track().style.transform).toBe('translateX(-50px)')
    for (const path of ['/', '/find']) {
      const pane = screen.getByTestId(`page ${path}`).parentElement!
      expect(pane.hasAttribute('inert')).toBe(true)
      expect(pane.getAttribute('aria-hidden')).toBe('true')
    }
    expect(
      screen.getByTestId('page /schedule').parentElement!.hasAttribute('inert'),
    ).toBe(false)
  })

  it('lands on the next page when let go far enough, keeping it as drawn', async () => {
    render(<Pages />)
    down(300)
    now = 1000
    move(200)
    move(100)
    up(100)
    await vi.waitFor(() => expect(window.location.pathname).toBe('/find'))
    expect(shown('/schedule')).toBe(false)
    expect(shown('/find')).toBe(true)
    expect(drawn.get('/find')).toBe(1)
    expect(track().style.transform).toBe('')
  })

  it('lands on the page before on a quick flick right', async () => {
    render(<Pages />)
    swipe(deck(), 100, 80)
    await vi.waitFor(() => expect(window.location.pathname).toBe('/'))
  })

  it('slides back when let go short and slow', async () => {
    render(<Pages />)
    down(300)
    now = 1000
    move(250)
    expect(shown('/find')).toBe(true)
    up(250)
    await slidBack()
    await settled()
    expect(window.location.pathname).toBe('/schedule')
  })

  it('at the last tab, slides halfway, showing Moto peeking out and waving', async () => {
    window.history.pushState(null, '', '/closures')
    render(<Pages />)
    down(360)
    move(10)
    expect(track().style.transform).toBe(`translateX(-${WIDTH / 2}px)`)
    expect(deck().classList).toContain('swipe--edge')
    expect(document.querySelector('.swipe__moto--right svg')).not.toBeNull()
    up(10)
    await vi.waitFor(() => {
      expect(document.querySelector('.swipe__moto')).toBeNull()
      expect(deck().classList).not.toContain('swipe--edge')
    })
    await settled()
    expect(window.location.pathname).toBe('/closures')
  })

  it('at the first tab, Moto peeks out on the left', () => {
    window.history.pushState(null, '', '/')
    render(<Pages />)
    down(40)
    move(390)
    expect(track().style.transform).toBe(`translateX(${WIDTH / 2}px)`)
    expect(document.querySelector('.swipe__moto--left svg')).not.toBeNull()
  })

  it('stops the page scrolling while it slides, and leaves a scroll alone', () => {
    render(<Pages />)
    down(300, deck(), 300)
    expect(move(290, deck(), 200)).toBe(true)
    expect(move(200, deck(), 180)).toBe(true)
    up(200, deck(), 180)
    expect(shown('/find')).toBe(false)
    down(300)
    expect(move(250)).toBe(false)
    expect(shown('/find')).toBe(true)
  })

  it('leaves the screen edges to the phone’s own back and forward', async () => {
    render(<Pages />)
    swipe(deck(), EDGE_PX - 1, 150)
    swipe(deck(), WIDTH - EDGE_PX + 1, -150)
    expect(shown('/find')).toBe(false)
    expect(shown('/')).toBe(false)
    await settled()
    expect(window.location.pathname).toBe('/schedule')
  })

  it('leaves alone a swipe in a text box, or on anything that scrolls sideways', async () => {
    render(
      <Pages>
        <input aria-label="Name" />
        <div data-testid="wide" style={{ overflowX: 'auto' }}>
          <p data-testid="inside">Slots</p>
        </div>
        <div data-testid="narrow" style={{ overflowX: 'auto' }}>
          <p data-testid="fits">Fits</p>
        </div>
      </Pages>,
    )
    const wide = screen.getByTestId('wide')
    Object.defineProperty(wide, 'scrollWidth', { value: 900 })
    Object.defineProperty(wide, 'clientWidth', { value: 300 })
    swipe(screen.getByLabelText('Name'), 300, -100)
    swipe(screen.getByTestId('inside'), 300, -100)
    expect(shown('/find')).toBe(false)
    // Something that could scroll but has nothing to: a swipe there counts.
    swipe(screen.getByTestId('fits'), 300, -100)
    await vi.waitFor(() => expect(window.location.pathname).toBe('/find'))
  })

  // The closure calendar's months (user, 2026-12-30).
  it('leaves alone a swipe on something that swipes on its own', () => {
    render(
      <Pages>
        <div {...OWN_SWIPE}>
          <p data-testid="month">December</p>
        </div>
      </Pages>,
    )
    swipe(screen.getByTestId('month'), 300, -100)
    expect(shown('/find')).toBe(false)
  })

  it('leaves alone any swipe while a sheet is open, on its dimmed backdrop too', () => {
    render(
      <>
        <Pages />
        <div role="dialog" aria-modal="true">
          <p>Moto</p>
        </div>
      </>,
    )
    swipe(deck(), 300, -100)
    expect(shown('/find')).toBe(false)
  })

  it('leaves alone a drag across a zoomed-in page', () => {
    Object.defineProperty(window, 'visualViewport', {
      value: { scale: 2 },
      configurable: true,
    })
    try {
      render(<Pages />)
      swipe(deck(), 300, -100)
      expect(shown('/find')).toBe(false)
    } finally {
      Object.defineProperty(window, 'visualViewport', {
        value: undefined,
        configurable: true,
      })
    }
  })

  it('leaves alone a drag made while choosing text, or with two fingers', () => {
    render(<Pages />)
    vi.spyOn(window, 'getSelection').mockReturnValue({
      toString: () => 'Race',
    } as Selection)
    swipe(deck(), 300, -100)
    expect(shown('/find')).toBe(false)
    vi.mocked(window.getSelection).mockReturnValue(null)
    fireEvent.touchStart(deck(), {
      touches: [...touch(300, 300), ...touch(200, 300)],
    })
    move(150)
    expect(shown('/find')).toBe(false)
  })

  it("doesn't go anywhere once the page is gone", async () => {
    const { unmount } = render(<Pages />)
    swipe(deck(), 300, -100)
    unmount()
    await settled()
    expect(window.location.pathname).toBe('/schedule')
  })

  it("doesn't slide a page that isn't one of the tabs", () => {
    window.history.pushState(null, '', '/nowhere')
    render(<Pages />)
    down(300)
    move(100)
    expect(track().style.transform).toBe('')
    expect(document.querySelector('.swipe__moto')).toBeNull()
  })

  it('leaves alone a touch while the last slide is settling', async () => {
    render(<Pages />)
    down(300)
    now = 1000
    move(250)
    up(250)
    // Sliding back now: a new touch waits.
    down(300)
    move(100)
    expect(track().style.transform).not.toBe('translateX(-200px)')
    await settled()
    expect(window.location.pathname).toBe('/schedule')
  })

  it('draws no pages beside it after landing, coming back included', async () => {
    render(<Pages />)
    swipe(deck(), 300, -100)
    await vi.waitFor(() => expect(window.location.pathname).toBe('/find'))
    expect(shown('/closures')).toBe(false)
    act(() => navigate('/schedule'))
    expect(shown('/schedule')).toBe(true)
    expect(shown('/find')).toBe(false)
    expect(shown('/')).toBe(false)
  })

  it('slides back when a second finger comes down mid-slide', async () => {
    render(<Pages />)
    down(300)
    move(200)
    expect(shown('/find')).toBe(true)
    fireEvent.touchStart(deck(), {
      touches: [...touch(200, 300), ...touch(100, 300)],
    })
    await slidBack()
    await settled()
    expect(window.location.pathname).toBe('/schedule')
  })

  it('slides back when the second finger shows in a move', async () => {
    render(<Pages />)
    down(300)
    move(200)
    expect(shown('/find')).toBe(true)
    fireEvent.touchMove(deck(), {
      touches: [...touch(200, 300), ...touch(100, 300)],
    })
    await slidBack()
  })
})

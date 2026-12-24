// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SITE_NAV_CLASS } from './navigation'
import {
  SCREEN_CHECK,
  SCREEN_DROP,
  keepOnScreenBottom,
  screenCheckOn,
} from './screenBottom'

/** A stand-in for the phone's own idea of what's in view. */
function stubView(view: {
  height: number
  offsetTop?: number
  pageTop?: number
  scale?: number
}) {
  const shown = Object.assign(new EventTarget(), {
    offsetTop: 0,
    pageTop: 0,
    scale: 1,
    ...view,
  })
  vi.stubGlobal('visualViewport', shown)
  return shown
}

/** Where things sit, by what they are: the marker, the menu, the rest. */
const rects = { pinned: 0, menu: -1 }
/** Where the browser puts the bottom for pinned things, as the marker shows. */
const pinnedBottomAt = (top: number) => {
  rects.pinned = top
}
/** The marker: pinned to the bottom of the screen, and out of sight. */
const isMarker = (element: Element) =>
  element instanceof HTMLElement &&
  element.style.position === 'fixed' &&
  element.style.bottom === '0px' &&
  element.style.visibility === 'hidden'

/** The phone itself, held upright or sideways. */
function phone(width: number, height: number, sideways = false) {
  vi.stubGlobal('screen', {
    width,
    height,
    orientation: { type: sideways ? 'landscape-primary' : 'portrait-primary' },
  })
}

const drop = () => document.documentElement.style.getPropertyValue(SCREEN_DROP)
const readout = () =>
  document.querySelector<HTMLElement>(`[data-${SCREEN_CHECK}]`)

/** Frames asked for and not yet drawn. */
let frames: FrameRequestCallback[] = []

/** Draws the frames asked for so far. */
function nextFrame() {
  const due = frames
  frames = []
  for (const run of due) run(0)
}

/** Draws frames until none are asked for: the browser has settled. */
function settle() {
  for (let left = 10; frames.length && left; left--) nextFrame()
  expect(frames).toHaveLength(0)
}

/**
 * Once all is settled, sends `type` to `target` and draws the frames that
 * follow: so it's measured again only if `type` asks for it.
 */
function fire(target: EventTarget, type: string) {
  settle()
  target.dispatchEvent(new Event(type))
  settle()
}

/** Asks for the screen check in the address, as the user would. */
const askFor = (value = '') =>
  window.history.replaceState(
    null,
    '',
    `/?${SCREEN_CHECK}${value ? `=${value}` : ''}`,
  )

let undo: (() => void) | undefined

/** Starts it, and lets the first frames go by. */
function start() {
  undo = keepOnScreenBottom()
  settle()
}

beforeEach(() => {
  frames = []
  rects.pinned = 0
  rects.menu = -1
  vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => {
    frames.push(run)
    return frames.length
  })
  vi.stubGlobal('cancelAnimationFrame', () => {
    frames = []
  })
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      const at = isMarker(this)
        ? rects.pinned
        : this.classList.contains(SITE_NAV_CLASS)
          ? rects.menu
          : 12345
      return { top: at, bottom: at } as DOMRect
    },
  )
  localStorage.clear()
  askFor()
})

afterEach(() => {
  undo?.()
  undo = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  document.documentElement.style.removeProperty(SCREEN_DROP)
  document.body.replaceChildren()
  localStorage.clear()
  window.history.replaceState(null, '', '/')
})

describe('screenCheckOn: only where asked for (user, 2026-12-24)', () => {
  it('is off for a rider who never asked', () => {
    window.history.replaceState(null, '', '/')
    expect(screenCheckOn()).toBe(false)
  })

  it('comes on when asked for in the address, and stays on in that browser', () => {
    askFor()
    expect(screenCheckOn()).toBe(true)
    window.history.replaceState(null, '', '/schedule')
    expect(screenCheckOn()).toBe(true)
  })

  it('goes off when asked to, and stays off', () => {
    askFor()
    screenCheckOn()
    askFor('off')
    expect(screenCheckOn()).toBe(false)
    window.history.replaceState(null, '', '/')
    expect(screenCheckOn()).toBe(false)
  })

  it('takes the plain words for no as off', () => {
    for (const no of ['off', 'OFF', '0', 'false', 'no']) {
      askFor()
      expect(screenCheckOn()).toBe(true)
      askFor(no)
      expect(screenCheckOn(), no).toBe(false)
    }
  })

  it('is on for the visit asked in, where the browser keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('no storage')
    })
    askFor()
    expect(screenCheckOn()).toBe(true)
    // Still this visit, with the address cleaned.
    expect(screenCheckOn()).toBe(true)
    askFor('off')
    expect(screenCheckOn()).toBe(false)
    window.history.replaceState(null, '', '/')
    expect(screenCheckOn()).toBe(false)
  })

  it('leaves the storage of a rider who never asked alone', () => {
    window.history.replaceState(null, '', '/schedule?show=clinics')
    const set = vi.spyOn(Storage.prototype, 'setItem')
    const remove = vi.spyOn(Storage.prototype, 'removeItem')
    expect(screenCheckOn()).toBe(false)
    expect(set).not.toHaveBeenCalled()
    expect(remove).not.toHaveBeenCalled()
    expect(window.location.search).toBe('?show=clinics')
  })

  it("takes itself out of the address, so a copied link doesn't pass it on", () => {
    window.history.replaceState(
      null,
      '',
      `/schedule?show=clinics&${SCREEN_CHECK}#march`,
    )
    expect(screenCheckOn()).toBe(true)
    expect(window.location.pathname).toBe('/schedule')
    expect(window.location.search).toBe('?show=clinics')
    expect(window.location.hash).toBe('#march')

    askFor('off')
    expect(screenCheckOn()).toBe(false)
    expect(window.location.search).toBe('')
  })
})

describe('keepOnScreenBottom (user, 2026-12-24)', () => {
  it('does nothing at all for a rider who never asked', () => {
    window.history.replaceState(null, '', '/')
    pinnedBottomAt(500)
    const view = stubView({ height: 850 })
    const listens = [window, document, view].map((target) =>
      vi.spyOn(target, 'addEventListener'),
    )
    const timer = vi.spyOn(window, 'setInterval')
    undo = keepOnScreenBottom()
    expect(frames).toHaveLength(0)
    expect(drop()).toBe('')
    expect(readout()).toBeNull()
    expect(document.body.childElementCount).toBe(0)
    for (const listen of listens) expect(listen).not.toHaveBeenCalled()
    expect(timer).not.toHaveBeenCalled()
  })

  it('still takes itself out of the address in a browser with no view to go by', () => {
    vi.stubGlobal('visualViewport', undefined)
    askFor()
    undo = keepOnScreenBottom()
    expect(window.location.search).toBe('')
    expect(localStorage.getItem(SCREEN_CHECK)).not.toBeNull()
  })

  it('drops the menu and Moto back down when the browser leaves them stuck up the screen', () => {
    stubView({ height: 850 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('350px')
  })

  it('measures by a marker pinned to the bottom, out of sight and of screen readers', () => {
    stubView({ height: 850 })
    start()
    const markers = [...document.body.children].filter(isMarker)
    expect(markers).toHaveLength(1)
    expect(markers[0].getAttribute('aria-hidden')).toBe('true')
  })

  it('waits for a difference to hold still for a frame before it moves them', () => {
    stubView({ height: 850 })
    pinnedBottomAt(500)
    undo = keepOnScreenBottom()
    expect(drop()).toBe('')
    nextFrame()
    expect(drop()).toBe('350px')
  })

  it('never moves them while the difference keeps changing, as while a toolbar slides', () => {
    stubView({ height: 850 })
    pinnedBottomAt(850)
    start()
    for (const at of [840, 830, 820, 810]) {
      pinnedBottomAt(at)
      window.dispatchEvent(new Event('scroll'))
      nextFrame()
      expect(drop()).toBe('')
    }
  })

  it('counts where the phone has the view scrolled to', () => {
    stubView({ height: 800, offsetTop: 50 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('350px')
  })

  it('drops them by whole pixels', () => {
    stubView({ height: 850.4 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('350px')
  })

  it('never takes the bottom below the bottom of the phone, whatever it says is in view', () => {
    phone(393, 852)
    stubView({ height: 2000 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('352px')
  })

  it('counts the bottom of the phone from where the view is scrolled to', () => {
    phone(393, 852)
    stubView({ height: 750, offsetTop: 350 })
    pinnedBottomAt(750)
    start()
    expect(drop()).toBe('350px')
  })

  it('takes the short side as the height of a phone turned sideways', () => {
    // An iPhone gives its upright size, however it's held.
    phone(393, 852, true)
    stubView({ height: 2000 })
    pinnedBottomAt(200)
    start()
    expect(drop()).toBe('193px')
  })

  it('goes by the window, sideways or upright, on a phone that can’t say how it’s held', () => {
    vi.stubGlobal('screen', { width: 393, height: 852 })
    vi.stubGlobal('innerWidth', 852)
    vi.stubGlobal('innerHeight', 393)
    stubView({ height: 2000 })
    pinnedBottomAt(200)
    start()
    expect(drop()).toBe('193px')
  })

  it('leaves them alone where the browser has them right', () => {
    stubView({ height: 850 })
    pinnedBottomAt(850)
    start()
    expect(drop()).toBe('')
  })

  it('ignores a pixel or two out, which is only rounding', () => {
    const view = stubView({ height: 852.9 })
    pinnedBottomAt(850)
    start()
    expect(drop()).toBe('')

    // Three is past rounding.
    view.height = 853
    fire(window, 'scroll')
    expect(drop()).toBe('3px')
  })

  it('never lifts them, where less is in view than the browser has them over', () => {
    stubView({ height: 500 })
    pinnedBottomAt(850)
    start()
    expect(drop()).toBe('')
  })

  it('leaves them alone while a keyboard is up, and comes back after', () => {
    phone(393, 852)
    vi.stubGlobal('innerHeight', 660)
    const box = document.createElement('input')
    document.body.append(box)
    const view = stubView({ height: 850 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('350px')

    // The keyboard comes up: less in view, and the page panned.
    box.focus()
    view.height = 400
    view.offsetTop = 200
    settle()
    expect(drop()).toBe('')
    expect(readout()?.textContent).toContain('drop 0 (keyboard)')
    fire(window, 'scroll')
    expect(drop()).toBe('')

    box.blur()
    view.height = 850
    view.offsetTop = 0
    settle()
    expect(drop()).toBe('350px')
  })

  it('takes a little less in view, with a box chosen, for no keyboard', () => {
    phone(393, 852)
    vi.stubGlobal('innerHeight', 660)
    const box = document.createElement('input')
    document.body.append(box)
    box.focus()
    stubView({ height: 560 })
    pinnedBottomAt(400)
    start()
    expect(drop()).toBe('160px')
  })

  it('takes less in view, with no box chosen, for no keyboard', () => {
    phone(393, 852)
    stubView({ height: 500, offsetTop: 100 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('100px')
  })

  it("still drops them with a box chosen and no keyboard, the browser's bars showing", () => {
    // An iPhone 15 in Safari: 659 of its 852 in view, with no keyboard.
    phone(393, 852)
    vi.stubGlobal('innerHeight', 660)
    const box = document.createElement('textarea')
    document.body.append(box)
    stubView({ height: 659.33 })
    pinnedBottomAt(400)
    box.focus()
    start()
    expect(drop()).toBe('259px')
  })

  it('leaves them alone while the page is zoomed in', () => {
    stubView({ height: 425, offsetTop: 300, scale: 2 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('')
    expect(readout()?.textContent).toContain('drop 0 (zoomed in)')
  })

  it('checks again as the page scrolls, and lets go once the browser is right', () => {
    stubView({ height: 850 })
    pinnedBottomAt(850)
    start()
    expect(drop()).toBe('')

    pinnedBottomAt(500)
    fire(window, 'scroll')
    expect(drop()).toBe('350px')

    pinnedBottomAt(850)
    fire(window, 'scroll')
    expect(drop()).toBe('')

    pinnedBottomAt(600)
    fire(window, 'resize')
    expect(drop()).toBe('250px')
  })

  it("checks again when the phone's view changes size or moves", () => {
    const view = stubView({ height: 850 })
    pinnedBottomAt(850)
    start()

    pinnedBottomAt(600)
    fire(view, 'resize')
    expect(drop()).toBe('250px')

    pinnedBottomAt(700)
    fire(view, 'scroll')
    expect(drop()).toBe('150px')
  })

  it('checks again when scrolling stops, and when the page comes back into view', () => {
    stubView({ height: 850 })
    pinnedBottomAt(850)
    start()

    pinnedBottomAt(600)
    fire(window, 'scrollend')
    expect(drop()).toBe('250px')

    pinnedBottomAt(700)
    fire(window, 'pageshow')
    expect(drop()).toBe('150px')

    pinnedBottomAt(800)
    fire(document, 'visibilitychange')
    expect(drop()).toBe('50px')
  })

  it('keeps checking, frame by frame, until the browser settles', () => {
    stubView({ height: 850 })
    pinnedBottomAt(500)
    undo = keepOnScreenBottom()
    nextFrame()
    expect(drop()).toBe('350px')
    expect(frames).toHaveLength(1)

    // The browser puts them back itself, with no event to say so.
    pinnedBottomAt(850)
    settle()
    expect(drop()).toBe('')
  })

  it('looks again every half second, for a browser that comes right, or goes wrong, with no event to say so', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    stubView({ height: 850 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('350px')

    pinnedBottomAt(850)
    vi.advanceTimersByTime(499)
    expect(frames).toHaveLength(0)
    vi.advanceTimersByTime(1)
    settle()
    expect(drop()).toBe('')

    // As with a pane open, holding the page still: no scrolling to say so.
    pinnedBottomAt(600)
    vi.advanceTimersByTime(500)
    settle()
    expect(drop()).toBe('250px')
  })

  it("doesn't touch the page while nothing changes", () => {
    stubView({ height: 850 })
    pinnedBottomAt(500)
    start()
    const set = vi.spyOn(document.documentElement.style, 'setProperty')
    fire(window, 'scroll')
    fire(window, 'scroll')
    expect(set).not.toHaveBeenCalled()
    expect(drop()).toBe('350px')
  })

  it('checks once a frame, however many scroll events come', () => {
    stubView({ height: 850 })
    pinnedBottomAt(850)
    start()
    pinnedBottomAt(500)
    window.dispatchEvent(new Event('scroll'))
    window.dispatchEvent(new Event('scroll'))
    expect(frames).toHaveLength(1)
  })

  it('undoes it all: the drop, the listeners, the looking again, its marker and its numbers', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const view = stubView({ height: 850 })
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('350px')
    expect(document.body.childElementCount).toBe(2)

    // A frame asked for and not yet drawn is dropped too.
    window.dispatchEvent(new Event('scroll'))
    expect(frames).toHaveLength(1)
    undo?.()
    undo = undefined
    expect(frames).toHaveLength(0)
    expect(drop()).toBe('')
    expect(document.body.childElementCount).toBe(0)
    // Nothing listens any more: no event asks for another look.
    const sent: [EventTarget, string][] = [
      [window, 'scroll'],
      [window, 'scrollend'],
      [window, 'resize'],
      [window, 'pageshow'],
      [document, 'visibilitychange'],
      [document, 'focusin'],
      [document, 'focusout'],
      [view, 'scroll'],
      [view, 'resize'],
    ]
    for (const [target, type] of sent) {
      target.dispatchEvent(new Event(type))
      expect(frames, type).toHaveLength(0)
    }
    vi.advanceTimersByTime(5000)
    expect(frames).toHaveLength(0)
  })

  it('does nothing in a browser with no view to go by', () => {
    vi.stubGlobal('visualViewport', undefined)
    pinnedBottomAt(500)
    start()
    expect(drop()).toBe('')
    expect(readout()).toBeNull()
  })

  describe('its numbers', () => {
    it('shows them over the very top of the page, neither pinned nor pushing the page down', () => {
      stubView({ height: 850 })
      start()
      expect(readout()?.style.position).toBe('absolute')
      expect(readout()?.style.top).toBe('0px')
    })

    it('lets taps through to the page, and sits over it', () => {
      stubView({ height: 850 })
      start()
      expect(readout()?.style.pointerEvents).toBe('none')
      // Over the panes and the admin's confirm box too.
      expect(Number(readout()?.style.zIndex)).toBeGreaterThan(20)
      expect(readout()?.getAttribute('aria-hidden')).toBe('true')
    })

    it('names the browser and the phone without the boilerplate every browser repeats', () => {
      const agent = (rest: string) =>
        `Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ${rest}`
      for (const [rest, shows] of [
        // Safari itself.
        [
          'Version/18.2 Mobile/15E148 Safari/604.1',
          'Version/18.2 Mobile/15E148 Safari/604.1',
        ],
        [
          'CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
          'CriOS/131.0.6778.73',
        ],
        ['GSA/345.0.6 Mobile/15E148 Safari/604.1', 'GSA/345.0.6'],
        [
          'Mobile/15E148 Instagram 361.0.0.35.82 (iPhone13,2; iOS 18_2; en_US)',
          'Instagram 361.0.0.35.82',
        ],
        ['Version/18.0 Mobile/15E148 Safari/604.1 OPT/5.1.0', 'OPT/5.1.0'],
        // Facebook's own says the real system version.
        [
          'Mobile/22C152 [FBAN/FBIOS;FBAV/493.0.0.48.82;FBDV/iPhone15,4;FBSV/26.1;FBRV/678901234]',
          'FBSV/26.1',
        ],
      ]) {
        vi.stubGlobal('navigator', { userAgent: agent(rest) })
        stubView({ height: 850 })
        start()
        const shown = readout()?.textContent ?? ''
        expect(shown, rest).toContain('iPhone OS 18_2')
        expect(shown, rest).toContain(shows)
        expect(shown, rest).not.toContain('Mozilla')
        expect(shown, rest).not.toContain('KHTML')
        undo?.()
        undo = undefined
      }
    })

    it('keeps the most it has dropped them by, so a moment out shows after it has passed', () => {
      stubView({ height: 850 })
      pinnedBottomAt(850)
      start()
      expect(readout()?.textContent).toContain('most 0')

      // Out held still for two frames, so dropped, then right again.
      pinnedBottomAt(810)
      window.dispatchEvent(new Event('scroll'))
      nextFrame()
      nextFrame()
      pinnedBottomAt(850)
      settle()
      expect(drop()).toBe('')
      expect(readout()?.textContent).toContain('most 40')
    })

    it("doesn't count a toolbar sliding, which moves every frame", () => {
      stubView({ height: 850 })
      pinnedBottomAt(850)
      start()

      // Moving every frame, then right again: never held still.
      for (const top of [840, 820, 810, 850]) {
        pinnedBottomAt(top)
        window.dispatchEvent(new Event('scroll'))
        nextFrame()
      }
      settle()
      expect(drop()).toBe('')
      expect(readout()?.textContent).toContain('drop 0, most 0')
    })

    it('rounds the measured lines, so they keep their length as the page scrolls', () => {
      vi.stubGlobal('innerHeight', 659.6)
      vi.stubGlobal('outerHeight', 760.4)
      vi.stubGlobal('scrollY', 1203.7)
      stubView({
        height: 659.3333,
        offsetTop: 0.6666,
        pageTop: 1203.66,
        scale: 1.004,
      })
      pinnedBottomAt(500.25)
      rects.menu = 640.5
      document.body.append(
        Object.assign(document.createElement('nav'), {
          className: SITE_NAV_CLASS,
        }),
      )
      start()
      const lines = (readout()?.textContent ?? '').split('\n')
      expect(lines[0]).toMatch(/^window 660 \(outer 760, page \d+\)$/)
      expect(lines.slice(1, 5)).toEqual([
        'view 1 + 659, page top 1204, scale 1.00',
        'pinned 500',
        'menu 641',
        'scrolled 1204',
      ])
    })

    it('writes them only when they change', () => {
      stubView({ height: 850 })
      pinnedBottomAt(500)
      start()
      const write = vi.spyOn(Node.prototype, 'textContent', 'set')
      fire(window, 'scroll')
      fire(window, 'scroll')
      expect(write).not.toHaveBeenCalled()
      pinnedBottomAt(600)
      fire(window, 'scroll')
      expect(write).toHaveBeenCalled()
    })

    it("shows the phone's numbers, and keeps them current", () => {
      phone(393, 852)
      vi.stubGlobal('innerHeight', 660)
      stubView({ height: 850, offsetTop: 0 })
      pinnedBottomAt(500)
      start()
      const shown = readout()?.textContent ?? ''
      expect(shown).toContain('window 660')
      expect(shown).toContain('view 0 + 850')
      expect(shown).toContain('pinned 500')
      expect(shown).toContain('phone 393 × 852')
      expect(shown).toContain('drop 350')

      pinnedBottomAt(850)
      window.dispatchEvent(new Event('scroll'))
      nextFrame()
      expect(readout()?.textContent).toContain('drop 350, maybe 0')
      settle()
      expect(readout()?.textContent).toContain('drop 0')
    })

    it('says where the menu is, when there is one', () => {
      const menu = document.createElement('nav')
      menu.className = SITE_NAV_CLASS
      document.body.append(menu)
      rects.menu = 640
      stubView({ height: 850 })
      pinnedBottomAt(500)
      start()
      expect(readout()?.textContent).toContain('menu 640')
    })
  })
})

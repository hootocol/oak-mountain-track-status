// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOCKED_CLASS, lockPage } from './lockPage'

/** Where the page is scrolled to, as the browser says. */
function scrolledTo(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
}

const root = () => document.documentElement

/** What each test held, let go after it. */
let holds: (() => void)[] = []
const hold = () => {
  const unlock = lockPage()
  holds.push(unlock)
  return unlock
}

afterEach(() => {
  holds.forEach((unlock) => unlock())
  holds = []
  root().className = ''
  root().removeAttribute('style')
  scrolledTo(0)
  vi.restoreAllMocks()
})

// An iPhone shows the page, not the pane, under its see-through keyboard:
// the page is held still while a pane is open (user, 2026-12-17).
describe('holding the page still behind a pane', () => {
  it('marks the page held, where it was scrolled to', () => {
    scrolledTo(640)
    hold()
    expect(root().classList.contains(LOCKED_CLASS)).toBe(true)
    expect(root().style.getPropertyValue('--locked-top')).toBe('-640px')
  })

  it('lets it go, back where it was', () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    scrolledTo(640)
    const unlock = hold()
    // Held in place, the page itself is scrolled to its top.
    scrolledTo(0)
    unlock()
    expect(root().classList.contains(LOCKED_CLASS)).toBe(false)
    expect(root().style.getPropertyValue('--locked-top')).toBe('')
    expect(scrollTo).toHaveBeenCalledWith({ top: 640, behavior: 'instant' })
  })

  it("doesn't move a page that never moved", () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    scrolledTo(640)
    hold()()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('stays held until the last pane open lets go, and lets go once each', () => {
    const first = hold()
    const second = hold()
    first()
    first()
    expect(root().classList.contains(LOCKED_CLASS)).toBe(true)
    second()
    expect(root().classList.contains(LOCKED_CLASS)).toBe(false)
  })
})

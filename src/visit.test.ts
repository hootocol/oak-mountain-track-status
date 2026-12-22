// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  HERE_EVERY_MS,
  STILL_HERE_PATH,
  VISIT_PATH,
  isVisitorId,
} from '../shared/visits'
import { Path } from './navigation'
import { countVisit, whileShown } from './visit'
import { VISITOR_ID_KEY } from './visitorId'
import { cameFromUpdate } from './appUpdate'

vi.mock('./appUpdate', () => ({ cameFromUpdate: vi.fn(() => false) }))

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

/** The phone's own number, as the site keeps it. */
const phone = () => localStorage.getItem(VISITOR_ID_KEY)

describe('reporting a visit', () => {
  it('reports a page load on the site, without waiting for it', () => {
    const beacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    countVisit(Path.SCHEDULE)
    expect(beacon).toHaveBeenCalledWith(VISIT_PATH, phone())
  })

  // Counted by its address, an iPhone reopening the site counted again
  // (user, 2026-12-22): a random number kept on it, the same each time.
  it("sends the phone's own random number with each visit, the same each time", () => {
    const beacon = vi.fn((_path: string, _body?: string) => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    countVisit(Path.HOME)
    countVisit(Path.SCHEDULE)
    const [first, second] = beacon.mock.calls.map((call) => call[1])
    expect(isVisitorId(first!)).toBe(true)
    expect(second).toBe(first)
    expect(phone()).toBe(first)
  })

  it('still counts the visit where the phone keeps nothing', () => {
    const beacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    const keeps = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('full')
      })
    try {
      countVisit(Path.HOME)
      expect(beacon).toHaveBeenCalledWith(VISIT_PATH, undefined)
    } finally {
      keeps.mockRestore()
    }
  })

  it("doesn't count the operator's own admin pages", () => {
    const beacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    countVisit(Path.ADMIN_RACES)
    countVisit(Path.ADMIN)
    expect(beacon).not.toHaveBeenCalled()
  })

  it('falls back to an ordinary request when the beacon is refused', () => {
    vi.stubGlobal('navigator', { sendBeacon: vi.fn(() => false) })
    const send = vi.fn(() => Promise.resolve(new Response(null)))
    vi.stubGlobal('fetch', send)
    countVisit(Path.HOME)
    expect(send).toHaveBeenCalledOnce()
  })

  it("doesn't count a page reloading itself into a new version (review, 2026-12-14)", () => {
    const beacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    vi.mocked(cameFromUpdate).mockReturnValueOnce(true)
    countVisit(Path.HOME)
    // Not a visit, but still someone on the site right now (review,
    // 2026-12-14: every deploy reloads the open pages).
    expect(beacon.mock.calls).toEqual([[STILL_HERE_PATH, phone()]])
  })

  it("doesn't count a browser run by a script", () => {
    const beacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon, webdriver: true })
    countVisit(Path.HOME)
    expect(beacon).not.toHaveBeenCalled()
  })

  it('waits until a page loaded ahead of time is actually shown', () => {
    const beacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    Object.defineProperty(document, 'prerendering', {
      value: true,
      configurable: true,
    })
    try {
      countVisit(Path.HOME)
      expect(beacon).not.toHaveBeenCalled()
      Object.defineProperty(document, 'prerendering', { value: false })
      document.dispatchEvent(new Event('prerenderingchange'))
      expect(beacon).toHaveBeenCalledOnce()
    } finally {
      delete (document as { prerendering?: boolean }).prerendering
    }
  })

  it('falls back to an ordinary request, and never fails the page', async () => {
    vi.stubGlobal('navigator', {})
    const send = vi.fn(() => Promise.reject(new Error('offline')))
    vi.stubGlobal('fetch', send)
    expect(() => countVisit(Path.HOME)).not.toThrow()
    expect(send).toHaveBeenCalledWith(VISIT_PATH, {
      method: 'POST',
      keepalive: true,
      body: phone(),
    })
  })
})

// Who's on the site right now (user, 2026-12-14).
describe('saying the page is still open', () => {
  const hidden = (value: boolean) => {
    Object.defineProperty(document, 'hidden', { value, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }

  it('says so every minute while showing, at once when shown again, and never while hidden', () => {
    vi.useFakeTimers()
    const say = vi.fn()
    const stop = whileShown(say)
    try {
      vi.advanceTimersByTime(HERE_EVERY_MS)
      expect(say).toHaveBeenCalledTimes(1)
      hidden(true)
      vi.advanceTimersByTime(HERE_EVERY_MS * 3)
      expect(say).toHaveBeenCalledTimes(1)
      hidden(false)
      expect(say).toHaveBeenCalledTimes(2)
      stop()
      vi.advanceTimersByTime(HERE_EVERY_MS * 3)
      hidden(false)
      expect(say).toHaveBeenCalledTimes(2)
    } finally {
      stop()
      hidden(false)
      vi.useRealTimers()
    }
  })

  it('starts with a visit, to the address that counts it only as here', () => {
    vi.useFakeTimers()
    try {
      const beacon = vi.fn(() => true)
      vi.stubGlobal('navigator', { sendBeacon: beacon })
      countVisit(Path.HOME)
      vi.advanceTimersByTime(HERE_EVERY_MS)
      expect(beacon.mock.calls).toEqual([
        [VISIT_PATH, phone()],
        [STILL_HERE_PATH, phone()],
      ])
    } finally {
      vi.clearAllTimers()
      vi.useRealTimers()
    }
  })
})

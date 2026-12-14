// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VISIT_PATH } from '../shared/visits'
import { Path } from './navigation'
import { countVisit } from './visit'
import { cameFromUpdate } from './appUpdate'

vi.mock('./appUpdate', () => ({ cameFromUpdate: vi.fn(() => false) }))

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('reporting a visit', () => {
  it('reports a page load on the site, without waiting for it', () => {
    const beacon = vi.fn(() => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    countVisit(Path.SCHEDULE)
    expect(beacon).toHaveBeenCalledWith(VISIT_PATH)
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
    expect(beacon).not.toHaveBeenCalled()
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
    })
  })
})

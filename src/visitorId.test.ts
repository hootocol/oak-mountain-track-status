// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Header } from '../shared/http'
import { isVisitorId } from '../shared/visits'
import { api } from './api'
import { askTrack } from './ask'
import { VISITOR_ID_KEY } from './visitorId'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

/** The headers of each request the site sent. */
function sent() {
  const requests: Headers[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_path: string, init: RequestInit = {}) => {
      requests.push(new Headers(init.headers))
      return Response.json({ answer: 'Saturday.' })
    }),
  )
  return requests
}

// Visits go by the phone's own number, and so does Moto, so the two match
// on the admin page as the phone's address changes (user, 2026-12-22).
describe("the phone's own number on the site's requests", () => {
  it("goes with Moto's questions and the site's other requests, the same each time", async () => {
    const requests = sent()
    await askTrack('When is the next race?')
    await api.track().catch(() => {})
    const kept = localStorage.getItem(VISITOR_ID_KEY)
    expect(isVisitorId(kept ?? '')).toBe(true)
    expect(requests.map((headers) => headers.get(Header.VISITOR_ID))).toEqual([
      kept,
      kept,
    ])
  })

  it('is left off where the phone keeps nothing', async () => {
    const requests = sent()
    const keeps = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('full')
      })
    try {
      await askTrack('When is the next race?')
      await api.track().catch(() => {})
    } finally {
      keeps.mockRestore()
    }
    expect(requests.map((headers) => headers.has(Header.VISITOR_ID))).toEqual([
      false,
      false,
    ])
  })
})

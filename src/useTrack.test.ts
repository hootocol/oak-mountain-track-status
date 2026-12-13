// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type TrackReply } from './api'
import { TrackStatus } from '../shared/track'
import { LAST_TRACK_KEY, useTrack } from './useTrack'

const REPLY: TrackReply = {
  status: null,
  races: [],
  practice: null,
  planned: [],
}

const showing = (state: DocumentVisibilityState) =>
  Object.defineProperty(document, 'visibilityState', {
    value: state,
    configurable: true,
  })

describe('the track status on a page left open', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    showing('visible')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('checks again every 30 seconds while it can be seen', async () => {
    const track = vi.spyOn(api, 'track').mockResolvedValue(REPLY)
    renderHook(() => useTrack())
    expect(track).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(29_000))
    expect(track).toHaveBeenCalledTimes(1)
    await act(() => vi.advanceTimersByTimeAsync(1_000))
    expect(track).toHaveBeenCalledTimes(2)
  })

  it('doesn’t check while it can’t be seen', async () => {
    const track = vi.spyOn(api, 'track').mockResolvedValue(REPLY)
    renderHook(() => useTrack())
    showing('hidden')
    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000))
    expect(track).toHaveBeenCalledTimes(1)
  })
})

describe('the last status seen, for a phone that loses signal (user, 2026-12-13)', () => {
  const OPEN: TrackReply = {
    ...REPLY,
    status: { status: TrackStatus.OPEN, changedAt: '2026-12-13T13:00:00Z' },
  }
  // 7:42 am at the track.
  const CHECKED = new Date('2026-12-13T13:42:00Z')

  beforeEach(() => {
    vi.useFakeTimers({ now: CHECKED })
    showing('visible')
    localStorage.clear()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  /** Seen once with signal, then opened again without. */
  async function seenThenLost(laterMs: number, remember = true) {
    vi.spyOn(api, 'track').mockResolvedValueOnce(OPEN)
    const first = renderHook(() => useTrack({ remember: true }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    first.unmount()
    vi.setSystemTime(CHECKED.getTime() + laterMs)
    vi.spyOn(api, 'track').mockRejectedValue(new Error('offline'))
    const again = renderHook(() => useTrack({ remember }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    return again.result.current
  }

  it("shows it, and when it was checked, when the site can't be reached", async () => {
    const track = await seenThenLost(2 * 60 * 60_000)
    expect(track.reply).toEqual(OPEN)
    expect(track.checkedAt).toBe(CHECKED.toISOString())
    expect(track.error).not.toBeNull()
  })

  it('not one from an earlier day, which may be out of date', async () => {
    const track = await seenThenLost(24 * 60 * 60_000)
    expect(track.reply).toBeNull()
    expect(track.error).not.toBeNull()
  })

  it('never for the admin, who must see the status as it is', async () => {
    const track = await seenThenLost(60_000, false)
    expect(track.reply).toBeNull()
  })

  it('says when a page left open was last checked, once a reload fails', async () => {
    const track = vi.spyOn(api, 'track').mockResolvedValueOnce(OPEN)
    const { result } = renderHook(() => useTrack({ remember: true }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(result.current.checkedAt).toBe(CHECKED.toISOString())
    track.mockRejectedValue(new Error('offline'))
    await act(() => vi.advanceTimersByTimeAsync(30_000))
    expect(result.current.reply).toEqual(OPEN)
    expect(result.current.error).not.toBeNull()
    expect(result.current.checkedAt).toBe(CHECKED.toISOString())
  })

  it("keeps nothing when the phone can't store it", async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    vi.spyOn(api, 'track').mockResolvedValue(OPEN)
    const { result } = renderHook(() => useTrack({ remember: true }))
    await act(() => vi.advanceTimersByTimeAsync(0))
    expect(result.current.reply).toEqual(OPEN)
    expect(localStorage.getItem(LAST_TRACK_KEY)).toBeNull()
  })
})

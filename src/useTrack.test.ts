// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, type TrackReply } from './api'
import { useTrack } from './useTrack'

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

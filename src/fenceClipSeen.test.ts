// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { FENCE_CLIP_SEEN, fenceClipSeen, seeFenceClip } from './fenceClipSeen'

beforeEach(() => localStorage.clear())

describe('The newest fence clip this phone has seen (D47)', () => {
  it('goes by the number, not its digits as text: 10 is after 9', () => {
    seeFenceClip('9')
    seeFenceClip('10')
    expect(fenceClipSeen()).toBe('10')
    seeFenceClip('9')
    expect(fenceClipSeen()).toBe('10')
  })

  it("keeps Blink's long numbers exactly (user, 2026-12-18)", () => {
    seeFenceClip('1739213827381239812')
    seeFenceClip('1739213827381239813')
    expect(fenceClipSeen()).toBe('1739213827381239813')
  })

  it('ignores something kept that is not a clip number', () => {
    localStorage.setItem(FENCE_CLIP_SEEN, 'x1')
    expect(fenceClipSeen()).toBeNull()
  })
})

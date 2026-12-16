// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { snugWidth } from './snugWidth'

// jsdom lays nothing out: a range has no size to measure, so one is given.
const measured = Object.getOwnPropertyDescriptor(
  Range.prototype,
  'getBoundingClientRect',
)
afterEach(() => {
  vi.restoreAllMocks()
  if (measured)
    Object.defineProperty(Range.prototype, 'getBoundingClientRect', measured)
  else delete (Range.prototype as Partial<Range>).getBoundingClientRect
})

/** A bubble whose words, wrapped, are as wide as `words`, at a scale. */
function bubble(words: number, shown = 208, laidOut = 208) {
  const p = document.createElement('p')
  p.textContent = 'Ask me how to move up a class!'
  p.style.padding = '0 12px'
  document.body.append(p)
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({ width: words }) as DOMRect,
  })
  vi.spyOn(p, 'getBoundingClientRect').mockReturnValue({
    width: shown,
  } as DOMRect)
  vi.spyOn(p, 'offsetWidth', 'get').mockReturnValue(laidOut)
  return p
}

// A wrapped line left the bubble as wide as its widest allowed, with a gap
// after the words (user, 2026-12-16).
describe('a speech bubble as wide as its words', () => {
  it('fits the bubble to its widest line, with its padding', () => {
    const p = bubble(150)
    snugWidth(p)
    expect(p.style.width).toBe('174px')
  })

  it('measures it as laid out while it grows in, not as drawn', () => {
    // Drawn at 70% size as it pops in: the words measure 70% too.
    const p = bubble(105, 145.6, 208)
    snugWidth(p)
    expect(p.style.width).toBe('174px')
  })

  it('lets go of an earlier fit before measuring the next line', () => {
    const p = bubble(150)
    p.style.width = '90px'
    const widths: string[] = []
    vi.spyOn(Range.prototype, 'selectNodeContents').mockImplementation(() => {
      widths.push(p.style.width)
    })
    snugWidth(p)
    expect(widths).toEqual([''])
  })
})

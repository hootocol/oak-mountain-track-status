// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MotoBot } from './MotoBot'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

/** The moment, given as UTC: the track is six hours behind in December. */
function at(utc: string) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(utc))
}

describe('Moto’s Santa hat (user, 2026-12-23)', () => {
  it('wears it from December 22 through Christmas Day', () => {
    at('2026-12-22T06:00:00Z')
    const { container } = render(<MotoBot />)
    expect(container.querySelector('[data-part="santa-hat"]')).not.toBeNull()
  })

  it('takes it off once Christmas Day is over', () => {
    at('2026-12-26T06:00:00Z')
    const { container } = render(<MotoBot />)
    expect(container.querySelector('[data-part="santa-hat"]')).toBeNull()
  })

  it('wears it over the helmet, behind the face and arms', () => {
    at('2026-12-24T18:00:00Z')
    const { container } = render(<MotoBot />)
    const hat = container.querySelector('[data-part="santa-hat"]')!
    const helmet = container.querySelector('[data-part="helmet"]')!
    const face = container.querySelector('.moto-bot__face')!
    expect(
      helmet.compareDocumentPosition(hat) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      hat.compareDocumentPosition(face) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })
})

describe('Moto, drawn (user, 2026-12-14)', () => {
  it('has its arms in front of its head and body, so a wave never goes behind them', () => {
    const { container } = render(<MotoBot />)
    const face = container.querySelector('.moto-bot__face')!
    const arms = container.querySelectorAll('.moto-bot__arm')
    expect(arms).toHaveLength(2)
    for (const arm of arms)
      expect(
        face.compareDocumentPosition(arm) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy()
  })
})

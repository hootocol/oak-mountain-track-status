// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { MotoBot } from './MotoBot'

afterEach(cleanup)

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

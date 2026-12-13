// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Sheet } from './Sheet'

const open = (y: number) =>
  render(
    <Sheet heading="Ask Moto" revealFrom={{ x: 300, y }} onClose={() => {}}>
      <p>Hi</p>
    </Sheet>,
  )
const sheet = () => screen.getByRole('dialog').closest('.sheet')!

describe('a sheet revealed from a point', () => {
  it('rises from the bottom when opened from low on the screen, as Moto in the corner is (user, 2026-12-13)', () => {
    open(window.innerHeight - 40)
    expect(sheet()).toHaveClass('sheet--reveal', 'sheet--rise')
  })

  it('drops from the top when opened from high on the screen, as the bell is', () => {
    open(30)
    expect(sheet()).toHaveClass('sheet--reveal')
    expect(sheet()).not.toHaveClass('sheet--rise')
  })
})

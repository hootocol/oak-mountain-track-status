// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { READING_SECONDS } from '../../shared/motoSheets'
import { SheetStage } from '../../shared/motoSheets'
import { SheetReading } from './SheetReading'
import { AskWords } from './askWords'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a moto sheet being read (user, 2026-12-16)', () => {
  it('says how long it can take, shows the photo scanned, and counts the seconds', () => {
    const { container } = render(
      <SheetReading photo="blob:sheet" stage={SheetStage.READING} />,
    )
    expect(screen.getByRole('status')).toHaveTextContent(AskWords.SHEET_READING)
    expect(
      screen.getByRole('img', { name: AskWords.SHEET_PHOTO }),
    ).toBeVisible()
    expect(container.querySelector('.sheet-reading__scan')).not.toBeNull()
    expect(
      container.querySelector<HTMLElement>('.sheet-reading__bar span')!.style
        .animationDuration,
    ).toBe(`${READING_SECONDS}s`)
    act(() => vi.advanceTimersByTime(12_000))
    expect(screen.getByText('12 seconds')).toBeVisible()
    // Seen, not read out every second by a screen reader (review, 2026-12-16).
    expect(screen.getByText('12 seconds')).toHaveAttribute(
      'aria-hidden',
      'true',
    )
  })

  it('says it is still reading once the time said has passed, rather than sit at full', () => {
    const { container } = render(
      <SheetReading photo="blob:sheet" stage={SheetStage.READING} />,
    )
    act(() => vi.advanceTimersByTime(READING_SECONDS * 1000))
    expect(screen.getByText(AskWords.SHEET_STILL)).toBeVisible()
    expect(screen.queryByText(AskWords.SHEET_READING)).not.toBeInTheDocument()
    expect(container.querySelector('.sheet-reading__scan')).toBeNull()
  })

  it('starts the count again when the photo is read again with care', () => {
    const { rerender } = render(
      <SheetReading photo="blob:sheet" stage={SheetStage.READING} />,
    )
    act(() => vi.advanceTimersByTime(15_000))
    rerender(<SheetReading photo="blob:sheet" stage={SheetStage.CHECKING} />)
    expect(screen.getByText(AskWords.SHEET_CHECKING)).toBeVisible()
    expect(screen.getByText('0 seconds')).toBeVisible()
    act(() => vi.advanceTimersByTime(3_000))
    expect(screen.getByText('3 seconds')).toBeVisible()
  })
})

// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { MOTO_MET_KEY } from '../ask'
import { AskMoto } from './AskMoto'
import { AskWords } from './askWords'

afterEach(() => {
  localStorage.clear()
})

const hello = () => screen.queryByRole('button', { name: AskWords.HELLO })
const moto = () => screen.getByRole('button', { name: AskWords.BUTTON })

describe('announcing Moto', () => {
  it('introduces Moto to a rider who has never opened it', () => {
    render(<AskMoto />)
    expect(hello()).toBeInTheDocument()
    expect(moto()).toHaveClass('moto--new')
  })

  it('opens the pane from the announcement, and never announces again', async () => {
    const { unmount } = render(<AskMoto />)
    await userEvent.click(hello()!)
    expect(
      screen.getByRole('dialog', { name: AskWords.HEADING }),
    ).toBeInTheDocument()
    expect(hello()).toBeNull()
    expect(moto()).not.toHaveClass('moto--new')
    unmount()
    render(<AskMoto />)
    expect(hello()).toBeNull()
  })

  it('stops announcing once Moto is opened from its own button', async () => {
    const { unmount } = render(<AskMoto />)
    await userEvent.click(moto())
    unmount()
    render(<AskMoto />)
    expect(hello()).toBeNull()
  })

  it('can be hidden without opening Moto', async () => {
    const { unmount } = render(<AskMoto />)
    await userEvent.click(
      screen.getByRole('button', { name: AskWords.HELLO_HIDE }),
    )
    expect(hello()).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
    unmount()
    render(<AskMoto />)
    expect(hello()).toBeNull()
  })

  it('says nothing to a rider who has already met Moto', () => {
    localStorage.setItem(MOTO_MET_KEY, '1')
    render(<AskMoto />)
    expect(hello()).toBeNull()
    expect(moto()).not.toHaveClass('moto--new')
  })
})

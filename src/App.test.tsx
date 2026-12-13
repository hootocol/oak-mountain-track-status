// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { Path } from './navigation'
import { AskWords } from './components/askWords'
import { fakeSite } from './test/fakeApi'
import { fakePush } from './test/fakePush'

afterEach(() => {
  vi.unstubAllGlobals()
  history.pushState({}, '', Path.HOME)
})

describe('the site header', () => {
  it('has the alerts bell, and the page no longer has its own section', async () => {
    fakeSite()
    fakePush()
    render(<App />)
    // The front page is there: its own alerts section would have been too.
    expect(
      await screen.findByRole('region', { name: /track status/i }),
    ).toBeInTheDocument()
    const header = screen.getByRole('banner')
    expect(
      await within(header).findByRole('button', { name: 'Alerts' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Get alerts' })).toBeNull()
  })
})

describe('asking Moto', () => {
  it('opens a question pane from the header, on any page', async () => {
    fakeSite()
    fakePush()
    history.pushState({}, '', Path.SCHEDULE)
    render(<App />)
    const header = screen.getByRole('banner')
    const moto = within(header).getByRole('button', { name: AskWords.BUTTON })
    expect(moto).toHaveAttribute('aria-expanded', 'false')
    await userEvent.click(moto)
    const pane = screen.getByRole('dialog', { name: AskWords.HEADING })
    expect(
      within(pane).getByRole('textbox', { name: AskWords.LABEL }),
    ).toBeInTheDocument()
    await userEvent.click(within(pane).getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(
      within(header).getByRole('button', { name: AskWords.BUTTON }),
    ).toHaveFocus()
  })

  it('is the only place to ask: the front page has no box of its own', async () => {
    fakeSite()
    fakePush()
    render(<App />)
    await screen.findByRole('region', { name: /track status/i })
    expect(screen.queryByRole('textbox', { name: AskWords.LABEL })).toBeNull()
  })
})

// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import { fakeSite } from './test/fakeApi'
import { fakePush } from './test/fakePush'

afterEach(() => {
  vi.unstubAllGlobals()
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

// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { AboutThis, AdminSection } from './AdminSection'
import { AdminSectionId } from './sectionKey'

describe('An admin section (user, 2026-12-20)', () => {
  const section = (defaultOpen = false) => (
    <AdminSection
      id={AdminSectionId.FENCE_ALERTS}
      title="Fence alerts"
      summary="Off: the track is open."
      defaultOpen={defaultOpen}
    >
      <button type="button">Pause 1 h</button>
    </AdminSection>
  )

  it('shows its heading and one-line summary, closed, until tapped open', async () => {
    const user = userEvent.setup()
    render(section())
    const head = screen.getByRole('heading', { name: 'Fence alerts' })
    expect(head).toBeVisible()
    expect(screen.getByText('Off: the track is open.')).toBeVisible()
    expect(screen.getByRole('group')).not.toHaveAttribute('open')
    expect(
      screen.queryByRole('button', { name: 'Pause 1 h' }),
    ).not.toBeVisible()
    await user.click(head)
    expect(screen.getByRole('button', { name: 'Pause 1 h' })).toBeVisible()
  })

  it('can start open', () => {
    render(section(true))
    expect(screen.getByRole('button', { name: 'Pause 1 h' })).toBeVisible()
  })

  it('stays as it was left on this phone, opened or closed', async () => {
    const user = userEvent.setup()
    const { unmount } = render(section())
    await user.click(screen.getByRole('heading', { name: 'Fence alerts' }))
    unmount()
    const again = render(section())
    expect(screen.getByRole('button', { name: 'Pause 1 h' })).toBeVisible()
    await user.click(screen.getByRole('heading', { name: 'Fence alerts' }))
    again.unmount()
    render(section(true))
    expect(
      screen.queryByRole('button', { name: 'Pause 1 h' }),
    ).not.toBeVisible()
  })
})

describe('About this (user, 2026-12-20)', () => {
  it('keeps a long explanation one tap away', async () => {
    const user = userEvent.setup()
    render(<AboutThis>Riders who ticked fence alerts get one.</AboutThis>)
    expect(
      screen.queryByText('Riders who ticked fence alerts get one.'),
    ).not.toBeVisible()
    await user.click(screen.getByText('About this'))
    expect(
      screen.getByText('Riders who ticked fence alerts get one.'),
    ).toBeVisible()
  })
})

// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { api } from '../../api'
import { NewVolunteers } from './NewVolunteers'

afterEach(() => {
  vi.restoreAllMocks()
})

it('shows nothing while it loads (user, 2026-12-31: "Hide it")', () => {
  const asked = vi
    .spyOn(api, 'newVolunteers')
    .mockReturnValue(new Promise(() => {}))
  const { container } = render(<NewVolunteers />)
  expect(asked).toHaveBeenCalledOnce()
  expect(container).toBeEmptyDOMElement()
})

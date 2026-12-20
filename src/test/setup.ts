import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { SECTION_KEY_PREFIX } from '../pages/admin/sectionKey'

// Vitest globals are off, so Testing Library can't register its own cleanup.
afterEach(() => {
  cleanup()
  // A conversation kept by one test isn't the next one's.
  globalThis.sessionStorage?.clear()
  // Nor is an admin section one test opened (user, 2026-12-20).
  if (typeof window !== 'undefined')
    for (const key of Object.keys(window.localStorage))
      if (key.startsWith(SECTION_KEY_PREFIX)) localStorage.removeItem(key)
})

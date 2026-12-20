import '@testing-library/jest-dom/vitest'
import { cleanup, configure } from '@testing-library/react'
import { afterEach } from 'vitest'
import { SECTION_KEY_PREFIX } from '../pages/admin/sectionKey'

// A findBy waits up to 5 s, not 1, for the same busy machine; one that
// never appears still fails (user, 2026-12-20).
configure({ asyncUtilTimeout: 5000 })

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

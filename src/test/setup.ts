import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Vitest globals are off, so Testing Library can't register its own cleanup.
afterEach(() => {
  cleanup()
  // A conversation kept by one test isn't the next one's.
  globalThis.sessionStorage?.clear()
})

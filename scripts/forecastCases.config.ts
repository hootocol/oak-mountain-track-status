import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * Runs only `forecastCases.snapshot.ts`, for the forecast-change workflow:
 * the forecast's answers on the fixed weather, kept, and compared with the
 * answers before the change when told where those are.
 */
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    environment: 'node',
    include: ['scripts/forecastCases.snapshot.ts'],
  },
})

import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

/**
 * The forecast-change tooling's own tests (`npm run test:scripts`), kept out
 * of the site's run in vitest.config.ts: some read the forecast rules' text,
 * which a forecast change made from the app may rewrite (PLAN D40).
 */
export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  test: {
    environment: 'node',
    include: ['scripts/**/*.test.ts'],
  },
})

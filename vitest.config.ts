import react from '@vitejs/plugin-react'
import { configDefaults, defineConfig } from 'vitest/config'

// Kept apart from vite.config.ts so tests don't start the Workers runtime.
export default defineConfig({
  plugins: [react()],
  test: {
    // Logic and Worker tests run in Node; component tests opt in per file
    // with a `// @vitest-environment jsdom` comment.
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
    // The forecast-change tooling's tests run on their own (`npm run
    // test:scripts`): this run is the one a change made from the app must
    // pass, and it may not change them (PLAN D40).
    exclude: [...configDefaults.exclude, 'scripts/**'],
  },
})

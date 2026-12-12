import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// Kept apart from vite.config.ts so tests don't start the Workers runtime.
export default defineConfig({
  plugins: [react()],
  test: {
    // Logic and Worker tests run in Node; component tests opt in per file
    // with a `// @vitest-environment jsdom` comment.
    environment: 'node',
    setupFiles: ['./src/test/setup.ts'],
  },
})

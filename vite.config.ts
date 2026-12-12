import { cloudflare } from '@cloudflare/vite-plugin'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The React site and the Worker API (worker/index.ts) build and run together;
// the Worker's settings live in wrangler.jsonc.
export default defineConfig({
  plugins: [react(), cloudflare()],
})

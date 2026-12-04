import { defineConfig } from 'vitest/config'

// Deliberately separate from vite.config.ts: Vitest uses this file when it
// exists, so the tanstackStart() plugin (route generation, SSR build setup)
// never runs during tests.
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    // Pure-logic tests run in plain Node. We'll switch to jsdom when we add
    // our first component test.
    environment: 'node',
    // Lets `npm test` succeed while the project has no tests yet.
    passWithNoTests: true,
  },
})

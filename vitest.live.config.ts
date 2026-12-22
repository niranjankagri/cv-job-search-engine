import { defineConfig } from 'vitest/config';

// Contract tests against the real job boards: run weekly in CI, not on every change (they need the internet and the
// boards' data changes every hour).
export default defineConfig({
  test: { include: ['tests/live/**/*.test.ts'], environment: 'node', testTimeout: 60_000, retry: 1 },
});

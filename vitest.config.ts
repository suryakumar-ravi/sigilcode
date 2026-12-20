import { defineConfig } from 'vitest/config';

// Scans and checks are heavy; with every file running at once on a busy
// machine a test can take well past the 5 s default without anything wrong.
export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});

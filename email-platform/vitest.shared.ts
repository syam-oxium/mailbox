import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { fileURLToPath } from 'node:url';

/**
 * Shared Vitest config (UNIT tests). Each workspace re-exports this; discovery is relative to
 * the package cwd, while `@email-platform/*` aliases resolve to source via the root tsconfig.
 */
export default defineConfig({
  plugins: [
    tsconfigPaths({
      projects: [fileURLToPath(new URL('./tsconfig.base.json', import.meta.url))],
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    passWithNoTests: true,
    // Crypto-heavy tests (e.g. 2048-bit RSA/DKIM keygen) can exceed the 5s default on shared CI
    // runners; give them headroom so they don't flake (and force-kill workers → native segfaults).
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});

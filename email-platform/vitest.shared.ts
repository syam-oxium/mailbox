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
  },
});

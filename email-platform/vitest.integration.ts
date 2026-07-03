import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';
import { fileURLToPath } from 'node:url';

/** Shared Vitest config (INTEGRATION tests: adapters against real-ish infra or fakes). */
export default defineConfig({
  plugins: [
    tsconfigPaths({
      projects: [fileURLToPath(new URL('./tsconfig.base.json', import.meta.url))],
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/integration/**/*.test.ts'],
    passWithNoTests: true,
    testTimeout: 20000,
  },
});

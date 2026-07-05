import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

/** Component/accessibility test config (jsdom + React Testing Library + axe-core). */
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@app': fileURLToPath(new URL('.', import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.test.tsx', 'test/**/*.test.ts'],
    css: false,
    // Heavy jsdom interaction tests can exceed the 5s default under parallel CPU load (each passes
    // in <0.5s in isolation); give headroom so they don't flake. Matches vitest.shared.ts.
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});

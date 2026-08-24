import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Bundle the preload scripts into single self-contained files.
 *
 * This exists so both windows can run with `sandbox: true`. A sandboxed preload may only `require`
 * Electron itself — a relative import of a shared module throws, and the bridge silently never
 * appears on `window`. Bundling removes every relative import, which lets the renderer keep the
 * Chromium sandbox even though it loads remote content and, in the picker's case, renders window
 * titles set by other applications on the machine.
 *
 * Emitted after `tsc`, deliberately overwriting its per-file output for `preload/`.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

await build({
  entryPoints: [
    path.join(root, 'src/preload/preload.ts'),
    path.join(root, 'src/preload/screen-picker-preload.ts'),
  ],
  outdir: path.join(root, 'dist/preload'),
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: true,
  // Provided by the sandboxed preload runtime, never bundled.
  external: ['electron'],
  logLevel: 'warning',
});

console.log('bundled preload scripts into dist/preload/');

import { cp, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Copy the non-TypeScript parts of the app into `dist/`.
 *
 * `tsc` only emits the files it compiles, so the local HTML pages the shell loads from disk (the
 * offline screen, the screen-share picker) would otherwise be missing from a packaged build — and
 * they are exactly the surfaces that appear when something has already gone wrong, so the failure
 * would only be discovered in the field.
 */

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');

const ASSETS = [{ from: 'src/renderer', to: 'dist/renderer' }];

await Promise.all(
  ASSETS.map(async ({ from, to }) => {
    const destination = path.join(root, to);
    await mkdir(destination, { recursive: true });
    await cp(path.join(root, from), destination, {
      recursive: true,
      // Only the page assets; the picker's preload is TypeScript and is emitted by tsc.
      filter: (source) => !source.endsWith('.ts'),
    });
  }),
);

console.log('copied renderer assets into dist/');

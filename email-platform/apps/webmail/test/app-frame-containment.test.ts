import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The app shell is exactly one viewport tall and every module scrolls inside it, so the DOCUMENT
 * must never become scrollable — scrolling it lifts the whole frame off the window and leaves the
 * page background below it (obvious in the desktop app, which has no browser chrome to explain it).
 *
 * It became scrollable because `sr-only` is `position: absolute`: with no positioned ancestor those
 * boxes resolve against the initial containing block, escape the shell's `overflow-hidden`, and
 * stretch the document to the full page height. `relative` on the clipping containers is what keeps
 * them contained. Asserted against the source text — JSDOM has no layout to measure.
 */

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf8');

/** The class list of the element whose class string contains `marker`. */
function classesContaining(source: string, marker: string): string {
  const match = source.match(new RegExp(`className="([^"]*${marker}[^"]*)"`));
  return match?.[1] ?? '';
}

describe('app frame containment', () => {
  it("contains the shell's main region, which clips every module", () => {
    const classes = classesContaining(
      read('../components/mail-shell.tsx'),
      'flex-1 overflow-hidden',
    );
    expect(classes).toContain('relative');
  });

  it('contains the scroll container the secondary modules render into', () => {
    const classes = classesContaining(read('../components/page-shell.tsx'), 'overflow-auto');
    expect(classes).toContain('relative');
  });
});

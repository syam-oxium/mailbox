import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The macOS desktop shell hides the title bar but the OS still draws the close/minimise/zoom
 * buttons over the top-left of the page. Without a reserved strip they land on the app rail's first
 * icon and the account switcher — the state this suite exists to prevent returning.
 *
 * Asserted against the source text because the mechanism is a pre-paint inline script plus CSS
 * scoped to an attribute; there is no component to render that would exercise either.
 */

const css = readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8');
const layout = readFileSync(resolve(__dirname, '../app/layout.tsx'), 'utf8');
const windowManager = readFileSync(
  resolve(__dirname, '../../desktop/src/main/windows/window-manager.ts'),
  'utf8',
);

/** The reserved strip, as declared in CSS. */
function titlebarHeight(): number {
  return Number(css.match(/--tbx-titlebar:\s*(\d+)px/)?.[1]);
}

/** Where the shell asks macOS to draw the traffic lights. */
function trafficLightY(): number {
  return Number(
    windowManager.match(/trafficLightPosition:\s*\{\s*x:\s*\d+,\s*y:\s*(\d+)\s*\}/)?.[1],
  );
}

describe('macOS desktop title bar inset', () => {
  it('flags the desktop shell before first paint, not after hydration', () => {
    // After hydration would paint the collision and then jump.
    expect(layout).toContain("r.dataset.desktop='mac'");
    expect(layout).toContain('Threadbox-Desktop');
    expect(layout).toContain('Macintosh');
  });

  it('reserves a strip and takes it back off the viewport-height utilities', () => {
    expect(titlebarHeight()).toBeGreaterThan(0);
    expect(css).toMatch(
      /\[data-desktop='mac'\]\s*body\s*\{[^}]*padding-top:\s*var\(--tbx-titlebar\)/,
    );
    // Without these the app renders taller than the window and the list is cut off at the bottom.
    expect(css).toMatch(
      /\[data-desktop='mac'\]\s*\.h-screen\s*\{[^}]*calc\(100vh - var\(--tbx-titlebar\)\)/,
    );
    expect(css).toMatch(
      /\[data-desktop='mac'\]\s*\.min-h-screen\s*\{[^}]*calc\(100vh - var\(--tbx-titlebar\)\)/,
    );
  });

  it('leaves the strip draggable, since hiddenInset removes the native grab area', () => {
    expect(css).toMatch(
      /\[data-desktop='mac'\]\s*body::before\s*\{[^}]*-webkit-app-region:\s*drag/,
    );
  });

  it('keeps the drag strip below dialogs, which a drag region would make unclickable', () => {
    const strip = css.match(/\[data-desktop='mac'\]\s*body::before\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(Number(strip.match(/z-index:\s*(\d+)/)?.[1])).toBeLessThan(50);
  });

  it('fits the traffic lights inside the reserved strip', () => {
    // 12px buttons drawn from `y`; if the bottom edge passes the strip they overlap app chrome again.
    const y = trafficLightY();
    expect(Number.isFinite(y)).toBe(true);
    expect(y + 12).toBeLessThanOrEqual(titlebarHeight());
  });

  it('scopes every rule to the desktop shell so a browser tab is untouched', () => {
    const block = css.slice(css.indexOf('--tbx-titlebar'));
    for (const selector of block.matchAll(/^\s{2}([^\s@/*][^{]*)\{/gm)) {
      expect(selector[1], `unscoped rule: ${selector[1].trim()}`).toContain("[data-desktop='mac']");
    }
  });
});

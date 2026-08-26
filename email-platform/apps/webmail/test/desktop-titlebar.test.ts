import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * The macOS desktop shell hides the title bar, so the OS draws the close/minimise/zoom buttons over
 * the top-left of the page and the app must keep that corner clear.
 *
 * It does so by hosting them INSIDE the icon rail, above the module icons — the WhatsApp/Slack
 * arrangement. The earlier attempt reserved a full-width strip, which worked but cost 36px across
 * the whole window and unbalanced a non-maximised window; these assertions pin the rail-only
 * arrangement so that regression cannot come back.
 *
 * Asserted against source text because the mechanism is a pre-paint inline script plus CSS scoped to
 * an attribute — there is no component to render that would exercise either.
 */

const css = readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8');
const layout = readFileSync(resolve(__dirname, '../app/layout.tsx'), 'utf8');
const rail = readFileSync(resolve(__dirname, '../components/app-rail.tsx'), 'utf8');
const windowManager = readFileSync(
  resolve(__dirname, '../../desktop/src/main/windows/window-manager.ts'),
  'utf8',
);

const px = (name: string): number => Number(css.match(new RegExp(`${name}:\\s*(\\d+)px`))?.[1]);

/** Where the shell asks macOS to draw the buttons, and how much room they need. */
const TRAFFIC_LIGHT_SPAN = 52; // three 12px buttons, 20px apart.
const lightX = (): number =>
  Number(windowManager.match(/trafficLightPosition:\s*\{\s*x:\s*(\d+)/)?.[1]);
const lightY = (): number =>
  Number(windowManager.match(/trafficLightPosition:\s*\{\s*x:\s*\d+,\s*y:\s*(\d+)\s*\}/)?.[1]);

describe('macOS desktop title bar', () => {
  it('flags the desktop shell before first paint, not after hydration', () => {
    // After hydration would paint the collision and then jump.
    expect(layout).toContain("r.dataset.desktop='mac'");
    expect(layout).toContain('Threadbox-Desktop');
    expect(layout).toContain('Macintosh');
  });

  it('gives the rail a stable hook to attach the arrangement to', () => {
    expect(rail).toContain('data-app-rail');
  });

  it('hosts the buttons in the rail rather than a strip across the window', () => {
    expect(css).toMatch(
      /\[data-desktop='mac'\]\s*\[data-app-rail\]\s*\{[^}]*padding-top:\s*var\(--tbx-titlebar\)/,
    );
    expect(css).toMatch(
      /\[data-desktop='mac'\]\s*\[data-app-rail\]\s*\{[^}]*width:\s*var\(--tbx-rail-width\)/,
    );
  });

  it('leaves every other column at full window height', () => {
    // The whole point of the rail arrangement: no body padding, no viewport-height rewrites.
    expect(css).not.toMatch(/\[data-desktop='mac'\]\s*body\s*\{/);
    expect(css).not.toMatch(/\[data-desktop='mac'\]\s*\.h-screen/);
    expect(css).not.toMatch(/\[data-desktop='mac'\]\s*\.min-h-screen/);
  });

  it('keeps the buttons inside the rail horizontally', () => {
    // Spilling past the rail is what put them on top of the account switcher.
    expect(lightX() + TRAFFIC_LIGHT_SPAN).toBeLessThanOrEqual(px('--tbx-rail-width'));
  });

  it('keeps the buttons above the rail icons vertically', () => {
    expect(lightY() + 12).toBeLessThanOrEqual(px('--tbx-titlebar'));
  });

  it('keeps the drag region no wider than the rail', () => {
    // A drag region is not clickable; full width would swallow clicks along the message list, which
    // now reaches the top of the window.
    const strip = css.match(/\[data-desktop='mac'\]\s*body::before\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(strip).toMatch(/-webkit-app-region:\s*drag/);
    expect(strip).toMatch(/width:\s*var\(--tbx-rail-width\)/);
    expect(Number(strip.match(/z-index:\s*(\d+)/)?.[1])).toBeLessThan(50);
  });

  it('scopes every rule to the desktop shell so a browser tab is untouched', () => {
    const block = css.slice(css.indexOf('--tbx-titlebar'));
    for (const selector of block.matchAll(/^\s{2}([^\s@/*][^{]*)\{/gm)) {
      expect(selector[1], `unscoped rule: ${selector[1].trim()}`).toContain("[data-desktop='mac']");
    }
  });
});

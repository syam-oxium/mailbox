import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { contrastRatioHsl } from '@email-platform/ui';

/**
 * Machine-verified colour contrast (Doc-2 UI-A11Y-015 1.4.3, UI-A11Y-016 1.4.11, UI-A11Y-004 1.4.6).
 * Parses the real design tokens from globals.css and asserts WCAG ratios — no eyeballing.
 */
const css = readFileSync(resolve(__dirname, '../app/globals.css'), 'utf8');

function tokensFor(selector: string): Record<string, string> {
  // Grab the first block for the selector (`:root`, `.dark`, `.hc`).
  const re = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`, 'm');
  const block = css.match(re);
  if (!block) throw new Error(`No token block for ${selector}`);
  const out: Record<string, string> = {};
  for (const line of block[1].split('\n')) {
    const m = line.match(/--([\w-]+):\s*([^;]+);/);
    if (m) out[m[1]] = m[2].trim();
  }
  return out;
}

const TEXT_PAIRS: [string, string][] = [
  ['foreground', 'background'],
  ['card-foreground', 'card'],
  ['primary-foreground', 'primary'],
  ['secondary-foreground', 'secondary'],
  ['muted-foreground', 'muted'],
  ['destructive-foreground', 'destructive'],
  ['success-foreground', 'success'],
  ['accent-foreground', 'accent'],
];

describe('Design-token contrast (UI-A11Y-015/016/004)', () => {
  for (const theme of [':root', '.dark', '.hc']) {
    const t = tokensFor(theme);
    describe(theme, () => {
      for (const [fg, bg] of TEXT_PAIRS) {
        it(`${fg} on ${bg} meets AA text contrast (≥ 4.5:1)`, () => {
          expect(contrastRatioHsl(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
        });
      }
      it('focus ring meets non-text contrast vs background (≥ 3:1)', () => {
        expect(contrastRatioHsl(t.ring, t.background)).toBeGreaterThanOrEqual(3);
      });
    });
  }

  it('high-contrast body text reaches AAA (≥ 7:1)', () => {
    const hc = tokensFor('.hc');
    expect(contrastRatioHsl(hc.foreground, hc.background)).toBeGreaterThanOrEqual(7);
  });
});

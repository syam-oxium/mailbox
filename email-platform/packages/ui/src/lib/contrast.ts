/**
 * WCAG 2.x contrast utilities (Doc-2 UI-A11Y-015 1.4.3, UI-A11Y-016 1.4.11, UI-A11Y-004 1.4.6).
 *
 * Pure functions so design-token contrast can be machine-verified in CI rather than asserted by eye.
 */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

/** Parse a CSS HSL triple in the shape used by our tokens: "H S% L%" (e.g. "30 8% 11%"). */
export function parseHslTriple(value: string): { h: number; s: number; l: number } {
  const parts = value.trim().replace(/%/g, '').split(/\s+/).map(Number);
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) {
    throw new Error(`Invalid HSL triple: "${value}"`);
  }
  return { h: parts[0], s: parts[1], l: parts[2] };
}

export function hslToRgb(h: number, s: number, l: number): Rgb {
  const sN = s / 100;
  const lN = l / 100;
  const c = (1 - Math.abs(2 * lN - 1)) * sN;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp >= 0 && hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = lN - c / 2;
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function channelLuminance(value: number): number {
  const v = value / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance({ r, g, b }: Rgb): number {
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

/** Contrast ratio (1–21) between two colours, each given as a token HSL triple string. */
export function contrastRatioHsl(a: string, b: string): number {
  const ca = parseHslTriple(a);
  const cb = parseHslTriple(b);
  const la = relativeLuminance(hslToRgb(ca.h, ca.s, ca.l));
  const lb = relativeLuminance(hslToRgb(cb.h, cb.s, cb.l));
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

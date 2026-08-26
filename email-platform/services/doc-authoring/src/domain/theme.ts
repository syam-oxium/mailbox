/**
 * SYS-DAU-007 — Document theme. A small, render-safe style bundle a document (or template) may
 * carry: base font family, accent colour for headings and field captions, a heading size
 * multiplier and the body size. Documents embed the resolved theme — rendering never depends on
 * an external theme record existing. Pure and client-importable.
 */

import { ValidationError } from '@email-platform/domain-core/errors';

export type ThemeFontFamily = 'helvetica' | 'times' | 'courier';

export interface DocumentTheme {
  fontFamily: ThemeFontFamily;
  /** #rrggbb — headings and structural accents. */
  accentColor: string;
  /** Multiplier over the base heading sizes (clamped 0.8..1.6). */
  headingScale: number;
  /** Body text size in PDF points (clamped 9..14). */
  bodySize: number;
}

export const THEME_FONT_FAMILIES: readonly ThemeFontFamily[] = ['helvetica', 'times', 'courier'];

export const DEFAULT_THEME: DocumentTheme = {
  fontFamily: 'helvetica',
  accentColor: '#1f242e',
  headingScale: 1,
  bodySize: 11,
};

/** Named starting points surfaced by the editor's design panel. */
export const THEME_PRESETS: readonly { name: string; theme: DocumentTheme }[] = [
  { name: 'Basic', theme: DEFAULT_THEME },
  {
    name: 'Classic',
    theme: { fontFamily: 'times', accentColor: '#7a2e22', headingScale: 1.05, bodySize: 11 },
  },
  {
    name: 'Modern',
    theme: { fontFamily: 'helvetica', accentColor: '#1f6f4f', headingScale: 1.15, bodySize: 11 },
  },
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function fail(reason: string): never {
  throw new ValidationError(`invalid document theme: ${reason}`);
}

/** Runtime shape check for a client-supplied theme (mirrors assertBlockDocument's role). */
export function assertTheme(value: unknown): DocumentTheme {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    fail('theme must be an object');
  const t = value as Record<string, unknown>;
  if (!THEME_FONT_FAMILIES.includes(t.fontFamily as ThemeFontFamily)) fail('unknown font family');
  if (typeof t.accentColor !== 'string' || !HEX_COLOR.test(t.accentColor))
    fail('accent colour must be a #rrggbb hex string');
  if (
    typeof t.headingScale !== 'number' ||
    !Number.isFinite(t.headingScale) ||
    t.headingScale < 0.8 ||
    t.headingScale > 1.6
  )
    fail('heading scale must be a number in 0.8..1.6');
  if (
    typeof t.bodySize !== 'number' ||
    !Number.isFinite(t.bodySize) ||
    t.bodySize < 9 ||
    t.bodySize > 14
  )
    fail('body size must be a number in 9..14');
  return {
    fontFamily: t.fontFamily as ThemeFontFamily,
    accentColor: t.accentColor,
    headingScale: t.headingScale,
    bodySize: t.bodySize,
  };
}

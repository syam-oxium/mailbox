import { describe, expect, it } from 'vitest';
import { badgeDescription, badgeLabel, sanitizeCount } from '../../src/shared/badge';

describe('badgeLabel', () => {
  it('shows the count', () => {
    expect(badgeLabel(1)).toBe('1');
    expect(badgeLabel(99)).toBe('99');
  });

  it('caps at 99+ so the overlay stays legible', () => {
    expect(badgeLabel(100)).toBe('99+');
    expect(badgeLabel(4321)).toBe('99+');
  });

  it('clears the badge for nothing unread', () => {
    expect(badgeLabel(0)).toBe('');
    expect(badgeLabel(-3)).toBe('');
    expect(badgeLabel(Number.NaN)).toBe('');
    expect(badgeLabel(Number.POSITIVE_INFINITY)).toBe('');
  });

  it('floors a fractional count instead of rendering a decimal', () => {
    expect(badgeLabel(3.7)).toBe('3');
  });
});

describe('badgeDescription', () => {
  it('reads naturally for a screen reader on the taskbar', () => {
    expect(badgeDescription(0)).toBe('No unread messages');
    expect(badgeDescription(1)).toBe('1 unread message');
    expect(badgeDescription(5)).toBe('5 unread messages');
    expect(badgeDescription(150)).toBe('99+ unread messages');
  });
});

describe('sanitizeCount', () => {
  it('clamps whatever the renderer sends', () => {
    expect(sanitizeCount(7)).toBe(7);
    expect(sanitizeCount(-1)).toBe(0);
    expect(sanitizeCount('12')).toBe(0);
    expect(sanitizeCount(null)).toBe(0);
    expect(sanitizeCount(1e9)).toBe(9999);
  });
});

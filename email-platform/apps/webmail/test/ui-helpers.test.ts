import { describe, it, expect } from 'vitest';
import { formatListTime, formatFullTime, TIME_LOCALE } from '@app/lib/ui-helpers';

/**
 * Regression guard for the chats/mail-list hydration mismatch: time labels must format identically
 * regardless of the runtime's default locale/hour cycle (Node server vs. browser). We assert the
 * pinned 12-hour output so a stray `undefined` locale (which the server and browser resolve
 * differently) can never sneak back in and flip "1:57 PM" ↔ "13:57" after hydration.
 */
describe('ui-helpers time formatting (deterministic, no hydration mismatch)', () => {
  it('pins an explicit locale so output does not depend on the runtime default', () => {
    expect(TIME_LOCALE).toBe('en-US');
  });

  it('formats same-day times as 12-hour with AM/PM, never 24-hour', () => {
    const now = new Date('2026-07-04T09:00:00');
    const label = formatListTime('2026-07-04T13:57:00', now);
    expect(label).toBe('1:57 PM');
    expect(label).not.toBe('13:57');
    expect(label).toMatch(/\b(AM|PM)\b/);
  });

  it('formats morning same-day times with AM', () => {
    const now = new Date('2026-07-04T15:00:00');
    expect(formatListTime('2026-07-04T09:05:00', now)).toBe('9:05 AM');
  });

  it('formats an earlier day this year as day + short month', () => {
    const now = new Date('2026-07-04T09:00:00');
    expect(formatListTime('2026-01-05T13:57:00', now)).toBe('Jan 5');
  });

  it('formats a prior-year date with the year included', () => {
    const now = new Date('2026-07-04T09:00:00');
    expect(formatListTime('2024-03-02T13:57:00', now)).toBe('Mar 2, 2024');
  });

  it('formats the full reading-pane timestamp with a 12-hour clock', () => {
    const full = formatFullTime('2026-07-04T13:57:00');
    expect(full).toContain('1:57');
    expect(full).toMatch(/\b(AM|PM)\b/);
    expect(full).not.toContain('13:57');
  });

  it('returns an empty string for invalid input', () => {
    expect(formatListTime('not-a-date')).toBe('');
    expect(formatFullTime('not-a-date')).toBe('');
  });
});

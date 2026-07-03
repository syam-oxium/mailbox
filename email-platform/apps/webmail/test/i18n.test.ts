import { describe, it, expect } from 'vitest';
import {
  en,
  translate,
  localeDirection,
  pseudoLocalize,
  formatDateTime,
  formatNumber,
} from '@app/lib/i18n';

describe('i18n (UI-I18N-001/002/004)', () => {
  it('interpolates named placeholders without sentence concatenation', () => {
    expect(translate(en, 'queue.count', { count: 12 })).toBe('12 conversations');
    expect(translate(en, 'send.confirm', { recipient: 'ada@x.com' })).toBe(
      'Send message to ada@x.com?',
    );
  });

  it('derives RTL direction for RTL locales', () => {
    expect(localeDirection('ar-EG')).toBe('rtl');
    expect(localeDirection('he')).toBe('rtl');
    expect(localeDirection('en-US')).toBe('ltr');
  });

  it('pseudo-localisation expands text while preserving placeholders (UI-I18N-004)', () => {
    const pseudo = pseudoLocalize(en);
    expect(pseudo['queue.count']).toContain('{count}');
    expect(pseudo['compose'].length).toBeGreaterThan(en['compose'].length);
  });

  it('localises dates and numbers via Intl', () => {
    expect(formatNumber(12345, 'en')).toBe('12,345');
    expect(typeof formatDateTime(new Date('2026-06-29T10:00:00Z'), 'en')).toBe('string');
  });
});

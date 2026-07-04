import { describe, it, expect } from 'vitest';
import {
  formatTime12h,
  parseTimeInput,
  quarterHourOptions,
  parseDateInput,
  toDateInputParts,
  formatDateLabel,
} from '@app/app/mail/calendar/time-format';

describe('formatTime12h', () => {
  it('formats 24-hour times as 12-hour labels', () => {
    expect(formatTime12h('00:00')).toBe('12:00 AM');
    expect(formatTime12h('07:30')).toBe('7:30 AM');
    expect(formatTime12h('12:00')).toBe('12:00 PM');
    expect(formatTime12h('19:30')).toBe('7:30 PM');
    expect(formatTime12h('23:45')).toBe('11:45 PM');
  });
});

describe('parseTimeInput', () => {
  it('parses 12-hour text with a meridiem', () => {
    expect(parseTimeInput('7:30 pm')).toBe('19:30');
    expect(parseTimeInput('7:30 PM')).toBe('19:30');
    expect(parseTimeInput('12 am')).toBe('00:00');
    expect(parseTimeInput('12 pm')).toBe('12:00');
    expect(parseTimeInput('7pm')).toBe('19:00');
  });

  it('parses 24-hour text', () => {
    expect(parseTimeInput('19:30')).toBe('19:30');
    expect(parseTimeInput('0730')).toBe('07:30');
    expect(parseTimeInput('9')).toBe('09:00');
  });

  it('returns null for empty or unparseable input', () => {
    expect(parseTimeInput('')).toBeNull();
    expect(parseTimeInput('   ')).toBeNull();
    expect(parseTimeInput('noon')).toBeNull();
    expect(parseTimeInput('25:00')).toBeNull();
    expect(parseTimeInput('7:99')).toBeNull();
  });
});

describe('quarterHourOptions', () => {
  it('yields 96 times at 15-minute increments from 00:00 to 23:45', () => {
    const options = quarterHourOptions();
    expect(options).toHaveLength(96);
    expect(options[0]).toBe('00:00');
    expect(options[1]).toBe('00:15');
    expect(options[options.length - 1]).toBe('23:45');
  });
});

describe('parseDateInput / toDateInputParts', () => {
  it('round-trips YYYY-MM-DD parts', () => {
    expect(parseDateInput('2026-06-29')).toEqual({ year: 2026, month: 6, day: 29 });
    expect(toDateInputParts(2026, 6, 29)).toBe('2026-06-29');
    expect(toDateInputParts(2026, 1, 5)).toBe('2026-01-05');
  });

  it('returns null for malformed dates', () => {
    expect(parseDateInput('2026/06/29')).toBeNull();
    expect(parseDateInput('nope')).toBeNull();
  });
});

describe('formatDateLabel', () => {
  it('formats a calendar date as a weekday label', () => {
    expect(formatDateLabel('2026-06-29')).toBe('Mon, 29 Jun 2026');
  });

  it('falls back to the raw string when unparseable', () => {
    expect(formatDateLabel('garbage')).toBe('garbage');
  });
});

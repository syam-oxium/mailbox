import { describe, it, expect } from 'vitest';
import {
  buildRRule,
  describeRRule,
  parseRepeatParts,
  type RepeatParts,
} from '@app/app/mail/calendar/repeat-editor';

const base: RepeatParts = { freq: 'WEEKLY', interval: 1, byDay: [], ends: { kind: 'never' } };

describe('buildRRule', () => {
  it('builds a weekly rule on Mon/Wed', () => {
    expect(buildRRule({ ...base, byDay: ['MO', 'WE'] })).toBe('FREQ=WEEKLY;BYDAY=MO,WE');
  });

  it('orders BYDAY Sunday-first regardless of selection order', () => {
    expect(buildRRule({ ...base, byDay: ['WE', 'MO'] })).toBe('FREQ=WEEKLY;BYDAY=MO,WE');
  });

  it('omits INTERVAL when it is 1 and emits it otherwise', () => {
    expect(buildRRule({ ...base, freq: 'WEEKLY', byDay: [], interval: 1 })).toBe('FREQ=WEEKLY');
    expect(buildRRule({ ...base, freq: 'WEEKLY', interval: 2 })).toBe('FREQ=WEEKLY;INTERVAL=2');
  });

  it('emits COUNT for an "after N times" end', () => {
    expect(buildRRule({ ...base, ends: { kind: 'after', count: 5 } })).toBe('FREQ=WEEKLY;COUNT=5');
  });

  it('emits UNTIL (YYYYMMDD) for an "on date" end', () => {
    expect(buildRRule({ ...base, ends: { kind: 'on', date: '2026-08-01' } })).toBe(
      'FREQ=WEEKLY;UNTIL=20260801',
    );
  });

  it('only emits BYDAY for weekly rules', () => {
    expect(buildRRule({ ...base, freq: 'DAILY', interval: 3 })).toBe('FREQ=DAILY;INTERVAL=3');
  });
});

describe('describeRRule', () => {
  it('returns empty for a null/blank rule', () => {
    expect(describeRRule(null)).toBe('');
    expect(describeRRule('')).toBe('');
  });

  it('summarises weekly on Mon, Wed', () => {
    expect(describeRRule('FREQ=WEEKLY;BYDAY=MO,WE')).toBe('Weekly on Mon, Wed');
  });

  it('summarises every 2 weeks', () => {
    expect(describeRRule('FREQ=WEEKLY;INTERVAL=2')).toBe('Every 2 weeks');
  });

  it('summarises a count-limited series', () => {
    expect(describeRRule('FREQ=WEEKLY;COUNT=10')).toBe('Weekly, 10 times');
  });

  it('summarises an until-limited series', () => {
    expect(describeRRule('FREQ=WEEKLY;UNTIL=20260801')).toBe('Weekly, until 2026-08-01');
  });
});

describe('parseRepeatParts (round-trips build)', () => {
  it('parses back a weekly Mon/Wed rule', () => {
    const parts = parseRepeatParts('FREQ=WEEKLY;BYDAY=MO,WE');
    expect(parts.freq).toBe('WEEKLY');
    expect(parts.byDay).toEqual(['MO', 'WE']);
    expect(parts.ends).toEqual({ kind: 'never' });
  });

  it('parses an after-count rule', () => {
    expect(parseRepeatParts('FREQ=WEEKLY;COUNT=5').ends).toEqual({ kind: 'after', count: 5 });
  });

  it('parses an until rule to an ISO calendar date', () => {
    expect(parseRepeatParts('FREQ=WEEKLY;UNTIL=20260801').ends).toEqual({
      kind: 'on',
      date: '2026-08-01',
    });
  });
});

import { describe, it, expect } from 'vitest';
import { evaluatePool, poolCapacityBytes, canStore, POOLED_GB_PER_SEAT } from '../../src/index';

const GB = 1024 * 1024 * 1024;

describe('pooled storage quota (SYS-NFR-004)', () => {
  it('sizes the pool per tier and seat count', () => {
    expect(poolCapacityBytes('business', 10)).toBe(POOLED_GB_PER_SEAT.business * 10 * GB);
  });

  it('classifies consumption into ok/warning/critical/over', () => {
    const cap = poolCapacityBytes('starter', 10);
    expect(evaluatePool({ tier: 'starter', seats: 10, usedBytes: cap * 0.5 }).level).toBe('ok');
    expect(evaluatePool({ tier: 'starter', seats: 10, usedBytes: cap * 0.85 }).level).toBe(
      'warning',
    );
    expect(evaluatePool({ tier: 'starter', seats: 10, usedBytes: cap * 0.97 }).level).toBe(
      'critical',
    );
    expect(evaluatePool({ tier: 'starter', seats: 10, usedBytes: cap * 1.1 }).level).toBe('over');
  });

  it('projects days-to-full from observed daily growth', () => {
    const cap = poolCapacityBytes('business', 1);
    const status = evaluatePool({ tier: 'business', seats: 1, usedBytes: cap - 10 * GB }, 2 * GB);
    expect(status.daysToFull).toBe(5);
  });

  it('blocks storing a message that would exceed capacity', () => {
    const cap = poolCapacityBytes('starter', 1);
    expect(canStore({ tier: 'starter', seats: 1, usedBytes: cap - 1 }, 1)).toBe(true);
    expect(canStore({ tier: 'starter', seats: 1, usedBytes: cap - 1 }, 2)).toBe(false);
  });
});

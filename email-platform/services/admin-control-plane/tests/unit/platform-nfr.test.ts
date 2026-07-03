import { describe, it, expect } from 'vitest';
import {
  computeErrorBudget,
  isHighlyAvailable,
  delegateLimitDecision,
  propagationWindow,
  assertRegionAllowed,
  recommendedPollIntervalHours,
  RECOMMENDED_DELEGATE_LIMIT,
  MAX_DELEGATE_LIMIT,
} from '../../src/index';

describe('availability SLO + HA (SYS-NFR-006)', () => {
  it('computes the error budget and flags breaches', () => {
    const window = 30 * 24 * 60; // 30 days in minutes
    const ok = computeErrorBudget(30, window); // 99.9% allows ~43.2 min
    expect(ok.breached).toBe(false);
    expect(ok.budgetRemainingMinutes).toBeGreaterThan(0);
    const bad = computeErrorBudget(60, window);
    expect(bad.breached).toBe(true);
  });

  it('requires ≥2 replicas across ≥2 zones for HA', () => {
    expect(isHighlyAvailable(2, 2)).toBe(true);
    expect(isHighlyAvailable(3, 1)).toBe(false);
    expect(isHighlyAvailable(1, 3)).toBe(false);
  });
});

describe('concurrency limit (SYS-NFR-007)', () => {
  it('allows up to the configured delegate limit', () => {
    expect(delegateLimitDecision(RECOMMENDED_DELEGATE_LIMIT).allowed).toBe(true);
    expect(delegateLimitDecision(RECOMMENDED_DELEGATE_LIMIT + 1).allowed).toBe(false);
  });

  it('flags need for a third-party layer beyond the hard max', () => {
    const d = delegateLimitDecision(MAX_DELEGATE_LIMIT + 1, MAX_DELEGATE_LIMIT);
    expect(d.allowed).toBe(false);
    expect(d.requiresThirdPartyLayer).toBe(true);
  });
});

describe('propagation windows (SYS-NFR-010)', () => {
  it('returns DNS and routing windows', () => {
    expect(propagationWindow('dns').worstCaseMinutes).toBe(72 * 60);
    expect(propagationWindow('routing').typicalMinutes).toBe(24 * 60);
  });
});

describe('data residency (SYS-NFR-012)', () => {
  it('throws for a disallowed region', () => {
    expect(() => assertRegionAllowed('us', ['eu'])).toThrow(/not in the allowed/i);
    expect(() => assertRegionAllowed('eu', ['eu', 'us'])).not.toThrow();
  });
});

describe('feedback cadence (SYS-NFR-014)', () => {
  it('never polls faster than half the provider lag, min 24h', () => {
    expect(recommendedPollIntervalHours(48)).toBe(24);
    expect(recommendedPollIntervalHours(96)).toBe(48);
  });
});

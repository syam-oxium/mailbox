import { describe, it, expect } from 'vitest';
import {
  withinLatencyBudget,
  sandboxEnabledForOu,
  evaluateEfficacy,
  DEFAULT_SANDBOX_BUDGET,
} from '../../src/index';

describe('sandbox latency budget + OU rollout (SYS-NFR-015)', () => {
  it('passes within the budget and fails beyond it', () => {
    expect(withinLatencyBudget(DEFAULT_SANDBOX_BUDGET.maxAddedLatencyMs)).toBe(true);
    expect(withinLatencyBudget(DEFAULT_SANDBOX_BUDGET.maxAddedLatencyMs + 1)).toBe(false);
  });

  it('honours staged per-OU enablement', () => {
    const stages = [
      { ou: 'pilot', enabled: true },
      { ou: 'rest', enabled: false },
    ];
    expect(sandboxEnabledForOu(stages, 'pilot')).toBe(true);
    expect(sandboxEnabledForOu(stages, 'rest')).toBe(false);
    expect(sandboxEnabledForOu(stages, 'unknown')).toBe(false);
  });
});

describe('threat-block efficacy (SYS-NFR-017)', () => {
  it('passes only at ≥99.9% block AND ≤0.1% false positives', () => {
    const good = evaluateEfficacy({
      totalMalicious: 10000,
      blockedMalicious: 9995,
      totalLegitimate: 100000,
      blockedLegitimate: 50,
    });
    expect(good.meetsBar).toBe(true);
  });

  it('fails when block rate dips below the bar', () => {
    const r = evaluateEfficacy({
      totalMalicious: 1000,
      blockedMalicious: 980,
      totalLegitimate: 1000,
      blockedLegitimate: 0,
    });
    expect(r.meetsBar).toBe(false);
  });

  it('fails when augmentation raises false positives past the cap', () => {
    const r = evaluateEfficacy({
      totalMalicious: 100000,
      blockedMalicious: 100000,
      totalLegitimate: 1000,
      blockedLegitimate: 5,
    });
    expect(r.falsePositiveRate).toBeGreaterThan(0.001);
    expect(r.meetsBar).toBe(false);
  });
});

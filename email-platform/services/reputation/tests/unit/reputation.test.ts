import { describe, it, expect } from 'vitest';
import {
  createReputation,
  evaluatePosture,
  generateWarmingPlan,
  evaluateSendingStatus,
} from '../../src/index';

const fullStakes = {
  spf: true,
  dkim: true,
  dmarc: true,
  ptrFcrdns: true,
  tlsMtaSts: true,
  oneClickUnsubscribe: true,
};

describe('reputation / posture forks (SYS-REP-001/002/004/008)', () => {
  it('requires table-stakes for an open system', () => {
    const res = evaluatePosture(
      { openness: 'open', egress: 'own_ip' },
      { ...fullStakes, dkim: false },
    );
    expect(res.valid).toBe(false);
    expect(res.reasons).toContain('open-system-missing-table-stakes');
  });

  it('requires a documented migration path for relay egress', () => {
    expect(evaluatePosture({ openness: 'open', egress: 'relay' }, fullStakes).reasons).toContain(
      'relay-requires-documented-migration-path',
    );
    expect(
      evaluatePosture(
        { openness: 'open', egress: 'relay', migrationToOwnIpDocumented: true },
        fullStakes,
      ).valid,
    ).toBe(true);
  });

  it('requires closed systems to disable external sending', () => {
    expect(evaluatePosture({ openness: 'closed', egress: 'own_ip' }, fullStakes).valid).toBe(false);
    expect(
      evaluatePosture(
        { openness: 'closed', egress: 'own_ip', externalSendingDisabled: true },
        fullStakes,
      ).valid,
    ).toBe(true);
  });

  it('configurePosture throws on an invalid posture', () => {
    const svc = createReputation();
    expect(() => svc.configurePosture({ openness: 'open', egress: 'relay' }, fullStakes)).toThrow();
  });
});

describe('reputation / warming plan (SYS-REP-003)', () => {
  it('ramps volume and enforces daily caps, reaching target on the last day', () => {
    const svc = createReputation();
    const plan = svc.planWarming(50, 100000, 14);
    expect(plan).toHaveLength(14);
    expect(plan[0]?.maxVolume).toBe(50);
    expect(plan[13]?.maxVolume).toBe(100000);
    expect(svc.canSendVolume(1, 40)).toBe(true);
    expect(svc.canSendVolume(1, 5000)).toBe(false);
  });

  it('validates input volumes', () => {
    expect(() => generateWarmingPlan(0, 100, 5)).toThrow();
  });
});

describe('reputation / monitoring (SYS-REP-005/006)', () => {
  it('pauses sending when the complaint rate exceeds the hard limit', () => {
    const state = evaluateSendingStatus([{ at: new Date(), complaintRate: 0.004, score: 90 }]);
    expect(state.status).toBe('paused');
    expect(state.reason).toBe('complaint-rate-exceeded');
  });

  it('pauses on a sharp reputation-score drop', () => {
    const svc = createReputation();
    svc.recordSample({ at: new Date('2026-01-01'), complaintRate: 0.0005, score: 95 });
    const state = svc.recordSample({
      at: new Date('2026-01-02'),
      complaintRate: 0.0005,
      score: 70,
    });
    expect(state.status).toBe('paused');
    expect(state.reason).toBe('reputation-score-degraded');
  });
});

import { describe, it, expect } from 'vitest';
import { planPointInTimeRestore, backupFreshnessOk, type Snapshot } from '../../src/index';

const min = (m: number) => m * 60000;

const snapshots: Snapshot[] = [
  { id: 'f0', at: min(0), kind: 'full', sizeBytes: 1000 },
  { id: 'i1', at: min(10), kind: 'incremental', sizeBytes: 100 },
  { id: 'i2', at: min(20), kind: 'incremental', sizeBytes: 100 },
  { id: 'f1', at: min(60), kind: 'full', sizeBytes: 1000 },
  { id: 'i3', at: min(70), kind: 'incremental', sizeBytes: 100 },
];

describe('point-in-time restore (SYS-NFR-011)', () => {
  it('bases on the latest full before target and applies later increments', () => {
    const plan = planPointInTimeRestore(snapshots, min(72));
    expect(plan.base.id).toBe('f1');
    expect(plan.increments.map((s) => s.id)).toEqual(['i3']);
    expect(plan.achievedTime).toBe(min(70));
    expect(plan.meetsRpo).toBe(true); // 2 min ≤ 15 min RPO
  });

  it('never overshoots the target time', () => {
    const plan = planPointInTimeRestore(snapshots, min(25));
    expect(plan.base.id).toBe('f0');
    expect(plan.increments.map((s) => s.id)).toEqual(['i1', 'i2']);
    expect(plan.achievedTime).toBe(min(20));
  });

  it('reports RPO miss when the nearest point is too old', () => {
    const plan = planPointInTimeRestore(snapshots, min(200));
    expect(plan.rpoMetMinutes).toBeGreaterThan(15);
    expect(plan.meetsRpo).toBe(false);
  });

  it('throws when there is no full snapshot before the target', () => {
    expect(() => planPointInTimeRestore(snapshots, min(-5))).toThrow(/no full snapshot/i);
  });

  it('checks backup freshness for monitoring', () => {
    expect(backupFreshnessOk(min(100), min(110))).toBe(true); // 10 min ≤ 15
    expect(backupFreshnessOk(min(100), min(120))).toBe(false); // 20 min > 15
  });
});

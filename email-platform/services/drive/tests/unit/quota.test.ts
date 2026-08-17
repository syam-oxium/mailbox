import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POOL_BYTES,
  computeOrgQuotas,
  formatBytes,
} from '../../src/domain/quota';

const GB = 1024 ** 3;

describe('computeOrgQuotas', () => {
  it('dedicates the whole pool to a single organisation', () => {
    const quotas = computeOrgQuotas(50 * GB, ['org-default'], {});
    expect(quotas.get('org-default')).toBe(50 * GB);
  });

  it('splits the pool equally between organisations with no overrides', () => {
    const quotas = computeOrgQuotas(50 * GB, ['org-a', 'org-b'], {});
    expect(quotas.get('org-a')).toBe(25 * GB);
    expect(quotas.get('org-b')).toBe(25 * GB);
  });

  it('floors uneven splits so the sum never exceeds the pool', () => {
    const quotas = computeOrgQuotas(100, ['a', 'b', 'c'], {});
    const total = [...quotas.values()].reduce((s, v) => s + v, 0);
    expect(total).toBeLessThanOrEqual(100);
    expect(quotas.get('a')).toBe(33);
  });

  it('honours explicit overrides and splits the remainder equally', () => {
    const quotas = computeOrgQuotas(50 * GB, ['a', 'b', 'c'], { a: 30 * GB });
    expect(quotas.get('a')).toBe(30 * GB);
    expect(quotas.get('b')).toBe(10 * GB);
    expect(quotas.get('c')).toBe(10 * GB);
  });

  it('caps a single override at the pool size', () => {
    const quotas = computeOrgQuotas(50 * GB, ['a', 'b'], { a: 500 * GB });
    expect(quotas.get('a')).toBe(50 * GB);
    expect(quotas.get('b')).toBe(0);
  });

  it('never assigns a negative share when overrides exhaust the pool', () => {
    const quotas = computeOrgQuotas(50 * GB, ['a', 'b', 'c'], { a: 30 * GB, b: 25 * GB });
    expect(quotas.get('c')).toBe(0);
  });

  it('ignores overrides for organisations that no longer exist', () => {
    const quotas = computeOrgQuotas(50 * GB, ['a'], { ghost: 40 * GB });
    expect(quotas.get('a')).toBe(50 * GB);
    expect(quotas.has('ghost')).toBe(false);
  });

  it('returns an empty map for an empty organisation list', () => {
    expect(computeOrgQuotas(50 * GB, [], {}).size).toBe(0);
  });

  it('defaults the pool to 50 GB', () => {
    expect(DEFAULT_POOL_BYTES).toBe(50 * GB);
  });
});

describe('formatBytes', () => {
  it('formats byte counts at a human scale', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(48211)).toBe('47.1 KB');
    expect(formatBytes(25 * GB)).toBe('25 GB');
    expect(formatBytes(1.5 * GB)).toBe('1.5 GB');
  });
});

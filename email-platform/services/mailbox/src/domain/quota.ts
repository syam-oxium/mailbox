/**
 * Pooled storage quota (Doc-1 SYS-NFR-004): per-tier pooled storage sized to retention, with
 * aggregate-consumption monitoring and threshold alerts so growth is planned, not discovered.
 */

export type StorageTier = 'starter' | 'business' | 'enterprise';

/** Pooled GB granted per licensed seat, by tier. */
export const POOLED_GB_PER_SEAT: Record<StorageTier, number> = {
  starter: 30,
  business: 50,
  enterprise: 100,
};

export interface PoolUsage {
  tier: StorageTier;
  seats: number;
  usedBytes: number;
}

export interface QuotaStatus {
  capacityBytes: number;
  usedBytes: number;
  usedFraction: number;
  level: 'ok' | 'warning' | 'critical' | 'over';
  /** Days until full at the observed daily growth rate (Infinity if not growing). */
  daysToFull: number;
}

const GB = 1024 * 1024 * 1024;
const WARN_AT = 0.8;
const CRITICAL_AT = 0.95;

export function poolCapacityBytes(tier: StorageTier, seats: number): number {
  return POOLED_GB_PER_SEAT[tier] * seats * GB;
}

export function evaluatePool(usage: PoolUsage, dailyGrowthBytes = 0): QuotaStatus {
  const capacityBytes = poolCapacityBytes(usage.tier, usage.seats);
  const usedFraction = capacityBytes === 0 ? 1 : usage.usedBytes / capacityBytes;
  const level =
    usedFraction >= 1
      ? 'over'
      : usedFraction >= CRITICAL_AT
        ? 'critical'
        : usedFraction >= WARN_AT
          ? 'warning'
          : 'ok';
  const remaining = Math.max(0, capacityBytes - usage.usedBytes);
  const daysToFull = dailyGrowthBytes > 0 ? remaining / dailyGrowthBytes : Number.POSITIVE_INFINITY;
  return { capacityBytes, usedBytes: usage.usedBytes, usedFraction, level, daysToFull };
}

/** A message can only be stored if it does not push the pool over capacity. */
export function canStore(usage: PoolUsage, incomingBytes: number): boolean {
  return usage.usedBytes + incomingBytes <= poolCapacityBytes(usage.tier, usage.seats);
}

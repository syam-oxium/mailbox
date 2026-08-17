import { DomainError } from '@email-platform/domain-core/errors';

/**
 * Org storage quotas (Drive). The platform dedicates one fixed pool of server disk to Drive and
 * divides it between the organisations hosted on the deployment: every organisation gets an equal
 * share unless the admin pins an explicit per-org quota, in which case the remaining organisations
 * share what is left. Pure math here — no IO, no stores.
 */

/** The dedicated Drive pool: 50 GB of server disk divided between the organisations. */
export const DEFAULT_POOL_BYTES = 50 * 1024 ** 3;

/**
 * Disk head-room the platform refuses to eat into even when quotas allow it: uploads are rejected
 * once the underlying volume's free space would drop below this, so Drive can never fill the
 * server (mail, chat and document stores keep breathing room).
 */
export const DEFAULT_DISK_RESERVE_BYTES = 2 * 1024 ** 3;

/** The org exhausted its share of the pool. */
export class QuotaExceededError extends DomainError {
  constructor(message: string) {
    super('DRIVE_QUOTA_EXCEEDED', message);
  }
}

/** The 50 GB pool as a whole is exhausted (sum of all orgs' files). */
export class StoragePoolExhaustedError extends DomainError {
  constructor(message: string) {
    super('DRIVE_POOL_EXHAUSTED', message);
  }
}

/** The server volume itself is almost full — refuse regardless of quota accounting. */
export class InsufficientDiskSpaceError extends DomainError {
  constructor(message: string) {
    super('DRIVE_DISK_FULL', message);
  }
}

export interface QuotaPolicy {
  /** Total bytes dedicated to Drive across all organisations. */
  poolBytes: number;
  /** Free bytes that must remain on the volume after any accepted upload. */
  diskReserveBytes: number;
}

/**
 * Divide the pool between organisations. Explicit overrides win (capped at the pool size); the
 * organisations without an override share the remaining pool equally (floored, so the summed
 * quotas never exceed the pool). Overrides for unknown org ids are ignored.
 */
export function computeOrgQuotas(
  poolBytes: number,
  orgIds: readonly string[],
  overrides: Readonly<Record<string, number>>,
): Map<string, number> {
  const quotas = new Map<string, number>();
  const unpinned: string[] = [];
  let pinnedTotal = 0;
  for (const id of orgIds) {
    const override = overrides[id];
    if (typeof override === 'number' && Number.isFinite(override) && override >= 0) {
      const capped = Math.min(Math.floor(override), poolBytes);
      quotas.set(id, capped);
      pinnedTotal += capped;
    } else {
      unpinned.push(id);
    }
  }
  const remainder = Math.max(0, poolBytes - pinnedTotal);
  const share = unpinned.length > 0 ? Math.floor(remainder / unpinned.length) : 0;
  for (const id of unpinned) quotas.set(id, share);
  return quotas;
}

/** Human-readable byte count for quota errors and meters ("47.1 KB", "25 GB"). */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'] as const;
  const exp = Math.min(Math.floor(Math.log2(bytes) / 10), units.length - 1);
  const value = bytes / 1024 ** exp;
  const rounded = value >= 100 || Number.isInteger(value) ? Math.round(value) : value.toFixed(1);
  return `${rounded} ${units[exp]}`;
}

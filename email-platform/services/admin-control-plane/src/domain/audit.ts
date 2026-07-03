import { sha256Hex } from '@email-platform/crypto';

/**
 * Tamper-evident audit log (Doc-1 CAP-WAM SYS-WAM-005, SYS-CMP). Each entry chains the previous
 * entry's hash, so any retro-active edit/deletion is detectable. Admin actions are append-only.
 */
export interface AuditEntry {
  seq: number;
  at: string;
  actorUserId: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  prevHash: string;
  hash: string;
}

export const GENESIS_HASH = '0'.repeat(64);

export function computeHash(entry: Omit<AuditEntry, 'hash'>): string {
  const material = JSON.stringify({
    seq: entry.seq,
    at: entry.at,
    actorUserId: entry.actorUserId,
    action: entry.action,
    target: entry.target,
    detail: entry.detail,
    prevHash: entry.prevHash,
  });
  return sha256Hex(material);
}

export function verifyChain(entries: AuditEntry[]): boolean {
  let prev = GENESIS_HASH;
  for (const e of entries) {
    if (e.prevHash !== prev) return false;
    if (computeHash(e) !== e.hash) return false;
    prev = e.hash;
  }
  return true;
}

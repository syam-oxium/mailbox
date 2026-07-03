/**
 * SYS-CMP-004 — Legal holds.
 *
 * A hold preserves matching records regardless of retention rules; a held
 * record can never be auto-purged until every covering hold is released.
 */

export interface LegalHold {
  id: string;
  name: string;
  /** Match records whose custodian (from/to) includes any of these addresses. */
  custodians: string[];
  /** Optional keyword that must appear in subject/body. */
  keyword?: string;
  active: boolean;
  createdAt: Date;
  releasedAt?: Date;
}

export interface HoldableRecord {
  from: string;
  to: string[];
  subject: string;
  body: string;
}

export function holdMatches(hold: LegalHold, record: HoldableRecord): boolean {
  if (!hold.active) return false;
  const parties = [record.from, ...record.to];
  const custodianHit =
    hold.custodians.length === 0 || hold.custodians.some((c) => parties.includes(c));
  if (!custodianHit) return false;
  if (hold.keyword) {
    const hay = `${record.subject} ${record.body}`.toLowerCase();
    if (!hay.includes(hold.keyword.toLowerCase())) return false;
  }
  return true;
}

export function isUnderHold(holds: LegalHold[], record: HoldableRecord): boolean {
  return holds.some((h) => holdMatches(h, record));
}

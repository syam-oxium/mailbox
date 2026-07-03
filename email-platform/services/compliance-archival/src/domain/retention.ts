/**
 * SYS-CMP-002 — Retention rules per data class.
 *
 * When multiple rules match a record, the **longest** applicable retention
 * wins (records are kept until every obligation is satisfied).
 */

export type DataClass = 'default' | 'financial' | 'hr' | 'legal' | 'pii';

export interface RetentionRule {
  id: string;
  dataClass: DataClass;
  retentionDays: number;
  /** If true, the record may never be auto-purged while the rule applies. */
  indefinite?: boolean;
}

export interface RetainedRecord {
  dataClasses: DataClass[];
  journaledAt: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RetentionVerdict {
  /** Effective expiry; `null` means keep indefinitely. */
  expiresAt: Date | null;
  /** The rule that produced the effective (longest) retention. */
  governingRuleId: string | null;
}

/** Compute the governing (longest) retention for a record. */
export function effectiveRetention(
  record: RetainedRecord,
  rules: RetentionRule[],
): RetentionVerdict {
  const applicable = rules.filter(
    (r) => record.dataClasses.includes(r.dataClass) || r.dataClass === 'default',
  );
  if (applicable.length === 0) {
    return { expiresAt: null, governingRuleId: null };
  }

  if (applicable.some((r) => r.indefinite)) {
    const rule = applicable.find((r) => r.indefinite)!;
    return { expiresAt: null, governingRuleId: rule.id };
  }

  let longest = applicable[0]!;
  for (const r of applicable) if (r.retentionDays > longest.retentionDays) longest = r;

  return {
    expiresAt: new Date(record.journaledAt.getTime() + longest.retentionDays * DAY_MS),
    governingRuleId: longest.id,
  };
}

/** Whether a record is eligible for purge at `now` per the longest applicable rule. */
export function isPurgeable(record: RetainedRecord, rules: RetentionRule[], now: Date): boolean {
  const verdict = effectiveRetention(record, rules);
  if (verdict.expiresAt === null) return false;
  return now.getTime() >= verdict.expiresAt.getTime();
}

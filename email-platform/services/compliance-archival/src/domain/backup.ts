/**
 * Point-in-time backup & restore (Doc-1 SYS-NFR-011).
 *
 * Archival is NOT backup. This is a separate capability: a catalog of periodic snapshots + WAL/
 * incremental points that supports point-in-time restore selection against an RPO/RTO objective.
 */

export interface Snapshot {
  id: string;
  /** Epoch ms at which this restore point is consistent. */
  at: number;
  kind: 'full' | 'incremental';
  sizeBytes: number;
}

export interface RecoveryObjective {
  /** Max acceptable data loss (minutes). */
  rpoMinutes: number;
  /** Max acceptable time to restore (minutes). */
  rtoMinutes: number;
}

export const DEFAULT_OBJECTIVE: RecoveryObjective = { rpoMinutes: 15, rtoMinutes: 60 };

export interface RestorePlan {
  /** The full snapshot to base the restore on. */
  base: Snapshot;
  /** Incrementals (in order) applied on top to reach the target time. */
  increments: Snapshot[];
  targetTime: number;
  /** Actual point reached (≤ targetTime). */
  achievedTime: number;
  rpoMetMinutes: number;
  meetsRpo: boolean;
}

/**
 * Build a restore plan that reaches as close to `targetTime` as possible without overshooting it,
 * and report whether the achieved point meets the RPO.
 */
export function planPointInTimeRestore(
  snapshots: Snapshot[],
  targetTime: number,
  objective: RecoveryObjective = DEFAULT_OBJECTIVE,
): RestorePlan {
  const eligible = snapshots.filter((s) => s.at <= targetTime).sort((a, b) => a.at - b.at);
  const lastFullIndex = eligible.map((s) => s.kind).lastIndexOf('full');
  if (lastFullIndex === -1) {
    throw new Error('No full snapshot at or before the target time; cannot restore.');
  }
  const base = eligible[lastFullIndex]!;
  const increments = eligible.slice(lastFullIndex + 1);
  const achievedTime = increments.length ? increments[increments.length - 1]!.at : base.at;
  const rpoMetMinutes = (targetTime - achievedTime) / 60000;
  return {
    base,
    increments,
    targetTime,
    achievedTime,
    rpoMetMinutes,
    meetsRpo: rpoMetMinutes <= objective.rpoMinutes,
  };
}

/** Backups must be recent enough to satisfy the RPO (freshness check for monitoring/alerting). */
export function backupFreshnessOk(
  latestSnapshotAt: number,
  now: number,
  objective: RecoveryObjective = DEFAULT_OBJECTIVE,
): boolean {
  return (now - latestSnapshotAt) / 60000 <= objective.rpoMinutes;
}

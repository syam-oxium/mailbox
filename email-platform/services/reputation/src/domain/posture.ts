/**
 * SYS-REP-001/002/004/008 — Reputation posture forks and table-stakes.
 *
 * F1: open (sends to external receivers) vs closed (internal-only).
 * F2: own-IP egress vs relay through a reputation-bearing provider.
 */
import { ValidationError } from '@email-platform/domain-core';

export type SystemOpenness = 'open' | 'closed';
export type EgressMode = 'own_ip' | 'relay';

export interface ReputationDecision {
  openness: SystemOpenness;
  egress: EgressMode;
  /** SYS-REP-004 — for relay, a migration-to-own-IP path must be documented. */
  migrationToOwnIpDocumented?: boolean;
  /** SYS-REP-008 — for closed, external sending disabled/scoped. */
  externalSendingDisabled?: boolean;
}

export interface TableStakes {
  spf: boolean;
  dkim: boolean;
  dmarc: boolean;
  ptrFcrdns: boolean;
  tlsMtaSts: boolean;
  oneClickUnsubscribe: boolean;
}

export interface PostureEvaluation {
  valid: boolean;
  reasons: string[];
}

/** SYS-REP-002 — when open, technical table-stakes must all be complete. */
export function tableStakesComplete(t: TableStakes): boolean {
  return t.spf && t.dkim && t.dmarc && t.ptrFcrdns && t.tlsMtaSts && t.oneClickUnsubscribe;
}

export function evaluatePosture(
  decision: ReputationDecision,
  tableStakes: TableStakes,
): PostureEvaluation {
  const reasons: string[] = [];

  if (decision.openness === 'open' && !tableStakesComplete(tableStakes)) {
    reasons.push('open-system-missing-table-stakes');
  }
  if (decision.egress === 'relay' && !decision.migrationToOwnIpDocumented) {
    reasons.push('relay-requires-documented-migration-path');
  }
  if (decision.openness === 'closed' && decision.externalSendingDisabled !== true) {
    reasons.push('closed-system-must-disable-or-scope-external-sending');
  }

  return { valid: reasons.length === 0, reasons };
}

export function assertValidPosture(decision: ReputationDecision, tableStakes: TableStakes): void {
  const result = evaluatePosture(decision, tableStakes);
  if (!result.valid) {
    throw new ValidationError(`invalid reputation posture: ${result.reasons.join(', ')}`);
  }
}

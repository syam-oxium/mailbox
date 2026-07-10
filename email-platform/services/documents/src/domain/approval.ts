/**
 * SYS-DOC-002 — Ordered approval workflow. Approvers decide in sequence; the first `pending` step
 * is the active one. A single rejection rejects the whole flow. Pure transitions only.
 */

import { ConflictError, PermissionDeniedError, ValidationError } from '@email-platform/domain-core';
import { normalizeEmail } from './document';

export type ApprovalDecision = 'approved' | 'rejected';

export interface ApprovalStep {
  approver: string;
  status: 'pending' | ApprovalDecision;
  decidedAt?: string;
  comment?: string;
}

export interface ApprovalFlow {
  id: string;
  requestedBy: string;
  requestedAt: string;
  /** Version the approval applies to. */
  version: number;
  message?: string;
  status: 'pending' | ApprovalDecision;
  steps: ApprovalStep[];
  decidedAt?: string;
}

export function startApproval(input: {
  id: string;
  requestedBy: string;
  approvers: string[];
  version: number;
  message?: string;
  at: string;
}): ApprovalFlow {
  const approvers = input.approvers.map(normalizeEmail).filter((e) => e.length > 0);
  if (approvers.length === 0) throw new ValidationError('an approval needs at least one approver');
  if (new Set(approvers).size !== approvers.length) {
    throw new ValidationError('each approver can appear only once');
  }
  return {
    id: input.id,
    requestedBy: normalizeEmail(input.requestedBy),
    requestedAt: input.at,
    version: input.version,
    message: input.message?.trim() || undefined,
    status: 'pending',
    steps: approvers.map((approver) => ({ approver, status: 'pending' as const })),
  };
}

/** The approver whose turn it is, or null when the flow is decided. */
export function currentApprover(flow: ApprovalFlow): string | null {
  if (flow.status !== 'pending') return null;
  return flow.steps.find((s) => s.status === 'pending')?.approver ?? null;
}

/** Immutable — applies `approver`'s decision to their (active) step and settles the flow. */
export function applyDecision(
  flow: ApprovalFlow,
  approver: string,
  decision: ApprovalDecision,
  comment: string | undefined,
  at: string,
): ApprovalFlow {
  if (flow.status !== 'pending') throw new ConflictError('this approval is already decided');
  const email = normalizeEmail(approver);
  const active = currentApprover(flow);
  if (active !== email) {
    throw new PermissionDeniedError(
      active ? `it is ${active}'s turn to decide` : 'this approval is already decided',
    );
  }
  const steps = flow.steps.map((s) =>
    s.approver === email && s.status === 'pending'
      ? { ...s, status: decision, decidedAt: at, comment: comment?.trim() || undefined }
      : s,
  );
  const rejected = decision === 'rejected';
  const allApproved = steps.every((s) => s.status === 'approved');
  return {
    ...flow,
    steps,
    status: rejected ? 'rejected' : allApproved ? 'approved' : 'pending',
    decidedAt: rejected || allApproved ? at : undefined,
  };
}

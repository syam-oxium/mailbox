/**
 * SYS-INB-004 — Inbound quarantine with a release/deny review workflow and
 * named reviewers.
 */
import { ValidationError, PermissionDeniedError } from '@email-platform/domain-core';

export type QuarantineState = 'pending_review' | 'released' | 'denied';

export interface QuarantineEntry {
  id: string;
  messageId: string;
  reason: string;
  state: QuarantineState;
  quarantinedAt: Date;
  reviewedBy?: string;
  reviewedAt?: Date;
  reviewNote?: string;
  /** Envelope sender, for reviewer display. Optional — legacy entries lack it. */
  from?: string;
  /** Envelope recipients the message targeted (release re-delivers to these). */
  to?: string[];
  subject?: string;
  /**
   * Reference to the retained message content (an opaque blob id in the composing app's blob
   * store). Without it a release is a state transition only — the mail cannot be re-delivered.
   */
  contentRef?: string;
}

export interface ReviewerRoster {
  /** User IDs permitted to release/deny quarantined mail. */
  reviewers: string[];
}

export function canReview(roster: ReviewerRoster, userId: string): boolean {
  return roster.reviewers.includes(userId);
}

function assertReviewer(roster: ReviewerRoster, userId: string): void {
  if (!canReview(roster, userId)) {
    throw new PermissionDeniedError(`${userId} is not a named quarantine reviewer`);
  }
}

export function release(
  entry: QuarantineEntry,
  roster: ReviewerRoster,
  reviewer: string,
  at: Date,
  note?: string,
): QuarantineEntry {
  assertReviewer(roster, reviewer);
  if (entry.state !== 'pending_review') {
    throw new ValidationError(`cannot release entry in state ${entry.state}`);
  }
  return { ...entry, state: 'released', reviewedBy: reviewer, reviewedAt: at, reviewNote: note };
}

export function deny(
  entry: QuarantineEntry,
  roster: ReviewerRoster,
  reviewer: string,
  at: Date,
  note?: string,
): QuarantineEntry {
  assertReviewer(roster, reviewer);
  if (entry.state !== 'pending_review') {
    throw new ValidationError(`cannot deny entry in state ${entry.state}`);
  }
  return { ...entry, state: 'denied', reviewedBy: reviewer, reviewedAt: at, reviewNote: note };
}

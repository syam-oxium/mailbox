/**
 * SYS-REP-005/006 — Complaint-rate guardrail and reputation-trend monitoring;
 * sends are paused on degradation.
 */

export const COMPLAINT_HARD_LIMIT = 0.003; // 0.30%
export const COMPLAINT_TARGET = 0.001; // 0.10%

export interface ReputationSample {
  at: Date;
  complaintRate: number;
  /** Receiver-reported reputation 0..100 (higher is better). */
  score: number;
}

export type SendingStatus = 'sending' | 'paused';

export interface ReputationState {
  status: SendingStatus;
  reason?: string;
}

/** Decide whether to keep sending or pause based on the latest sample + trend. */
export function evaluateSendingStatus(samples: ReputationSample[]): ReputationState {
  if (samples.length === 0) return { status: 'sending' };
  const latest = samples[samples.length - 1]!;

  if (latest.complaintRate >= COMPLAINT_HARD_LIMIT) {
    return { status: 'paused', reason: 'complaint-rate-exceeded' };
  }

  // Degrading trend: score dropped sharply versus the previous sample.
  if (samples.length >= 2) {
    const prev = samples[samples.length - 2]!;
    if (prev.score - latest.score >= 20) {
      return { status: 'paused', reason: 'reputation-score-degraded' };
    }
  }

  return { status: 'sending' };
}

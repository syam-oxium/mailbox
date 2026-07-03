/**
 * SYS-DEL-001/002/003 — Deliverability telemetry.
 *
 * Aggregates DMARC + MTA-log signals into compliance/spam-rate/authentication/
 * delivery-error views, and flags any failing compliance check as a blocker.
 */

export const SPAM_RATE_HARD_LIMIT = 0.003; // 0.30%
export const SPAM_RATE_TARGET = 0.001; // 0.10%

export interface StreamMetrics {
  stream: string;
  sent: number;
  delivered: number;
  bounced: number;
  complaints: number;
  dkimPass: number;
  spfPass: number;
  dmarcPass: number;
}

export interface DeliverabilityView {
  stream: string;
  spamRate: number;
  bounceRate: number;
  deliveryRate: number;
  authPassRate: number;
  spamWithinTarget: boolean;
  spamWithinLimit: boolean;
  compliancePass: boolean;
}

const ratio = (n: number, d: number): number => (d === 0 ? 0 : n / d);

export function computeView(m: StreamMetrics): DeliverabilityView {
  const spamRate = ratio(m.complaints, m.delivered);
  const bounceRate = ratio(m.bounced, m.sent);
  const deliveryRate = ratio(m.delivered, m.sent);
  const authPassRate = ratio(m.dmarcPass, m.delivered);

  const spamWithinLimit = spamRate < SPAM_RATE_HARD_LIMIT;
  const spamWithinTarget = spamRate < SPAM_RATE_TARGET;
  // Compliance fails if spam over the hard limit or auth pass-rate is poor.
  const compliancePass = spamWithinLimit && authPassRate >= 0.95 && bounceRate < 0.05;

  return {
    stream: m.stream,
    spamRate,
    bounceRate,
    deliveryRate,
    authPassRate,
    spamWithinTarget,
    spamWithinLimit,
    compliancePass,
  };
}

/** SYS-DEL-002 — any failing compliance check is a release/operations blocker. */
export function isReleaseBlocked(views: DeliverabilityView[]): {
  blocked: boolean;
  failing: string[];
} {
  const failing = views.filter((v) => !v.compliancePass).map((v) => v.stream);
  return { blocked: failing.length > 0, failing };
}

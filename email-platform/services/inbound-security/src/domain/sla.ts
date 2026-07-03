/**
 * Inbound scanning SLAs (Doc-1 SYS-NFR-015 sandbox latency budget + OU rollout, SYS-NFR-017
 * threat-block efficacy bar). Real, testable logic for the security-vs-speed trade-off.
 */

// ---------------------------------------------------------------------------
// SYS-NFR-015 — attachment-sandbox latency budget + staged OU rollout
// ---------------------------------------------------------------------------

export interface SandboxBudget {
  /** Acceptable added delivery delay from sandboxing, in milliseconds. */
  maxAddedLatencyMs: number;
}

export const DEFAULT_SANDBOX_BUDGET: SandboxBudget = { maxAddedLatencyMs: 5 * 60 * 1000 }; // ~5 min

export interface RolloutStage {
  ou: string;
  enabled: boolean;
}

export function withinLatencyBudget(observedMs: number, budget = DEFAULT_SANDBOX_BUDGET): boolean {
  return observedMs <= budget.maxAddedLatencyMs;
}

/** Whether enhanced sandboxing is active for a given OU under the staged rollout. */
export function sandboxEnabledForOu(stages: RolloutStage[], ou: string): boolean {
  return stages.find((s) => s.ou === ou)?.enabled ?? false;
}

// ---------------------------------------------------------------------------
// SYS-NFR-017 — threat-block efficacy > 99.9% without raising false positives
// ---------------------------------------------------------------------------

export interface ThreatSample {
  totalMalicious: number;
  blockedMalicious: number;
  totalLegitimate: number;
  blockedLegitimate: number; // false positives
}

export interface EfficacyResult {
  blockRate: number;
  falsePositiveRate: number;
  meetsBar: boolean;
}

export const EFFICACY_BAR = 0.999;
export const MAX_FALSE_POSITIVE_RATE = 0.001;

/**
 * Efficacy passes only when ≥99.9% of malicious mail is blocked AND the false-positive rate stays
 * at/under the bar — augmentation must never trade away legitimate mail.
 */
export function evaluateEfficacy(sample: ThreatSample): EfficacyResult {
  const blockRate =
    sample.totalMalicious === 0 ? 1 : sample.blockedMalicious / sample.totalMalicious;
  const falsePositiveRate =
    sample.totalLegitimate === 0 ? 0 : sample.blockedLegitimate / sample.totalLegitimate;
  return {
    blockRate,
    falsePositiveRate,
    meetsBar: blockRate >= EFFICACY_BAR && falsePositiveRate <= MAX_FALSE_POSITIVE_RATE,
  };
}

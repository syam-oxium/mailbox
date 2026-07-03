/**
 * Cross-cutting platform non-functionals (Doc-1 §8) as real, testable policy logic:
 *  - SYS-NFR-006 availability SLO + error budget + HA posture
 *  - SYS-NFR-007 concurrent-handler (delegate) limit
 *  - SYS-NFR-010 change-window propagation planner
 *  - SYS-NFR-012 data-residency / region controls
 *  - SYS-NFR-014 external-feedback monitoring cadence
 */

// --- SYS-NFR-006 Availability SLO + HA -------------------------------------

export const DEFAULT_SLO = 0.999; // 99.9%

export interface ErrorBudget {
  slo: number;
  windowMinutes: number;
  allowedDowntimeMinutes: number;
  observedDowntimeMinutes: number;
  budgetRemainingMinutes: number;
  breached: boolean;
}

export function computeErrorBudget(
  observedDowntimeMinutes: number,
  windowMinutes = 30 * 24 * 60,
  slo = DEFAULT_SLO,
): ErrorBudget {
  const allowed = windowMinutes * (1 - slo);
  return {
    slo,
    windowMinutes,
    allowedDowntimeMinutes: allowed,
    observedDowntimeMinutes,
    budgetRemainingMinutes: allowed - observedDowntimeMinutes,
    breached: observedDowntimeMinutes > allowed,
  };
}

/** HA requires at least 2 replicas spread across at least 2 failure zones. */
export function isHighlyAvailable(replicas: number, zones: number): boolean {
  return replicas >= 2 && zones >= 2;
}

// --- SYS-NFR-007 Concurrency ------------------------------------------------

export const RECOMMENDED_DELEGATE_LIMIT = 40;
export const MAX_DELEGATE_LIMIT = 1000;

export function delegateLimitDecision(
  activeDelegates: number,
  configuredLimit = RECOMMENDED_DELEGATE_LIMIT,
): { allowed: boolean; requiresThirdPartyLayer: boolean; reason?: string } {
  const limit = Math.min(configuredLimit, MAX_DELEGATE_LIMIT);
  if (activeDelegates <= limit) return { allowed: true, requiresThirdPartyLayer: false };
  return {
    allowed: false,
    requiresThirdPartyLayer: configuredLimit >= MAX_DELEGATE_LIMIT,
    reason: `Active delegates ${activeDelegates} exceed configured limit ${limit}.`,
  };
}

// --- SYS-NFR-010 Propagation windows ---------------------------------------

export type ChangeKind = 'dns' | 'routing';

export interface PropagationWindow {
  typicalMinutes: number;
  worstCaseMinutes: number;
}

export function propagationWindow(kind: ChangeKind): PropagationWindow {
  return kind === 'dns'
    ? { typicalMinutes: 60, worstCaseMinutes: 72 * 60 }
    : { typicalMinutes: 24 * 60, worstCaseMinutes: 24 * 60 };
}

// --- SYS-NFR-012 Data residency --------------------------------------------

export function assertRegionAllowed(dataRegion: string, allowedRegions: string[]): void {
  if (!allowedRegions.includes(dataRegion)) {
    throw new Error(
      `Data region "${dataRegion}" is not in the allowed set [${allowedRegions.join(', ')}].`,
    );
  }
}

// --- SYS-NFR-014 Feedback monitoring cadence -------------------------------

/** Provider dashboards lag 24–48h, so polling faster than the lag is wasteful. */
export function recommendedPollIntervalHours(providerLagHours = 48): number {
  return Math.max(24, Math.ceil(providerLagHours / 2));
}

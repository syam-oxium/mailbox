import { evaluateTwoStep, type TwoStepDecision, type TwoStepEnrollment } from '../domain/two-step';
import { scanDlp, type DlpResult } from '../domain/dlp';
import {
  evaluateContextAccess,
  legacyPasswordDisabled,
  type AccessContext,
  type AccessDecision,
} from '../domain/access-governance';
import { evaluateCse, evaluateTls } from '../domain/transport-security';
import type { SecurityConfig, SecurityConfigStore } from '../ports/outbound/store';

export interface SecurityDeps {
  store: SecurityConfigStore;
}

/** Aggregate posture report covering every SYS-SEC requirement. */
export interface SecurityPosture {
  legacyPasswordDisabled: boolean;
  cse: ReturnType<typeof evaluateCse>;
  tls: ReturnType<typeof evaluateTls>;
  safetyEnabled: boolean;
}

export class SecurityAccessService {
  constructor(private readonly deps: SecurityDeps) {}

  config(): Promise<SecurityConfig> {
    return this.deps.store.get();
  }

  async updateConfig(patch: Partial<SecurityConfig>): Promise<SecurityConfig> {
    const current = await this.deps.store.get();
    const next: SecurityConfig = { ...current, ...patch };
    await this.deps.store.set(next);
    return next;
  }

  // SYS-SEC-001
  async checkTwoStep(user: TwoStepEnrollment): Promise<TwoStepDecision> {
    const cfg = await this.deps.store.get();
    return evaluateTwoStep(cfg.twoStep, user);
  }

  // SYS-SEC-004
  async scanContent(content: string): Promise<DlpResult> {
    const cfg = await this.deps.store.get();
    return scanDlp(content, cfg.dlpRules);
  }

  // SYS-SEC-005
  async authorizeAccess(ctx: AccessContext): Promise<AccessDecision> {
    const cfg = await this.deps.store.get();
    return evaluateContextAccess(cfg.contextAccess, ctx);
  }

  // SYS-SEC-002/003/006/007 aggregate
  async posture(): Promise<SecurityPosture> {
    const cfg = await this.deps.store.get();
    return {
      legacyPasswordDisabled: legacyPasswordDisabled(cfg.protocolAccess),
      cse: evaluateCse(cfg.cse),
      tls: evaluateTls(cfg.tls),
      safetyEnabled: cfg.safety.spoofingBanners && cfg.safety.unauthenticatedActions,
    };
  }
}

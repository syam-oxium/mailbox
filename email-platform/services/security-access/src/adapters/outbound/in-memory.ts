import type { SecurityConfig, SecurityConfigStore } from '../../ports/outbound/store';
import { DEFAULT_TWO_STEP_POLICY } from '../../domain/two-step';
import { OAUTH_ONLY_POLICY } from '../../domain/access-governance';
import { DEFAULT_SAFETY } from '../../domain/transport-security';

export function defaultSecurityConfig(): SecurityConfig {
  return {
    twoStep: { ...DEFAULT_TWO_STEP_POLICY },
    dlpRules: [
      { id: 'dlp-cc', name: 'Credit card numbers', dataClass: 'credit_card', action: 'block' },
      { id: 'dlp-ssn', name: 'US SSN', dataClass: 'ssn', action: 'quarantine' },
    ],
    protocolAccess: { ...OAUTH_ONLY_POLICY },
    contextAccess: { mode: 'monitor', allowedPostures: ['managed', 'compliant'] },
    safety: { ...DEFAULT_SAFETY },
    cse: { requirement: 'not_required' },
    tls: { requireTls: true, mtaStsMode: 'enforce' },
  };
}

export class InMemorySecurityConfigStore implements SecurityConfigStore {
  private config: SecurityConfig = defaultSecurityConfig();

  async get(): Promise<SecurityConfig> {
    return this.config;
  }

  async set(config: SecurityConfig): Promise<void> {
    this.config = config;
  }
}

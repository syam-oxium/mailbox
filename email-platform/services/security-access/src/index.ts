export * from './domain/two-step';
export * from './domain/dlp';
export * from './domain/access-governance';
export * from './domain/transport-security';
export * from './application/security-service';
export type { SecurityConfig, SecurityConfigStore } from './ports/outbound/store';
export { InMemorySecurityConfigStore, defaultSecurityConfig } from './adapters/outbound/in-memory';

import { SecurityAccessService, type SecurityDeps } from './application/security-service';
import { InMemorySecurityConfigStore } from './adapters/outbound/in-memory';

export function createSecurityAccess(overrides: Partial<SecurityDeps> = {}): {
  service: SecurityAccessService;
  store: InMemorySecurityConfigStore;
} {
  const store =
    (overrides.store as InMemorySecurityConfigStore) ?? new InMemorySecurityConfigStore();
  return { service: new SecurityAccessService({ store }), store };
}

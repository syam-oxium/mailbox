import { AdminControlPlane, type AdminServiceDeps } from './application/admin-service';
import {
  InMemoryPolicyStore,
  InMemoryAuditStore,
  SystemClock,
} from './adapters/outbound/in-memory';

export * from './domain/policy';
export * from './domain/audit';
export * from './domain/alert-center';
export * from './domain/platform-nfr';
export * from './application/admin-service';
export type { PolicyStore, AuditStore, Clock } from './ports/outbound/stores';
export { InMemoryPolicyStore, InMemoryAuditStore, SystemClock };

export function createAdminControlPlane(
  overrides: Partial<AdminServiceDeps> = {},
): AdminControlPlane {
  const deps: AdminServiceDeps = {
    policies: overrides.policies ?? new InMemoryPolicyStore(),
    audit: overrides.audit ?? new InMemoryAuditStore(),
    clock: overrides.clock ?? new SystemClock(),
  };
  return new AdminControlPlane(deps);
}

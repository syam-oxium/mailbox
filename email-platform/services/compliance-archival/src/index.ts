export * from './domain/retention';
export * from './domain/journal';
export * from './domain/hold';
export * from './domain/footer';
export * from './domain/backup';
export * from './application/compliance-service';
export type {
  ArchiveStore,
  HoldStore,
  Clock,
  IdGenerator,
  AuditExportPort,
  SearchQuery,
} from './ports/outbound/ports';
export {
  SystemClock,
  SequentialIds,
  InMemoryArchiveStore,
  InMemoryHoldStore,
  CapturingAuditExport,
} from './adapters/outbound/in-memory';

import { ComplianceArchivalService, type ComplianceDeps } from './application/compliance-service';
import type { RetentionRule } from './domain/retention';
import {
  SystemClock,
  SequentialIds,
  InMemoryArchiveStore,
  InMemoryHoldStore,
  CapturingAuditExport,
} from './adapters/outbound/in-memory';

const DEFAULT_RETENTION: RetentionRule[] = [
  { id: 'ret-default', dataClass: 'default', retentionDays: 365 },
  { id: 'ret-financial', dataClass: 'financial', retentionDays: 2555 },
  { id: 'ret-legal', dataClass: 'legal', indefinite: true, retentionDays: 0 },
];

export function createComplianceArchival(overrides: Partial<ComplianceDeps> = {}): {
  service: ComplianceArchivalService;
  store: InMemoryArchiveStore;
  holds: InMemoryHoldStore;
  auditExport: CapturingAuditExport;
} {
  const store = (overrides.store as InMemoryArchiveStore) ?? new InMemoryArchiveStore();
  const holds = (overrides.holds as InMemoryHoldStore) ?? new InMemoryHoldStore();
  const auditExport = (overrides.auditExport as CapturingAuditExport) ?? new CapturingAuditExport();
  const deps: ComplianceDeps = {
    store,
    holds,
    auditExport,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
    retentionRules: overrides.retentionRules ?? DEFAULT_RETENTION,
    archivalEnabled: overrides.archivalEnabled ?? true,
  };
  return { service: new ComplianceArchivalService(deps), store, holds, auditExport };
}

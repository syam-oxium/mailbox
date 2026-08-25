export * from './domain/disposition';
export * from './domain/pipeline';
export * from './domain/quarantine';
export * from './domain/bec';
export * from './domain/sla';
export * from './application/inbound-service';
export type {
  Clock,
  IdGenerator,
  InboundStore,
  JournalPort,
  AuditPort,
  DispositionLogEntry,
} from './ports/outbound/ports';
export {
  SystemClock,
  SequentialIds,
  RandomIds,
  InMemoryInboundStore,
  CapturingJournal,
  CapturingAudit,
} from './adapters/outbound/in-memory';
export { FileInboundStore } from './adapters/outbound/file-store';
export {
  createSmtpIngestServer,
  DEFAULT_MAX_MESSAGE_BYTES,
  DEFAULT_MAX_CLIENTS,
  ingestRaw,
  toInboundMessage,
  toDeliverableAttachments,
  type Deliver,
  type ForwardQuarantined,
  type QuarantinedMessage,
  type Authenticate,
  type AuthContext,
  type DeliverableMessage,
  type DeliverableAttachment,
  type IngestDeps,
  type IngestResult,
  type SmtpIngestServer,
} from './adapters/inbound/smtp-ingest';
export {
  createVerifierAuthenticate,
  verdictToAuthResults,
  normalizeSenderIp,
  UNVERIFIED,
  DEFAULT_VERIFY_TIMEOUT_MS,
  type VerifierAuthenticateOptions,
} from './adapters/inbound/verifier-auth';

import { InboundSecurityService, type InboundDeps } from './application/inbound-service';
import { DEFAULT_PIPELINE_CONFIG } from './domain/pipeline';
import {
  SystemClock,
  SequentialIds,
  InMemoryInboundStore,
  CapturingJournal,
  CapturingAudit,
} from './adapters/outbound/in-memory';

export function createInboundSecurity(overrides: Partial<InboundDeps> = {}): {
  service: InboundSecurityService;
  store: InMemoryInboundStore;
  journal: CapturingJournal;
  audit: CapturingAudit;
} {
  const store = (overrides.store as InMemoryInboundStore) ?? new InMemoryInboundStore();
  const journal = (overrides.journal as CapturingJournal) ?? new CapturingJournal();
  const audit = (overrides.audit as CapturingAudit) ?? new CapturingAudit();
  const deps: InboundDeps = {
    store,
    journal,
    audit,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
    config: overrides.config ?? DEFAULT_PIPELINE_CONFIG,
    roster: overrides.roster ?? { reviewers: [] },
    ...(overrides.rosterProvider ? { rosterProvider: overrides.rosterProvider } : {}),
    retainInbound: overrides.retainInbound ?? true,
  };
  return { service: new InboundSecurityService(deps), store, journal, audit };
}

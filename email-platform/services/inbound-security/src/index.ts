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

/**
 * Read the DMARC misalignment allowlist from env: `INBOUND_DMARC_ALLOWLIST=esri.com,example.net`.
 * Operators need to add a misconfigured-but-legitimate bulk sender without a code change, and an
 * env var keeps the list next to the rest of the deployment config. Entries are lower-cased and
 * blanks dropped; an unset variable yields an empty list (no allowance at all).
 */
export function dmarcAllowlistFromEnv(env: Record<string, string | undefined>): string[] {
  return (env.INBOUND_DMARC_ALLOWLIST ?? '')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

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
    config: overrides.config ?? {
      ...DEFAULT_PIPELINE_CONFIG,
      dmarcAllowlist: dmarcAllowlistFromEnv(process.env),
    },
    roster: overrides.roster ?? { reviewers: [] },
    ...(overrides.rosterProvider ? { rosterProvider: overrides.rosterProvider } : {}),
    retainInbound: overrides.retainInbound ?? true,
  };
  return { service: new InboundSecurityService(deps), store, journal, audit };
}

export * from './domain/external-account';
export {
  ExternalMailboxService,
  type ExternalMailboxDeps,
  type AddAccountInput,
} from './application/external-mailbox-service';
export type {
  ExternalAccountRepo,
  ExternalMailConnector,
  Clock,
  IdGenerator,
} from './ports/outbound/external-ports';
export {
  InMemoryExternalAccountRepo,
  FileExternalAccountRepo,
} from './adapters/outbound/account-store';
export { ImapSmtpConnector } from './adapters/outbound/imap-smtp-connector';
export { SystemClock, RandomIds } from './adapters/outbound/system';

import {
  ExternalMailboxService,
  type ExternalMailboxDeps,
} from './application/external-mailbox-service';
import { InMemoryExternalAccountRepo } from './adapters/outbound/account-store';
import { ImapSmtpConnector } from './adapters/outbound/imap-smtp-connector';
import { RandomIds, SystemClock } from './adapters/outbound/system';
import type { ExternalAccountRepo } from './ports/outbound/external-ports';

/**
 * Wire an {@link ExternalMailboxService}. The connector defaults to the real IMAP/SMTP adapter; the
 * account repo defaults to in-memory. The webmail composition root overrides `repo` (durable).
 */
export function createExternalMailbox(overrides: Partial<ExternalMailboxDeps> = {}): {
  service: ExternalMailboxService;
  repo: ExternalAccountRepo;
} {
  const repo = overrides.repo ?? new InMemoryExternalAccountRepo();
  const deps: ExternalMailboxDeps = {
    repo,
    connector: overrides.connector ?? new ImapSmtpConnector(),
    ids: overrides.ids ?? new RandomIds(),
    clock: overrides.clock ?? new SystemClock(),
  };
  return { service: new ExternalMailboxService(deps), repo };
}

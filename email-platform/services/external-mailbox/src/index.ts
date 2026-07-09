export * from './domain/external-account';
export {
  ExternalMailboxService,
  type ExternalMailboxDeps,
  type AddAccountInput,
  type OAuthProviderStatus,
} from './application/external-mailbox-service';
export {
  ConnectorNotConfiguredError,
  type ExternalAccountRepo,
  type ExternalMailConnector,
  type MailOAuthConnector,
  type Clock,
  type IdGenerator,
} from './ports/outbound/external-ports';
export {
  InMemoryExternalAccountRepo,
  FileExternalAccountRepo,
} from './adapters/outbound/account-store';
export { ImapSmtpConnector } from './adapters/outbound/imap-smtp-connector';
export {
  googleMailConnector,
  microsoftMailConnector,
  mailOAuthFromEnv,
  type MailOAuthConfig,
} from './adapters/outbound/oauth-connectors';
export { SystemClock, RandomIds } from './adapters/outbound/system';

import {
  ExternalMailboxService,
  type ExternalMailboxDeps,
} from './application/external-mailbox-service';
import { InMemoryExternalAccountRepo } from './adapters/outbound/account-store';
import { ImapSmtpConnector } from './adapters/outbound/imap-smtp-connector';
import { mailOAuthFromEnv } from './adapters/outbound/oauth-connectors';
import { RandomIds, SystemClock } from './adapters/outbound/system';
import type { ExternalAccountRepo } from './ports/outbound/external-ports';

/**
 * Wire an {@link ExternalMailboxService}. The connector defaults to the real IMAP/SMTP adapter and
 * the OAuth connectors to Google + Microsoft built from `process.env` (unconfigured until the
 * deployment supplies client credentials); the account repo defaults to in-memory. The webmail
 * composition root overrides `repo` (durable).
 */
export function createExternalMailbox(overrides: Partial<ExternalMailboxDeps> = {}): {
  service: ExternalMailboxService;
  repo: ExternalAccountRepo;
} {
  const repo = overrides.repo ?? new InMemoryExternalAccountRepo();
  const deps: ExternalMailboxDeps = {
    repo,
    connector: overrides.connector ?? new ImapSmtpConnector(),
    oauth: overrides.oauth ?? mailOAuthFromEnv(process.env),
    ids: overrides.ids ?? new RandomIds(),
    clock: overrides.clock ?? new SystemClock(),
  };
  return { service: new ExternalMailboxService(deps), repo };
}

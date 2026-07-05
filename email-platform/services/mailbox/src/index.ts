export * from './domain/folders';
export * from './domain/message';
export * from './domain/compose';
export * from './domain/search';
export * from './domain/rules';
export * from './domain/settings';
export * from './domain/quota';
export * from './domain/inline-images';
export * from './application/mailbox-service';
export type {
  MailboxRepo,
  OutboundPort,
  OutboundAttachment,
  AttachmentBlobStore,
  Clock,
  IdGenerator,
} from './ports/outbound/ports';
export {
  InMemoryMailboxRepo,
  CapturingOutbound,
  InMemoryAttachmentBlobStore,
  SystemClock,
  SequentialIds,
  RandomIds,
} from './adapters/outbound/in-memory';
export { FileMailboxRepo } from './adapters/outbound/file-store';
export { FileAttachmentBlobStore } from './adapters/outbound/file-blob-store';
export {
  SmtpRelayOutbound,
  createOutbound,
  readSmtpConfig,
  readDkimConfig,
  type MailTransport,
  type SmtpRelayConfig,
  type DkimSignConfig,
} from './adapters/outbound/smtp-relay';

import { MailboxService, type MailboxDeps } from './application/mailbox-service';
import {
  InMemoryMailboxRepo,
  CapturingOutbound,
  InMemoryAttachmentBlobStore,
  SystemClock,
  SequentialIds,
} from './adapters/outbound/in-memory';

export function createMailbox(overrides: Partial<MailboxDeps> = {}): {
  service: MailboxService;
  repo: InMemoryMailboxRepo;
  outbound: CapturingOutbound;
  blobs: InMemoryAttachmentBlobStore;
} {
  const repo = (overrides.repo as InMemoryMailboxRepo) ?? new InMemoryMailboxRepo();
  const outbound = (overrides.outbound as CapturingOutbound) ?? new CapturingOutbound();
  const blobs =
    (overrides.blobs as InMemoryAttachmentBlobStore) ?? new InMemoryAttachmentBlobStore();
  const deps: MailboxDeps = {
    repo,
    outbound,
    blobs,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
    owner: overrides.owner ?? 'me@acme.com',
  };
  return { service: new MailboxService(deps), repo, outbound, blobs };
}

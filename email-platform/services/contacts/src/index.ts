export * from './domain/contact';
export * from './domain/vcard';
export * from './domain/dedupe';
export * from './domain/autocomplete';
export * from './application/contacts-service';
export type {
  ContactsRepo,
  Clock,
  IdGenerator,
  DirectoryPort,
  DirectoryEntry,
} from './ports/outbound/ports';
export {
  SystemClock,
  SequentialIds,
  InMemoryContactsRepo,
  InMemoryDirectory,
} from './adapters/outbound/in-memory';

import {
  ContactsService,
  type ContactsDeps,
  type ContactsPolicy,
} from './application/contacts-service';
import {
  SystemClock,
  SequentialIds,
  InMemoryContactsRepo,
  InMemoryDirectory,
} from './adapters/outbound/in-memory';

const DEFAULT_POLICY: ContactsPolicy = {
  galVisibility: { showEmail: true, showPhone: true, showTitle: true },
  autoCollectAllowed: true,
};

export function createContacts(overrides: Partial<ContactsDeps> = {}): {
  service: ContactsService;
  repo: InMemoryContactsRepo;
  directory: InMemoryDirectory;
} {
  const repo = (overrides.repo as InMemoryContactsRepo) ?? new InMemoryContactsRepo();
  const directory = (overrides.directory as InMemoryDirectory) ?? new InMemoryDirectory();
  const deps: ContactsDeps = {
    repo,
    directory,
    clock: overrides.clock ?? new SystemClock(),
    ids: overrides.ids ?? new SequentialIds(),
    policy: overrides.policy ?? DEFAULT_POLICY,
  };
  return { service: new ContactsService(deps), repo, directory };
}

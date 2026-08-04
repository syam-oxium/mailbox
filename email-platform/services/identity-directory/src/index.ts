import { IdentityService, type IdentityServiceDeps } from './application/identity-service';
import {
  InMemoryUserRepository,
  InMemoryOrgUnitRepository,
  InMemoryDomainRepository,
  InMemoryOrganizationRepository,
  InMemoryOrgDocumentBlobStore,
  InMemoryDomainConnectSettings,
  StubDnsVerifier,
  StubDkimKeyGenerator,
  SequentialIds,
  SystemClock,
} from './adapters/outbound/in-memory';
import { NodeDnsVerifier, NodeDkimKeyGenerator } from './adapters/outbound/node-dns';
import { HttpDomainConnectSettings } from './adapters/outbound/domain-connect-http';
import {
  FileUserRepository,
  FileOrgUnitRepository,
  FileDomainRepository,
  FileOrganizationRepository,
} from './adapters/outbound/file-store';
import { FileOrgDocumentBlobStore } from './adapters/outbound/file-org-docs';
import { DEFAULT_MAIL_DNS_CONFIG, readMailDnsConfig } from './config/mail-dns';

export * from './domain/user';
export * from './domain/org-unit';
export * from './domain/organization';
export * from './domain/signature-template';
export * from './domain/welcome-email';
export * from './domain/domain-registration';
export * from './domain/dns-records';
export * from './domain/dns-provider';
export * from './domain/genesis';
export * from './application/identity-service';
export { DEFAULT_MAIL_DNS_CONFIG, readMailDnsConfig };
export type {
  Clock,
  IdGenerator,
  UserRepository,
  OrgUnitRepository,
  DomainRepository,
  OrganizationRepository,
  OrgDocumentBlobStore,
  DnsVerifierPort,
  DkimKeyGeneratorPort,
  DkimKeyPair,
} from './ports/outbound/repositories';
export type {
  DomainConnectSettings,
  DomainConnectSettingsPort,
} from './ports/outbound/domain-connect';
export {
  InMemoryUserRepository,
  InMemoryOrgUnitRepository,
  InMemoryDomainRepository,
  InMemoryOrganizationRepository,
  InMemoryOrgDocumentBlobStore,
  InMemoryDomainConnectSettings,
  StubDnsVerifier,
  StubDkimKeyGenerator,
  SequentialIds,
  NodeDnsVerifier,
  NodeDkimKeyGenerator,
  HttpDomainConnectSettings,
  SystemClock,
  FileUserRepository,
  FileOrgUnitRepository,
  FileDomainRepository,
  FileOrganizationRepository,
  FileOrgDocumentBlobStore,
};

export interface IdentityDirectory {
  service: IdentityService;
  dns: StubDnsVerifier;
  domainConnect: InMemoryDomainConnectSettings;
  deps: IdentityServiceDeps;
}

/**
 * File-backed organization adapters keyed off a shared data directory. The app composition passes
 * these into createIdentityDirectory so the organisations + document bytes persist across restarts
 * and are visible to both admin (writer) and webmail (reader) against the same IDENTITY_STORE_DIR.
 *   - organisations JSON:  `${dir}/organizations.json`
 *   - legacy profile:      `${dir}/org-profile.json` (pre-multi-org single profile, read-only —
 *                          served as the default organisation until a saved default supersedes it)
 *   - document blobs:      `${dir}/org-docs/<id>`
 */
export function fileOrganizationAdapters(dir: string): {
  organizations: FileOrganizationRepository;
  orgDocuments: FileOrgDocumentBlobStore;
} {
  return {
    organizations: new FileOrganizationRepository(
      `${dir}/organizations.json`,
      `${dir}/org-profile.json`,
    ),
    orgDocuments: new FileOrgDocumentBlobStore(`${dir}/org-docs`),
  };
}

/**
 * Composition root (default in-memory wiring). Consumers (api-gateway, apps) get a ready-to-use
 * IdentityService; a production deployment swaps the adapters for Postgres/DNS/crypto implementations.
 */
export function createIdentityDirectory(
  overrides: Partial<IdentityServiceDeps> = {},
): IdentityDirectory {
  const dns = (overrides.dns as StubDnsVerifier) ?? new StubDnsVerifier();
  const domainConnect =
    (overrides.domainConnect as InMemoryDomainConnectSettings) ??
    new InMemoryDomainConnectSettings();
  const deps: IdentityServiceDeps = {
    users: overrides.users ?? new InMemoryUserRepository(),
    orgUnits: overrides.orgUnits ?? new InMemoryOrgUnitRepository(),
    domains: overrides.domains ?? new InMemoryDomainRepository(),
    organizations: overrides.organizations ?? new InMemoryOrganizationRepository(),
    orgDocuments: overrides.orgDocuments ?? new InMemoryOrgDocumentBlobStore(),
    dns,
    domainConnect,
    dkim: overrides.dkim ?? new StubDkimKeyGenerator(),
    mailDns: overrides.mailDns ?? DEFAULT_MAIL_DNS_CONFIG,
    ids: overrides.ids ?? new SequentialIds(),
    clock: overrides.clock ?? new SystemClock(),
  };
  return { service: new IdentityService(deps), dns, domainConnect, deps };
}

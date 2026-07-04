import { IdentityService, type IdentityServiceDeps } from './application/identity-service';
import {
  InMemoryUserRepository,
  InMemoryOrgUnitRepository,
  InMemoryDomainRepository,
  InMemoryDomainConnectSettings,
  StubDnsVerifier,
  StubDkimKeyGenerator,
  SystemClock,
} from './adapters/outbound/in-memory';
import { NodeDnsVerifier, NodeDkimKeyGenerator } from './adapters/outbound/node-dns';
import { HttpDomainConnectSettings } from './adapters/outbound/domain-connect-http';
import {
  FileUserRepository,
  FileOrgUnitRepository,
  FileDomainRepository,
} from './adapters/outbound/file-store';
import { DEFAULT_MAIL_DNS_CONFIG, readMailDnsConfig } from './config/mail-dns';

export * from './domain/user';
export * from './domain/org-unit';
export * from './domain/domain-registration';
export * from './domain/dns-records';
export * from './domain/dns-provider';
export * from './domain/genesis';
export * from './application/identity-service';
export { DEFAULT_MAIL_DNS_CONFIG, readMailDnsConfig };
export type {
  Clock,
  UserRepository,
  OrgUnitRepository,
  DomainRepository,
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
  InMemoryDomainConnectSettings,
  StubDnsVerifier,
  StubDkimKeyGenerator,
  NodeDnsVerifier,
  NodeDkimKeyGenerator,
  HttpDomainConnectSettings,
  SystemClock,
  FileUserRepository,
  FileOrgUnitRepository,
  FileDomainRepository,
};

export interface IdentityDirectory {
  service: IdentityService;
  dns: StubDnsVerifier;
  domainConnect: InMemoryDomainConnectSettings;
  deps: IdentityServiceDeps;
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
    dns,
    domainConnect,
    dkim: overrides.dkim ?? new StubDkimKeyGenerator(),
    mailDns: overrides.mailDns ?? DEFAULT_MAIL_DNS_CONFIG,
    clock: overrides.clock ?? new SystemClock(),
  };
  return { service: new IdentityService(deps), dns, domainConnect, deps };
}

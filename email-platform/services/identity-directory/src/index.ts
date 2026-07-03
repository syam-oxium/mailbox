import { IdentityService, type IdentityServiceDeps } from './application/identity-service';
import {
  InMemoryUserRepository,
  InMemoryOrgUnitRepository,
  InMemoryDomainRepository,
  StubDnsVerifier,
  StubDkimKeyGenerator,
  SystemClock,
} from './adapters/outbound/in-memory';
import { NodeDnsVerifier, NodeDkimKeyGenerator } from './adapters/outbound/node-dns';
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
export {
  InMemoryUserRepository,
  InMemoryOrgUnitRepository,
  InMemoryDomainRepository,
  StubDnsVerifier,
  StubDkimKeyGenerator,
  NodeDnsVerifier,
  NodeDkimKeyGenerator,
  SystemClock,
  FileUserRepository,
  FileOrgUnitRepository,
  FileDomainRepository,
};

export interface IdentityDirectory {
  service: IdentityService;
  dns: StubDnsVerifier;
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
  const deps: IdentityServiceDeps = {
    users: overrides.users ?? new InMemoryUserRepository(),
    orgUnits: overrides.orgUnits ?? new InMemoryOrgUnitRepository(),
    domains: overrides.domains ?? new InMemoryDomainRepository(),
    dns,
    dkim: overrides.dkim ?? new StubDkimKeyGenerator(),
    mailDns: overrides.mailDns ?? DEFAULT_MAIL_DNS_CONFIG,
    clock: overrides.clock ?? new SystemClock(),
  };
  return { service: new IdentityService(deps), dns, deps };
}

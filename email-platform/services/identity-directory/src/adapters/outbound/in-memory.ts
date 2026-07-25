import type { OrganizationId, OrgUnitId, UserId } from '@email-platform/domain-core';
import { isSuperAdmin, type User } from '../../domain/user';
import type { OrgUnit } from '../../domain/org-unit';
import type { DomainRegistration } from '../../domain/domain-registration';
import type { Organization } from '../../domain/organization';
import type {
  Clock,
  DkimKeyGeneratorPort,
  DkimKeyPair,
  DnsVerifierPort,
  DomainRepository,
  IdGenerator,
  OrganizationRepository,
  OrgDocumentBlobStore,
  OrgUnitRepository,
  UserRepository,
} from '../../ports/outbound/repositories';
import type {
  DomainConnectSettings,
  DomainConnectSettingsPort,
} from '../../ports/outbound/domain-connect';

export class InMemoryUserRepository implements UserRepository {
  private readonly byId = new Map<UserId, User>();

  async save(user: User): Promise<void> {
    this.byId.set(user.id, user);
  }
  async findById(id: UserId): Promise<User | null> {
    return this.byId.get(id) ?? null;
  }
  async findByEmail(email: string): Promise<User | null> {
    const lower = email.toLowerCase();
    for (const u of this.byId.values()) if (u.email.toLowerCase() === lower) return u;
    return null;
  }
  async list(): Promise<User[]> {
    return [...this.byId.values()];
  }
  async countSuperAdmins(): Promise<number> {
    let n = 0;
    for (const u of this.byId.values()) if (isSuperAdmin(u)) n++;
    return n;
  }
}

export class InMemoryOrgUnitRepository implements OrgUnitRepository {
  private readonly byId = new Map<OrgUnitId, OrgUnit>();
  async save(unit: OrgUnit): Promise<void> {
    this.byId.set(unit.id, unit);
  }
  async get(id: OrgUnitId): Promise<OrgUnit | null> {
    return this.byId.get(id) ?? null;
  }
  async all(): Promise<OrgUnit[]> {
    return [...this.byId.values()];
  }
}

export class InMemoryDomainRepository implements DomainRepository {
  private readonly byDomain = new Map<string, DomainRegistration>();
  async save(reg: DomainRegistration): Promise<void> {
    this.byDomain.set(reg.domain, reg);
  }
  async get(domain: string): Promise<DomainRegistration | null> {
    return this.byDomain.get(domain.toLowerCase()) ?? null;
  }
  async all(): Promise<DomainRegistration[]> {
    return [...this.byDomain.values()];
  }
}

/** Holds the deployment's organisations in memory, keyed by id (empty until the first save). */
export class InMemoryOrganizationRepository implements OrganizationRepository {
  private readonly byId = new Map<OrganizationId, Organization>();
  async save(org: Organization): Promise<void> {
    this.byId.set(org.id, org);
  }
  async get(id: OrganizationId): Promise<Organization | null> {
    return this.byId.get(id) ?? null;
  }
  async all(): Promise<Organization[]> {
    return [...this.byId.values()];
  }
  async remove(id: OrganizationId): Promise<void> {
    this.byId.delete(id);
  }
}

/** In-memory org-document blob store (a Map keyed by document id). Used by tests + zero-config. */
export class InMemoryOrgDocumentBlobStore implements OrgDocumentBlobStore {
  private readonly blobs = new Map<string, Uint8Array>();
  async put(id: string, bytes: Uint8Array): Promise<void> {
    this.blobs.set(id, bytes);
  }
  async get(id: string): Promise<Uint8Array | null> {
    return this.blobs.get(id) ?? null;
  }
  async delete(id: string): Promise<void> {
    this.blobs.delete(id);
  }
}

/** A controllable fake DNS zone so domain verification is testable without real DNS. */
export class StubDnsVerifier implements DnsVerifierPort {
  private readonly txt = new Map<string, string[]>();
  private readonly mx = new Map<string, Array<{ exchange: string; priority: number }>>();
  private readonly ns = new Map<string, string[]>();

  publishTxt(name: string, value: string): void {
    const key = name.toLowerCase();
    this.txt.set(key, [...(this.txt.get(key) ?? []), value]);
  }
  publishMx(name: string, exchange: string, priority: number): void {
    const key = name.toLowerCase();
    this.mx.set(key, [...(this.mx.get(key) ?? []), { exchange, priority }]);
  }
  publishNs(name: string, hosts: string[]): void {
    this.ns.set(name.toLowerCase(), [...hosts]);
  }
  async hasTxtRecord(name: string, value: string): Promise<boolean> {
    return (this.txt.get(name.toLowerCase()) ?? []).includes(value);
  }
  async txtRecords(name: string): Promise<string[]> {
    return [...(this.txt.get(name.toLowerCase()) ?? [])];
  }
  async mxRecords(name: string): Promise<Array<{ exchange: string; priority: number }>> {
    return [...(this.mx.get(name.toLowerCase()) ?? [])];
  }
  async nsRecords(name: string): Promise<string[]> {
    return [...(this.ns.get(name.toLowerCase()) ?? [])];
  }
}

/** Controllable Domain Connect discovery for tests — no real DNS or HTTP involved. */
export class InMemoryDomainConnectSettings implements DomainConnectSettingsPort {
  private readonly byDomain = new Map<string, DomainConnectSettings>();
  private readonly templates = new Set<string>();

  setSettings(domain: string, settings: DomainConnectSettings): void {
    this.byDomain.set(domain.toLowerCase(), settings);
  }
  setTemplateSupport(urlAPI: string, providerId: string, serviceId: string): void {
    this.templates.add(`${urlAPI}|${providerId}|${serviceId}`);
  }
  async fetchSettings(domain: string): Promise<DomainConnectSettings | null> {
    return this.byDomain.get(domain.toLowerCase()) ?? null;
  }
  async checkTemplateSupport(
    urlAPI: string,
    providerId: string,
    serviceId: string,
  ): Promise<boolean> {
    return this.templates.has(`${urlAPI}|${providerId}|${serviceId}`);
  }
}

/** Deterministic DKIM keys for tests — never used in production. */
export class StubDkimKeyGenerator implements DkimKeyGeneratorPort {
  async generate(selector: string): Promise<DkimKeyPair> {
    return {
      selector,
      publicKey: 'STUBPUBLICKEYBASE64',
      privateKey: '-----BEGIN PRIVATE KEY-----\nSTUB\n-----END PRIVATE KEY-----',
    };
  }
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

/** Deterministic, sequential id generator for tests + zero-config wiring (`<prefix>-<n>`). */
export class SequentialIds implements IdGenerator {
  private readonly counters = new Map<string, number>();
  next(prefix = 'id'): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

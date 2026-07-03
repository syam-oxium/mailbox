import {
  EmailAddress,
  DomainName,
  newId,
  ConflictError,
  NotFoundError,
  PermissionDeniedError,
  ValidationError,
  type UserId,
  type OrgUnitId,
} from '@email-platform/domain-core';
import { randomToken } from '@email-platform/crypto';
import { can } from '@email-platform/authn';
import type { Role } from '@email-platform/contracts';
import { type User, requiresPhishingResistant2sv } from '../domain/user';
import { type OrgUnit, wouldCreateCycle } from '../domain/org-unit';
import { type DomainRegistration, verificationTxtRecord } from '../domain/domain-registration';
import {
  requiredDnsRecords,
  gradeTxt,
  gradeMx,
  type MailDnsConfig,
  type RequiredDnsRecord,
  type CheckedDnsRecord,
} from '../domain/dns-records';
import { assertCanBootstrap, type GenesisRequest } from '../domain/genesis';
import type {
  Clock,
  DkimKeyGeneratorPort,
  DnsVerifierPort,
  DomainRepository,
  OrgUnitRepository,
  UserRepository,
} from '../ports/outbound/repositories';

export interface IdentityServiceDeps {
  users: UserRepository;
  orgUnits: OrgUnitRepository;
  domains: DomainRepository;
  dns: DnsVerifierPort;
  dkim: DkimKeyGeneratorPort;
  mailDns: MailDnsConfig;
  clock: Clock;
}

export interface Actor {
  userId: string;
  roles: Role[];
}

function assert(condition: boolean, makeError: () => Error): asserts condition {
  if (!condition) throw makeError();
}

export class IdentityService {
  constructor(private readonly deps: IdentityServiceDeps) {}

  /** UI-ADM-005 / SYS-FND genesis. The first account becomes the root of trust. */
  async bootstrapGenesis(req: GenesisRequest): Promise<User> {
    const email = EmailAddress.parse(req.email);
    if (!email.ok) throw email.error;
    const count = await this.deps.users.countSuperAdmins();
    assertCanBootstrap(count, req);

    const user: User = {
      id: newId<'UserId'>(),
      email: email.value.toString(),
      displayName: req.displayName,
      roles: ['super_admin'],
      orgUnitId: null,
      status: 'active',
      phishingResistant2sv: req.phishingResistant2sv,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.users.save(user);
    return user;
  }

  async genesisCompleted(): Promise<boolean> {
    return (await this.deps.users.countSuperAdmins()) > 0;
  }

  /** Any existing super-admin may elevate another account (grantable role, Doc-1 §2.3). */
  async grantSuperAdmin(actor: Actor, targetUserId: UserId): Promise<User> {
    assert(
      can(actor.roles, 'admin.roles.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const user = await this.deps.users.findById(targetUserId);
    assert(!!user, () => new NotFoundError('User not found'));
    if (!user.phishingResistant2sv) {
      throw new ConflictError('Cannot grant super-admin without phishing-resistant 2SV enrolled.');
    }
    const updated: User = {
      ...user,
      roles: [...new Set<Role>([...user.roles, 'super_admin'])],
    };
    await this.deps.users.save(updated);
    return updated;
  }

  async createUser(
    actor: Actor,
    input: { email: string; displayName: string; roles: Role[]; orgUnitId?: OrgUnitId },
  ): Promise<User> {
    assert(
      can(actor.roles, 'admin.users.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const email = EmailAddress.parse(input.email);
    if (!email.ok) throw email.error;
    const existing = await this.deps.users.findByEmail(email.value.toString());
    assert(!existing, () => new ConflictError('A user with that address already exists'));

    if (requiresPhishingResistant2sv(input.roles)) {
      // Admin roles created here start without 2SV and must enrol before first sign-in.
    }
    const user: User = {
      id: newId<'UserId'>(),
      email: email.value.toString(),
      displayName: input.displayName,
      roles: input.roles.length > 0 ? input.roles : ['user'],
      orgUnitId: input.orgUnitId ?? null,
      status: 'active',
      phishingResistant2sv: false,
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.users.save(user);
    return user;
  }

  async suspendUser(actor: Actor, userId: UserId): Promise<User> {
    assert(
      can(actor.roles, 'admin.users.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const user = await this.deps.users.findById(userId);
    assert(!!user, () => new NotFoundError('User not found'));
    const updated: User = { ...user, status: 'suspended' };
    await this.deps.users.save(updated);
    return updated;
  }

  async listUsers(): Promise<User[]> {
    return this.deps.users.list();
  }

  async createOrgUnit(
    actor: Actor,
    input: { name: string; parentId?: OrgUnitId },
  ): Promise<OrgUnit> {
    assert(
      can(actor.roles, 'admin.users.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    if (input.name.trim() === '') throw new ValidationError('OU name is required');
    if (input.parentId) {
      const parent = await this.deps.orgUnits.get(input.parentId);
      assert(!!parent, () => new NotFoundError('Parent OU not found'));
    }
    const unit: OrgUnit = {
      id: newId<'OrgUnitId'>(),
      name: input.name,
      parentId: input.parentId ?? null,
    };
    await this.deps.orgUnits.save(unit);
    return unit;
  }

  async moveOrgUnit(actor: Actor, id: OrgUnitId, newParent: OrgUnitId): Promise<OrgUnit> {
    assert(
      can(actor.roles, 'admin.users.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const all = await this.deps.orgUnits.all();
    const map = new Map<OrgUnitId, OrgUnit>(all.map((u) => [u.id, u]));
    const unit = map.get(id);
    assert(!!unit, () => new NotFoundError('OU not found'));
    assert(map.has(newParent), () => new NotFoundError('New parent OU not found'));
    if (wouldCreateCycle(map, id, newParent)) {
      throw new ConflictError('Moving this OU would create a cycle');
    }
    const updated: OrgUnit = { ...unit, parentId: newParent };
    await this.deps.orgUnits.save(updated);
    return updated;
  }

  /** SYS-FND-001: mint a verification token; owner publishes TXT; our verifier confirms. */
  async startDomainVerification(actor: Actor, domain: string): Promise<DomainRegistration> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const parsed = DomainName.parse(domain);
    if (!parsed.ok) throw parsed.error;
    // Idempotent: re-registering an existing domain returns the SAME token + DKIM key rather than
    // rotating them. Rotation would silently invalidate the records the owner already published in
    // DNS, producing a perpetual "token keeps changing / mismatch" loop.
    const existing = await this.deps.domains.get(parsed.value.value);
    if (existing) return existing;
    const dkim = await this.deps.dkim.generate(this.deps.mailDns.dkimSelector);
    const reg: DomainRegistration = {
      domain: parsed.value.value,
      token: randomToken(16),
      status: 'pending',
      verifiedAt: null,
      dkim,
    };
    await this.deps.domains.save(reg);
    return reg;
  }

  /** SYS-FND-001: the full deliverability record set (verification + MX + SPF + DKIM + DMARC). */
  private recordsFor(reg: DomainRegistration): RequiredDnsRecord[] {
    return requiredDnsRecords(
      {
        domain: reg.domain,
        verificationToken: reg.token,
        dkimSelector: reg.dkim.selector,
        dkimPublicKey: reg.dkim.publicKey,
      },
      this.deps.mailDns,
    );
  }

  async dnsRecords(actor: Actor, domain: string): Promise<RequiredDnsRecord[]> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const reg = await this.deps.domains.get(domain);
    assert(!!reg, () => new NotFoundError('Domain registration not found'));
    return this.recordsFor(reg);
  }

  /**
   * Live-check every required record against real DNS and grade it (verified / not_propagated /
   * mismatch). When the verification TXT is confirmed, the domain flips to verified and is persisted.
   */
  async checkDnsRecords(
    actor: Actor,
    domain: string,
  ): Promise<{
    registration: DomainRegistration;
    records: CheckedDnsRecord[];
    allVerified: boolean;
  }> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    let reg = await this.deps.domains.get(domain);
    assert(!!reg, () => new NotFoundError('Domain registration not found'));

    const records: CheckedDnsRecord[] = [];
    for (const record of this.recordsFor(reg)) {
      if (record.type === 'MX') {
        const observed = await this.deps.dns.mxRecords(record.fqdn);
        records.push({ ...record, status: gradeMx(record.value, observed) });
      } else {
        const observed = await this.deps.dns.txtRecords(record.fqdn);
        records.push({ ...record, status: gradeTxt(record, observed) });
      }
    }

    const verificationOk = records.some(
      (r) => r.kind === 'verification' && r.status === 'verified',
    );
    if (verificationOk && reg.status !== 'verified') {
      reg = { ...reg, status: 'verified', verifiedAt: this.deps.clock.now().toISOString() };
      await this.deps.domains.save(reg);
    }

    const allVerified = records.every((r) => r.status === 'verified');
    return { registration: reg, records, allVerified };
  }

  async listDomains(actor: Actor): Promise<DomainRegistration[]> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    return this.deps.domains.all();
  }

  async checkDomainVerification(actor: Actor, domain: string): Promise<DomainRegistration> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const reg = await this.deps.domains.get(domain);
    assert(!!reg, () => new NotFoundError('Domain registration not found'));
    if (reg.status === 'verified') return reg;
    const txt = verificationTxtRecord(reg);
    const present = await this.deps.dns.hasTxtRecord(txt.name, txt.value);
    if (present) {
      const verified: DomainRegistration = {
        ...reg,
        status: 'verified',
        verifiedAt: this.deps.clock.now().toISOString(),
      };
      await this.deps.domains.save(verified);
      return verified;
    }
    return reg;
  }
}

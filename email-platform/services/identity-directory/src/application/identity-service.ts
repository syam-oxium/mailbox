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
  type OrganizationId,
} from '@email-platform/domain-core';
import { randomToken } from '@email-platform/crypto';
import { can } from '@email-platform/authn';
import type { Role } from '@email-platform/contracts';
import { type User, requiresPhishingResistant2sv } from '../domain/user';
import { type OrgUnit, wouldCreateCycle } from '../domain/org-unit';
import {
  domainOrgId,
  verificationTxtRecord,
  type DomainRegistration,
} from '../domain/domain-registration';
import {
  requiredDnsRecords,
  gradeTxt,
  gradeMx,
  type MailDnsConfig,
  type RequiredDnsRecord,
  type CheckedDnsRecord,
} from '../domain/dns-records';
import { assertCanBootstrap, type GenesisRequest } from '../domain/genesis';
import { detectProviderFromNs, type DnsProviderInfo } from '../domain/dns-provider';
import {
  DEFAULT_ORGANIZATION_ID,
  defaultOrganization,
  normalizeWebsite,
  withOrganizationDefaults,
  type Organization,
  type OrgDocument,
} from '../domain/organization';
import type {
  Clock,
  DkimKeyGeneratorPort,
  DnsVerifierPort,
  DomainRepository,
  IdGenerator,
  OrganizationRepository,
  OrgDocumentBlobStore,
  OrgUnitRepository,
  UserRepository,
} from '../ports/outbound/repositories';
import type {
  DomainConnectSettings,
  DomainConnectSettingsPort,
} from '../ports/outbound/domain-connect';

export interface IdentityServiceDeps {
  users: UserRepository;
  orgUnits: OrgUnitRepository;
  domains: DomainRepository;
  dns: DnsVerifierPort;
  domainConnect: DomainConnectSettingsPort;
  dkim: DkimKeyGeneratorPort;
  mailDns: MailDnsConfig;
  organizations: OrganizationRepository;
  orgDocuments: OrgDocumentBlobStore;
  ids: IdGenerator;
  clock: Clock;
}

/** What we could learn about who manages a domain's DNS (all signals best-effort). */
export interface DnsProviderDetection {
  provider: DnsProviderInfo | null;
  domainConnect: DomainConnectSettings | null;
  nsHosts: string[];
}

export interface Actor {
  userId: string;
  roles: Role[];
}

function assert(condition: boolean, makeError: () => Error): asserts condition {
  if (!condition) throw makeError();
}

/**
 * Domain Connect settings, when present, take precedence over the static NS table: the provider
 * itself told us its name and where its DNS console lives, which beats our best-effort deep links.
 */
function overlayDomainConnect(
  fromTable: DnsProviderInfo | null,
  dc: DomainConnectSettings | null,
): DnsProviderInfo | null {
  if (!dc) return fromTable;
  const controlPanel = dc.urlControlPanel;
  return {
    id: fromTable?.id ?? dc.providerId,
    displayName: dc.providerName ?? fromTable?.displayName ?? dc.providerId,
    dnsManagementUrl: (domain: string) =>
      controlPanel ?? fromTable?.dnsManagementUrl(domain) ?? `https://${dc.providerId}`,
    supportsDomainConnect: true,
  };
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
      // The genesis admin sets their own password during setup — no forced change on first login.
      mustChangePassword: false,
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
    input: {
      email: string;
      displayName: string;
      roles: Role[];
      orgUnitId?: OrgUnitId;
      designation?: string;
    },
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
    const designation = input.designation?.trim();
    const user: User = {
      id: newId<'UserId'>(),
      email: email.value.toString(),
      displayName: input.displayName,
      roles: input.roles.length > 0 ? input.roles : ['user'],
      orgUnitId: input.orgUnitId ?? null,
      status: 'active',
      phishingResistant2sv: false,
      // Admin-provisioned accounts always start with a temporary password the user must replace.
      mustChangePassword: true,
      // Omit the field entirely when blank so legacy/no-designation records stay identical.
      ...(designation ? { designation } : {}),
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

  /**
   * Admin-driven toggle of the forced-password-change flag (mirrors suspendUser). A "reset" issues a
   * fresh temp password and calls this with `true` to force the user to change it again on next login.
   */
  async setMustChangePassword(actor: Actor, userId: UserId, value: boolean): Promise<User> {
    assert(
      can(actor.roles, 'admin.users.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const user = await this.deps.users.findById(userId);
    assert(!!user, () => new NotFoundError('User not found'));
    const updated: User = { ...user, mustChangePassword: value };
    await this.deps.users.save(updated);
    return updated;
  }

  /**
   * Self-serve completion of a forced password change: clears the flag after the caller has already
   * updated the credential. Identity was proven by the caller's own session, so no role guard is
   * needed here — the userId is the signed-in user's own id.
   */
  async completePasswordChange(userId: UserId): Promise<User> {
    const user = await this.deps.users.findById(userId);
    assert(!!user, () => new NotFoundError('User not found'));
    const updated: User = { ...user, mustChangePassword: false };
    await this.deps.users.save(updated);
    return updated;
  }

  async listUsers(): Promise<User[]> {
    return this.deps.users.list();
  }

  /**
   * Open read (like listUsers): every deployment has at least the implicit default organisation,
   * which appears here even before its first save. Default first, then oldest-first — a stable
   * order for the admin list and pickers.
   */
  async listOrganizations(): Promise<Organization[]> {
    // Normalize on read: records persisted before a field existed (e.g. welcome email) read back
    // complete, mirroring what the legacy single-profile reader always did.
    const stored = (await this.deps.organizations.all()).map(withOrganizationDefaults);
    const withDefault = stored.some((o) => o.id === DEFAULT_ORGANIZATION_ID)
      ? stored
      : [defaultOrganization(), ...stored];
    return [...withDefault].sort((a, b) => {
      if (a.id === DEFAULT_ORGANIZATION_ID) return -1;
      if (b.id === DEFAULT_ORGANIZATION_ID) return 1;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }

  /** Open read: one organisation by id. The default organisation always resolves (lazily). */
  async getOrganization(id: OrganizationId = DEFAULT_ORGANIZATION_ID): Promise<Organization> {
    const stored = await this.deps.organizations.get(id);
    if (stored) return withOrganizationDefaults(stored);
    if (id === DEFAULT_ORGANIZATION_ID) return defaultOrganization();
    throw new NotFoundError('Organisation not found');
  }

  /**
   * Open read: the organisation a mail domain belongs to — how webmail resolves the sender's org
   * identity (name, signature template, documents). Unregistered domains and registrations from
   * before multi-org resolve to the default organisation; a dangling org reference degrades to the
   * default profile rather than failing mail chrome.
   */
  async organizationForDomain(domain: string): Promise<Organization> {
    const reg = await this.deps.domains.get(domain);
    const orgId = reg ? domainOrgId(reg) : DEFAULT_ORGANIZATION_ID;
    const stored = await this.deps.organizations.get(orgId);
    return stored ? withOrganizationDefaults(stored) : this.getOrganization();
  }

  /** Create an additional organisation alongside the default one (guarded: mail-policy managers). */
  async createOrganization(
    actor: Actor,
    input: { name: string; website?: string },
  ): Promise<Organization> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    if (input.name.trim() === '') throw new ValidationError('Organisation name is required');
    const org: Organization = {
      id: newId<'OrganizationId'>(),
      name: input.name.trim(),
      website: normalizeWebsite(input.website ?? ''),
      documents: [],
      signatureTemplate: '',
      welcomeEnabled: true,
      welcomeSubject: '',
      welcomeTemplate: '',
      createdAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.organizations.save(org);
    return org;
  }

  /**
   * Delete an organisation and its document blobs (guarded: mail-policy managers). Two invariants
   * keep tenancy resolvable: the default organisation can never be deleted (it is the fallback
   * every unassigned/legacy domain and user resolves to), and an organisation with domains still
   * assigned must have them moved or the delete is refused — so no domain is ever left pointing at
   * a missing organisation.
   */
  async deleteOrganization(actor: Actor, orgId: OrganizationId): Promise<void> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    if (orgId === DEFAULT_ORGANIZATION_ID) {
      throw new ConflictError('The default organisation cannot be deleted.');
    }
    const org = await this.deps.organizations.get(orgId);
    assert(!!org, () => new NotFoundError('Organisation not found'));
    const assigned = (await this.deps.domains.all()).filter((d) => domainOrgId(d) === orgId);
    if (assigned.length > 0) {
      throw new ConflictError(
        `This organisation still has ${assigned.length} domain${assigned.length === 1 ? '' : 's'} ` +
          `assigned (${assigned.map((d) => d.domain).join(', ')}). Move them to another ` +
          `organisation first.`,
      );
    }
    for (const doc of org.documents) {
      await this.deps.orgDocuments.delete(doc.id);
    }
    await this.deps.organizations.remove(orgId);
  }

  /**
   * Move a registered domain to another organisation (guarded: mail-policy managers). The domain's
   * users pick up the new organisation's identity (name, signature template, documents) on their
   * next webmail resolve — tokens and DKIM material are untouched.
   */
  async assignDomainOrganization(
    actor: Actor,
    domain: string,
    orgId: OrganizationId,
  ): Promise<DomainRegistration> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const reg = await this.deps.domains.get(domain);
    assert(!!reg, () => new NotFoundError('Domain registration not found'));
    // Rejects an unknown organisation (the default one always resolves).
    const org = await this.getOrganization(orgId);
    const updated: DomainRegistration = { ...reg, orgId: org.id };
    await this.deps.domains.save(updated);
    return updated;
  }

  /**
   * Update an organisation's name + website (guarded: mail-policy managers). Website is normalized.
   * The signature template is optional: when omitted the existing value is left untouched (read-
   * modify-write), so a name/website edit never wipes the template and vice-versa. Welcome-email
   * settings have their own write path (updateWelcomeSettings) and are never touched here.
   */
  async updateOrganization(
    actor: Actor,
    orgId: OrganizationId,
    input: { name: string; website?: string; signatureTemplate?: string },
  ): Promise<Organization> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    if (input.name.trim() === '') throw new ValidationError('Organisation name is required');
    const current = await this.getOrganization(orgId);
    const updated: Organization = {
      ...current,
      name: input.name.trim(),
      website: normalizeWebsite(input.website ?? ''),
      signatureTemplate: input.signatureTemplate ?? current.signatureTemplate,
      // First save of the implicit default organisation stamps its creation time.
      createdAt: current.createdAt || this.deps.clock.now().toISOString(),
    };
    await this.deps.organizations.save(updated);
    return updated;
  }

  /**
   * Update an organisation's welcome-email settings (guarded: mail-policy managers). A separate
   * write path from updateOrganization ON PURPOSE: it must not require a name — the fresh-install
   * default organisation is unnamed, and disabling or customising its welcome mail has to work
   * before the org profile is filled in. Name, website, signature, and documents are untouched.
   */
  async updateWelcomeSettings(
    actor: Actor,
    orgId: OrganizationId,
    input: { welcomeEnabled: boolean; welcomeSubject: string; welcomeTemplate: string },
  ): Promise<Organization> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const current = await this.getOrganization(orgId);
    const updated: Organization = {
      ...current,
      welcomeEnabled: input.welcomeEnabled,
      welcomeSubject: input.welcomeSubject,
      welcomeTemplate: input.welcomeTemplate,
      // First save of the implicit default organisation stamps its creation time.
      createdAt: current.createdAt || this.deps.clock.now().toISOString(),
    };
    await this.deps.organizations.save(updated);
    return updated;
  }

  /** Store document bytes + append its metadata to the organisation (guarded). */
  async addOrgDocument(
    actor: Actor,
    orgId: OrganizationId,
    input: { filename: string; contentType: string; bytes: Uint8Array },
  ): Promise<OrgDocument> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const current = await this.getOrganization(orgId);
    const doc: OrgDocument = {
      // Random (not sequential): document metadata + blobs are DURABLE, and a sequential counter
      // resets on every restart — a reused id would silently overwrite another document's blob
      // (and, with multi-org, could cross organisations). Legacy 'doc-N' ids keep resolving; only
      // newly minted ids change shape.
      id: `doc-${newId<'OrgDocId'>()}`,
      filename: input.filename,
      contentType: input.contentType,
      sizeBytes: input.bytes.length,
      uploadedAt: this.deps.clock.now().toISOString(),
    };
    await this.deps.orgDocuments.put(doc.id, input.bytes);
    const updated: Organization = {
      ...current,
      documents: [...current.documents, doc],
      createdAt: current.createdAt || this.deps.clock.now().toISOString(),
    };
    await this.deps.organizations.save(updated);
    return doc;
  }

  /** Remove one of the organisation's documents — bytes + metadata (guarded). No-op if unknown. */
  async removeOrgDocument(actor: Actor, orgId: OrganizationId, id: string): Promise<void> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const current = await this.getOrganization(orgId);
    // Ownership check BEFORE touching bytes: the id is caller-supplied, and unlinking first would
    // let a delete aimed at one organisation destroy a document that belongs to another (or, with
    // a hostile id, reach outside the document store entirely).
    if (!current.documents.some((d) => d.id === id)) return;
    await this.deps.orgDocuments.delete(id);
    const updated: Organization = {
      ...current,
      documents: current.documents.filter((d) => d.id !== id),
      createdAt: current.createdAt || this.deps.clock.now().toISOString(),
    };
    await this.deps.organizations.save(updated);
  }

  /**
   * Open read: fetch a document's metadata + bytes by id. When `withinOrgId` is given the document
   * must belong to THAT organisation — the webmail attach path passes the sender's organisation so
   * one tenant's users can never fetch another tenant's documents by supplying ids. Returns null
   * if the metadata, the ownership, or the bytes are missing.
   */
  async getOrgDocument(
    id: string,
    withinOrgId?: OrganizationId,
  ): Promise<{ meta: OrgDocument; bytes: Uint8Array } | null> {
    const orgs = await this.listOrganizations();
    const owner = orgs.find((o) => o.documents.some((d) => d.id === id));
    if (!owner) return null;
    if (withinOrgId && owner.id !== withinOrgId) return null;
    const meta = owner.documents.find((d) => d.id === id)!;
    const bytes = await this.deps.orgDocuments.get(id);
    if (!bytes) return null;
    return { meta, bytes };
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
  async startDomainVerification(
    actor: Actor,
    domain: string,
    orgId: OrganizationId = DEFAULT_ORGANIZATION_ID,
  ): Promise<DomainRegistration> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const parsed = DomainName.parse(domain);
    if (!parsed.ok) throw parsed.error;
    // Rejects an unknown organisation up front (the default one always resolves).
    const org = await this.getOrganization(orgId);
    // Idempotent: re-registering an existing domain returns the SAME token + DKIM key rather than
    // rotating them. Rotation would silently invalidate the records the owner already published in
    // DNS, producing a perpetual "token keeps changing / mismatch" loop. The existing organisation
    // assignment is kept for the same reason — re-adding is never a silent reassignment.
    const existing = await this.deps.domains.get(parsed.value.value);
    if (existing) return existing;
    const dkim = await this.deps.dkim.generate(this.deps.mailDns.dkimSelector);
    const reg: DomainRegistration = {
      domain: parsed.value.value,
      orgId: org.id,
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
    // Every exchange we issue — so a sibling platform MX is never graded as a foreign conflict.
    const platformMxHosts = this.deps.mailDns.mx.map((m) => m.host);
    for (const record of this.recordsFor(reg)) {
      if (record.type === 'MX') {
        const observed = await this.deps.dns.mxRecords(record.fqdn);
        records.push({ ...record, ...gradeMx(record.value, observed, platformMxHosts) });
      } else {
        const observed = await this.deps.dns.txtRecords(record.fqdn);
        records.push({ ...record, ...gradeTxt(record, observed) });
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

  /**
   * Detect who manages this domain's DNS so the console can deep-link the owner into the right
   * editor. Two independent signals are gathered in parallel — the NS-suffix table and Domain
   * Connect discovery — and either may fail without failing the other (Promise.allSettled).
   */
  async detectDnsProvider(actor: Actor, domain: string): Promise<DnsProviderDetection> {
    assert(
      can(actor.roles, 'admin.mail_policy.manage'),
      () => new PermissionDeniedError('Not permitted'),
    );
    const parsed = DomainName.parse(domain);
    if (!parsed.ok) throw parsed.error;
    const name = parsed.value.value;

    const [nsResult, dcResult] = await Promise.allSettled([
      this.deps.dns.nsRecords(name),
      this.deps.domainConnect.fetchSettings(name),
    ]);
    const nsHosts = nsResult.status === 'fulfilled' ? nsResult.value : [];
    const domainConnect = dcResult.status === 'fulfilled' ? dcResult.value : null;
    const provider = overlayDomainConnect(detectProviderFromNs(nsHosts), domainConnect);
    return { provider, domainConnect, nsHosts };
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

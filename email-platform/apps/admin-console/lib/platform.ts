import { tmpdir } from 'node:os';
import {
  createIdentityDirectory,
  NodeDnsVerifier,
  NodeDkimKeyGenerator,
  HttpDomainConnectSettings,
  readMailDnsConfig,
  FileUserRepository,
  FileOrgUnitRepository,
  FileDomainRepository,
  fileOrganizationAdapters,
  type IdentityDirectory,
} from '@email-platform/identity-directory';
import { createAdminControlPlane, AdminControlPlane } from '@email-platform/admin-control-plane';
import { createSecurityAccess, SecurityAccessService } from '@email-platform/security-access';
import {
  createInboundSecurity,
  InboundSecurityService,
  DEFAULT_PIPELINE_CONFIG,
} from '@email-platform/inbound-security';
import {
  createComplianceArchival,
  ComplianceArchivalService,
} from '@email-platform/compliance-archival';
import { createDeliverability, DeliverabilityService } from '@email-platform/deliverability';
import { createReputation, ReputationService } from '@email-platform/reputation';
import {
  SessionStore,
  FileCredentialStore,
  InMemoryCredentialStore,
  type CredentialStore,
} from '@email-platform/authn';
import { FileAttachmentBlobStore, type AttachmentBlobStore } from '@email-platform/mailbox';
import {
  createDrive,
  DriveService,
  FileDriveBlobStore,
  FileDriveRepo,
  FileDriveShareStore,
  FileQuotaOverrideStore,
  StatfsDiskMonitor,
  type OrgDirectory as DriveOrgDirectory,
} from '@email-platform/drive';

/**
 * In-process composition root for the admin console (the in-memory deployment profile). Held on
 * globalThis so it survives Next's dev HMR. A production build swaps the service adapters for
 * Postgres/DNS-backed ones; the UI is unchanged.
 */
interface Platform {
  identity: IdentityDirectory;
  admin: AdminControlPlane;
  security: SecurityAccessService;
  inbound: InboundSecurityService;
  compliance: ComplianceArchivalService;
  deliverability: DeliverabilityService;
  reputation: ReputationService;
  sessions: SessionStore;
  credentials: CredentialStore;
  blobs: AttachmentBlobStore;
  drive: DriveService;
  seeded: boolean;
}

const globalScope = globalThis as unknown as { __adminPlatform?: Platform };

function build(): Platform {
  // Persist domain registrations (ownership token + DKIM keypair) to disk when DOMAIN_STORE_PATH is
  // set, so they survive restarts/redeploys instead of rotating on every boot. Falls back to the
  // in-memory repo (unset ⇒ local dev / tests) with no behavior change.
  const domainStorePath = process.env.DOMAIN_STORE_PATH?.trim();
  // Persist admin identity (users + org units, hence the genesis super-admin) to disk when
  // IDENTITY_STORE_DIR is set, so the admin login survives restarts instead of resetting to the
  // first-run /genesis setup on every boot.
  const identityDir = process.env.IDENTITY_STORE_DIR?.trim();
  // Editor-image bytes for the company signature go to the SAME on-disk blob store webmail reads
  // from, so an admin-authored /api/images/<id> resolves to a real blob the outbound cid-embedding
  // path can inline on send. In prod (IDENTITY_STORE_DIR set) this MUST be /data/attachments to
  // match webmail; locally it falls back to a temp dir so uploads work without shared appdata.
  const attachmentDir =
    process.env.ATTACHMENT_STORE_DIR?.trim() ||
    (identityDir ? '/data/attachments' : `${tmpdir()}/threadmail-admin-images`);
  // Live resolver, shared by record grading (checkDnsRecords) and provider detection; Domain
  // Connect discovery (SYS-FND-001) rides the same resolver for its `_domainconnect` TXT probe.
  const dns = new NodeDnsVerifier();
  const identity = createIdentityDirectory({
    dns,
    domainConnect: new HttpDomainConnectSettings(dns),
    dkim: new NodeDkimKeyGenerator(),
    mailDns: readMailDnsConfig(),
    ...(domainStorePath ? { domains: new FileDomainRepository(domainStorePath) } : {}),
    ...(identityDir
      ? {
          users: new FileUserRepository(`${identityDir}/users.json`),
          orgUnits: new FileOrgUnitRepository(`${identityDir}/org-units.json`),
          // Org profile (name + website) and uploaded company documents persist under the same
          // shared data dir, so admin (writer) and webmail (reader) see one org identity.
          ...fileOrganizationAdapters(identityDir),
        }
      : {}),
  });
  // Drive storage management (same stores webmail writes): the admin console reads per-org usage
  // of the shared server pool (STORAGE_POOL_BYTES, default 50 GB divided between organisations)
  // and pins per-org quotas. Explicit DRIVE_STORE_DIR wins; otherwise co-locate with the shared
  // identity data dir — BOTH apps must resolve the same directory, like credentials.json.
  const driveOrgs: DriveOrgDirectory = {
    async orgIdForEmail(email) {
      try {
        return (await identity.service.organizationForDomain(email.split('@')[1] ?? '')).id;
      } catch {
        return 'org-default';
      }
    },
    async listOrgs() {
      try {
        const orgs = await identity.service.listOrganizations();
        return orgs.map((o) => ({ id: o.id, name: o.name.trim() || o.id }));
      } catch {
        return [{ id: 'org-default', name: 'Organisation' }];
      }
    },
  };
  const driveStoreDir =
    process.env.DRIVE_STORE_DIR?.trim() || (identityDir ? `${identityDir}/drive` : undefined);
  const drive = createDrive({
    orgs: driveOrgs,
    ...(driveStoreDir
      ? {
          repo: new FileDriveRepo(driveStoreDir),
          blobs: new FileDriveBlobStore(`${driveStoreDir}/blobs`),
          overrides: new FileQuotaOverrideStore(driveStoreDir),
          shares: new FileDriveShareStore(driveStoreDir),
          disk: new StatfsDiskMonitor(driveStoreDir),
        }
      : {}),
  });
  return {
    identity,
    admin: createAdminControlPlane(),
    security: createSecurityAccess().service,
    inbound: createInboundSecurity({
      config: DEFAULT_PIPELINE_CONFIG,
      // Static fallback only; the provider below is what release/deny actually consult.
      roster: { reviewers: [] },
      // Reviewer roster follows the live directory: every ACTIVE admin (keyed by EMAIL — the
      // server actions pass actor.email). A list frozen at build time would go stale the moment
      // an admin is added, and the old hardcoded ['admin@acme.com'] never matched any real
      // reviewer id, so release/deny always threw PermissionDenied.
      rosterProvider: async () => ({
        reviewers: (await identity.service.listUsers())
          .filter(
            (u) =>
              u.status === 'active' &&
              u.roles.some((r) => r === 'super_admin' || r === 'delegated_admin'),
          )
          .map((u) => u.email),
      }),
    }).service,
    compliance: createComplianceArchival().service,
    deliverability: createDeliverability(),
    reputation: createReputation(),
    sessions: new SessionStore(),
    // Password verifiers live next to identity in the shared data dir; admin writes them at
    // provisioning time and webmail reads them at login (both point at the same credentials.json).
    credentials: identityDir
      ? new FileCredentialStore(`${identityDir}/credentials.json`)
      : new InMemoryCredentialStore(),
    blobs: new FileAttachmentBlobStore(attachmentDir),
    drive: drive.service,
    seeded: false,
  };
}

export const platform: Platform =
  globalScope.__adminPlatform ?? (globalScope.__adminPlatform = build());

/** Seed a couple of quarantined messages so the review queue (UI-QUAR) is populated. */
export async function ensureSecuritySeeded(): Promise<void> {
  if (platform.seeded) return;
  platform.seeded = true;
  await platform.inbound.process({
    id: 'seed-spoof',
    from: 'ceo@acme-payroll.com',
    to: ['finance@acme.com'],
    subject: 'Urgent wire transfer request',
    body: 'Please send the bitcoin wire transfer now, act now, confidential.',
    auth: { spf: 'fail', dkim: 'fail', dmarc: 'fail', arc: 'none' },
    attachments: [],
  });
  await platform.inbound.process({
    id: 'seed-malware',
    from: 'invoices@unknown.io',
    to: ['ap@acme.com'],
    subject: 'Invoice attached',
    body: 'See attached invoice.',
    auth: { spf: 'pass', dkim: 'pass', dmarc: 'pass', arc: 'pass' },
    attachments: [{ filename: 'invoice.exe', sha256: 'abc123', sizeBytes: 4096 }],
  });

  // Seed deliverability telemetry + a warming plan for the dashboards (CAP-DEL/REP).
  platform.deliverability.ingest({
    stream: 'transactional',
    sent: 12000,
    delivered: 11940,
    bounced: 60,
    complaints: 6,
    dkimPass: 11940,
    spfPass: 11940,
    dmarcPass: 11940,
  });
  platform.deliverability.ingest({
    stream: 'bulk',
    sent: 50000,
    delivered: 49000,
    bounced: 1000,
    complaints: 180,
    dkimPass: 49000,
    spfPass: 48500,
    dmarcPass: 48000,
  });
  platform.reputation.planWarming(50, 100000, 14);
  platform.reputation.recordSample({ at: new Date(), complaintRate: 0.0008, score: 92 });
}

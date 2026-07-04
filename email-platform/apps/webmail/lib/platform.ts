import { cookies } from 'next/headers';
import {
  createIdentityDirectory,
  FileUserRepository,
  FileDomainRepository,
  type IdentityDirectory,
} from '@email-platform/identity-directory';
import {
  SessionStore,
  FileCredentialStore,
  InMemoryCredentialStore,
  type CredentialStore,
} from '@email-platform/authn';
import {
  createMailbox,
  createOutbound,
  MailboxService,
  InMemoryMailboxRepo,
  FileAttachmentBlobStore,
  FileMailboxRepo,
  type MailboxRepo,
  type AttachmentBlobStore,
  type OutboundPort,
  type DkimSignConfig,
} from '@email-platform/mailbox';
import {
  createSharedMailbox,
  SharedMailboxService,
  InProcessRealtime,
} from '@email-platform/shared-mailbox';
import { createCalendar, CalendarService } from '@email-platform/calendar';
import { createContacts, ContactsService, InMemoryDirectory } from '@email-platform/contacts';
import { S3AttachmentBlobStore } from './s3-blob-store';

/**
 * Composition root for webmail. Two profiles, chosen by env — no code fork:
 *  • PRODUCTION: real accounts come from the shared identity store (users.json, written by the admin
 *    console) with password login (credentials.json); each user gets their OWN durable mailbox
 *    (MAILBOX_STORE_DIR/<email>.json) and attachment bytes go to S3. Set SEED_DEMO_DATA=false.
 *  • DEMO (default, local): in-memory identity + a single seeded demo user (me@acme.com / demo1234).
 *
 * Shared, cross-user services live on globalThis (survive Next HMR). Per-user mailboxes are resolved
 * PER REQUEST from the session cookie via getters, so the many existing `platform.mailbox` /
 * `platform.repo` call sites keep working unchanged but now operate on the signed-in user's mailbox.
 */

const SESSION_COOKIE = 'ep_webmail_session';
const DEMO_OWNER = 'me@acme.com';
const DEMO_PASSWORD = 'demo1234';

interface Shared {
  identity: IdentityDirectory;
  sessions: SessionStore;
  credentials: CredentialStore;
  blobs: AttachmentBlobStore;
  outbound: OutboundPort;
  shared: SharedMailboxService;
  realtime: InProcessRealtime;
  calendar: CalendarService;
  contacts: ContactsService;
  directory: InMemoryDirectory;
  mailboxes: Map<string, { service: MailboxService; repo: MailboxRepo }>;
  mailboxStoreDir: string | undefined;
  sharedMailboxId: string;
  seeded: boolean;
}

function buildShared(): Shared {
  const s3Bucket = process.env.MEDIA_S3_BUCKET?.trim();
  const mailboxStoreDir = process.env.MAILBOX_STORE_DIR?.trim() || undefined;
  const blobs: AttachmentBlobStore = s3Bucket
    ? new S3AttachmentBlobStore({
        bucket: s3Bucket,
        region:
          process.env.MEDIA_S3_REGION?.trim() || process.env.AWS_REGION?.trim() || 'ap-southeast-2',
        prefix: process.env.MEDIA_S3_PREFIX?.trim() || 'attachments/',
      })
    : // No S3 bucket → keep attachment bytes durable on disk (survives restart, makes inbound
      // attachments deliverable) instead of RAM. Co-located with the mailbox store by default.
      new FileAttachmentBlobStore(
        process.env.ATTACHMENT_STORE_DIR?.trim() ||
          (mailboxStoreDir ? `${mailboxStoreDir}/../attachments` : '/data/attachments'),
      );

  const identityDir = process.env.IDENTITY_STORE_DIR?.trim();
  const domainStorePath = process.env.DOMAIN_STORE_PATH?.trim();
  const identity = createIdentityDirectory({
    ...(identityDir ? { users: new FileUserRepository(`${identityDir}/users.json`) } : {}),
    // Read access to the domains store (written by the admin console) so outbound can sign each
    // message with its From-domain's own DKIM key.
    ...(domainStorePath ? { domains: new FileDomainRepository(domainStorePath) } : {}),
  });

  // Per-domain DKIM: look the sending domain's key up from the shared domains store at send time.
  const dkimResolver = async (fromDomain: string): Promise<DkimSignConfig | null> => {
    const reg = await identity.deps.domains.get(fromDomain);
    if (!reg?.dkim?.privateKey) return null;
    return {
      domainName: reg.domain,
      keySelector: reg.dkim.selector,
      privateKey: reg.dkim.privateKey,
    };
  };
  const credentials: CredentialStore = identityDir
    ? new FileCredentialStore(`${identityDir}/credentials.json`)
    : new InMemoryCredentialStore();

  const smb = createSharedMailbox();
  const cal = createCalendar();
  const con = createContacts();
  return {
    identity,
    sessions: new SessionStore(),
    credentials,
    blobs,
    outbound: createOutbound(process.env, { dkimResolver }),
    shared: smb.service,
    realtime: smb.realtime,
    calendar: cal.service,
    contacts: con.service,
    directory: con.directory,
    mailboxes: new Map(),
    mailboxStoreDir,
    sharedMailboxId: '',
    seeded: false,
  };
}

const globalScope = globalThis as unknown as { __webmailShared?: Shared };
const shared: Shared = globalScope.__webmailShared ?? (globalScope.__webmailShared = buildShared());

/** Filesystem-safe per-mailbox filename. */
function safeName(email: string): string {
  return email.toLowerCase().replace(/[^a-z0-9._+-]/g, '_');
}

/** Get (or lazily create) the mailbox service + repo for one owner email. Durable when configured. */
export function mailboxFor(email: string): { service: MailboxService; repo: MailboxRepo } {
  const key = email.toLowerCase();
  let mb = shared.mailboxes.get(key);
  if (!mb) {
    const repo: MailboxRepo = shared.mailboxStoreDir
      ? new FileMailboxRepo(`${shared.mailboxStoreDir}/${safeName(key)}.json`)
      : new InMemoryMailboxRepo();
    const created = createMailbox({
      owner: key,
      repo,
      blobs: shared.blobs,
      outbound: shared.outbound,
    });
    mb = { service: created.service, repo };
    shared.mailboxes.set(key, mb);
  }
  return mb;
}

function currentEmail(): string | null {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return shared.sessions.verify(token)?.email ?? null;
}

function requireEmail(): string {
  const email = currentEmail();
  if (!email) throw new Error('No authenticated mailbox in the current request');
  return email;
}

interface Platform {
  identity: IdentityDirectory;
  sessions: SessionStore;
  credentials: CredentialStore;
  blobs: AttachmentBlobStore;
  shared: SharedMailboxService;
  realtime: InProcessRealtime;
  calendar: CalendarService;
  contacts: ContactsService;
  directory: InMemoryDirectory;
  /** The signed-in user's mailbox (resolved per request from the session). */
  readonly mailbox: MailboxService;
  readonly repo: MailboxRepo;
  readonly owner: string;
  readonly calendarId: string;
  sharedMailboxId: string;
  seeded: boolean;
}

export const platform: Platform = {
  identity: shared.identity,
  sessions: shared.sessions,
  credentials: shared.credentials,
  blobs: shared.blobs,
  shared: shared.shared,
  realtime: shared.realtime,
  calendar: shared.calendar,
  contacts: shared.contacts,
  directory: shared.directory,
  get mailbox() {
    return mailboxFor(requireEmail()).service;
  },
  get repo() {
    return mailboxFor(requireEmail()).repo;
  },
  get owner() {
    return currentEmail() ?? DEMO_OWNER;
  },
  get calendarId() {
    return `cal:${currentEmail() ?? DEMO_OWNER}`;
  },
  get sharedMailboxId() {
    return shared.sharedMailboxId;
  },
  set sharedMailboxId(v: string) {
    shared.sharedMailboxId = v;
  },
  get seeded() {
    return shared.seeded;
  },
  set seeded(v: boolean) {
    shared.seeded = v;
  },
};

const SEED = [
  {
    from: 'ada@partner.com',
    subject: 'Q3 roadmap review',
    body: 'Can we sync on the Q3 roadmap this week? I have a few ideas on sequencing.',
  },
  {
    from: 'billing@vendor.io',
    subject: 'Invoice #4821',
    body: 'Your invoice for June is attached. Payment is due in 30 days.',
  },
  {
    from: 'newsletter@frontend.dev',
    subject: 'This week in web',
    body: 'The latest on accessibility, performance, and design systems.',
  },
  {
    from: 'sam@acme.com',
    subject: 'Re: Offsite logistics',
    body: 'Booked the venue. Sending the agenda shortly.',
  },
];

// Tiny valid assets so the attachments feature is visible without composing (1×1 PNG + minimal PDF).
const TINY_PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
const MINIMAL_PDF = `%PDF-1.1
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /Resources << /Font << /F1 4 0 R >> >> /MediaBox [0 0 300 144] /Contents 5 0 R >>
endobj
4 0 obj
<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>
endobj
5 0 obj
<< /Length 52 >>
stream
BT /F1 16 Tf 20 100 Td (Design spec - Mailbox) Tj ET
endstream
endobj
trailer
<< /Root 1 0 R >>
%%EOF`;

function bytesFromBase64(b64: string): Uint8Array {
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

/**
 * DEMO seeding only. Skipped entirely in production (SEED_DEMO_DATA=false), where accounts are
 * provisioned by the admin console and mailboxes start empty. Idempotent against a durable mailbox
 * (won't duplicate on restart).
 */
export async function ensureSeeded(): Promise<void> {
  if (process.env.SEED_DEMO_DATA === 'false') return;
  if (shared.seeded) return;
  shared.seeded = true;

  if (!(await platform.identity.service.genesisCompleted())) {
    await platform.identity.service.bootstrapGenesis({
      email: DEMO_OWNER,
      displayName: 'Demo User',
      phishingResistant2sv: true,
      recoveryContact: 'recovery@acme.com',
    });
  }
  await shared.credentials.setPassword(DEMO_OWNER, DEMO_PASSWORD);

  const demo = mailboxFor(DEMO_OWNER);
  if ((await demo.repo.messages()).length === 0) {
    let i = 0;
    for (const s of SEED) {
      i += 1;
      await demo.service.receive({
        from: s.from,
        to: [DEMO_OWNER],
        subject: s.subject,
        body: s.body,
        messageIdHeader: `seed-${i}@local`,
      });
    }
    await demo.service.receive({
      from: 'ada@partner.com',
      to: [DEMO_OWNER],
      subject: 'Design mockups + spec',
      body: 'Attached are the header mockup and the one-page spec. Let me know your thoughts.',
      messageIdHeader: 'seed-att-1@local',
      attachments: [
        {
          filename: 'header-mockup.png',
          contentType: 'image/png',
          bytes: bytesFromBase64(TINY_PNG_B64),
          inline: false,
        },
        {
          filename: 'spec.pdf',
          contentType: 'application/pdf',
          bytes: new TextEncoder().encode(MINIMAL_PDF),
          inline: false,
        },
      ],
    });
  }

  const sm = await shared.shared.create('Support', 'support@acme.com', DEMO_OWNER);
  shared.sharedMailboxId = sm.id;
  await shared.shared.addMember(DEMO_OWNER, sm.id, 'agent@acme.com', 'agent');
  for (const subject of ['Refund request #88', 'Login issue', 'Feature question']) {
    await shared.shared.openConversation(sm.id, subject);
  }

  shared.directory.set([
    {
      email: 'ada@partner.com',
      firstName: 'Ada',
      lastName: 'Byron',
      org: 'Partner Co',
      title: 'CEO',
    },
    { email: 'sam@acme.com', firstName: 'Sam', lastName: 'Rivera', org: 'Acme', title: 'PM' },
  ]);
  await shared.contacts.create({
    ownerId: DEMO_OWNER,
    firstName: 'Grace',
    lastName: 'Hopper',
    org: 'Navy',
    emails: [{ type: 'work', address: 'grace@navy.mil' }],
  });

  const now = new Date();
  const at = (dayOffset: number, hour: number, minute = 0) => {
    const d = new Date(now);
    d.setDate(d.getDate() + dayOffset);
    d.setHours(hour, minute, 0, 0);
    return d;
  };
  await shared.calendar.createEvent({
    calendarId: `cal:${DEMO_OWNER}`,
    organizer: DEMO_OWNER,
    summary: 'Team standup',
    start: at(0, 9),
    end: at(0, 9, 15),
    rrule: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;COUNT=10',
    reminderMinutes: [10],
  });
  await shared.calendar.createEvent({
    calendarId: `cal:${DEMO_OWNER}`,
    organizer: DEMO_OWNER,
    summary: 'Roadmap review',
    start: at(2, 14),
    end: at(2, 15),
    attendees: ['ada@partner.com'],
  });
}

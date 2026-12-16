import { cookies } from 'next/headers';
import {
  createIdentityDirectory,
  fileOrganizationAdapters,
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
  InMemoryAttachmentBlobStore,
  FileAttachmentBlobStore,
  FileMailboxRepo,
  RandomIds,
  type MailboxRepo,
  type AttachmentBlobStore,
  type AttachmentMeta,
  type OutboundPort,
  type DkimSignConfig,
} from '@email-platform/mailbox';
import {
  createInboundSecurity,
  FileInboundStore,
  RandomIds as InboundRandomIds,
  InboundSecurityService,
  type InboundStore,
} from '@email-platform/inbound-security';
import {
  createSharedMailbox,
  SharedMailboxService,
  InProcessRealtime,
} from '@email-platform/shared-mailbox';
import {
  createCalendar,
  createExternalCalendar,
  CalendarService,
  ExternalCalendarService,
  FileCalendarRepo,
  RandomIds as CalendarRandomIds,
  FileConnectionRepo,
  connectorsFromEnv,
  serializeICalendar,
  type CalendarEvent,
  type ImipPort,
  type NotificationPort,
} from '@email-platform/calendar';
import {
  createExternalMailbox,
  ExternalMailboxService,
  FileExternalAccountRepo,
} from '@email-platform/external-mailbox';
import { createContacts, ContactsService, InMemoryDirectory } from '@email-platform/contacts';
import {
  createTasks,
  createWork,
  TasksService,
  WorkService,
  FileTaskRepo,
  FileWorkRepo,
  RandomIds as WorkRandomIds,
  type TaskRepo,
  type WorkRepo,
} from '@email-platform/tasks';
import { seedDemoWork } from './work-seed';
import { seedDemoCrm } from './crm-seed';
import { resolveHuddleStoreDir } from './huddle-store-dir';
import {
  createChat,
  ChatService,
  FileChatRepo,
  InProcessChatRealtime,
  InMemoryPresenceStore,
  RandomIds as ChatRandomIds,
  type ChatRepo,
} from '@email-platform/chat';
import {
  createHuddle,
  HuddleService,
  FileHuddleRepo,
  FileMeetingRepo,
  InMemoryMeetingRepo,
  type HuddleRepo,
  type MeetingRepo,
} from '@email-platform/huddle';
import {
  createDocuments,
  DocumentsService,
  FileAuditLog,
  FileDocumentBlobStore,
  FileDocumentRepo,
  FileRsaSealer,
  FileSignatureRequestRepo,
  PdfLibStamper,
  type Notifier as DocumentNotifier,
} from '@email-platform/documents';
import {
  createAuthoring,
  createLibrary,
  AuthoringService,
  LibraryService,
  FileTemplateRepo,
  FileAuthoredDocumentRepo,
  FileLibraryItemRepo,
  PdfLibRenderer,
} from '@email-platform/doc-authoring';
import {
  createEStamping,
  gatewayFromEnv,
  EStampingService,
  FileStampRepo,
  FileStampBlobStore,
} from '@email-platform/e-stamping';
import {
  createDrive,
  DriveService,
  DriveShareService,
  FileDriveBlobStore,
  FileDriveRepo,
  FileDriveShareStore,
  FileQuotaOverrideStore,
  StatfsDiskMonitor,
  type OrgDirectory as DriveOrgDirectory,
} from '@email-platform/drive';
import {
  createNotifications,
  NotificationsService,
  FilePrefsRepo,
} from '@email-platform/notifications';
import {
  createCrm,
  CrmService,
  FileCrmRepo,
  FileWhatsAppSettingsStore,
  RandomIds as CrmRandomIds,
  WhatsAppConfig,
} from '@email-platform/crm';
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
  externalCalendar: ExternalCalendarService;
  externalMail: ExternalMailboxService;
  contacts: ContactsService;
  directory: InMemoryDirectory;
  tasks: TasksService;
  work: WorkService;
  chat: ChatService;
  huddle: HuddleService;
  meetings: MeetingRepo;
  documents: DocumentsService;
  authoring: AuthoringService;
  library: LibraryService;
  estamping: EStampingService;
  drive: DriveService;
  /** Public Drive share links (SYS-DRV-002) — the no-account surface at /s/<token>. */
  driveShares: DriveShareService;
  quarantine: QuarantineOwnership;
  notifications: NotificationsService;
  crm: CrmService;
  crmWhatsApp: WhatsAppConfig;
  mailboxes: Map<string, { service: MailboxService; repo: MailboxRepo }>;
  mailboxStoreDir: string | undefined;
  sharedMailboxId: string;
  seeded: boolean;
}

/**
 * The webmail-owned durable quarantine (SYS-INB-004): entries + disposition log in the store,
 * retained message content in the blob store. Webmail is the sole writer; the admin console reviews
 * over the secret-gated /api/quarantine API and the MX daemon forwards held mail via /api/inbound.
 */
interface QuarantineOwnership {
  service: InboundSecurityService;
  store: InboundStore;
  blobs: AttachmentBlobStore;
}

/** Short HTML body for an outgoing iMIP notification; the machine-readable part is the .ics. */
function imipBody(method: string): string {
  const note =
    method === 'REPLY'
      ? 'This message contains a calendar response.'
      : 'This message contains a calendar invitation.';
  return `<p>${note}</p>`;
}

/**
 * Real iMIP transport for the calendar service: delivers iTIP messages (REQUEST / REPLY / CANCEL) as
 * actual email from the signed-in user's mailbox, with the iCalendar payload attached as a
 * `text/calendar` part. The sender is resolved per-call from the request session, so responding to
 * an invite genuinely notifies the organizer. No-ops outside a request context (no authenticated
 * sender to send as) so background calls degrade quietly instead of throwing.
 */
class MailboxImip implements ImipPort {
  constructor(private readonly blobs: AttachmentBlobStore) {}

  async send(to: string[], subject: string, icalendar: string, method: string): Promise<void> {
    const email = currentEmail();
    if (!email || to.length === 0) return;
    const filename = method === 'REPLY' ? 'reply.ics' : 'invite.ics';
    const contentType = `text/calendar; method=${method}; charset=utf-8`;
    const put = await this.blobs.put(new TextEncoder().encode(icalendar), {
      contentType,
      filename,
    });
    const attachment: AttachmentMeta = {
      id: `att_ical_${put.sha256.slice(0, 24)}`,
      blobId: put.id,
      filename,
      contentType,
      size: put.size,
      sha256: put.sha256,
      inline: false,
    };
    await mailboxFor(email).service.sendComposed({
      to,
      subject,
      body: imipBody(method),
      attachments: [attachment],
    });
  }
}

/** Minimal HTML-escape for the reminder email body (values are our own event fields, but be safe). */
function escapeReminderHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Human-readable "when" line for a reminder email, in the server's locale/timezone. */
function reminderWhen(event: CalendarEvent): string {
  if (event.allDay) {
    const day = event.start.toLocaleDateString(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return `${day} · all day`;
  }
  return event.start.toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Email channel for calendar reminders (SYS-CAL-007): a due reminder is delivered as an email
 * DIRECTLY INTO the organizer's own inbox via the mailbox `receive` path — reliable in every
 * profile (no SMTP round-trip, no session needed, works from the background pump). `in_app`/`push`
 * have no transport here yet and are ignored. Reminders whose event is already over are skipped so
 * a process restart never emails about long-past events.
 */
class ReminderEmailNotifier implements NotificationPort {
  async notify(event: CalendarEvent, channel: 'email' | 'in_app' | 'push'): Promise<void> {
    if (channel !== 'email') return;
    if (event.end.getTime() < Date.now()) return;
    const to = event.organizer;
    const domain = to.split('@')[1] ?? 'local';
    const summary = escapeReminderHtml(event.summary);
    const when = escapeReminderHtml(reminderWhen(event));
    const details = [
      `<p style="margin:0 0 4px 0"><strong>${summary}</strong></p>`,
      `<p style="margin:0 0 4px 0">${when}</p>`,
      event.location ? `<p style="margin:0 0 4px 0">${escapeReminderHtml(event.location)}</p>` : '',
      event.description
        ? `<p style="margin:12px 0 0 0">${escapeReminderHtml(event.description)}</p>`
        : '',
    ].join('');
    await mailboxFor(to).service.receive({
      from: `calendar-reminder@${domain}`,
      to: [to],
      subject: `Reminder: ${event.summary}`,
      body: `<p style="margin:0 0 8px 0">⏰ Upcoming on your calendar</p>${details}`,
      messageIdHeader: `cal-reminder-${event.id}-${event.start.getTime()}-${Date.now()}@local`,
    });
  }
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
    // Read access to the org profile + document bytes (written by the admin console) so the webmail
    // chrome can show the signed-in user's real name/designation/org and the composer can attach
    // shared company documents. Read-only use here; both apps share the same IDENTITY_STORE_DIR.
    ...(identityDir ? fileOrganizationAdapters(identityDir) : {}),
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

  // Webmail-owned durable quarantine (SYS-INB-004). The MX daemon runs the pipeline and forwards
  // held mail here (/api/inbound); entries + retained content persist under
  // <IDENTITY_STORE_DIR>/quarantine so a restart never drops held mail. RandomIds ALWAYS (durable
  // store — sequential ids collide across restarts). Reviewer roster follows the live directory:
  // every ACTIVE admin, keyed by EMAIL (the /api/quarantine callers pass reviewer emails).
  const quarantineDir = identityDir ? `${identityDir}/quarantine` : undefined;
  const quarantineBlobs: AttachmentBlobStore = quarantineDir
    ? new FileAttachmentBlobStore(`${quarantineDir}/content`)
    : new InMemoryAttachmentBlobStore();
  const inboundSec = createInboundSecurity({
    ...(quarantineDir ? { store: new FileInboundStore(quarantineDir) } : {}),
    ids: new InboundRandomIds(),
    rosterProvider: async () => ({
      reviewers: (await identity.service.listUsers())
        .filter(
          (u) =>
            u.status === 'active' &&
            u.roles.some((r) => r === 'super_admin' || r === 'delegated_admin'),
        )
        .map((u) => u.email),
    }),
  });
  const quarantine: QuarantineOwnership = {
    service: inboundSec.service,
    store: inboundSec.store,
    blobs: quarantineBlobs,
  };

  const smb = createSharedMailbox();
  // Durable calendar. Explicit CALENDAR_STORE_DIR wins; otherwise co-locate with the shared identity
  // data dir (<IDENTITY_STORE_DIR>/calendar). With neither set (demo/local) fall back to the
  // in-memory repo so events live only for the process lifetime.
  const calendarStoreDir =
    process.env.CALENDAR_STORE_DIR?.trim() || (identityDir ? `${identityDir}/calendar` : undefined);
  const calRepo = calendarStoreDir ? new FileCalendarRepo(calendarStoreDir) : undefined;
  const cal = createCalendar({
    imip: new MailboxImip(blobs),
    notifications: new ReminderEmailNotifier(),
    // Durable repo ⇒ ALWAYS RandomIds: the default SequentialIds restarts its counter at 1 on
    // reboot, so a new event would collide with — and overwrite — a persisted one (same rule as
    // the mailbox/chat/work compositions).
    ...(calRepo ? { repo: calRepo, ids: new CalendarRandomIds() } : {}),
  });
  // Per-user mailbox registry, hoisted so the background pump below can iterate it. Entries are
  // created lazily by mailboxFor() as users touch their mailbox.
  const mailboxes: Map<string, { service: MailboxService; repo: MailboxRepo }> = new Map();
  // Background pump — one interval, memoized with buildShared on globalThis (exactly ONE across
  // HMR reloads), unref'd so it never holds the process open. Every minute it:
  //  1. Reminder pump (SYS-CAL-007): delivers due calendar reminders as email into the organizer's
  //     inbox.
  //  2. Outbox pump (SYS-MBX-002): releases due scheduled/undo-hold sends to transport. Without
  //     this call the outbox path had NO production caller — queued entries were never released.
  //     Scope note: it covers every mailbox this process has loaded (mailboxFor is lazy); an entry
  //     queued by a user releases while their mailbox stays cached, which holds for the process
  //     lifetime since the map is never evicted.
  //  3. Quarantine expiry (UI-QUAR's 30-day window, config QUARANTINE_DAYS): expired entries are
  //     dropped and their retained content blobs deleted.
  const quarantineDays = Number(process.env.QUARANTINE_DAYS ?? 30);
  const reminderPump = setInterval(() => {
    void cal.service.fireDueReminders(['email']).catch(() => undefined);
    // 4. Envelope reminder pass (SYS-DOC-003): nudges the active signer of pending signature
    //    requests per their reminder settings (idempotent via lastReminderAt). `docs` is declared
    //    below — safe: the first tick is a minute after buildShared finished.
    void docs.service.runReminderPass().catch(() => undefined);
    for (const mb of mailboxes.values()) {
      void mb.service.processOutbox().catch(() => undefined);
    }
    void quarantine.service
      .purgeExpiredQuarantine(quarantineDays)
      .then(async (purged) => {
        for (const entry of purged) {
          if (entry.contentRef) await quarantine.blobs.delete(entry.contentRef);
        }
      })
      .catch(() => undefined);
  }, 60_000);
  reminderPump.unref?.();
  // The file repo persists EVENTS durably but reminders are transient in-memory scheduling state, so
  // re-register future reminders from the persisted events once per boot. Reminders that became due
  // while the process was down are dropped deliberately — a late "reminder" for a past instant is
  // noise, and re-adding them would double-send anything fired just before the restart.
  if (calRepo) {
    void (async () => {
      try {
        const users = await identity.service.listUsers();
        const now = Date.now();
        for (const user of users) {
          const events = await calRepo.eventsByCalendar(`cal:${user.email}`);
          for (const event of events) {
            for (const minutes of event.reminderMinutes) {
              const fireAt = new Date(event.start.getTime() - minutes * 60_000);
              if (fireAt.getTime() > now) {
                await calRepo.putReminder({ eventId: event.id, fireAt, fired: false });
              }
            }
          }
        }
      } catch {
        // Best-effort: a failed re-registration only means silent reminders until events change.
      }
    })();
  }
  // External calendar connections (Google / Outlook). Connectors are built from env — unconfigured
  // (and the UI shows a "set up credentials" state) until GOOGLE_/OUTLOOK_CALENDAR_CLIENT_ID+SECRET are
  // set. Connections (with OAuth tokens) persist next to the calendar store when durable.
  const ext = createExternalCalendar({
    connectors: connectorsFromEnv(process.env),
    ...(calendarStoreDir ? { repo: new FileConnectionRepo(calendarStoreDir) } : {}),
  });
  // External email accounts (SYS-EXT-001): other addresses the user owns, read/sent live over
  // IMAP/SMTP. Gmail/Outlook connect via "sign in with…" OAuth (XOAUTH2) — the connectors default
  // from env and stay disabled until GOOGLE_MAIL_/OUTLOOK_MAIL_CLIENT_ID+SECRET are set. The store
  // file holds mail passwords/tokens, so it lives next to the identity data (0600).
  const externalMailStoreDir =
    process.env.EXTERNAL_MAIL_STORE_DIR?.trim() ||
    (identityDir ? `${identityDir}/external-mail` : undefined);
  const extMail = createExternalMailbox(
    externalMailStoreDir ? { repo: new FileExternalAccountRepo(externalMailStoreDir) } : {},
  );
  const con = createContacts();
  // Durable per-user to-do list. Explicit TASKS_STORE_DIR wins; otherwise co-locate with the shared
  // identity data dir (<IDENTITY_STORE_DIR>/tasks). With neither set (demo/local) fall back to an
  // in-memory repo so the module still works without a data directory.
  const tasksStoreDir =
    process.env.TASKS_STORE_DIR?.trim() || (identityDir ? `${identityDir}/tasks` : undefined);
  const taskRepo: TaskRepo | undefined = tasksStoreDir
    ? new FileTaskRepo(tasksStoreDir)
    : undefined;
  // Durable repo ⇒ ALWAYS RandomIds (same rule as createWork below): the default SequentialIds
  // restarts at task-1 on reboot and silently overwrites persisted tasks.
  const tsk = createTasks(taskRepo ? { repo: taskRepo, ids: new WorkRandomIds() } : {});
  // SYS-TSK-002 — Plane-style work management (projects/items/cycles/modules). Durable when the
  // tasks dir is durable, and then ALWAYS with RandomIds: sequential ids restart at 1 on reboot
  // and would collide with persisted records (same rule as the mailbox/chat compositions).
  const workRepo: WorkRepo | undefined = tasksStoreDir
    ? new FileWorkRepo(tasksStoreDir)
    : undefined;
  const wrk = createWork(workRepo ? { repo: workRepo, ids: new WorkRandomIds() } : {});
  // Durable, real-time chat. Explicit CHAT_STORE_DIR wins; otherwise co-locate with the shared
  // identity data dir (<IDENTITY_STORE_DIR>/chat). With neither set (demo/local) fall back to an
  // in-memory repo. The realtime hub is ONE shared InProcessChatRealtime instance so the SSE stream
  // route and the send server action publish/subscribe to the same in-process emitter.
  const chatStoreDir =
    process.env.CHAT_STORE_DIR?.trim() || (identityDir ? `${identityDir}/chat` : undefined);
  // FileChatRepo persists conversations, messages AND the per-user state store (chat-user-state.json)
  // under this dir, so starred/muted/read cursors survive restart alongside the message history.
  const chatRepo: ChatRepo | undefined = chatStoreDir ? new FileChatRepo(chatStoreDir) : undefined;
  const cht = createChat({
    // ONE shared in-process realtime hub, typed to ChatEventEnvelope: the SSE stream route and the
    // send/edit/react server actions publish/subscribe to the same in-process emitter so events go
    // out live. Phase-11 swaps this line for a NatsChatRealtime (cross-instance fan-out); nothing
    // else changes because both implement the same ChatRealtime port.
    realtime: new InProcessChatRealtime(),
    // ONE shared ephemeral presence store (§3.1: presence/typing are NEVER persisted). The heartbeat
    // server action and the SSE route both go through platform.chat, which owns THIS same in-process
    // store, so a user's online window and typing signals are consistent across every request handler.
    // Constructed explicitly (rather than defaulted inside createChat) so it is the single instance
    // memoized on globalThis alongside the realtime hub. Phase-11 swaps it for a Redis-TTL adapter.
    presence: new InMemoryPresenceStore(),
    // Collision-resistant ids over the PERSISTED chat repo. The default SequentialIds resets to 1 on
    // every restart, so post-redeploy sections/channels/messages collided with already-stored ids —
    // proven live when two sidebar sections both minted `section-1` and every custom section rendered
    // the same channels. Same rule as the mailbox composition below: never SequentialIds when durable.
    ids: new ChatRandomIds(),
    ...(chatRepo ? { repo: chatRepo } : {}),
  });
  // Durable huddle records (huddle plan §5.3). The huddle-sfu gateway is the SOLE writer and keys its
  // store on HUDDLE_STORE_DIR, so an explicit HUDDLE_STORE_DIR wins here too — compose sets the same
  // value on both containers over the shared /data volume, otherwise webmail would read a different
  // path than the gateway writes and the "Join huddle" badge would never light up. Fallback co-locates
  // with the chat store dir (a huddle is a facet of a Conversation): <chatStoreDir>/huddle, else
  // in-memory (demo). FileHuddleRepo persists huddles.json (mtime-reload + atomic temp+rename 0600).
  const huddleStoreDir = resolveHuddleStoreDir(process.env.HUDDLE_STORE_DIR, chatStoreDir);
  const huddleRepo: HuddleRepo | undefined = huddleStoreDir
    ? new FileHuddleRepo(huddleStoreDir)
    : undefined;
  const hdl = createHuddle(huddleRepo ? { repo: huddleRepo } : {});
  // Standalone meetings (Meet-style rooms). Webmail is the SOLE writer AND reader of meetings.json,
  // so the store lives in a WEBMAIL-OWNED dir (<identityDir>/meetings, like documents/authoring) —
  // NOT in HUDDLE_STORE_DIR: that dir is created by the huddle-sfu container (root) on the shared
  // volume, and the non-root webmail user cannot write there (proven live: EACCES on
  // /data/huddle/meetings.json.tmp). The gateway never reads meetings — a signed ticket is the join
  // authorization — so nothing else needs this path. In-memory in demo/local with no identity dir.
  const meetingsStoreDir =
    process.env.MEETINGS_STORE_DIR?.trim() || (identityDir ? `${identityDir}/meetings` : undefined);
  const meetings: MeetingRepo = meetingsStoreDir
    ? new FileMeetingRepo(meetingsStoreDir)
    : new InMemoryMeetingRepo();
  // Documents (doc control + e-sign, docs/adr/doc-signing-control-plan.md). Explicit
  // DOCUMENTS_STORE_DIR wins; otherwise co-locate with the shared identity data dir
  // (<IDENTITY_STORE_DIR>/documents). With neither set (demo/local) fall back to in-memory stores.
  // Emails (sign invites, approvals, completion) are sent AS the requesting user via their own
  // mailbox — same transport as calendar iMIP — so they work with no session (external signer flow).
  const documentsStoreDir =
    process.env.DOCUMENTS_STORE_DIR?.trim() ||
    (identityDir ? `${identityDir}/documents` : undefined);
  const documentsNotifier: DocumentNotifier = {
    async send(mail) {
      await mailboxFor(mail.from).service.sendComposed({
        to: mail.to,
        subject: mail.subject,
        body: mail.html,
      });
    },
  };
  const docs = createDocuments({
    notifier: documentsNotifier,
    stamper: new PdfLibStamper(),
    ...(documentsStoreDir
      ? {
          repo: new FileDocumentRepo(documentsStoreDir),
          requests: new FileSignatureRequestRepo(documentsStoreDir),
          audit: new FileAuditLog(documentsStoreDir),
          blobs: new FileDocumentBlobStore(`${documentsStoreDir}/blobs`),
          sealer: new FileRsaSealer(documentsStoreDir),
        }
      : {}),
  });
  // Document authoring + templates (docs/adr/doc-authoring-plan.md). Durable stores co-locate with
  // the identity data dir; the browserless ReactPdfRenderer turns authored blocks into the PDF that
  // the documents service (above) then signs. The render→sign bridge lives in the app layer
  // (documents-authoring-bridge.ts) — the two services never import each other.
  const authoringStoreDir =
    process.env.DOC_AUTHORING_STORE_DIR?.trim() ||
    (identityDir ? `${identityDir}/doc-authoring` : undefined);
  const authoring = createAuthoring({
    renderer: new PdfLibRenderer(),
    ...(authoringStoreDir
      ? {
          templates: new FileTemplateRepo(authoringStoreDir),
          documents: new FileAuthoredDocumentRepo(authoringStoreDir),
        }
      : {}),
  });
  // Content library (SYS-DAU-008): named, reusable block bundles saved from documents. Durable in
  // the same doc-authoring store dir; in-memory in demo/local with no data dir.
  const library = createLibrary({
    ...(authoringStoreDir ? { items: new FileLibraryItemRepo(authoringStoreDir) } : {}),
  });
  // India e-stamping (docs/adr/e-stamping-plan.md). The provider gateway goes live only when
  // ESTAMP_API_URL + ESTAMP_CLIENT_ID + ESTAMP_CLIENT_SECRET are set (same dormant-until-env
  // convention as the calendar connectors); otherwise stamps are issued by the clearly-marked
  // simulated gateway so the whole flow works in demo/dev.
  const estampStoreDir =
    process.env.ESTAMP_STORE_DIR?.trim() || (identityDir ? `${identityDir}/e-stamping` : undefined);
  const est = createEStamping({
    gateway: gatewayFromEnv(process.env),
    ...(estampStoreDir
      ? {
          repo: new FileStampRepo(estampStoreDir),
          blobs: new FileStampBlobStore(`${estampStoreDir}/blobs`),
        }
      : {}),
  });
  // Drive (Google Drive-style files): per-user folders/files accounted per organisation against a
  // fixed pool of server disk (STORAGE_POOL_BYTES, default 50 GB) divided between the
  // organisations — equal shares unless the admin pins a per-org quota in the admin console.
  // Uploads also respect a real free-space reserve (STORAGE_DISK_RESERVE_BYTES, default 2 GB) so
  // Drive can never fill the volume the other stores live on. Explicit DRIVE_STORE_DIR wins;
  // otherwise co-locate with the shared identity data dir (<IDENTITY_STORE_DIR>/drive); with
  // neither set (demo/local) fall back to in-memory stores.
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
  const drv = createDrive({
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
  // Browser notifications (CAP-NTF). The per-account prompt choice ("Don't ask again") and category
  // toggles are DURABLE — co-located with the shared identity data dir so the choice follows the user
  // to every device they sign in from; in-memory only in demo/local with no data dir. The fan-out bus
  // is ONE in-process instance shared by every publisher and every open SSE stream on this node.
  const notificationsStoreDir = process.env.NOTIFICATIONS_STORE_DIR?.trim() || identityDir;
  const ntf = createNotifications(
    notificationsStoreDir ? { prefs: new FilePrefsRepo(notificationsStoreDir) } : {},
  );
  // WhatsApp CRM (CAP-CRM). Explicit CRM_STORE_DIR wins; otherwise co-locate with the shared
  // identity data dir (<IDENTITY_STORE_DIR>/crm); in-memory in demo/local with no data dir. Durable
  // repo ⇒ ALWAYS RandomIds (sequential ids restart at 1 on reboot and overwrite persisted rows).
  // The transport is dynamic: it re-resolves credentials on every call — values saved in CRM
  // settings first (whatsapp-settings.json, 0600), WHATSAPP_* env vars as the fallback — so a
  // credential saved through the settings page connects without a restart. Until both the phone
  // number id and access token are present the gateway reports "unconfigured" and the module
  // renders and says so.
  const crmStoreDir =
    process.env.CRM_STORE_DIR?.trim() || (identityDir ? `${identityDir}/crm` : undefined);
  const crm = createCrm({
    env: process.env,
    ...(crmStoreDir
      ? {
          repo: new FileCrmRepo(crmStoreDir),
          ids: new CrmRandomIds(),
          settings: new FileWhatsAppSettingsStore(`${crmStoreDir}/whatsapp-settings.json`),
        }
      : {}),
  });

  return {
    notifications: ntf.service,
    crm: crm.service,
    crmWhatsApp: crm.whatsapp,
    identity,
    sessions: new SessionStore(),
    credentials,
    blobs,
    outbound: createOutbound(process.env, { dkimResolver }),
    shared: smb.service,
    realtime: smb.realtime,
    calendar: cal.service,
    externalCalendar: ext.service,
    externalMail: extMail.service,
    contacts: con.service,
    directory: con.directory,
    tasks: tsk.service,
    work: wrk.service,
    chat: cht.service,
    huddle: hdl.service,
    meetings,
    documents: docs.service,
    authoring: authoring.service,
    library: library.service,
    estamping: est.service,
    drive: drv.service,
    driveShares: drv.shares,
    quarantine,
    // The SAME map the background pump iterates — a fresh Map here would silently disconnect the
    // outbox pump from every mailbox mailboxFor() registers.
    mailboxes,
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
      // Durable, collision-resistant ids (UUID). A sequential counter resets on every process
      // restart and its ids then collide with already-persisted messages — overwriting old mail
      // and merging unrelated threads. Never use SequentialIds for a persisted mailbox.
      ids: new RandomIds(),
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
  externalCalendar: ExternalCalendarService;
  externalMail: ExternalMailboxService;
  contacts: ContactsService;
  directory: InMemoryDirectory;
  tasks: TasksService;
  work: WorkService;
  chat: ChatService;
  huddle: HuddleService;
  meetings: MeetingRepo;
  documents: DocumentsService;
  authoring: AuthoringService;
  library: LibraryService;
  estamping: EStampingService;
  drive: DriveService;
  /** Public Drive share links (SYS-DRV-002) — the no-account surface at /s/<token>. */
  driveShares: DriveShareService;
  quarantine: QuarantineOwnership;
  notifications: NotificationsService;
  crm: CrmService;
  crmWhatsApp: WhatsAppConfig;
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
  externalCalendar: shared.externalCalendar,
  externalMail: shared.externalMail,
  contacts: shared.contacts,
  directory: shared.directory,
  tasks: shared.tasks,
  work: shared.work,
  chat: shared.chat,
  huddle: shared.huddle,
  meetings: shared.meetings,
  documents: shared.documents,
  authoring: shared.authoring,
  library: shared.library,
  estamping: shared.estamping,
  drive: shared.drive,
  driveShares: shared.driveShares,
  quarantine: shared.quarantine,
  notifications: shared.notifications,
  crm: shared.crm,
  crmWhatsApp: shared.crmWhatsApp,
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

    // A Google-Calendar-style invitation (text/calendar REQUEST) so the in-mail invite card + RSVP is
    // visible in the demo. Dated two days out so it is not yet expired and the RSVP controls show.
    const at = (dayOffset: number, hour: number, minute = 0) => {
      const d = new Date();
      d.setDate(d.getDate() + dayOffset);
      d.setHours(hour, minute, 0, 0);
      return d;
    };
    const inviteIcs = serializeICalendar(
      {
        uid: 'demo-invite-jaispro@local',
        summary: 'JaisPro & Oxium — Sync',
        start: at(2, 11),
        end: at(2, 11, 30),
        organizer: 'aryan@jaispro.com',
        organizerName: 'Aryan Kumar',
        location: 'https://meet.google.com/puw-abft-xob',
        description: 'Quarterly sync between JaisPro and Oxium. Join with Google Meet.',
        attendees: [
          { email: 'aryan@jaispro.com', partstat: 'ACCEPTED', cn: 'Aryan Kumar' },
          { email: DEMO_OWNER, partstat: 'NEEDS-ACTION' },
        ],
        sequence: 0,
      },
      'REQUEST',
    );
    await demo.service.receive({
      from: 'aryan@jaispro.com',
      to: [DEMO_OWNER],
      subject: 'Invitation: JaisPro & Oxium — Sync',
      body: 'You have been invited to JaisPro & Oxium — Sync. RSVP below.',
      messageIdHeader: 'seed-invite-1@local',
      attachments: [
        {
          filename: 'invite.ics',
          contentType: 'text/calendar; method=REQUEST',
          bytes: new TextEncoder().encode(inviteIcs),
          inline: false,
        },
      ],
    });
  }

  // Demo work-management data (projects/items/cycles/modules) so the Tasks section opens rich.
  // Idempotent against a durable store — skipped when any project already exists.
  await seedDemoWork(shared.work, DEMO_OWNER);
  // Demo CRM data (contacts/conversations/pipeline) so the WhatsApp CRM section opens populated.
  await seedDemoCrm(shared.crm);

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

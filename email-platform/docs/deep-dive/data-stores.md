# Deep dive: the data stores — the platform's complete "database" reference

> Verified against source on 2026-08-04. **This platform has no database.** All durable state is
> file-backed JSON on a single named Docker volume, `appdata`, mounted at `/data` by the webmail
> and admin containers (`deploy/compose/docker-compose.yml:134,159` and
> `docker-compose.prod.yml:69,84`) and — in the reference install — by the host-networked
> huddle-sfu container (`docker-compose.yml:227-228`). Every store is an adapter behind a
> hexagonal port; ADR-0003 (`docs/adr/0003-stubbed-infra-and-sending-mode.md:24-25`) records the
> intent: *"the swap to real transport is an adapter change, not a domain change."*

---

## 1. The `/data` directory tree as deployed

With the production env (`IDENTITY_STORE_DIR=/data`, `DOMAIN_STORE_PATH=/data/domains.json`,
`MAILBOX_STORE_DIR=/data/mailboxes`, `ATTACHMENT_STORE_DIR=/data/attachments` — compose
`docker-compose.yml:28-33`), and every service defaulting its own subdirectory off
`IDENTITY_STORE_DIR` (webmail `lib/platform.ts` — pattern: *explicit `*_STORE_DIR` wins →
co-locate under `<IDENTITY_STORE_DIR>/<name>` → in-memory fallback*):

```
/data
├── users.json                        # identity: user records            (admin writes, webmail reads)
├── org-units.json                    # identity: org-unit tree           (admin)
├── organizations.json                # identity: multi-org collection    (admin)
├── org-profile.json                  # LEGACY single-org profile — read-only fallback
├── credentials.json                  # scrypt password verifiers         (admin writes, webmail reads)  ⚠ secrets
├── domains.json                      # domain registrations + DKIM keys  (admin writes, webmail reads)  ⚠ private keys
├── domain-connect-signing.pem        # Domain Connect request signing key (generated on volume)         ⚠ credential
├── org-docs/<blobId>                 # org document bytes (flat dir, path-escape-guarded)
├── mailboxes/
│   └── <safeName(email)>.json        # ONE file per user mailbox (messages/drafts/outbox/labels/rules/settings)
├── attachments/<att_...>             # content-addressable attachment blobs (mail + chat + admin signature images)
├── quarantine/                       # ✅ NEW (2026-08-04) webmail-owned durable inbound quarantine (§2.14)
│   ├── quarantine.json               # QuarantineEntry rows (state machine + from/to/subject/contentRef)
│   ├── disposition-log.json          # disposition-log half of the FileInboundStore schema
│   └── content/<att_...>             # retained quarantined-message envelopes (verbatim JSON blobs)
├── calendar/
│   ├── calendar-events.json          # calendar events (events ONLY — see §2.5)
│   └── calendar-connections.json     # external Google/Outlook connections (OAuth tokens)              ⚠ tokens
├── external-mail/
│   └── external-mail-accounts.json   # connected IMAP/SMTP + OAuth accounts                             ⚠ passwords/tokens
├── tasks/
│   ├── tasks.json                    # simple per-user to-dos (SYS-TSK-001)
│   └── work/                         # Plane-style work management (SYS-TSK-002) — one file per aggregate
│       ├── projects.json  ├── states.json   ├── labels.json  ├── cycles.json
│       ├── modules.json   ├── items.json    ├── comments.json└── activity.json
├── chat/
│   ├── chat-conversations.json       # channels + DMs
│   ├── chat-messages.json            # every chat message (append-heavy)
│   ├── chat-user-state.json          # per-user read cursors / starred / muted / sections
│   ├── chat-sidebar-sections.json    # custom sidebar sections
│   └── chat-store-version.json       # store-format version sentinel
├── huddle/                           # huddle records — SFU gateway writes, webmail reads (§6)
│   ├── huddles.json
│   └── huddle-store-version.json
├── documents/
│   ├── documents.json                # document records (versions/shares/locks/approvals)
│   ├── signature-requests.json       # e-sign envelopes + capability tokens                             ⚠ tokens
│   ├── audit.json                    # document audit trail
│   ├── seal-key.json                 # platform RSA sealing keypair — A CREDENTIAL (see §2.8)           ⚠⚠
│   └── blobs/<docblob_...>           # PDF version bytes
├── doc-authoring/
│   ├── templates.json                # block-editor templates
│   └── authored-documents.json       # authored block documents
├── e-stamping/
│   ├── stamps.json                   # e-stamp records
│   └── blobs/<stampblob_...>         # stamp certificates / uploaded stamped paper (PDF)
└── drive/                            # ✅ NEW: Drive files + org storage quotas (§2.15)
    ├── drive-nodes.json              # every Drive folder/file node, live + trashed (webmail writes)
    ├── quota-overrides.json          # admin-pinned per-org storage quotas     (ADMIN writes)
    ├── drive-shares.json           ⚠ # public share links: tokens + password hashes (webmail writes)
    └── blobs/<driveblob_...>         # Drive file bytes + .json contentType/filename sidecars
```

Files marked ⚠ hold secrets; every JSON store is written with mode `0600` (see §3).

---

## 2. Per-store reference

Notation: **Owner** = the process that writes it in production. Env = the variable that moves the
directory (webmail `apps/webmail/lib/platform.ts`, admin `apps/admin-console/lib/platform.ts`).
All example records are illustrative but field-accurate against the domain types cited.

### 2.1 Identity & org (admin-owned, webmail-read)

| File | Adapter | Keyed by | Wired at |
| --- | --- | --- | --- |
| `/data/users.json` | `FileUserRepository` → `JsonKeyedStore<User>` (`services/identity-directory/src/adapters/outbound/file-store.ts:91-95`) | `user.id` | admin `lib/platform.ts:84`; webmail (read) `lib/platform.ts:274` |
| `/data/org-units.json` | `FileOrgUnitRepository` | `orgUnit.id` | admin `lib/platform.ts:85` |
| `/data/organizations.json` | `FileOrganizationRepository` | `org.id` | `services/identity-directory/src/index.ts:95` |
| `/data/org-profile.json` | same adapter, **read-only legacy** input | single object | `index.ts:96` — pre-multi-org profile served as the DEFAULT org when `organizations.json` lacks it (`file-store.ts:149`) |
| `/data/org-docs/<id>` | `FileOrgDocumentBlobStore` (`adapters/outbound/file-org-docs.ts`) | blob id (FLAT dir; hostile ids like `../credentials.json` are rejected — `file-org-docs.ts:18`) | `index.ts:98` |
| `/data/domains.json` | `FileDomainRepository` | `registration.domain` | env `DOMAIN_STORE_PATH`; admin `lib/platform.ts:60,81`; webmail `lib/platform.ts:272,281` (read: per-domain DKIM signing + org identity) |

Env: `IDENTITY_STORE_DIR` (both apps). The identity `index.ts:84-98` doc-comment is the canonical
map of `${dir}` → file.

**`User` record** (`services/identity-directory/src/domain/user.ts`):

```json
{
  "id": "3f1c9a52-6b7e-4a1e-9d2f-8c1b2a3d4e5f",
  "email": "priya@acme.com",
  "displayName": "Priya N",
  "roles": ["user"],
  "orgUnitId": null,
  "status": "active",
  "designation": "Head of Support",
  "phishingResistant2sv": false,
  "mustChangePassword": true,
  "createdAt": "2026-07-01T09:30:00.000Z"
}
```

Optional fields (`designation`, `mustChangePassword`) are back-fill-tolerant: legacy rows
deserialize them as `undefined` and every reader treats that as the safe default.

**`DomainRegistration` record** (`domain/domain-registration.ts`) — note it carries the
**DKIM private key**, which is why `domains.json` is a secret file:

```json
{
  "domain": "oxiumenergy.com",
  "orgId": "org-default",
  "token": "grovia-verify-8Zk...",
  "status": "verified",
  "verifiedAt": "2026-07-20T10:00:00.000Z",
  "dkim": { "selector": "grovia", "publicKey": "MIIBIjANBg...", "privateKey": "-----BEGIN PRIVATE KEY-----\n..." }
}
```

`orgId` is optional — registrations persisted before multi-org resolve through
`domainOrgId(reg) = reg.orgId ?? 'org-default'`.

### 2.2 Credentials (admin writes, webmail reads — the canonical cross-process file)

`/data/credentials.json` — `FileCredentialStore`
(`packages/authn/src/credential-store.ts:34-83`), wired at admin `lib/platform.ts:105` and
webmail `lib/platform.ts:295`. Format is a **JSON object map** (unlike the array-format
JsonKeyedStore): lower-cased email → self-describing scrypt verifier:

```json
{
  "admin@acme.com": "scrypt$16384$8$1$q9YSl...$Zp2vX...",
  "priya@acme.com": "scrypt$16384$8$1$m3TWa...$Hc81b..."
}
```

Passwords are never stored — only verifiers. The mtime-aware read path is what makes
"provision in admin → log in on webmail" work live with no restart (§4).

### 2.3 Mailboxes (webmail-owned; ONE file per user)

`/data/mailboxes/<safeName(email)>.json` — `FileMailboxRepo`
(`services/mailbox/src/adapters/outbound/file-store.ts:37-72`), created lazily per user by
`mailboxFor(email)` (webmail `lib/platform.ts:531`). `safeName` lower-cases and replaces
anything outside `[a-z0-9._+-]` with `_` (`platform.ts:526-528`), e.g.
`priya@acme.com` → `priya_acme.com.json`. Env: `MAILBOX_STORE_DIR` (default `/data/mailboxes`).

One file holds the user's **entire mailbox document**: `messages[]`, `drafts[]`, `outbox[]`,
`labels[]`, `rules[]`, `settings` (signatures/vacation), merged over `emptyDoc()` +
`DEFAULT_SETTINGS` on load (`file-store.ts:47-52`). **StoredMessage** shape
(`services/mailbox/src/domain/message.ts`):

```json
{
  "id": "9a2b...-uuid", "threadId": "c41d...-uuid", "folder": "Inbox",
  "from": "billing@stripe.com", "to": ["priya@acme.com"],
  "subject": "Your July invoice", "snippet": "Your invoice is attached…",
  "body": "<html…sanitized at render…>", "receivedAt": "2026-08-01T08:11:00.000Z",
  "read": false, "starred": false, "labelIds": [],
  "messageIdHeader": "<xyz@stripe.com>", "references": [],
  "attachments": [{ "id": "att_…", "name": "invoice.pdf", "mimeType": "application/pdf", "size": 48211 }]
}
```

Attachment **bytes** are NOT in this file — only metadata; bytes live in the blob store (2.4).
The webmail process is the **sole writer** per mailbox file (class comment `file-store.ts:30-35`);
this is why `POST /api/inbound` on webmail is the single mailbox-write entry point (admin's
welcome mail is delivered by POSTing there, never by writing the file — compose
`docker-compose.yml:155-157`).

> `FileMailboxRepo` is now **fail-loud** (fixed in the current tree): non-ENOENT read errors
> and corrupt/partial JSON THROW instead of loading an empty mailbox that the next write would
> persist over real mail (`file-store.ts:43-66`; regression test
> `services/mailbox/tests/unit/file-store.test.ts` "FAILS LOUD on a corrupt mailbox file").
> Its one remaining deviation from the shared semantics (§3): it caches the document **forever**
> (no mtime reload) — safe only under the "webmail is the sole writer per mailbox" rule.

### 2.4 Attachment blobs (webmail + admin)

`/data/attachments/<att_…>` — `FileAttachmentBlobStore`
(`services/mailbox/src/adapters/outbound/file-blob-store.ts`), content-addressable, blob-id
regex + resolved-parent check against path traversal. Wired at webmail `lib/platform.ts:266-268`
(`ATTACHMENT_STORE_DIR` → else `<MAILBOX_STORE_DIR>/../attachments` → else `/data/attachments`)
and by admin (same dir — admin stores org-signature images here which webmail later inlines as
CID parts, so **both processes must point at the same directory in prod**). Serves mail
attachments, chat attachments/voice notes, and uploaded editor images.

### 2.5 Calendar

| File | Adapter | Keyed by |
| --- | --- | --- |
| `/data/calendar/calendar-events.json` | `FileCalendarRepo` → `JsonKeyedStore` (`services/calendar/src/adapters/outbound/file-store.ts:174`) | `event.id` |
| `/data/calendar/calendar-connections.json` | `FileConnectionRepo` (`adapters/outbound/connection-store.ts:41-47`) | connection id — holds **OAuth tokens** |

Env: `CALENDAR_STORE_DIR` → else `<IDENTITY_STORE_DIR>/calendar` (webmail `platform.ts:304-306`);
durable wiring passes collision-resistant ids: `{ repo: calRepo, ids: new CalendarRandomIds() }`
(`platform.ts:313` — see §6).

**CalendarEvent** (`services/calendar/src/domain/event.ts` — `Date` fields serialize as ISO):

```json
{
  "id": "evt-uuid", "uid": "evt-uuid@grovia", "calendarId": "cal:priya@acme.com",
  "organizer": "priya@acme.com", "summary": "Design review",
  "start": "2026-08-05T09:00:00.000Z", "end": "2026-08-05T09:30:00.000Z",
  "rrule": "FREQ=WEEKLY;BYDAY=WE", "exDates": [],
  "attendees": [{ "email": "dev@acme.com", "partstat": "NEEDS-ACTION" }],
  "reminderMinutes": [10], "sequence": 0
}
```

> ⚠ `FileCalendarRepo` persists **events only** — resources, bookings, share grants and
> **reminders are in-memory** scheduling state. The webmail composition re-registers *future*
> reminders from persisted events once per boot and deliberately drops ones that became due
> while the process was down (`platform.ts:334-341` area, immediately after the 60-s
> background pump at `:327-333` — which also releases due mailbox outbox entries, see
> ui-flows §6/§11).

### 2.6 External mail accounts

`/data/external-mail/external-mail-accounts.json` — `FileExternalAccountRepo`
(`services/external-mailbox/src/adapters/outbound/account-store.ts:41-68`), all accounts in one
array file, atomic 0600, fail-loud. Env: `EXTERNAL_MAIL_STORE_DIR` → else
`<IDENTITY_STORE_DIR>/external-mail` (`platform.ts:371-373`). Records hold IMAP/SMTP hosts and
**credentials (app passwords or OAuth token sets)** — the reason the class comment pins 0600.
The service exposes only `ExternalAccountView` (credentials stripped) to the UI.

### 2.7 Tasks + work management

| File | Adapter | Notes |
| --- | --- | --- |
| `/data/tasks/tasks.json` | `FileTaskRepo` → `JsonKeyedStore` (`services/tasks/src/adapters/outbound/file-store.ts:82`) | simple to-dos `{ id, ownerId, title, done, dueDate? }` |
| `/data/tasks/work/{projects,states,labels,cycles,modules,items,comments,activity}.json` | `FileWorkRepo` → `FileEntityRepo` per aggregate (`work-file-store.ts:46-54`) | Plane-style PM workspace |

Env: `TASKS_STORE_DIR` → else `<IDENTITY_STORE_DIR>/tasks` (`platform.ts:380-381`); the work
module nests under `<tasks dir>/work` (`work-file-store.ts:46`). Both durable compositions
wire `RandomIds` (`platform.ts:387` tasks, `:394` work — see §6).

**WorkItem** (`services/tasks/src/domain/work-item.ts:24`):

```json
{
  "id": "itm-uuid", "projectId": "prj-uuid", "seq": 42, "title": "Ship board drag-drop",
  "stateId": "st-started", "priority": "high", "assigneeIds": ["u-priya"], "labelIds": [],
  "startDate": null, "dueDate": "2026-08-10", "parentId": null, "cycleId": null,
  "moduleIds": [], "relations": [{ "type": "blocks", "itemId": "itm-other" }], "links": [],
  "estimate": 3, "createdBy": "u-priya", "createdAt": "2026-08-01T10:00:00.000Z",
  "updatedAt": "2026-08-03T12:00:00.000Z", "completedAt": null, "archivedAt": null
}
```

`activity.json` rows are append-only and store **display values resolved at write time** so the
feed stays readable after a state/label is renamed or deleted.

### 2.8 Chat (+ webmail huddle)

Env: `CHAT_STORE_DIR` → else `<IDENTITY_STORE_DIR>/chat` (`platform.ts:399-400`). `FileChatRepo`
(`services/chat/src/adapters/outbound/file-store.ts:123-132`) opens four keyed stores plus a
sentinel:

| File | Contents | Keyed by |
| --- | --- | --- |
| `chat-conversations.json` | channels + DMs (`kind`, `visibility`, `memberEmails` — empty array on a channel = whole workspace) | `conversation.id` |
| `chat-messages.json` | every `ChatMessage` (see below) | `message.id` |
| `chat-user-state.json` | per-user `UserConversationState` (starred/muted/notifPref/`lastReadAt`/section/hidden) — **unread counts are DERIVED, never stored** | `${userEmail}:${conversationId}` |
| `chat-sidebar-sections.json` | custom sidebar sections | section id |
| `chat-store-version.json` | store-format **version sentinel** (`file-store.ts:132`; read tolerates ENOENT — `:142-143`) | — |

**ChatMessage** (`services/chat/src/domain/*.ts`) — `format` is the discriminant (`'html'` ⇒
body stored already-sanitized and re-sanitized on render; absent ⇒ legacy plain text), and
`attachments[].storageKey` is the **server-minted** `att_` blob key, never client-supplied and
stripped before it crosses the SSE wire:

```json
{
  "id": "msg-uuid", "conversationId": "conv-uuid", "senderEmail": "priya@acme.com",
  "body": "<p>Ready for review</p>", "format": "html",
  "createdAt": "2026-08-04T07:58:00.000Z",
  "reactions": { "👍": ["dev@acme.com"] }, "editedAt": null, "deletedAt": null,
  "threadParentId": null, "replyCount": 2, "lastReplyAt": "2026-08-04T08:10:00.000Z",
  "mentions": ["dev@acme.com"],
  "attachments": [{ "id": "catt-uuid", "name": "spec.pdf", "mimeType": "application/pdf",
                    "size": 10240, "storageKey": "att_9f2…" }]
}
```

Huddle records — `FileHuddleRepo`
(`services/huddle/src/adapters/outbound/file-store.ts:89-90`: `huddles.json` +
`huddle-store-version.json`). The **huddle-sfu gateway is the sole writer**
(`services/huddle-sfu/src/gateway.ts:691-694`, `HUDDLE_STORE_DIR=/data/huddle`); webmail
resolves the SAME directory via `resolveHuddleStoreDir` (`wm lib/huddle-store-dir.ts`,
`platform.ts:429-433`): explicit `HUDDLE_STORE_DIR` wins — compose sets `/data/huddle` on
**both** containers (`docker-compose.yml:115,226`) — else fall back to `<chatStoreDir>/huddle`,
else in-memory. (Final alignment is being completed in a separate session; see §6.) **Huddle**
record: `{ id, conversationId, kind, startedBy, startedAt, participants[{email, joinedAt,
leftAt?}], endedAt?, threadRootMessageId? }` (`services/huddle/src/domain/huddle.ts`).

### 2.9 Documents (control + e-sign)

Env: `DOCUMENTS_STORE_DIR` → else `<IDENTITY_STORE_DIR>/documents` (`platform.ts:439-441`;
notifier at `:442`).

| File | Adapter | Contents |
| --- | --- | --- |
| `documents.json` | `FileDocumentRepo` (`services/documents/src/adapters/outbound/file-store.ts:81`) | `DocumentRecord`: `{ id, title, ownerId, createdAt, updatedAt, versions[], shares[], lock, approval }` — versions immutable, 1-based |
| `signature-requests.json` | `FileSignatureRequestRepo` (`file-store.ts:103`) | e-sign envelopes; per-signer **capability tokens** (the `/sign/<token>` credential), states, signature image ids |
| `audit.json` | `FileAuditLog` (`file-store.ts:127`) | append-style audit events |
| `blobs/<docblob_…>` | `FileDocumentBlobStore` (strict `docblob_` id gate) | PDF bytes for every version |
| **`seal-key.json`** | `FileRsaSealer` (`adapters/outbound/rsa-sealer.ts:58,72`) | **the platform sealing keypair — a CREDENTIAL.** 2048-bit RSA generated on first use, 0600, atomic write. Seals are RSA-SHA256 over the final PDF's sha256; losing/regenerating this key breaks verification of every previously sealed envelope (the in-memory sealer's restart-regeneration is exactly the failure mode the file adapter exists to prevent). Back it up like a key, not like data. |

### 2.10 Doc authoring

Env: `DOC_AUTHORING_STORE_DIR` → else `<IDENTITY_STORE_DIR>/doc-authoring`
(`platform.ts:468-470`). `templates.json` (`services/doc-authoring/src/adapters/outbound/file-store.ts:74`)
and `authored-documents.json` (`:93`) hold the block-model documents
(heading/text/image/table/divider/page-break/field/section blocks, merge variables, role-tagged
signature fields, denormalized `DocumentStampInfo` stamp snapshot).

### 2.11 E-stamping

Env: `ESTAMP_STORE_DIR` → else `<IDENTITY_STORE_DIR>/e-stamping` (`platform.ts:484-485`).
`stamps.json` (`services/e-stamping/src/adapters/outbound/file-store.ts:70`) +
`blobs/<stampblob_…>` (certificates and uploaded stamped paper, `%PDF-` magic checked, <10 MB).
**StampRecord** (`domain/stamp.ts`): `{ id, ownerId, documentType, stampValue, currency:'INR',
payableState, parties[], subject?, status, provider: 'gateway'|'uploaded'|'simulated',
certificate?, receipt?, uploadedDocBlobId?, gatewayStampId?, paymentUrl?, failureReason? }`.
Simulated records are permanently marked (`SIM_` ids) and render the red "NOT A LEGALLY VALID
STAMP" badge.

### 2.12 Domain Connect signing key

`/data/domain-connect-signing.pem` — env `DOMAIN_CONNECT_SIGNING_KEY_PATH`
(compose `docker-compose.yml:50-51`), generated on the volume; signs Domain Connect
one-click-DNS requests (Phase 2 sync flow).

### 2.13 Session state — deliberately NOT on disk

`platform.sessions = new SessionStore()` (webmail `platform.ts:497`, admin equivalent) is the
**in-memory** store from `packages/authn` — sessions die on restart and are per-process. The
same is true of presence/typing (`InMemoryPresenceStore`, `platform.ts:396`), shared-mailbox
state, contacts, MTA queue/DSNs, and the admin audit hash-chain — all in-memory adapters
despite persistence-implying semantics (the durability asymmetry is a known gap, not an
accident of this doc). ✅ FIXED (2026-08-04): quarantine entries are no longer on this list —
see §2.14.

### 2.14 Inbound quarantine — ✅ NEW (2026-08-04), webmail-owned, durable

`/data/quarantine/` — `FileInboundStore`
(`services/inbound-security/src/adapters/outbound/file-store.ts`), wired in webmail's
composition (`apps/webmail/lib/platform.ts` — `<IDENTITY_STORE_DIR>/quarantine`, in-memory
fallback without the env; always `RandomIds`). Two keyed JSON files with the shared §3
semantics (atomic temp+rename 0600, serialized writes, mtime-aware cross-process reload,
ENOENT = empty, **fail-loud** on any other read error — a silently-empty quarantine store
would drop held mail):

| File | Contents | Keyed by |
| --- | --- | --- |
| `quarantine.json` | `QuarantineEntry` — `{ id, messageId, reason, state: 'pending_review'\|'released'\|'denied', quarantinedAt, reviewedBy?, reviewedAt?, reviewNote?, from?, to?, subject?, contentRef? }` (Dates as ISO) | `entry.id` (`q-<uuid>`) |
| `disposition-log.json` | `DispositionLogEntry` rows (the store schema's log half) | `entry.id` |
| `content/<att_…>` | retained quarantined-message envelopes — the daemon's JSON payload stored **verbatim** (attachments still base64) via a `FileAttachmentBlobStore` at `<quarantineDir>/content`, referenced by `entry.contentRef` | blob id |

Write path: the MX daemon forwards a quarantined envelope to webmail `/api/inbound`
(`disposition:'quarantine'`) → blob put + `recordQuarantine`. Review path: admin console →
webmail `/api/quarantine` (secret-gated); release loads the blob and re-files it through
`apps/webmail/lib/inbound-filing.ts`, reverting the entry to pending on re-delivery failure.
Expiry: webmail's 60 s pump purges entries older than `QUARANTINE_DAYS` (default 30) and
deletes their blobs. Webmail is the **sole writer**; the admin console reaches this data only
over HTTP, never the files.

### 2.15 Drive — ✅ NEW: per-user files + org storage quotas (split writers)

`/data/drive/` — env `DRIVE_STORE_DIR` → else `<IDENTITY_STORE_DIR>/drive` (webmail
`lib/platform.ts:603-604`, admin `lib/platform.ts:122-123` — **both apps resolve the same
directory**, like `credentials.json`); in-memory fallback with neither set. Pool sizing via
`STORAGE_POOL_BYTES` (default 50 GB) + `STORAGE_DISK_RESERVE_BYTES` (default 2 GB) — compose
sets neither, so prod runs the defaults. Full service doc: [drive.md](drive.md).

| File | Adapter | Contents | Keyed by |
| --- | --- | --- | --- |
| `drive-nodes.json` | `FileDriveRepo` (`services/drive/src/adapters/outbound/file-store.ts:76`) | `DriveNode` — `{ id, orgId, ownerEmail, parentId, kind: 'folder'\|'file', name, contentType?, sizeBytes, blobId?, createdAt, updatedAt, trashedAt }`; live **and** trashed (only trash ROOTS carry `trashedAt`; trashed bytes keep counting against the org quota) | `node.id` (`drv-<uuid>`) |
| `quota-overrides.json` | `FileQuotaOverrideStore` (`file-store.ts:105`) | `{ orgId, quotaBytes }` rows — admin-pinned per-org shares of the pool; orgs without a row take the equal split | `orgId` |
| `drive-shares.json` ⚠ | `FileDriveShareStore` (`file-store.ts:122`) | `ShareLink` — `{ id, nodeId, ownerEmail, token, access: 'view'\|'download', passwordHash, unlockSecret, expiresAt, createdAt, updatedAt, revokedAt, accessCount, lastAccessedAt }`. **The `token` is a bearer credential stored in the clear** (it must be re-displayable in the Share dialog, as with documents' signer tokens); link passwords are scrypt-hashed, and `unlockSecret` is the cookie grant handed to a visitor who passes the password check | `link.id` (`shr-<uuid>`); looked up by `token` on every public request |
| `blobs/<driveblob_…>.bin` + `.json` | `FileDriveBlobStore` (`file-blob-store.ts`) | file bytes + `{contentType, filename}` sidecar; strict `driveblob_` id gate before any filesystem access | blob id |

**Unlike every other subtree, the writers split by file**: webmail writes `drive-nodes.json`,
`drive-shares.json` + `blobs/` (uploads, renames, trash, share links — `/mail/drive` and the
public `/s/<token>`), the **admin console writes only
`quota-overrides.json`** (`/storage` quota pins); each reads the other's file via the §3
mtime reload (that's how a pin changes a user's webmail meter with no restart). Uploads pass
three admission gates — real statfs free space above the reserve, the 50 GB pool, the org's
share (`services/drive/src/application/drive-service.ts:350-373`).

---

## 3. `JsonKeyedStore` write/read semantics

The keyed JSON store is the platform's storage engine. **It is copy-pasted, not shared** — ten
near-identical private copies (the ninth added 2026-08-04 with the quarantine store, the tenth
with drive — that copy adds `remove`, which trash emptying needs):

`services/{identity-directory:27, tasks:12, calendar:20, chat:34, huddle:16, documents:18,
doc-authoring:12, e-stamping:11, inbound-security:15, drive:12}/src/adapters/outbound/file-store.ts`

(line = `class JsonKeyedStore` in each). Extraction into a shared package is a standing
refactor candidate; until then a semantics fix must be applied 10×. Reference implementation:
identity-directory `file-store.ts:27-89`.

| Property | Semantics | Where (identity copy) |
| --- | --- | --- |
| On-disk format | JSON **array** of records, pretty-printed; keyed in memory by `keyOf(item)` | `:55-57`, `:67` |
| Atomic write | `mkdir -p` → write `<file>.tmp` mode **0600** → `rename` over the target (readers never see a partial file) | `:63-69` |
| Write serialization | per-store `writeChain` promise — same-process writes queue, never interleave | `:30`, `:64` |
| Cross-process reads | **mtime-aware reload**: every read `stat`s; cache reused only when `mtimeMs` is unchanged, else re-read — a reader process sees another process's committed writes without restart | `:37-60` |
| Missing file | `ENOENT` ⇒ empty store (fresh install is legal) | `:42-45` |
| Any other failure | **fail-loud**: `EACCES`, `EIO`, corrupt JSON all THROW. Rationale in-code: idempotent flows (e.g. `startDomainVerification`) key off "does this record exist?"; a silently-empty map would regenerate security-critical material (verify tokens, DKIM keys) | `:47-53` |
| Single-writer assumption | atomicity is per-process; the deployment gives each file one writer process (§4) | class comment `:20-25` |
| Version sentinel | chat + huddle copies additionally read/write a `*-store-version.json` sentinel (ENOENT-tolerant) | chat `:132,142-143`; huddle `:90,100-101` |

**Fail-loud exceptions.** `FileMailboxRepo` historically violated the contract (corrupt or
unreadable file logged and loaded `emptyDoc()`, so the next mutation overwrote real mail);
this is **fixed in the current tree** — `load()` now throws on any non-ENOENT read error AND
on corrupt/partial JSON (`services/mailbox/src/adapters/outbound/file-store.ts:43-66`, with
the regression test "FAILS LOUD on a corrupt mailbox file" in
`services/mailbox/tests/unit/file-store.test.ts`). It still never reloads on mtime
(`:44` — `if (this.doc) return this.doc`), which is safe only under the "webmail is the sole
writer per mailbox" rule.

**One store still violates fail-loud:** `FileCredentialStore`
(`packages/authn/src/credential-store.ts:49-55`) — non-ENOENT read errors log and fall back to
the cached/empty map, i.e. a transient `EIO` during login reads as "no such account" instead
of an error.

---

## 4. Cross-process coupling map (who writes, who reads)

Two Node processes share the volume (plus the huddle-sfu gateway in the reference install). The
mtime-reload property (§3) is the entire cross-process consistency story — there is no bus, no
lock server.

| File | Writer | Reader(s) | Why it works |
| --- | --- | --- | --- |
| `users.json`, `org-units.json`, `organizations.json`, `org-docs/` | **admin** | webmail (login identity, org identity via `organizationForDomain`, signatures) | single-writer + mtime reload |
| `credentials.json` | **admin** (provision/reset) *and* **webmail** (self-serve password change) | webmail (login), admin (login) | writes are rare + atomic; both processes serialize their own writes; a same-instant write from both is the accepted race window |
| `domains.json` | **admin** (register/verify domains, DKIM keygen) | webmail (per-domain DKIM signing of outbound; refuses cross-domain keys) | single-writer + mtime reload |
| `mailboxes/*.json` | **webmail only** — `POST /api/inbound` is the sole write entry; admin's welcome mail arrives by POSTing that endpoint (`docker-compose.yml:155-157`), never by writing files | webmail | sole-writer by design (avoids cross-process mailbox races) |
| `attachments/` | webmail (mail/chat uploads, inbound) + admin (org signature images) | webmail serves; admin `api/images` serves | content-addressable blobs are write-once — no update races |
| `calendar/`, `external-mail/`, `tasks/`, `chat/`, `documents/`, `doc-authoring/`, `e-stamping/` | **webmail only** | webmail | single process, single writer |
| `quarantine/` (✅ 2026-08-04) | **webmail only** — the MX daemon submits held mail via `POST /api/inbound` (`disposition:'quarantine'`), the admin console reviews via `POST /api/quarantine`; neither touches the files | webmail | sole-writer by design; cross-process access is HTTP, not the volume (§2.14) |
| `drive/` (✅ NEW) | **split by file**: webmail writes `drive-nodes.json`, `drive-shares.json` + `blobs/` (uploads/trash/share links), **admin** writes `quota-overrides.json` (quota pins) | both — admin's `/storage` reads the nodes ledger for per-org usage; webmail's quota gates and meter read the admin's pins | per-file single writer + mtime reload (§2.15); a pin changes a user's webmail meter with no restart |
| `huddle/huddles.json` | **huddle-sfu gateway** — the sole writer (`services/huddle-sfu/src/gateway.ts:691-694`, `HUDDLE_STORE_DIR=/data/huddle`, compose `:226`) | webmail (same dir via `resolveHuddleStoreDir` + compose `:115`; mtime reload) | alignment landed in-tree; finalization in progress (§6) |

The `admin → webmail` direction is the load-bearing one: *provision a user in the admin console,
then log in on webmail immediately* — `credentials.json` + `users.json` mtime reloads make that
work with zero IPC.

---

## 5. The optional (currently unused) infra profile, and the swap seams

`deploy/compose/docker-compose.yml:268-317` defines five services under the **`infra` profile**
("future AI / search / scale — the default `up` stays lean", header `:5-6`;
`docker compose --profile infra up -d`):

| Service | Image | Would replace |
| --- | --- | --- |
| `postgres` | `postgres:16-alpine` (+ `pgdata` volume) | the JSON keyed stores |
| `redis` | `redis:7-alpine` (no persistence flags) | in-memory `SessionStore` (adapter named in `packages/authn/src/session.ts:21-24`), presence/typing store (`platform.ts:395` names "Redis-TTL adapter"), api-gateway rate-limit buckets |
| `nats` | `nats:2-alpine -js` (JetStream) | `FakeEventBus`/in-process realtime — chat fan-out (`platform.ts:386-389` names `NatsChatRealtime` as the Phase-11 swap), the `EventSchemas` contract registry is already the validation seam |
| `minio` | `minio/minio` (+ `miniodata`) | `FileAttachmentBlobStore` / document + stamp blob stores (S3 API) |
| `opensearch` | `opensearch:2.18.0` (+ `osdata`) | linear-scan search (`MailboxService.search`, chat `listUserThreadsAction`'s documented O(N×200) hotspot) |

**Nothing in the running code connects to any of them today** — they are pre-provisioned
capacity. The documented seams:

- ADR-0003 (`docs/adr/0003-stubbed-infra-and-sending-mode.md:15-16,24-25`): real domain logic +
  contracts now, adapters bound to local infra later; "the swap … is an adapter change, not a
  domain change."
- Every service builds via `create<Service>(overrides)` with port-typed `repo`/`realtime`/
  `presence`/`ids`/`clock` overrides — the composition roots (`apps/*/lib/platform.ts`) are the
  only files that would change.
- In-code markers: chat realtime (`platform.ts:386-389`), presence (`:391-396`), sessions
  (`packages/authn/src/session.ts:21-24`), api-gateway token bucket ("Redis-swappable").

---

## 6. Id strategy with durable repos — the rule and its violations

**The rule** (learned in production, commit `78aa77f` era): a `SequentialIds` counter restarts
at 1 on every process reboot; over a **durable** repo its ids then collide with already-persisted
records — overwriting old rows and merging unrelated aggregates. Therefore: *durable repo ⇒
`RandomIds` (UUID), always.* In-memory repos may keep `SequentialIds` (ids die with the
process). The rule is stated throughout webmail's composition root:

- mailbox: `platform.ts:543-546` — "Never use SequentialIds for a persisted mailbox."
- chat: `platform.ts:416-420` — the live incident: post-redeploy, two sidebar sections both
  minted `section-1` and every custom section rendered the same channels.
- work: `platform.ts:394` — "ALWAYS with RandomIds."

**Compliant:** mailbox (`:546`), chat (`:420`), work (`:394`), external-mailbox
(`RandomIds` inside the service; `account-store` comment warns against sequential for
persisted) — and, **fixed in the current tree**, the two former violators:

- `createTasks` over `FileTaskRepo` now wires `{ repo, ids: new WorkRandomIds() }`
  (`platform.ts:387`; regression test
  `services/tasks/tests/unit/task-id-uniqueness.test.ts`).
- `createCalendar` over `FileCalendarRepo` now wires a `RandomIds` class newly exported from
  `@email-platform/calendar` (`services/calendar/src/adapters/outbound/in-memory.ts`) when the
  repo is durable (`platform.ts:313`; regression test
  `services/calendar/tests/unit/id-uniqueness.test.ts`).

**Remaining violation:** `createHuddle` still defaults `SequentialIds`
(`services/huddle/src/index.ts:51`) over the durable `FileHuddleRepo` in **both** compositions
(webmail `platform.ts:433`, sfu `gateway.ts:694`). After a restart the next huddle can reuse a
persisted id and overwrite an old record via the keyed store's `put` — huddles are short-lived,
so the blast radius is small, but the same one-line `RandomIds` fix applies.

**The huddle store-path story** (also §1, §4): historically webmail persisted huddles under
`<CHAT_STORE_DIR>/huddle` → `/data/chat/huddle` while the huddle-sfu gateway wrote
`HUDDLE_STORE_DIR ?? '/data/huddle'` (`gateway.ts:691`) — two separate `huddles.json` files
for the same aggregate. The current tree aligns them: the gateway is documented as the **sole
writer**, webmail resolves the same directory via `resolveHuddleStoreDir`
(`wm lib/huddle-store-dir.ts` — explicit `HUDDLE_STORE_DIR` wins, else `<chat>/huddle`
fallback), and compose sets `HUDDLE_STORE_DIR: /data/huddle` on **both** containers
(`docker-compose.yml:115,226`). Finalization of this fix is in progress in a separate
session — until it lands everywhere (e.g. the prod compose), deployments without the env var
still fall back to the divergent `<chat>/huddle` path on the webmail side.

---

## 7. Operational notes

- **Backup = copy the volume.** Everything durable is under `/data`; `documents/seal-key.json`
  and `domain-connect-signing.pem` plus the DKIM private keys inside `domains.json` are the
  three credential-grade items — losing them breaks seal verification / Domain Connect /
  outbound DKIM respectively, in ways re-generation cannot repair.
- **Restart-safe:** mailboxes, chat history + read cursors, huddle records, calendar events,
  connected accounts, tasks/work, documents/authoring/stamps, identity/credentials/domains,
  and (✅ 2026-08-04) the inbound quarantine queue + retained content (§2.14).
- **Restart-lost (by design):** sessions (all users logged out), presence/typing, calendar
  reminders that became due during downtime, MTA retry state, admin audit chain,
  shared-mailbox assignment state, contacts.
- The prod compose (`docker-compose.prod.yml`) currently ships the lean five-service topology
  (caddy/webmail/admin/inbound/postfix); the full reference topology including huddle-sfu +
  coturn and the attachment/chat-secret env lives in `docker-compose.yml` — keep the two in
  sync when promoting features.

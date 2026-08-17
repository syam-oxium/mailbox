# apps/admin-console — Deep Dive

> "Threadmail Admin": the operator/administrator surface — first-run genesis, user provisioning, multi-organisation profiles (signature + welcome email + company documents), domain verification with live DNS grading, mail policy, security posture, quarantine review, deliverability/reputation/compliance dashboards, and a hash-chained audit trail. Next.js 14 App Router, `force-dynamic`, same in-process composition-root pattern as webmail.

All paths relative to `email-platform/apps/admin-console/` unless absolute. `@app/*` maps to the app root. No `middleware.ts`; the `(admin)` route-group layout is the auth gate.

---

## 1. Composition root / wiring — `lib/platform.ts` (162 lines)

### 1.1 `build()` and memoization

The platform is built once and cached on `globalThis.__adminPlatform` (`lib/platform.ts:54,112-113`) so it survives dev HMR — same idiom as webmail's `__webmailShared`.

| Platform key | Package / adapters | Persistence | Notes (file:line) |
|---|---|---|---|
| `identity` | `createIdentityDirectory` with **live adapters**: `NodeDnsVerifier` (real DNS), `HttpDomainConnectSettings(dns)` (Domain Connect discovery over the same resolver), `NodeDkimKeyGenerator`, `readMailDnsConfig()` | `DOMAIN_STORE_PATH` → `FileDomainRepository`; `IDENTITY_STORE_DIR` → `FileUserRepository(users.json)` + `FileOrgUnitRepository(org-units.json)` + `fileOrganizationAdapters` (org profile + company documents) | `platform.ts:74-91`. The DNS verifier is shared by record grading (`checkDnsRecords`) and provider detection; Domain Connect rides the same resolver for its `_domainconnect` TXT probe (`:72-74`). Persisting identity means the genesis super-admin survives restarts instead of resetting to `/genesis` (`:61-64`). |
| `admin` | `createAdminControlPlane()` | in-memory | `platform.ts:92`. Policy + hash-chained audit trail. |
| `security` | `createSecurityAccess().service` | in-memory | `platform.ts:93`. Posture read model (7 controls). |
| `inbound` | `createInboundSecurity({ config: DEFAULT_PIPELINE_CONFIG, roster: { reviewers: [] }, rosterProvider })` — dynamic roster = ACTIVE `super_admin`/`delegated_admin` emails from the live directory | in-memory | `platform.ts:139-156`. ✅ FIXED (2026-08-04): this in-process instance is now only the **local-dev fallback** — the operational quarantine is webmail-owned and durable, and the console reviews it over HTTP via `lib/quarantine-client.ts` (§3.4) whenever `INBOUND_SECRET` + a webmail URL are configured. |
| `compliance` | `createComplianceArchival().service` | in-memory | `platform.ts:98`. |
| `deliverability` | `createDeliverability()` | in-memory | `platform.ts:99`. |
| `reputation` | `createReputation()` | in-memory | `platform.ts:100`. |
| `sessions` | `new SessionStore()` (`@email-platform/authn`) | in-memory | `platform.ts:101`. |
| `credentials` | `FileCredentialStore` / `InMemoryCredentialStore` | `IDENTITY_STORE_DIR/credentials.json` | `platform.ts:102-106`. **Admin writes at provisioning time; webmail reads at login — both point at the same `credentials.json`.** |
| `blobs` | `FileAttachmentBlobStore` | `ATTACHMENT_STORE_DIR` → **`/data/attachments` when `IDENTITY_STORE_DIR` set** → `${tmpdir()}/threadmail-admin-images` locally | `platform.ts:69-71,107`. |

### 1.2 Shared on-disk coupling with webmail

The admin console is the **writer** and webmail the **reader** of one shared data directory:

- `IDENTITY_STORE_DIR/users.json` — accounts created here appear in webmail login (webmail `lib/platform.ts:273-274`).
- `IDENTITY_STORE_DIR/credentials.json` — password verifiers set by `createUser`/`resetUserPassword` are what webmail's `login` verifies (`platform.ts:102-106`; webmail `lib/platform.ts:294-296`).
- Org profile + company documents (`fileOrganizationAdapters`) — signature template and org docs surfaced in webmail's composer/layout.
- `DOMAIN_STORE_PATH` — domain registrations incl. **DKIM private keys**; webmail's outbound DKIM resolver reads the same store (webmail `lib/platform.ts:279-293`).
- `/data/attachments` — the blob store comment is explicit: in prod this **MUST** be `/data/attachments` to match webmail, because an admin-authored signature image (`/api/images/<id>`) must resolve to a real blob when webmail's outbound path inlines it as a CID attachment on send (`platform.ts:65-71`).

### 1.3 `ensureSecuritySeeded()`

Idempotent demo seeding (`lib/platform.ts:116-161`): two quarantine-worthy inbound messages (a spoof failing SPF/DKIM/DMARC and an `invoice.exe` malware carrier, `:119-136`), deliverability telemetry for `transactional` + `bulk` streams (`:139-158`), and a warming plan + reputation sample (`:159-160`). Called by the pages that render the seeded surfaces and by the image routes. ✅ FIXED (2026-08-04): the quarantine page now seeds **only in local-fallback mode** (`quarantineSource() === 'local'`) — when reviewing the real webmail-owned quarantine over HTTP, no demo entries are injected.

---

## 2. Full route tree

| Route | Type | What it renders |
|---|---|---|
| `/` (`app/page.tsx`) | server | Entry redirect (genesis vs login vs dashboard). |
| `/genesis` (`app/genesis/page.tsx:15-59`) | server + client form | First-run setup. **Self-disabling**: `genesisCompleted()` → `redirect('/login')` (`:17`). Renders `GenesisForm` (`app/genesis/genesis-form.tsx`). |
| `/login` (`app/login/page.tsx` + `login-form.tsx`) | server + client form | `login` action; generic error. |
| `/change-password` (`app/change-password/page.tsx` + form) | server + client form | Forced rotation for provisioned/reset admins. |
| `(admin)` layout (`app/(admin)/layout.tsx:10-24`) | server | **The auth gate**: `getActor()` else `/login` (`:11-12`); `mustChangePassword` re-check (`:15-17`); renders `AdminShell` (sidebar/topbar) with `roles={actor.roles}`. **Checks authentication only, not role** — see §4/§7. |
| `/dashboard` (`app/(admin)/dashboard/page.tsx`) | server | Overview: users, policy, recent audit entries (`:17-20`). |
| `/users` (`app/(admin)/users/page.tsx` + `users-form.tsx`, `reset-password-form.tsx`) | server + client forms | Provisioning: local-part + verified-domain picker, role, optional designation, typed-or-generated temp password; `PasswordChip` renders the returned `password` field; per-user reset. |
| `/organisation` (`app/(admin)/organisation/page.tsx` + `create-organisation-form.tsx`, `delete-organisation-form.tsx`) | server + client forms | Organisation list; create (name + website) then jump to its settings; guarded delete. |
| `/organisation/[id]` (`app/(admin)/organisation/[id]/page.tsx` + `organisation-form.tsx`, `signature-template.tsx`, `welcome-email-form.tsx`, `org-documents.tsx`) | server + client forms | Per-org profile: details, company signature template (rich editor with `{{variables}}`), welcome-email settings (enable/subject/body with default-following sentinel), company documents upload/list/delete (10 MB cap). |
| `/domains` (`app/(admin)/domains/page.tsx` + `domains-forms.tsx`, `dns-records-table.tsx`, `provider-badge.tsx`, `auto-recheck.tsx`, `copy-button.tsx`, `copy-all-button.tsx`, `clipboard.ts`) | server + client widgets | Start verification (org picker), **live-checks every domain's full record set (MX/SPF/DKIM/DMARC + ownership TXT) against real DNS and detects the DNS provider (NS fleet + Domain Connect) in parallel `Promise.all`, both best-effort** (`page.tsx:60-80`); records table with copy buttons; `AutoRecheck` polls; move-domain form. |
| `/policy` (`app/(admin)/policy/page.tsx` + `policy-form.tsx`) | server + client form | Mail policy: relay/direct sending, DMARC-reject enforcement, external banner. |
| `/security` (`app/(admin)/security/page.tsx`) | server, read-only | Security posture: 7 controls derived from `platform.security.posture()` (`:33-…`). |
| `/quarantine` (`app/(admin)/quarantine/page.tsx` + `components/quarantine-actions.tsx`) | server + client buttons | ✅ FIXED (2026-08-04): review queue from `listQuarantineEntries()` (`lib/quarantine-client.ts`) — the **webmail-owned durable quarantine over its secret-gated `/api/quarantine`** (local in-process store only as unconfigured fallback); rows show subject/from/to + messageId; release/deny actions report the actual re-delivery outcome. |
| `/deliverability` (`app/(admin)/deliverability/page.tsx`) | server, read-only | Stream health from seeded/ingested telemetry + warming plan. |
| `/compliance` (`app/(admin)/compliance/page.tsx`) | server, read-only | Compliance/archival read model. |
| `/audit` (`app/(admin)/audit/page.tsx`) | server, read-only | `platform.admin.auditTrail(actor)` → chronological table + **"Chain verified / Tampering detected" badge from the hash-chain `intact` flag** (`:11-22`). |
| `/help` (`app/(admin)/help/page.tsx`) | server | Operator help. |
| `/api/images` + `/api/images/[id]` | route handlers | See §3.1. |

**Orphaned dead code** (built, never imported anywhere — verified by grep): `components/app-admin-panel.tsx`, `components/billing-panel.tsx`, `components/deliverability-panel.tsx`, `components/quarantine-preview.tsx`. `instrumentation.ts` is the env-gated OTel/Sentry no-op scaffold.

---

## 3. API routes / server actions inventory

### 3.1 Route handlers

| Route | Method | Auth | Calls | Notes |
|---|---|---|---|---|
| `/api/images` (`app/api/images/route.ts`) | POST | `getActor()` → 401 | `platform.blobs.put` | Signature-editor image upload; JSON `{dataUrl}` or multipart `file`; **raster-only allowlist (no SVG)**, 5 MB cap (`:9-13`); returns opaque `/api/images/<id>`. Because `blobs` targets the shared `/data/attachments`, the id resolves in webmail too (CID inlining on send). |
| `/api/images/[id]` (`app/api/images/[id]/route.ts:25-…`) | GET | `getActor()` → 401 | `platform.blobs.get` | Serves only when the **stored** content-type is on the raster allowlist (stored type = untrusted, anything else 404s, `:39-41`); id regex; hardened headers: nosniff + sandboxing CSP + CORP + no-referrer + no-store. |

### 3.2 Server actions — `lib/actions.ts` (463 lines), `lib/security-actions.ts`

All mutating actions start with `getActor()` and return the shared `ActionResult` envelope; passwords are returned as a **separate `password` field** (rendered by `PasswordChip`, never interpolated into the message where it could be mis-copied).

| Action | Lines | Auth | What it does / side effects |
|---|---|---|---|
| `runGenesis` | `lib/actions.ts:41-59` | none (guarded by flow state) | Min-8 password; `identity.service.bootstrapGenesis({ email, displayName, phishingResistant2sv: formData.get('factor')==='on', recoveryContact })` (`:47-52`); sets the credential; **signs the new super-admin straight in** and redirects to `/dashboard`. The 2SV factor is a **self-attested checkbox** (see §7). |
| `login` | `:61-73` | — | Active user + `credentials.verify`; **generic "Invalid email or password."** for every failure mode (anti-enumeration, `:66-69`); session issue; `mustChangePassword` → `/change-password`. |
| `logout` | `:75-78` | — | Clear cookie, redirect. |
| `createUser` | `:80-130` | actor | Validates local-part (no `@`/spaces) + verified-domain choice; password typed or generated via `generateTempPassword()` = `` `Mb${randomToken(9)}9!` `` (`:25-28`); `identity.service.createUser(actor, …)` (service flags `mustChangePassword`); writes the shared credential; **best-effort welcome email** via `deliverWelcomeMail` (`:114-118`) — `'skipped'` (org disabled it / no `INBOUND_SECRET`) is silent, only a real `'failed'` is appended to the admin-facing message; returns the temp password in the separate field. |
| `resetUserPassword` | `:136-160` | actor | New temp password, `setMustChangePassword(actor, userId, true)` re-arms the forced change, returns the password field. |
| `changePassword` | `:166-187` | actor (self) | Min 8 + confirm; updates credential + `completePasswordChange`. |
| `startDomainVerification` | `:189-218` | actor | `identity.service.startDomainVerification(actor, domain, orgId?)`; returns the ownership TXT (`email-platform-site-verification=<token>`); **re-adding an existing domain is idempotent and never reassigns it** — the result message says so explicitly instead of letting the org picker look applied (`:206-214`). |
| `checkDomain` | `:220-239` | actor | `checkDnsRecords` → `ok` only when **all** records verified; per-record detail left to the table. |
| `createOrganisation` | `:248-270` | actor | Create (name + website) then `redirect('/organisation/<id>')`. |
| `deleteOrganisation` | `:276-294` | actor | Service-guarded: never the default org, never with domains still assigned. |
| `moveDomain` | `:297-317` | actor | `assignDomainOrganization`; revalidates `/domains` + `/organisation`. |
| `updateOrg` | `:326-352` | actor | Name/website; `signatureTemplate` is **`sanitizeEmailHtml`d** and only forwarded when the field is present, so the details form (which omits it) never wipes the template (`:338-345`); `{{variables}}` are plain text and survive sanitisation. |
| `updateWelcomeEmail` | `:370-398` | actor | Enable toggle + subject + sanitized body via the dedicated `updateWelcomeSettings` write path (works on the unnamed fresh-install default org); values equal to the platform defaults are stored as `''` — the **"use the default" sentinel** so un-customised orgs keep following future default improvements (`:383-391`). |
| `uploadOrgDocument` | `:405-434` | actor | 10 MB cap (`:242`); bytes + metadata to `addOrgDocument`. |
| `deleteOrgDocument` | `:437-447` | actor | `removeOrgDocument`. |
| `updatePolicy` | `:449-463` | actor | `platform.admin.updatePolicy(actor, { sendingMode, dmarcRejectEnforced, externalBannerEnabled })`. |
| `releaseQuarantine` / `denyQuarantine` | `lib/security-actions.ts` | actor | ✅ FIXED (2026-08-04): call `reviewQuarantineEntry('release'\|'deny', id, actor.email, note)` via `lib/quarantine-client.ts` (webmail's `/api/quarantine` when configured, local fallback otherwise) and **return the `ReviewResult`** (`{ok, delivered?, dropped?, error?}`) so the UI can announce real outcomes; a missing actor returns `{ok:false,'not signed in'}` instead of a silent no-op. Authorization is enforced by the owning service's roster, not here. Revalidate `/quarantine`. |

### 3.3 `lib/welcome-mail.ts` — the admin→webmail delivery bridge

`deliverWelcomeMail` (`lib/welcome-mail.ts:19-61`): webmail is the sole mailbox writer, so the welcome mail is delivered by POSTing to webmail's **`/api/inbound`** (default `http://127.0.0.1:3000/api/inbound`, overridable via `WEBMAIL_INBOUND_URL`) with the shared `INBOUND_SECRET`. Design points, all in-file:

- Best-effort tri-state `'sent' | 'skipped' | 'failed'` — user creation must never fail because of the welcome mail (`:10-14`).
- **Env read per call, not at module scope** — "route handlers and server actions are separate bundles, so module-level snapshots are the pattern that has silently broken before" (`:16-17`), the same bundle-split invariant documented in webmail.
- Rendered per-org via `organizationForDomain(domain)` + `renderWelcomeEmail` (`:29-36`); sender is a display-only `welcome@<domain>` (`:45-46`).
- `AbortSignal.timeout(5000)` so a wedged webmail can't hold the Create-user action (and its temp password) hostage (`:40-42`).
- A `delivered: 0` response is coerced to `'failed'` — the inbound route silently drops unknown recipients, and the admin must learn the mail didn't land (`:54-57`).

### 3.4 `lib/quarantine-client.ts` — the admin→webmail quarantine review bridge — ✅ NEW (2026-08-04)

The quarantine analogue of §3.3: webmail owns the durable quarantine store AND the mailboxes, so review runs over its secret-gated **`/api/quarantine`** rather than against a console-local store — a release there genuinely re-delivers the retained message. Design points, all in-file:

- **Config per call, never at module scope** (the chat-upload-token bundle-split lesson): base URL = `WEBMAIL_INTERNAL_URL`, or derived by stripping `/api/inbound` off `WEBMAIL_INBOUND_URL`; auth = the same `INBOUND_SECRET` channel the welcome-mail sender uses. `quarantineSource()` reports `'webmail' | 'local'`.
- `listQuarantineEntries()` — GET with a 5 s `AbortSignal.timeout`, `cache: 'no-store'`; returns `QuarantineEntryView[]` (ISO dates, `hasContent` flag — `contentRef` never crosses).
- `reviewQuarantineEntry(action, id, reviewer, note?)` — POST with a 10 s timeout; reads the response **once as text** (webmail answers JSON on success/502 but plain text on 401/403/404/409) and maps everything to a `ReviewResult` `{ok, delivered?, dropped?, error?}`.
- **Fallback**: with no URL/secret (local dev, tests) reviews run against the in-process demo store so the page keeps working — entries then live only in this process and a release is state-only (no retained content).
- Tests: `test/quarantine-client.test.ts` (source resolution, URL derivation, list/review over HTTP, 403/502 error surfacing, local fallback).

---

## 4. Auth & session flow

- **Cookie**: `ep_admin_session`, httpOnly, lax, 12 h, same `SESSION_COOKIE_SECURE` override semantics as webmail (`lib/session.ts:5,33-48`). Different cookie name ⇒ admin and webmail sessions are independent even on one host.
- **`getActor()`** (`lib/session.ts:14-25`) — identical shape to webmail's.
- **Genesis**: reachable only while `genesisCompleted()` is false (`app/genesis/page.tsx:17`); `runGenesis` bootstraps the super-admin, sets the password, and self-signs-in (`lib/actions.ts:41-59`). The "phishing-resistant 2SV" requirement is satisfied by a checkbox (`genesis-form.tsx:92-98` — "I have enrolled a phishing-resistant factor") mapped to `factor==='on'`; **no WebAuthn ceremony verifies it**.
- **Login / change-password**: same anti-enumeration and forced-rotation flow as webmail (`lib/actions.ts:61-73,166-187`), enforced both at login redirect and in the `(admin)` layout re-check (`app/(admin)/layout.tsx:15-17`).
- **Authorization model**: the `(admin)` layout gates **authentication only**. Role enforcement (RBAC) is delegated to the service layer — nearly every service call takes the `actor` and the packages decide (`identity.service.createUser(actor, …)`, `admin.updatePolicy(actor, …)`, `admin.auditTrail(actor)`). There is **no per-route RBAC in the console itself**: any authenticated console user reaches every screen, and pages whose reads don't take an actor (e.g. `inbound.listQuarantine()`, `security.posture()`) are effectively visible to any signed-in identity (§7).

---

## 5. Key UI flows (end-to-end)

### 5.1 Genesis (first run)
Fresh store → `/` lands on `/genesis` → form (name, admin email, recovery contact, min-8 password, 2SV attestation checkbox) → `runGenesis` → `bootstrapGenesis` creates the super-admin (root of trust) → credential written → session issued → `/dashboard`. Afterwards `/genesis` permanently redirects to `/login` (`app/genesis/page.tsx:17`). With `IDENTITY_STORE_DIR` set the super-admin persists; without it, every restart is a fresh genesis (`lib/platform.ts:61-64`).

### 5.2 Create user (+ welcome mail → webmail inbound)
`/users` form: local-part + verified domain (picker fed by the domains store) + role + optional designation + typed-or-generated password → `createUser` (`lib/actions.ts:80-130`) → identity record (`mustChangePassword` armed) + credential in the shared `credentials.json` → `deliverWelcomeMail` POSTs the org-rendered welcome HTML to webmail's `/api/inbound` with `INBOUND_SECRET` (§3.3) → webmail files it into the new mailbox (recipient is now an active user). Admin UI shows the result message + a `PasswordChip` with the temp password to hand over; first webmail login forces `/change-password`.

### 5.3 Domain verify (DNS grading + auto-recheck)
`startDomainVerification` registers the domain (ownership token + DKIM keypair via `NodeDkimKeyGenerator`) under the chosen org and returns the TXT record to publish. The `/domains` server render then **live-grades** every domain: `checkDnsRecords` (ownership TXT, MX, SPF, DKIM, DMARC against real DNS via `NodeDnsVerifier`) and `detectDnsProvider` (NS fleet + Domain Connect `_domainconnect` probe) run in parallel per domain, each `.catch(() => null)` so a resolver failure never takes the page down (`app/(admin)/domains/page.tsx:60-80`). The table shows expected-vs-found per record with copy buttons; `ProviderBadge` names the DNS host. While unverified, `AutoRecheck` (`app/(admin)/domains/auto-recheck.tsx`) silently `router.refresh()`es every 30 s, giving up after 30 min ("records that haven't propagated by then need a human"). Verified domains become selectable in the user-provisioning form, and their DKIM key is what webmail's outbound resolver signs with.

### 5.4 Org signature / welcome email
`/organisation/[id]`: the signature template is rich HTML with `{{name}}/{{designation}}/{{organization}}/{{website}}`-style variables; images upload through `/api/images` into the **shared** blob store. `updateOrg` sanitizes and saves only when the field is present (`lib/actions.ts:338-345`). Webmail then renders the template per signed-in user in its mail layout and offers it as the "Company signature" in the composer. Welcome email settings follow the `''`-sentinel default-following scheme (`:383-391`) and are consumed by `deliverWelcomeMail` at provisioning time.

### 5.5 Quarantine review — ✅ FIXED (2026-08-04): now an HTTP client of the webmail-owned durable quarantine
End-to-end: the MX daemon quarantines a message and forwards its full envelope + reasons to webmail `/api/inbound` (`disposition:'quarantine'`) → webmail retains it durably (entry + content blob under `/data/quarantine`) → `/quarantine` here lists it via `listQuarantineEntries()` (`lib/quarantine-client.ts`, webmail's `/api/quarantine`) → Release calls `reviewQuarantineEntry('release', id, actor.email, …)`; webmail's roster (live-directory active admins) authorizes, and the release **re-delivers the retained message** through webmail's shared filing path — the UI announces "delivered to N recipient(s)"; a failed re-delivery reverts the entry to pending (visible error, retryable). Deny marks the entry without delivering. Expired entries (`QUARANTINE_DAYS`, default 30) are purged webmail-side. In unconfigured local dev, `ensureSecuritySeeded()` populates the in-process fallback store instead (release there is state-only). Read-only sibling dashboards: security posture (7 controls), deliverability (stream health + warming), compliance, and the audit page whose "Chain verified / Tampering detected" badge surfaces the hash-chain `intact` verification (`app/(admin)/audit/page.tsx:11-22`).

---

## 6. Cross-boundary invariants

1. **File-level contract with webmail.** `users.json`, `credentials.json`, org profile/documents, the domains store (DKIM private keys), and `/data/attachments` are the integration surface — there is no API between the two apps except webmail's `/api/inbound` (welcome mail). The attachment dir equality is load-bearing: an admin-uploaded signature image id must dereference in webmail's blob store at send time (`lib/platform.ts:65-71`).
2. **Bundle-split / env-per-call.** `deliverWelcomeMail` reads `INBOUND_SECRET`/`WEBMAIL_INBOUND_URL` per invocation precisely because module-scope env snapshots differ between route-handler and server-action bundles (`lib/welcome-mail.ts:16-17`) — the same invariant that bit webmail's chat-attachment secret.
3. **globalThis platform.** `__adminPlatform` memoization (`lib/platform.ts:54,112-113`) is the only sanctioned shared state; everything else is per-request.
4. **Server-side labels at the client boundary.** Client forms must not import `@email-platform/identity-directory` (Node adapters — `node:dns`, `node:fs`); the domains page therefore precomputes org labels server-side and passes plain `OrganisationOption[]` down (`app/(admin)/domains/page.tsx:52-59`).
5. **Sanitize-at-boundary.** Every admin-authored rich field (`signatureTemplate`, welcome template) goes through the shared `sanitizeEmailHtml` before persistence (`lib/actions.ts:344,382`), so what webmail later renders/inlines is already clean; plain-text `{{variables}}` survive.
6. **Secrets in results, not messages.** Generated/temp passwords travel in the dedicated `password` result field consumed by `PasswordChip` — never embedded in the human-readable `message`.

---

## 7. Risks / gaps

- **No per-route RBAC in the console.** `(admin)/layout.tsx` checks only authentication (`:11-12`); role checks live in whichever service call takes the actor. Reads that don't (quarantine list, posture, deliverability) are exposed to any signed-in console identity, and there is no UI-level notion of admin tiers.
- **Genesis 2SV is self-attested.** `phishingResistant2sv` is a checkbox (`app/genesis/genesis-form.tsx:92-98`; `lib/actions.ts:50`), not a verified WebAuthn enrollment — the "phishing-resistant" claim then propagates into session claims (`phishingResistant`) as if proven.
- **Password minimum is 8 chars** for genesis and change-password (`lib/actions.ts:44-45,174-176`) with no complexity/breach checking; the generated `Mb…9!` temp format is strong but hand-typed initial passwords are only length-checked.
- **Ephemeral operational state.** admin-control-plane (policy + audit), security-access, compliance, deliverability, and reputation are all in-memory — a restart wipes the audit chain and policy back to defaults even when identity/domains persist. Sessions are in-memory too (restart logs every admin out). ✅ FIXED (2026-08-04) for the quarantine queue: the operational quarantine is now webmail's **durable** store (`/data/quarantine`) reviewed over HTTP (§3.4); only the console's local demo fallback remains in-memory.
- **Hard-coded quarantine reviewer roster** `['admin@acme.com']` — release/deny always threw `PermissionDenied` because the actions passed `actor.userId` against that email roster. ✅ FIXED (2026-08-04): the composition now supplies a dynamic `rosterProvider` deriving reviewers from ACTIVE `super_admin`/`delegated_admin` emails via `identity.service.listUsers()` (`lib/platform.ts:95-112`; dynamic roster wins over the static fallback), and `lib/security-actions.ts` passes `actor.email`.
- **Orphaned components**: `app-admin-panel`, `billing-panel`, `deliverability-panel`, `quarantine-preview` are built but never mounted — drift risk and confusing signal for readers (candidates for deletion or wiring).
- **Demo seeding on real deployments**: `ensureSecuritySeeded` has no env kill-switch analogous to `SEED_DEMO_DATA` — the seeded spoof/malware entries and telemetry appear wherever the pages that call it are first rendered (in-memory only, but noisy).
- **Welcome-mail failure surfacing is coarse**: `'skipped'` (missing `INBOUND_SECRET`) is silent by design (`lib/welcome-mail.ts:12-13`) — a prod misconfiguration looks identical to an org that disabled welcome mail.
- **`NodeDnsVerifier` uses the host resolver**: DNS grading truthfulness depends on the container's resolver path (split-horizon/VPC DNS can grade green while the public internet disagrees).

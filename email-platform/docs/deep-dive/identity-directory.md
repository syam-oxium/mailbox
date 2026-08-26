# identity-directory — Deep Dive

> Identity, directory, and domain foundation of the platform: users + roles, OU tree, genesis super-admin bootstrap, multi-organisation identity (name / signature template / welcome email / company documents), domain ownership verification with full deliverability-DNS issuance and grading, and DNS-provider detection. Implements **CAP-ADM + CAP-FND** (Doc-1 §4.7 + §4.1); acceptance criteria **SYS-ADM-001…005**, **SYS-FND-001…004**, plus **SYS-SEC-001** (phishing-resistant 2SV for admins) and **SYS-ARCH-002/003** (contracts-only communication, hexagonal layout). The largest service in the repo (~30 files).

All paths below are relative to `services/identity-directory/` unless absolute.

---

## 1. Source map

### `src/domain/` — pure domain core (no I/O, no framework imports)

**`src/domain/organization.ts` (91 lines)** — organisation identity model.

- `OrgDocument` (lines 12–18): metadata for one uploaded company document — `id`, `filename`, `contentType`, `sizeBytes`, `uploadedAt`. Bytes live elsewhere (blob store), keyed by `id` (lines 3–5, 11).
- `OrganizationProfile` (20–39): `name`, `website`, `documents[]`, `signatureTemplate` (raw HTML with `{{placeholders}}`, `''` ⇒ none, 24–29), `welcomeEnabled` (31), `welcomeSubject` (`''` ⇒ platform default, 32–33), `welcomeTemplate` (`''` ⇒ platform default, 34–38).
- `DEFAULT_ORGANIZATION` (42–50): the empty starting profile; note `welcomeEnabled: true` is the default.
- `withOrganizationDefaults(org)` (57–59): `{ ...DEFAULT_ORGANIZATION, ...org }` — merges a stored record over the defaults so records persisted **before** a field existed (e.g. the welcome-email fields) read back complete. Every service read path applies this because the keyed file store returns records verbatim (52–56).
- `Organization` (62–66): `OrganizationProfile` + `id: OrganizationId` + `createdAt` (ISO; `''` for the implicit default organisation until first save, 64–65).
- `DEFAULT_ORGANIZATION_ID` (73): `asId<'OrganizationId'>('org-default')` — every deployment implicitly has this organisation from day one; it is what the pre-multi-org singleton profile migrates onto and what unassigned domains resolve to (68–72).
- `defaultOrganization()` (76–78): fresh lazy default-org object (`createdAt: ''`).
- `normalizeWebsite(website)` (85–90): trims; bare host → `https://` prefix; blank → `''`. Purely syntactic.

**`src/domain/org-unit.ts` (34 lines)** — OU tree (Doc-1 §4.1; settings inherit parent→child, 3–6).

- `OrgUnit` (7–11): `id`, `name`, `parentId: OrgUnitId | null`.
- `isDescendant(units, candidate, ancestor)` (13–24): walks `parentId` chain upward.
- `wouldCreateCycle(units, moving, newParent)` (27–33): `moving === newParent || isDescendant(units, newParent, moving)` — the guard `moveOrgUnit` enforces.

**`src/domain/user.ts` (38 lines)** — directory account model.

- `UserStatus` (4): `'active' | 'suspended'`.
- `User` (6–28): `id`, `email`, `displayName`, `roles: Role[]`, `orgUnitId: OrgUnitId | null`, `status`, optional `designation` (13–18; legacy records lack it, treated as "no designation"), `phishingResistant2sv` (19–20, SYS-SEC-001), optional `mustChangePassword` (21–26; legacy `undefined` treated as `false` everywhere via the `=== true` idiom), `createdAt`.
- `isSuperAdmin(user)` (30–32).
- `requiresPhishingResistant2sv(roles)` (35–37): true for `super_admin` or `delegated_admin` (Doc-1 SYS-SEC-001).

**`src/domain/genesis.ts` (37 lines)** — first-run bootstrap invariants (Doc-1 §2.3, RISK-32; Doc-2 UI-ADM-005; header 4–8).

- `GenesisRequest` (9–14): `email`, `displayName`, `phishingResistant2sv`, `recoveryContact`.
- `GenesisAlreadyCompletedError` (16–20): "permanently disabled" once a super-admin exists.
- `WeakGenesisFactorError` (22–26).
- `assertCanBootstrap(superAdminCount, req)` (28–36): throws if a super-admin already exists (29); requires a phishing-resistant factor (30–32) and a non-blank recovery/break-glass contact (33–35). NOTE the second half of the condition on line 30 — `!requiresPhishingResistant2sv(['super_admin'])` — is a tautology (always `false`, see §8).

**`src/domain/domain-registration.ts` (38 lines)** — domain-ownership verification record (Doc-1 CAP-FND / SYS-FND-001; we mint the token, no third-party call, 5–8).

- `DomainVerificationStatus` (3): `'pending' | 'verified'`.
- `DomainRegistration` (9–28): `domain`, optional `orgId` (absent on pre-multi-org records, 10–15), `token`, `status`, `verifiedAt: string | null`, and per-domain `dkim: { selector, publicKey, privateKey }` (19–27) — the private key is retained server-side for outbound signing and never exposed to clients.
- `verificationTxtRecord(reg)` (30–32): `{ name: reg.domain, value: 'email-platform-site-verification=<token>' }`.
- `domainOrgId(reg)` (35–37): `reg.orgId ?? DEFAULT_ORGANIZATION_ID` — the **only** correct way to resolve a registration's owning organisation (legacy fallback).

**`src/domain/dns-records.ts` (301 lines)** — SYS-FND-001 deliverability record set + grading; PURE (header 1–14).

- Types: `DnsRecordKind` (16), `DnsRecordType` (17), `DnsRecordStatus` (20: `verified` / `not_propagated` / `mismatch`), `DnsGrade` (28–31: status + optional human `detail` — the detail exists chiefly for CONFLICTS where the owner's own record is correct but a leftover coexists, 22–27), `RequiredDnsRecord` (33–46: kind, type, `host` in provider convention, `fqdn` to query, `value`, optional MX `priority`, `purpose`), `CheckedDnsRecord` (48–52), `MailDnsConfig` (55–64: `mx[]`, `spfMechanism`, `dkimSelector`, `dmarc.{policy,rua}`).
- Helpers: `fqdn()` (68–70), `normalizeName()` (73–75: lowercase + strip one trailing dot), `stripWhitespace()` (78–80: collapse TXT chunking).
- Value builders: `verificationValue` (90–92), `spfValue` (94–96: `v=spf1 <mech> ~all`), `dkimValue` (98–100: `v=DKIM1; k=rsa; p=<key>`), `dmarcValue` (102–104: `v=DMARC1; p=<policy>; rua=mailto:<rua>; fo=1`).
- `requiredDnsRecords(inputs, config)` (107–164): builds verification TXT at apex (112–121), one MX per configured exchange (123–133), SPF TXT at apex (135–142), DKIM TXT at `<selector>._domainkey` (144–152), DMARC TXT at `_dmarc` (154–161).
- Grading (166–300) — see §3 for the algorithms: `gradeVerification` (168–173), `gradeSpf` (175–196), `gradeDkim` (198–208), `parseDmarcTags` (211–224), `gradeDmarc` (232–250), `gradeMx` (261–284), `gradeTxt` dispatcher (287–300).

**`src/domain/dns-provider.ts` (203 lines)** — NS-fleet → provider classification; PURE (header 1–12).

- `DnsProviderInfo` (16–25): `id`, `displayName`, `dnsManagementUrl(domain)` deep link, `supportsDomainConnect`.
- `NsMatchRule` (28–33): `suffixes` (exact or `.suffix` match) and/or `infixes` (substring, for per-zone fleets like `awsdns-NN`).
- `PARKING_NS_SUFFIXES` (41): `{'dns-parking.com'}` — Hostinger's parking fleet; `isParkingNs(nsHosts)` (44–50) is true only when **every** host is a parking host (empty set ⇒ false), so the UI can warn the domain is not actually configured (35–40).
- `PROVIDERS` (57–171): 12-entry table in **tie-break priority order** — godaddy (`domaincontrol.com`), cloudflare (`ns.cloudflare.com`), namecheap (`registrar-servers.com`), route53 (infix `awsdns-`), hostinger (`dns-parking.com`, `hostinger.com`), ionos (infix `ui-dns.`), squarespace, wix, porkbun, ovh, gandi, google-cloud-dns (`googledomains.com` + infix `ndsr`). Domain Connect flags: godaddy / cloudflare / ionos `true`, everything else `false`.
- `matchesRule` (173–177), `detectProviderFromNs(nsHosts)` (184–202): each host votes for the **first** table entry it matches; most votes wins; ties break by table order; no match ⇒ `null`.

**`src/domain/signature-template.ts` (38 lines)** — org signature rendering; PURE deterministic string→string (1–5).

- `SIGNATURE_TEMPLATE_VARIABLES` (8–14): `name`, `email`, `designation`, `organization`, `website` (exported so the admin UI can render insert-buttons, 7).
- `renderSignatureTemplate(template, vars)` (31–37): regex `\{\{\s*([a-zA-Z]+)\s*\}\}`; case-insensitive + whitespace-tolerant; recognised key missing ⇒ `''` (stripped); **unrecognised token left untouched** so unrelated `{{ }}` text survives (23–30).

**`src/domain/welcome-email.ts` (65 lines)** — per-organisation welcome mail rendering; PURE, delivery is the caller's concern (1–7).

- `DEFAULT_WELCOME_SUBJECT` (12): `'Welcome to {{organization}}'`; `DEFAULT_WELCOME_TEMPLATE` (15–19): 3-paragraph HTML default.
- `WelcomeRecipient` (22–26); `escapeHtml` (29–35).
- `renderWelcomeEmail(org, recipient)` (44–64): `null` when `org.welcomeEnabled` is false (48); variables HTML-escaped for the **body** (56–58) but substituted **raw into the subject** (mail clients treat subjects as plain text, 37–43); subject whitespace-collapsed and a blank render falls back to `'Welcome'` (59–63).

### `src/application/`

**`src/application/identity-service.ts` (683 lines)** — the use-case orchestrator; every method documented in §3. Key structural pieces: `IdentityServiceDeps` (57–69: `users`, `orgUnits`, `domains`, `dns`, `domainConnect`, `dkim`, `mailDns`, `organizations`, `orgDocuments`, `ids`, `clock`), `DnsProviderDetection` (72–76), `Actor` (78–81: `userId` + `roles`), `assert()` helper (83–85), `overlayDomainConnect()` (91–104), and the `IdentityService` class (106–682).

### `src/ports/outbound/`

**`src/ports/outbound/repositories.ts` (81 lines)** — outbound ports.

- `Clock` (7–9), `IdGenerator` (12–14: mints opaque ids for records without a branded domain id).
- `UserRepository` (16–22: `save`, `findById`, `findByEmail`, `list`, `countSuperAdmins`), `OrgUnitRepository` (24–28), `DomainRepository` (30–34).
- `OrganizationRepository` (41–47: `save`/`get`/`all`/`remove`; the implicit default may be absent until first save — the service materialises it lazily, 36–40).
- `OrgDocumentBlobStore` (50–54: `put`/`get`/`delete` opaque bytes by document id).
- `DnsVerifierPort` (57–65: `hasTxtRecord`, `txtRecords` — chunks joined, `[]` on failure, `mxRecords`, `nsRecords`).
- `DkimKeyPair` (68–72: selector, base64 SPKI public key = the `p=` value, PEM private key), `DkimKeyGeneratorPort` (78–80).

**`src/ports/outbound/domain-connect.ts` (30 lines)** — Domain Connect protocol port (https://www.domainconnect.org, header 1–8).

- `DomainConnectSettings` (11–22): `providerId`, optional `providerName`, optional `urlSyncUX`, `urlAPI`, optional `urlControlPanel` — the subset of a provider's `/v2/<domain>/settings` payload the platform uses.
- `DomainConnectSettingsPort` (24–29): `fetchSettings(domain)` (null when unsupported), `checkTemplateSupport(urlAPI, providerId, serviceId)`.

### `src/adapters/outbound/`

**`src/adapters/outbound/file-store.ts` (217 lines)** — the durable file layer; fully documented in §5. Contains `JsonKeyedStore<T>` (27–89), `FileUserRepository` (91–112), `FileOrgUnitRepository` (114–128), `FileDomainRepository` (130–144, keys by `domain.toLowerCase()` at 133), `FileOrganizationRepository` (154–216, incl. the legacy `org-profile.json` migration at 166–188).

**`src/adapters/outbound/file-org-docs.ts` (61 lines)** — filesystem blob store, one file per document at `<dir>/<id>` (5–10).

- `pathFor(id)` (16–23): defense-in-depth path-escape guard — rejects `''`, `.`, `..`, and any id containing `/` or `\` ("a FLAT directory is the contract", 17–19).
- `put` (25–40): validates **before** chaining so a rejected write never poisons the shared `writeChain` (26–31); then `mkdir -p`, temp write `0600`, rename (33–39).
- `get` (42–50): `ENOENT → null`; **any other read failure (EACCES, EIO) throws** (47–48).
- `delete` (52–59): unlink; ENOENT ignored.

**`src/adapters/outbound/node-dns.ts` (143 lines)** — real DNS + real DKIM keygen.

- `makeResolver(servers)` (9–19: invalid server list keeps system defaults), `recursiveServers()` (22–28: `DNS_RESOLVERS` env, default `1.1.1.1,8.8.8.8`), module-level `recursive` resolver (29).
- `authoritativeServers(name)` (41–63): the point of the adapter — verification must reflect what the owner published **right now**, not a cached recursive answer (31–40). Walks labels name→parent (never into the TLD: loop bound `i <= labels.length - 2` at 43), asks the recursive resolver for NS at each level, resolves up to 4 NS hosts to IPv4 (53–59), and queries those IPs directly. Empty result ⇒ fall back to the recursive resolver via `authoritativeResolver` (65–68) — a record then simply stays unverified rather than falsely verified.
- `NodeDnsVerifier` (76–118): `txtRecords` joins ≤255-byte TXT chunks with no separator (85–94); `mxRecords` (96–102) and `nsRecords` (104–110, recursive-only) return `[]` on any lookup failure; `hasTxtRecord` (112–117) matches either the full `k=v` value or the bare token after `=`.
- `NodeDkimKeyGenerator` (128–142): `generateKeyPairSync('rsa', { modulusLength: 2048 })`; public key exported as SPKI PEM then stripped to the base64 DER body — the exact DKIM `p=` value (135–139); private key PKCS#8 PEM.

**`src/adapters/outbound/domain-connect-http.ts` (164 lines)** — real Domain Connect discovery; SSRF-hardened (see §4). `HOSTNAME_PATTERN` (14), `SAFE_ID_PATTERN` (16), `MAX_RESPONSE_BYTES = 64 * 1024` (17), `REQUEST_TIMEOUT_MS = 4_000` (18), Zod `settingsSchema` (21–27), `isPrivateIpv4` (29–45), `isForbiddenAddress` (48–56), `HttpDomainConnectSettings` (68–149: `fetchSettings` 75–89, `checkTemplateSupport` 91–103, `resolvesPublicly` 105–114, `safeGet` 117–132, `safeGetJson` 134–148), `parseAllowedApiBase` (152–163).

**`src/adapters/outbound/in-memory.ts` (184 lines)** — test/zero-config fakes: `InMemoryUserRepository` (23–45), `InMemoryOrgUnitRepository` (47–58), `InMemoryDomainRepository` (60–71; note `save` keys by `reg.domain` verbatim at 63 while `get` lowercases at 66), `InMemoryOrganizationRepository` (74–88), `InMemoryOrgDocumentBlobStore` (91–102), `StubDnsVerifier` (105–133: a controllable fake zone with `publishTxt`/`publishMx`/`publishNs`), `InMemoryDomainConnectSettings` (136–156), `StubDkimKeyGenerator` (159–167: deterministic keys, "never used in production"), `SystemClock` (169–173), `SequentialIds` (176–183: `<prefix>-<n>`, resets per process — the source of the historical doc-id collision, see §3/§7).

### `src/config/`

**`src/config/mail-dns.ts` (43 lines)** — resolves the platform mail-infrastructure config the customer's DNS points at; everything env-overridable (3–7).

- `readMailDnsConfig(env)` (10–39): `MAIL_PLATFORM_DOMAIN` default `groviamail.com` (11); `MAIL_MX` as comma-separated `host:priority` pairs, default `mx1.<platform>`:10, `mx2.<platform>`:20 (13–24); `MAIL_DMARC_POLICY` accepts only `none`/`reject`, anything else ⇒ **`quarantine`** (26–28); `MAIL_SPF_MECHANISM` default `include:_spf.<platform>` (32); `MAIL_DKIM_SELECTOR` default `'grovia'` (33); `MAIL_DMARC_RUA` default `dmarc@<platform>` (36).
- `DEFAULT_MAIL_DNS_CONFIG` (42): `readMailDnsConfig({})`.

### Composition root

**`src/index.ts` (128 lines)** — barrel + wiring.

- Re-exports **everything**: all domain modules (25–33), the application service (34), config (35), port types (36–51), and — crucially — all adapters including the `node:fs`-importing file adapters (52–71). This is the client/server import-boundary hazard (§8).
- `fileOrganizationAdapters(dir)` (89–100): `FileOrganizationRepository('${dir}/organizations.json', '${dir}/org-profile.json')` + `FileOrgDocumentBlobStore('${dir}/org-docs')`.
- `createIdentityDirectory(overrides)` (106–127): default in-memory wiring for every dep; returns `{ service, dns, domainConnect, deps }` so tests can drive the fake zone directly.

### `tests/unit/` (11 files — inventory in §7)

`identity-service.test.ts` (193), `organization-service.test.ts` (476), `file-store.test.ts` (286), `dns-records.test.ts` (210), `dns-provider.test.ts` (81), `genesis.test.ts` (38), `domain-connect-discovery.test.ts` (143), `node-dns.test.ts` (36), `org-doc-id-uniqueness.test.ts` (117), `signature-template.test.ts` (63), `welcome-email.test.ts` (87).

Support files: `package.json`, `tsconfig.json`, `vitest.config.ts`, `README.md` (capability/traceability table; states hexagonal layout enforced by dependency-cruiser).

---

## 2. Domain model

### User (`src/domain/user.ts:6–28`)

| Field                  | Type                      | Notes                                                                              |
| ---------------------- | ------------------------- | ---------------------------------------------------------------------------------- |
| `id`                   | `UserId`                  | branded id, minted via `newId`                                                     |
| `email`                | `string`                  | parsed through `EmailAddress.parse` before creation (identity-service.ts:111, 169) |
| `displayName`          | `string`                  |                                                                                    |
| `roles`                | `Role[]`                  | empty input defaults to `['user']` (identity-service.ts:182)                       |
| `orgUnitId`            | `OrgUnitId \| null`       |                                                                                    |
| `status`               | `'active' \| 'suspended'` |                                                                                    |
| `designation?`         | `string`                  | omitted entirely when blank (identity-service.ts:188–189); legacy = no designation |
| `phishingResistant2sv` | `boolean`                 | SYS-SEC-001; admins must enrol before elevation (identity-service.ts:144–146)      |
| `mustChangePassword?`  | `boolean`                 | legacy `undefined` ⇒ `false`; compared as `=== true` (user.ts:21–26)               |
| `createdAt`            | `string`                  | ISO from `Clock`                                                                   |

Invariants: `requiresPhishingResistant2sv` for `super_admin`/`delegated_admin` (user.ts:35–37); admin-provisioned accounts always start `mustChangePassword: true` (identity-service.ts:186–187); the genesis admin starts `false` (identity-service.ts:124–125).

### OrgUnit (`src/domain/org-unit.ts:7–11`)

| Field      | Type                |
| ---------- | ------------------- |
| `id`       | `OrgUnitId`         |
| `name`     | `string`            |
| `parentId` | `OrgUnitId \| null` |

Invariant: `wouldCreateCycle` (org-unit.ts:27–33) — a node may not move under itself or its own descendant; enforced by `moveOrgUnit` (identity-service.ts:521–523) with a `ConflictError`.

### Organization (`src/domain/organization.ts:62–66`) and OrgDocument (12–18)

| Field               | Type             | Notes                                                                                                                 |
| ------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------- |
| `id`                | `OrganizationId` | `'org-default'` for the implicit default                                                                              |
| `name`              | `string`         | `''` allowed only on the default org (create/update require non-blank, identity-service.ts:290, 375)                  |
| `website`           | `string`         | normalized via `normalizeWebsite` (organization.ts:85–90)                                                             |
| `documents`         | `OrgDocument[]`  | metadata only; bytes in the blob store                                                                                |
| `signatureTemplate` | `string`         | raw HTML, `{{}}` placeholders; `''` ⇒ none                                                                            |
| `welcomeEnabled`    | `boolean`        | default `true`                                                                                                        |
| `welcomeSubject`    | `string`         | `''` ⇒ platform default                                                                                               |
| `welcomeTemplate`   | `string`         | `''` ⇒ platform default                                                                                               |
| `createdAt`         | `string`         | `''` until the implicit default's first save; stamped on first write (identity-service.ts:382–383, 410–411, 443, 464) |

`OrgDocument`: `id` (`doc-<random>` for new records; legacy `doc-N` keeps resolving — identity-service.ts:428–433), `filename`, `contentType`, `sizeBytes`, `uploadedAt`.

### The multi-org model, in full

- **`DEFAULT_ORGANIZATION_ID = 'org-default'`** (organization.ts:73). It exists **lazily**: reads see it before any save. `getOrganization()` returns `defaultOrganization()` when the store has no record for it (identity-service.ts:261–266); `listOrganizations()` prepends it when absent and sorts it first, remaining orgs oldest-first by `createdAt` (identity-service.ts:246–258).
- **`withOrganizationDefaults`** (organization.ts:57–59) is applied on **every** service read path — `listOrganizations` (identity-service.ts:249), `getOrganization` (263), `organizationForDomain` (278) — so records persisted before a field existed (e.g. welcome-email fields added later) read back complete. Verified by test `organization-service.test.ts:91–108`.
- **`domainOrgId(reg) = reg.orgId ?? DEFAULT_ORGANIZATION_ID`** (domain-registration.ts:35–37) — the legacy fallback: registrations persisted before multi-org have no `orgId` and belong to the default organisation. Used by `deleteOrganization`'s assignment scan (identity-service.ts:323), `organizationForDomain` (276), and the admin console (domains page org labels, `apps/admin-console/app/(admin)/domains/page.tsx:69`; the "kept" message in `lib/actions.ts:206–210`).
- **`organizationForDomain(domain)`** (identity-service.ts:274–279): open read; resolves the registration, then its org; an **unregistered domain**, a **pre-multi-org registration**, and a **dangling org reference** all degrade to the default organisation profile rather than failing mail chrome. This is how webmail resolves the sender's org identity (§6).
- **`deleteOrganization` guards** (identity-service.ts:313–335): (1) the default organisation can never be deleted (318–320) — it is the fallback everything unassigned resolves to; (2) an organisation with domains still assigned (scanned via `domainOrgId`, 323) is refused with a `ConflictError` listing the domains (324–330) — so no domain is ever left pointing at a missing organisation; (3) on success the org's document blobs are deleted before the record (331–334). The repository layer adds a third protection: the legacy-profile fallback only ever materialises the **default** org, so it can never resurrect a deleted record (file-store.ts:208–215).

### DomainRegistration (`src/domain/domain-registration.ts:9–28`)

| Field             | Type                      | Notes                                                     |
| ----------------- | ------------------------- | --------------------------------------------------------- |
| `domain`          | `string`                  | parsed via `DomainName.parse`; store keys lowercase       |
| `orgId?`          | `OrganizationId`          | absent = legacy = default org (resolve via `domainOrgId`) |
| `token`           | `string`                  | `randomToken(16)` minted once (identity-service.ts:553)   |
| `status`          | `'pending' \| 'verified'` | flips one-way on TXT confirmation                         |
| `verifiedAt`      | `string \| null`          |                                                           |
| `dkim.selector`   | `string`                  | from `MailDnsConfig.dkimSelector` (default `grovia`)      |
| `dkim.publicKey`  | `string`                  | base64 SPKI DER — the DNS `p=` value                      |
| `dkim.privateKey` | `string`                  | PKCS#8 PEM, server-side only, never sent to clients       |

Invariant: token + DKIM material are **never rotated** for an existing registration (idempotent `startDomainVerification`, §3), and survive an org move untouched (identity-service.ts:340–341; test organization-service.test.ts:438–441).

---

## 3. Application logic

All mutating methods take an `Actor` and guard with `can(actor.roles, permission)` from `@email-platform/authn` (`packages/authn/src/permissions.ts:26–47`: `super_admin` holds `'*'`; `delegated_admin` holds `admin.users.manage`, `admin.mail_policy.manage`, etc.).

### Genesis one-shot bootstrap (identity-service.ts:110–134)

`bootstrapGenesis(req)` parses the email (111–112), counts existing super-admins through the repo (113), and delegates the invariants to `assertCanBootstrap` (114 → genesis.ts:28–36): any existing super-admin ⇒ `GenesisAlreadyCompletedError` — the flow is **permanently** disabled; no phishing-resistant factor ⇒ `WeakGenesisFactorError`; blank recovery contact ⇒ `ConflictError`. The created user gets `roles: ['super_admin']`, `mustChangePassword: false` (they chose their own password during setup, 124–125). `genesisCompleted()` (132–134) is the read the console's routing uses. Because "does a super-admin exist" is answered by `countSuperAdmins()` over the durable user store, the one-shot property is exactly as strong as the store is honest — which is why the file store fails loud instead of reporting empty on read errors (§5).

`grantSuperAdmin` (137–153) is the ongoing elevation path (any `admin.roles.manage` holder): refuses unless the target already has `phishingResistant2sv` (144–146), and unions roles via a `Set` (147–150).

### Idempotent `startDomainVerification` (identity-service.ts:530–560)

Guarded by `admin.mail_policy.manage` (535–538). Parses the domain (539–540), resolves the target organisation up front so an unknown org is rejected **before** any write (541–542; the default always resolves). Then the security-critical part (543–548): if a registration already exists it is returned **as-is** — same token, same DKIM keypair, same organisation. Rotation would silently invalidate the records the owner already published in DNS, producing a perpetual "token keeps changing / mismatch" loop; and re-adding must never be a silent org reassignment. Only for a genuinely new domain does it generate a DKIM keypair (549) and mint `randomToken(16)` (553). This idempotence is coupled to the fail-loud store guarantee (§5): if a read error were treated as "not found", this method would regenerate the material it exists to preserve.

### `checkDnsRecords` + the grading algorithms (identity-service.ts:589–627; dns-records.ts:166–300)

`checkDnsRecords` builds the full required set via `recordsFor` (563–573), then grades each record against live DNS: MX records through `gradeMx` with `platformMxHosts` = every exchange we issue, so a sibling platform MX is never read as foreign (605–610); TXT-family through `gradeTxt` (611–614). If the **verification** record grades `verified` and the registration is still pending, the domain flips to `verified` and is persisted (617–623). Returns `{ registration, records, allVerified }` (625–626). Note the deliberate looseness: ownership-verified ≠ all-green — a domain can be `verified` while SPF/MX still conflict (test dns-records.test.ts:171–198).

The grading algorithms (all pure):

- **`gradeVerification`** (dns-records.ts:168–173): match either the full `email-platform-site-verification=<token>` string or the bare token.
- **`gradeSpf`** (175–196): filters TXTs starting `v=spf1`. **More than one SPF record ⇒ `mismatch`** regardless of content, with a detail explaining RFC 7208 §3.2 permerror — receivers treat SPF as broken even when one of the records is ours; registrars' bundled email products commonly leave a second record behind (178–188). With exactly one record, verification = the record _contains_ our mechanism (`include:_spf.<platform>`, extracted at 190–194) — containment, not equality, so a customer may extend their SPF.
- **`gradeDkim`** (198–208): filters TXTs containing `v=dkim1`; extracts everything after `p=`, strips all whitespace (TXT chunking), and **byte-compares** against our issued key. Any record with the right key passes; a wrong key is `mismatch`.
- **`gradeDmarc`** (232–250): ours-only semantics — "verified" only when the record **we issued** is the one published, not just any `v=DMARC1` string (226–231). Two or more DMARC records ⇒ `mismatch` with an RFC 7489 §6.6.3 detail (receivers ignore the policy entirely, 235–243). Otherwise tags are parsed order/whitespace-insensitively (`parseDmarcTags`, 211–224) and both `p` and `rua` must equal ours (247–249) — the `rua` match is what proves it is _our_ record and not a registrar default reporting elsewhere.
- **`gradeMx`** (261–284): `not_propagated` on empty; `mismatch` if our exchange is absent (267–268); then **foreign-conflict detection** — any observed exchange outside `platformHosts` yields `mismatch` with a detail listing each `host (priority N)` (269–282), because senders deliver to the lowest preference number first (RFC 5321 §5.1) and a leftover priority-0 MX from a previous provider silently captures all inbound mail while a naive "our record exists" check stays green (252–260). This encodes the real oxiumenergy.com incident (test dns-records.test.ts:119–134).

`checkDomainVerification` (661–681) is the older, verification-TXT-only check (`hasTxtRecord`), same one-way flip. `dnsRecords` (575–583) returns the required set without grading.

### `detectDnsProvider` — NS vote + Domain Connect overlay (identity-service.ts:634–651)

Two independent, best-effort signals gathered with `Promise.allSettled` (643–646) so either may fail without failing the other: (1) `dns.nsRecords(domain)` → `detectProviderFromNs` — each NS host votes for the first matching entry in the 12-provider table; majority wins, ties break by table order (dns-provider.ts:184–202); (2) `domainConnect.fetchSettings(domain)` — the Domain Connect discovery. `overlayDomainConnect` (91–104) merges them with Domain Connect taking precedence for `displayName` and the control-panel deep link ("the provider itself told us … which beats our best-effort deep links", 87–90); the static table id is kept when available (98). A Domain-Connect-only result still yields a provider with `supportsDomainConnect: true` (test identity-service.test.ts:173–185).

### User & org-unit management

`createUser` (155–194): duplicate-email `ConflictError` (171–172); roles default `['user']`; `mustChangePassword: true`; designation trimmed and omitted when blank. `suspendUser` (196–206). `setMustChangePassword` (212–222, admin-guarded) vs `completePasswordChange` (229–235, **no role guard** — the userId is the signed-in caller's own id, identity proven by session, 224–228). `createOrgUnit` (489–509, parent must exist), `moveOrgUnit` (511–527, cycle guard).

### Organisation management

`createOrganization` (282–304, non-blank name, normalized website); `updateOrganization` (366–387) is read-modify-write — omitting `signatureTemplate` leaves it untouched, and welcome settings are **never** touched here; `updateWelcomeSettings` (395–415) is a deliberately separate write path that requires **no name** so the fresh-install unnamed default org can configure welcome mail (389–394); `addOrgDocument` (418–447) mints a **random** `doc-<id>` (durable blobs + restart-resetting counters caused silent blob overwrites; legacy `doc-N` ids keep resolving, 428–433); `removeOrgDocument` (450–467) checks ownership **before** touching bytes — a caller-supplied id aimed at the wrong org must not destroy another org's blob (456–459); `getOrgDocument(id, withinOrgId?)` (475–487) — open read, but when scoped it only resolves within the owning organisation (tenant isolation for webmail's attach path).

---

## 4. Ports & adapters

Ports: `repositories.ts` (Clock, IdGenerator, four repositories, blob store, `DnsVerifierPort`, `DkimKeyGeneratorPort`) and `domain-connect.ts` (`DomainConnectSettingsPort`) — see §1 for line refs. Adapters pair off as real vs in-memory:

| Port                      | Real adapter                                            | Test/zero-config adapter                   |
| ------------------------- | ------------------------------------------------------- | ------------------------------------------ |
| UserRepository            | `FileUserRepository` (file-store.ts:91)                 | `InMemoryUserRepository` (in-memory.ts:23) |
| OrgUnitRepository         | `FileOrgUnitRepository` (file-store.ts:114)             | `InMemoryOrgUnitRepository` (47)           |
| DomainRepository          | `FileDomainRepository` (file-store.ts:130)              | `InMemoryDomainRepository` (60)            |
| OrganizationRepository    | `FileOrganizationRepository` (file-store.ts:154)        | `InMemoryOrganizationRepository` (74)      |
| OrgDocumentBlobStore      | `FileOrgDocumentBlobStore` (file-org-docs.ts:11)        | `InMemoryOrgDocumentBlobStore` (91)        |
| DnsVerifierPort           | `NodeDnsVerifier` (node-dns.ts:76)                      | `StubDnsVerifier` (105)                    |
| DkimKeyGeneratorPort      | `NodeDkimKeyGenerator` (node-dns.ts:128)                | `StubDkimKeyGenerator` (159)               |
| DomainConnectSettingsPort | `HttpDomainConnectSettings` (domain-connect-http.ts:68) | `InMemoryDomainConnectSettings` (136)      |
| Clock / IdGenerator       | `SystemClock` (169)                                     | `SequentialIds` (176)                      |

### SSRF hardening in `domain-connect-http.ts`

The fetched hostname comes out of a **TXT record the customer (or an attacker) controls** (`_domainconnect.<domain>`), so every outbound request is guarded (58–67):

1. **Strict hostname syntax** — the input domain and the TXT value must match `HOSTNAME_PATTERN` (RFC-1123, ≥2 labels, alphabetic TLD, line 14; checked at 76 and 78–82). `providerId`/`serviceId` must match `SAFE_ID_PATTERN` (16, checked at 98). A junk TXT means **no HTTP call at all** (test domain-connect-discovery.test.ts:57–65).
2. **Public-IP-only** — `resolvesPublicly` (105–114) resolves the host and requires **every** address to pass `isForbiddenAddress` (48–56): IPv4 rejects 0/8, RFC-1918, loopback, CGNAT 100.64/10, link-local (29–45, unparseable ⇒ forbidden); IPv6 rejects `::`, `::1`, fe80::/10, fc00::/7, and unwraps `::ffff:` v4-mapped addresses back through the v4 check (51–55).
3. **https on port 443 only** — `parseAllowedApiBase` (152–163) for `checkTemplateSupport`; `fetchSettings` builds `https://` itself (85).
4. **`redirect: 'error'`** (125) — a redirect could re-target a private host **after** the lookup check.
5. **4 s timeout / 64 KB cap** — AbortController timeout (118–119); declared `content-length` and actual body both capped (139–143); response must declare `application/json` (137–138).
6. **Zod validation** — `settingsSchema.safeParse` (87–88); schema at 21–27.
7. **Degrade, never throw** — 403/404/5xx, timeouts, junk payloads all resolve to `null` (136, 127–128, 144–147).

### `node-dns.ts` authoritative-nameserver queries

TXT/MX grading queries the domain's **own authoritative nameservers** rather than a recursive resolver (node-dns.ts:31–40): public anycast resolvers cache up to TTL and different nodes hold different stale copies, so a freshly-fixed DKIM/SPF record can read "mismatch" for an hour. `authoritativeServers` walks name→parent via the recursive resolver until NS records appear, resolves those NS hosts to IPs, and queries them directly (41–63); failure falls back to the recursive resolver — fail-unverified, never fail-falsely-verified. NS lookups themselves (provider detection) use the recursive resolver (82) — for NS the recursive view _is_ the delegation being classified.

---

## 5. Persistence ("DB") schema

identity-directory is the **only** service of the four with a hardened durable layer. Everything is JSON files under a shared data directory (`IDENTITY_STORE_DIR`, `/data/identity` in the compose deployment) plus `DOMAIN_STORE_PATH` for domains. Both the admin console (writer) and webmail (reader) compose file adapters over the **same** directory (`apps/admin-console/lib/platform.ts:60–91,104–106`; `apps/webmail/lib/platform.ts` production profile).

### The `JsonKeyedStore` layer (file-store.ts:27–89) — in full

An in-memory `Map<string, T>` hydrated from one JSON file (an array of records), written through.

- **mtime-aware reload for cross-process visibility** (37–61): every read `stat`s the file; if `mtimeMs` differs from the cached value, the file is re-read and re-parsed (52–60). This is what makes "provision in admin, log in on webmail" work against one shared data directory without restarts or IPC — the admin process writes, the webmail process's next read notices the new mtime and rehydrates (20–26). Single-writer per file is assumed (admin owns identity writes).
- **ENOENT → empty, everything else THROWS** (42–51): a missing file is a genuine fresh install and reads as an empty store (43–45). Any **other** stat/read failure (EACCES, EIO) or a corrupt/partial file (JSON `SyntaxError`, 53–55) **propagates**. Why: callers like `startDomainVerification` key idempotency off "does this record exist?" — a silent empty map would make them **regenerate security-critical material** (verification tokens, DKIM keypairs), invalidating what the customer already published in DNS, and would let `countSuperAdmins()` report 0 and re-open genesis. Fail loud instead (46–50). Regression-guarded by file-store.test.ts:57–64 ("a silent empty map here is exactly what let a read failure regenerate a customer DKIM key").
- **Atomic 0600 writes + writeChain** (63–72): `persist` appends onto a serialized `writeChain` promise (63–64) so concurrent puts within the process never interleave; each write is `mkdir -p` → write `<file>.tmp` with mode `0o600` → `rename` over the target (65–68) — readers never observe a partial file — then re-stats to record its own mtime (69).
- API: `put` (74–78), `byKey` (79–81), `values` (82–84), `remove` (85–88, persists only if the key existed).

`FileOrgDocumentBlobStore` mirrors the same discipline for blobs (atomic temp+rename 0600, its own writeChain, ENOENT→null on get but other errors throw — file-org-docs.ts:25–50).

### Exact files and shapes

**`<IDENTITY_STORE_DIR>/users.json`** — `JsonKeyedStore<User>` keyed by `u.id` (file-store.ts:94). JSON array of `User` records:

```json
[
  {
    "id": "u-8f2k…",
    "email": "root@acme.com",
    "displayName": "Root Admin",
    "roles": ["super_admin"],
    "orgUnitId": null,
    "status": "active",
    "phishingResistant2sv": true,
    "mustChangePassword": false,
    "createdAt": "2026-07-01T09:00:00.000Z"
  },
  {
    "id": "u-a91x…",
    "email": "jane@acme.com",
    "displayName": "Jane",
    "roles": ["user"],
    "orgUnitId": null,
    "status": "active",
    "designation": "Head of Support",
    "phishingResistant2sv": false,
    "mustChangePassword": true,
    "createdAt": "2026-07-02T10:30:00.000Z"
  }
]
```

`designation` and `mustChangePassword` may be absent on legacy records (user.ts:13–26). `findByEmail` and `countSuperAdmins` are linear scans over `values()` (file-store.ts:102–111).

**`<IDENTITY_STORE_DIR>/org-units.json`** — `JsonKeyedStore<OrgUnit>` keyed by id (file-store.ts:117): `[{ "id": "ou-1", "name": "Sales", "parentId": null }, …]`.

**`<IDENTITY_STORE_DIR>/organizations.json`** — `JsonKeyedStore<Organization>` keyed by id (file-store.ts:163). Array of full `Organization` records (field table in §2):

```json
[
  {
    "id": "org-default",
    "name": "Acme Corp",
    "website": "https://acme.com",
    "documents": [
      {
        "id": "doc-4Qk…",
        "filename": "cert.pdf",
        "contentType": "application/pdf",
        "sizeBytes": 48211,
        "uploadedAt": "2026-07-03T08:00:00.000Z"
      }
    ],
    "signatureTemplate": "<p>{{name}} — {{designation}}<br>{{organization}}</p>",
    "welcomeEnabled": true,
    "welcomeSubject": "",
    "welcomeTemplate": "",
    "createdAt": "2026-07-03T07:59:00.000Z"
  }
]
```

Records saved before the welcome fields existed lack them on disk — `withOrganizationDefaults` back-fills on read (§2).

**`<IDENTITY_STORE_DIR>/org-profile.json` — legacy, read-only fallback** (file-store.ts:146–188): the pre-multi-org **single JSON object** (`Partial<OrganizationProfile>`, e.g. `{ "name": "Legacy Inc", "signatureTemplate": "<p>…</p>", "documents": […] }`). `FileOrganizationRepository` serves it as the **default organisation** — merged over `DEFAULT_ORGANIZATION`, with `id: 'org-default'` and the file's mtime standing in for `createdAt` (173–181) — until a saved default in `organizations.json` supersedes it (`all()` at 201–206, `get()` at 194–199). The legacy file is **never written again** (cached forever, 156; verified by file-store.test.ts:146–155 and the carry-forward test at 233–285: the first admin edit after upgrading persists the merged record into `organizations.json`, preserving the legacy signature + documents). ENOENT ⇒ no legacy data; other read errors throw (183–187).

**`<IDENTITY_STORE_DIR>/org-docs/<id>`** — one raw-bytes blob file per document, flat directory, ids validated against path escape (file-org-docs.ts:16–23). Metadata lives on the owning organisation record; the blob file is just bytes.

**`DOMAIN_STORE_PATH` (e.g. `/data/identity/domains.json`)** — `JsonKeyedStore<DomainRegistration>` keyed by `domain.toLowerCase()` (file-store.ts:133). Full shape **including the DKIM keypair**:

```json
[
  {
    "domain": "oxiumenergy.com",
    "orgId": "org-default",
    "token": "example-verification-token",
    "status": "verified",
    "verifiedAt": "2026-07-10T12:34:56.000Z",
    "dkim": {
      "selector": "grovia",
      "publicKey": "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A…",
      "privateKey": "-----BEGIN PRIVATE KEY-----\nMIIEvQ…\n-----END PRIVATE KEY-----\n"
    }
  }
]
```

Legacy records omit `orgId` (⇒ default org via `domainOrgId`). This file contains **live private key material** — the 0600 mode on every atomic write is load-bearing, and the fail-loud read policy exists precisely so this material is never silently re-minted.

Also adjacent in the same directory (owned by `@email-platform/authn`, not this service, but part of the same shared-store contract): `credentials.json` — password verifiers written by admin at provisioning and read by webmail at login (`apps/admin-console/lib/platform.ts:102–106`).

**admin-control-plane, migration, api-gateway: no durable layer.** Their state (policy map, audit chain, migration jobs, rate-limit buckets) is in-memory only — see their own deep-dives. Only identity-directory persists.

---

## 6. UI flow

### Admin console (`apps/admin-console`)

Composition: `lib/platform.ts:56–110` wires `createIdentityDirectory` with `NodeDnsVerifier` + `HttpDomainConnectSettings` + `NodeDkimKeyGenerator` + `readMailDnsConfig()` (74–80), file repos when `IDENTITY_STORE_DIR` is set (82–90), file domain repo when `DOMAIN_STORE_PATH` is set (81), and `FileCredentialStore('${identityDir}/credentials.json')` (104–106). Held on `globalThis` to survive Next dev HMR (54, 112–113).

- **Genesis** — `/genesis` → `GenesisForm` (`app/genesis/genesis-form.tsx`) → `runGenesis` server action (`lib/actions.ts:41–59`): validates ≥8-char password, calls `bootstrapGenesis` with `phishingResistant2sv: formData.get('factor') === 'on'` — a **self-attested checkbox** ("I have enrolled a phishing-resistant … factor", genesis-form.tsx:93–95; see §8) — then `credentials.setPassword`, session issue, redirect `/dashboard`.
- **Login / password lifecycle** — `login` (actions.ts:61–73): scans `listUsers()` for the email, generic error either way (anti-enumeration, 66–69), verifies against `credentials`, and routes `mustChangePassword === true` users to `/change-password` (72). `changePassword` (166–187) → `completePasswordChange`.
- **Users page** — `/users` → `UsersForm` (`users/users-form.tsx:6,19`) → `createUser` (actions.ts:80–130): mailbox = `localPart@domain` over a verified domain, typed-or-generated temp password (`generateTempPassword`, 25–28), `identity.createUser` + `credentials.setPassword`, then best-effort per-org **welcome mail** via `deliverWelcomeMail` (`lib/welcome-mail.ts`): resolves `organizationForDomain(domain)`, renders `renderWelcomeEmail`, POSTs to webmail's `/api/inbound` with `x-inbound-secret` and a 5 s abort (env read per call — route handlers and server actions are separate bundles). `ResetPasswordForm` (`users/reset-password-form.tsx:4,18`) → `resetUserPassword` (actions.ts:136–160): new temp password + `setMustChangePassword(true)`.
- **Organisation pages** — `/organisation` (list + `CreateOrganisationForm` → `createOrganisation`, actions.ts:248–270, redirects into `/organisation/<id>`); `/organisation/[id]` hosts: `OrganisationForm` → `updateOrg` (actions.ts:326–352 — signature template sanitised with `sanitizeEmailHtml`, and only forwarded when the form carries it so the details form never wipes the template); `SignatureTemplateEditor` → also `updateOrg` (signature-template.tsx:6,45, name+website ride along as hidden fields, 65); `WelcomeEmailForm` → `updateWelcomeEmail` (actions.ts:370–398 — values equal to the platform defaults are stored as `''` so uncustomised orgs track future default improvements); `OrgDocuments` → `uploadOrgDocument` (actions.ts:405–434, 10 MB cap at 242) / `deleteOrgDocument` (437–447); `DeleteOrganisationForm` → `deleteOrganisation` (276–294).
- **Domains page** — `/domains` (`domains/page.tsx`): loads `listDomains` + `listOrganizations` in parallel (46–49), builds org labels server-side ("the client form must not import identity-directory (Node adapters)", 52–57), then per-domain runs `checkDnsRecords` **and** `detectDnsProvider` in parallel, both `.catch(() => null)` best-effort (63–68). Forms (`domains/domains-forms.tsx`): add → `startDomainVerification` (19; the action surfaces the "already registered — stays with its current organisation, use Move" message via `domainOrgId`, actions.ts:204–210), move → `moveDomain` (53 → `assignDomainOrganization`), re-check → `checkDomain` (86). **`AutoRecheck`** (`domains/auto-recheck.tsx:14–39`): while unverified, `router.refresh()` every 30 s (6), giving up after 30 min (7–8, "need a human, not a poll"). **`ProviderBadge`** (`domains/provider-badge.tsx:17–36`): "DNS managed at <provider>" pill + deep link; the Domain Connect `urlControlPanel` beats the static table link (21).
- **Policy page** — `/policy` → `PolicyForm` (policy-form.tsx:5,16) → `updatePolicy` (actions.ts:449–463) → admin-control-plane `AdminControlPlane.updatePolicy`.
- **Audit page** — `/audit` (`audit/page.tsx:10–13`): `platform.admin.auditTrail(actor)` → hash-chained table with a "✓ Chain verified / ⚠ Tampering detected" badge.

### Webmail reads (`apps/webmail`)

- **Sender org identity** — `lib/identity.ts:37–76` `resolveIdentity(email)`: user lookup for name/designation, then `organizationForDomain(domain-of-email)` for org name, website, signature template, and the document picker list; every step best-effort with graceful fallbacks. Rendered in `app/mail/layout.tsx:50–58`: `renderSignatureTemplate(identity.orgSignatureTemplate, { name, email, designation, organization, website })` → the composer's per-user "Company signature".
- **Org-document attach** — `lib/mail-actions.ts:60–75`: posted doc ids are user input, so the fetch is scoped to the **sender's** organisation (`organizationForDomain` → `getOrgDocument(docId, senderOrg.id)`); fail closed — no resolvable org, no company docs.
- **Login** — webmail's production profile reads the same shared store: accounts from `users.json` (written by admin), passwords from `credentials.json` (`apps/webmail/lib/platform.ts:108–113`); the mtime-aware `JsonKeyedStore` is what makes the admin's writes visible without a webmail restart.

### Mobile app → api-gateway contract

`apps/mobile/lib/data/api/api_client.dart:10–38`: Dio wrapper speaking the gateway's conventions — `x-client-id` header for per-client rate limiting (24), `Authorization: Bearer <token>` from secure storage (29–35), errors normalised from the gateway's `{ code, message }` envelope (72–89). `http_auth_repository.dart:6–53`: `GET /whoami` is the live session check (45); `POST /auth/login` is documented as "to be implemented on the gateway" (8–10).

---

## 7. Tests & enforced invariants

All Vitest, under `tests/unit/`; run with `pnpm --filter @email-platform/identity-directory test:unit`.

| Test file                          | Invariants enforced                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `identity-service.test.ts`         | duplicate-email conflict (16–26); least privilege on createUser / setMustChangePassword / detectDnsProvider (28–32, 59–68, 135–140); provisioned users forced to change password, reset re-arms, self-serve clears (34–57); OU cycle prevention (70–76); designation trim/omit (78–103); pending→verified TXT flip (107–122); **token+DKIM idempotence on re-register** (124–131); NS-table detection, Domain Connect precedence and NS-less Domain Connect result, empty detection (142–192)                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `organization-service.test.ts`     | lazy default org shape (31–44); separate welcome write path never crosses profile writes, works unnamed (46–89); **withOrganizationDefaults back-fill for pre-welcome records** (91–108); signatureTemplate read-modify-write / omit-preserves (110–140); name trim + website normalization/clearing, blank-name rejection, least privilege (142–178); document round-trip, open read, restart-safe ids, remove, guard (180–251); default-first list order (260–279); per-org isolation + **scoped getOrgDocument tenant isolation** (296–324); wrong-org delete never touches bytes (326–338); domain org stamping, unknown-org rejection, **no silent reassignment on re-register** (340–361); organizationForDomain resolve + fallback (363–377); delete cascades blobs, **never deletes default**, **refuses while domains assigned** then allows after move (379–416); move guards (444–460); **legacy no-orgId registration → default org** (462–474) |
| `file-store.test.ts`               | ENOENT ⇒ empty (36–40); persistence + cross-instance mtime reload, lowercase keying (42–55); **corrupt file THROWS, never empty** (57–64); legacy org-profile served as default, superseded by save, never rewritten, coexists with new orgs (124–175); blob round-trip / null / idempotent delete (178–210); **hostile-id rejection on every blob op** (212–231); legacy carry-forward through the service (233–285)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `dns-records.test.ts`              | full record set + hosts + MX preferences (25–52); SPF presence/mismatch/verified + **multi-SPF permerror** (64–79); DKIM byte-compare ignoring whitespace (81–86); DMARC ours-only, foreign rua mismatch, duplicate-record mismatch, tag-order insensitivity (88–107); MX normalize + **foreign-conflict detail with priorities** + all-platform-verified (109–144); end-to-end check with verification flip and conflict flags while ownership still verifies (147–198); real RSA keygen shape (201–209)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `dns-provider.test.ts`             | per-provider suffix/infix detection (5–44); normalization (46–49); majority vote + deterministic tie-break (51–63); null on unknown/empty (65–68); parking signal (71–80)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `genesis.test.ts`                  | first secured account becomes super-admin with `mustChangePassword: false` (13–21); **permanent re-trigger lockout** (23–29); weak-factor refusal (31–36)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `domain-connect-discovery.test.ts` | TXT→settings discovery URL (37–46); no TXT / junk TXT ⇒ null with **zero HTTP calls** (48–65); **private-address SSRF guard** (67–77); 403/5xx/non-JSON/schema-fail ⇒ null never throw (79–110); template support 200/404/non-https (112–141)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `node-dns.test.ts`                 | full-value and bare-token TXT match, chunk joining, no-match false, lookup-failure false (7–34)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `org-doc-id-uniqueness.test.ts`    | **doc ids never collide across restarts** (no blob overwrite, 43–75); legacy `doc-N` ids keep resolving alongside fresh random ids (77–115)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `signature-template.test.ts`       | all five variables; missing→''; whitespace/case tolerance; unknown tokens untouched; static passthrough; exported variable list (7–62)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `welcome-email.test.ts`            | default render; custom subject/body; disabled ⇒ null; blank-subject fallback; **body escaped / subject literal**; missing designation vs unknown token; shipped defaults contain only recognised variables (24–86)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Admin-console-side coverage of this service's flows lives in `apps/admin-console/test/` (`org-actions.test.ts`, `create-user-welcome.test.ts`, `welcome-mail.test.ts`, `domains-provider.test.tsx`, `file-identity-repos.test.ts`, `file-domain-repo.test.ts`, `genesis-form.test.tsx`, `change-password-action.test.ts`); webmail-side in `apps/webmail/test/identity-resolve.test.ts` and `mail-actions-org-docs.test.tsx`.

---

## 8. Risks / gaps

1. **Barrel `index.ts` re-exports `node:fs` adapters** (src/index.ts:52–71 alongside the pure domain exports at 25–35). Any **client** component importing the package root pulls `file-store.ts` → `node:fs` into the browser bundle and breaks the build. Server code composes here; client code must import domain values as props from the server or use deep submodule imports. The domains page comments on exactly this ("the client form must not import identity-directory (Node adapters)", `apps/admin-console/app/(admin)/domains/page.tsx:52`).
2. **Genesis tautology dead code** (genesis.ts:30): `!req.phishingResistant2sv || !requiresPhishingResistant2sv(['super_admin'])` — the second operand is a constant `false` (super_admin always requires the factor), so the clause is pure noise. Harmless today, but it _reads_ like a second check that isn't there.
3. **Genesis 2SV is self-attested** in the admin UI: `phishingResistant2sv` comes from a checkbox (`genesis-form.tsx:93–95` → `actions.ts:50`), not from an actual WebAuthn enrolment ceremony. The domain invariant (SYS-SEC-001) is only as strong as the attestation; the same flag later gates `grantSuperAdmin` (identity-service.ts:144–146).
4. **One-shot genesis is only as durable as the user store**: `countSuperAdmins()` over `users.json`. The fail-loud store closes the corrupt-read hole, but wiring webmail/admin against an in-memory repo (no `IDENTITY_STORE_DIR`) resets genesis on every boot — by design for dev, a foot-gun in prod misconfiguration.
5. **Linear scans**: `findByEmail`, `countSuperAdmins`, `getOrgDocument`'s owner search (identity-service.ts:479–480) are O(n) over full stores — fine at current scale, a real cost against large directories.
6. **`InMemoryDomainRepository.save` does not lowercase its key** (in-memory.ts:63) while `get` does (66) — a mixed-case `DomainRegistration.domain` saved directly through the repo (bypassing `DomainName.parse`) would be unreachable by `get`. The service always parses first, so unreachable in practice, but the file adapter (file-store.ts:133) is stricter than the fake.
7. **Welcome-mail spoof-shaped sender**: `deliverWelcomeMail` posts as `welcome@<user-domain>` — a non-provisioned system sender (`lib/welcome-mail.ts:47–48`) — via the shared `INBOUND_SECRET`. Deliberate and internal-only, but any change to the inbound route's trust model should re-examine it.
8. **`SequentialIds` remains in the default composition** (index.ts:123) even though org documents were the incident that moved to random ids; anything new that uses `deps.ids` for durable keys inherits the restart-collision hazard.

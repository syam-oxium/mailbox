# Deep dive: the 9 shared packages

> Verified against `packages/` source on 2026-08-04. Every claim below carries a `file:line`
> reference into the repo (paths relative to `email-platform/packages/`). The packages are the
> dependency floor of the platform: services and apps depend on them, never the reverse, and the
> packages themselves form a tiny DAG:
>
> ```
> domain-core ── (no deps)
> contracts ──── zod
> crypto ─────── (node:crypto only)
> config ─────── zod
> mail-parsing ─ domain-core
> observability ─ (no deps)
> authn ──────── crypto + contracts
> testkit ────── contracts
> ui ─────────── Radix/shadcn vendored stack (peer: react, react-dom)
> ```

---

## 1. `@email-platform/domain-core` — Result, errors, branded ids, address value objects

**Purpose.** The zero-dependency vocabulary every other module speaks: an explicit
success/failure `Result` (the spec forbids silent failures, Doc-1 §12.6), a `DomainError`
hierarchy with stable machine-readable codes, phantom-typed ("branded") ids, and defensive value
objects for email addresses and DNS names.

**Public surface** (`domain-core/src/index.ts:1-5` re-exports everything):

| Export | Where | What |
| --- | --- | --- |
| `Ok<T>` / `Err<E>` / `Result<T,E>` | `src/result.ts:2-4` | Discriminated union on `ok: boolean`, all fields `readonly` |
| `ok` / `err` | `src/result.ts:6-7` | Constructors |
| `isOk` / `isErr` | `src/result.ts:9-10` | Type guards |
| `unwrap` | `src/result.ts:12-15` | Throws the carried error (wraps non-`Error` in `new Error(String(...))`) |
| `map` | `src/result.ts:17-19` | Functor map over the success channel |
| `DomainError` | `src/errors.ts:2-10` | Base class; carries stable `code` and sets `name` from the constructor |
| `ValidationError` / `NotFoundError` / `ConflictError` / `PermissionDeniedError` | `src/errors.ts:12-34` | Codes `VALIDATION`, `NOT_FOUND`, `CONFLICT`, `PERMISSION_DENIED` |
| `Branded<T,B>` | `src/ids.ts:4` | `T & { readonly __brand: B }` phantom type |
| `MailboxId`, `MessageId`, `ThreadId`, `UserId`, `FolderId`, `LabelId`, `OrgUnitId`, `OrganizationId` | `src/ids.ts:6-13` | The 8 branded id aliases — a `MailboxId` can never be passed where a `MessageId` is expected |
| `newId` | `src/ids.ts:15` | **`randomUUID()`** cast to the requested brand — the collision-resistant primitive |
| `asId` | `src/ids.ts:17-18` | Unchecked cast of an existing string into a brand (used when re-hydrating persisted ids) |
| `EmailAddress` | `src/email-address.ts:10-46` | Value object, private constructor + `parse` |
| `DomainName` | `src/domain-name.ts:5-33` | Value object, private constructor + `parse` |

**Key implementations.**

- `EmailAddress.parse` (`src/email-address.ts:16-37`): trims; rejects empty or > 254 chars
  (line 18); **rejects `\r`, `\n`, `\0` to block header injection** (line 22) — the read-side
  mirror of `mail-parsing`'s write-side `assertSafeHeaderValue`; splits on the **last** `@`
  (line 25) so quoted-ish local parts survive; local part ≤ 64 chars and no whitespace/`@`
  (line 31); delegates the domain to `DomainName.parse` (line 34). Local-part **case is
  preserved**, domain case is normalized — `toString()` at line 39-41 re-joins them.
- `DomainName.parse` (`src/domain-name.ts:8-28`): lowercases, strips one trailing dot (line 9);
  length ≤ 253 (line 10); **requires ≥ 2 labels** (line 14) so a bare hostname is rejected;
  each label 1-63 chars of `[a-z0-9-]` (line 18) and may not start/end with a hyphen
  (line 21). ASCII-only — deliberately **IDNA-agnostic for now** (comment at line 4);
  internationalized domains must be punycoded before they reach this type.

**History / rationale.** The platform-famous id-collision bug (commit `78aa77f`, "wrong
thread / merged mail") was **not** in this package: `newId` was always `randomUUID`. The bug was a
service-layer `SequentialIds` generator resetting on restart over a durable file repo; the fix
was a service-layer `RandomIds` that mirrors `newId`. Rule of thumb enshrined since: **durable
repositories must use random ids** (see `data-stores.md` §6).

**Risks / stubs.**
- `asId` is an unchecked cast — nothing validates that the string was ever a real id of that brand.
- `DomainName` accepts ASCII only; punycode conversion is a caller concern.

---

## 2. `@email-platform/contracts` — zod boundary schemas

**Purpose.** The only shapes that may cross module boundaries: error codes, event contracts for
the async mail path (Doc-1 §11.5), and common pagination/role schemas. Depends only on `zod`
(`contracts/package.json`). "The schema here is the boundary — never another module's internal
types" (`src/events.ts:4-6`).

**Public surface** (`src/index.ts` re-exports `common`, `error-codes`, `events`).

**Error codes** (`src/error-codes.ts:2-13`) — 10 codes, a strict superset of domain-core's 4:
`VALIDATION`, `NOT_FOUND`, `CONFLICT`, `PERMISSION_DENIED`, `RATE_LIMITED`, `AUTH_REQUIRED`,
`DLP_BLOCKED`, `QUARANTINED`, `RELAY_DEFERRED`, `INTERNAL`. `ApiError`
(`src/error-codes.ts:17-21`) is the wire error shape: `{ code, message, details? }`.

**Event registry** (`src/events.ts`):

- `EventEnvelopeSchema` (`src/events.ts:8-16`): `id` (uuid), `type`, `occurredAt` (ISO
  datetime), `correlationId`, **`idempotencyKey` — consumers MUST dedupe on this**
  (comment line 13, Doc-1 §12.6), `payload: unknown`.
- Payload schemas: `AuthVerdictSchema` (`:19-24` — spf/dkim/dmarc verdict enums + `aligned`),
  `InboundMessageReceivedSchema` (`:27-34`), `MessageClassificationSchema`
  (`:37-43` — `clean|spam|phishing|malware|quarantine`), `MessageClassifiedSchema` (`:46-51`),
  `MessageFiledSchema` (`:54-58`), `OutboundMessageQueuedSchema` (`:61-66`, optional
  `scheduledAt`), `DeliveryOutcomeSchema` (`:69-75` — `delivered|deferred|bounced` + optional
  SMTP code), `AssignmentChangedSchema` (`:78-84`) and `CollisionDetectedSchema` (`:87-93`)
  for the shared-mailbox module.
- **`EventSchemas` registry** (`src/events.ts:97-105`): 7 dotted event types → zod schema
  (`mail.inbound.received`, `mail.inbound.classified`, `mail.message.filed`,
  `mail.outbound.queued`, `mail.delivery.outcome`, `smb.assignment.changed`,
  `smb.collision.detected`). This registry is consulted at runtime by the testkit
  `FakeEventBus` (and by any real NATS adapter) to contract-validate every publish.

**Common** (`src/common.ts`): `PageRequestSchema` (`:3-6` — cursor + limit 1-200, default 50),
`PageResponseSchema(item)` (`:9-14` — `items`, `nextCursor: string|null`, optional `total`),
and **`RoleSchema`** (`:17-24`) — the platform's entire RBAC vocabulary of exactly 6 roles:
`super_admin`, `delegated_admin`, `supervisor`, `agent`, `compliance_officer`, `user`.

**Risks / stubs.** Only 7 event types are registered; chat/calendar/document flows currently
bypass the event bus entirely (they are synchronous server-action calls), so the registry is
narrower than the feature set.

---

## 3. `@email-platform/crypto` — DKIM, hashing, scrypt passwords

**Purpose.** All cryptographic primitives, built exclusively on `node:crypto` (zero
dependencies, `crypto/package.json`), so nothing native has to compile on the VPS.

**Public surface** (`src/index.ts` re-exports `dkim`, `hashing`, `password`).

### 3.1 DKIM (`src/dkim.ts`)

- `generateDkimKeyPair(modulusLength = 2048)` (`:22-31`): RSA keypair; returns
  `{ privateKeyPem (pkcs8), publicKeyPem (spki), dnsPublicKey }` where `dnsPublicKey` is the
  PEM body stripped of armor/whitespace — ready for a `p=` TXT value.
- `dkimRecord(selector, domain, dnsPublicKey)` (`:33-45`): builds
  `{ name: "<selector>._domainkey.<domain>", value: "v=DKIM1; k=rsa; p=<key>" }`.
- `bodyHash(body)` (`:47-49`): SHA-256 over UTF-8, base64 — the `bh=` value.
- `signMessage(privateKeyPem, canonical)` (`:51-56`): RSA-SHA256, base64 signature.
- `verifyMessage(publicKey, canonical, signatureBase64)` (`:58-71`): RSA-SHA256 verify;
  **auto-wraps a bare base64 key in PEM armor** (`:66-69`) so the DNS `p=` value can be passed
  straight in.

> **Deliberate stub:** RFC 6376 canonicalization is *simplified* (comment `:12-13`) —
> "sufficient for our internal verification path; an external-grade signer is an
> outbound-adapter concern." Do not point external deliverability tooling at this signer.

### 3.2 Hashing (`src/hashing.ts`)

- `sha256Hex` (`:3-5`).
- `contentHash` (`:8-10`) — alias of sha256Hex, named for its role: **chain-of-custody hash for
  eDiscovery exports** (Doc-1 CAP-CMP).
- `randomToken(bytes = 32)` (`:12-14`) — base64url random token (sessions, sign links,
  attachment tokens all flow from this).
- `safeEqual` (`:16-21`) — `timingSafeEqual` with an explicit length pre-check.

### 3.3 Passwords (`src/password.ts`)

- Parameters at `:12-16`: **scrypt N=16384 (2^14), r=8, p=1, keylen=64, maxmem 64 MiB**.
- `hashPassword` (`:18-23`): rejects empty password; 16-byte random salt; emits the
  **self-describing format** `scrypt$<N>$<r>$<p>$<salt-b64>$<hash-b64>` so parameters can be
  raised later without breaking stored verifiers.
- `verifyPassword` (`:25-43`): parses the stored string (6 `$`-parts, `scrypt` magic, integer
  params — `:27-32`), derives with the **stored** parameters (`:38`), and compares with
  `timingSafeEqual` (`:42`). Malformed input, bad base64, or a scrypt throw all return
  `false` — **never throws** (`:39-41`).

**Risks / stubs.** DKIM canonicalization simplified (above). No argon2 option; scrypt was chosen
specifically to stay inside node core.

---

## 4. `@email-platform/authn` — permissions, sessions, credential stores

**Purpose.** RBAC (least privilege, Doc-1 CAP-SEC/CAP-WAM, SYS-ADM-002), opaque session
tokens, and the password-verifier stores. Depends on `crypto` + `contracts`.

### 4.1 Permissions (`src/permissions.ts`)

- `Permission` union (`:7-24`): **16 granular permissions plus the `'*'` wildcard** —
  `mailbox.read/write/send`, `shared_mailbox.assign/manage`, `admin.users.manage`,
  `admin.roles.manage`, `admin.mail_policy.manage`, `admin.deliverability.view`,
  `admin.quarantine.review`, `admin.security_center.view`, `compliance.retention.manage`,
  `compliance.ediscovery.run`, `admin.billing.manage`, `documents.use`, `documents.manage`.
- `ROLE_PERMISSIONS` (`:26-47`): the 6 contract roles → permission sets. **`super_admin` holds
  only `['*']`** (line 27); `delegated_admin` gets the admin.* subset + documents (`:28-36`);
  `user` gets `mailbox.read/write/send` + `documents.use` (`:46`).
- `permissionsForRoles(roles)` (`:49-55`) unions the sets; `can(roles, permission)`
  (`:57-60`) returns true when the union holds `'*'` or the exact permission.

### 4.2 Sessions (`src/session.ts`)

- `SessionClaims` (`:4-13`): `userId`, **`email`** (carried in the session so per-user
  resources resolve without a store hit — comment line 6), `roles`, `phishingResistant`
  (Doc-1 SYS-SEC-001 factor marker), `issuedAt`, `expiresAt`.
- `SessionStore` (`:25-54`) — **in-memory `Map<sha256(token), claims>`**:
  - `issue` (`:28-34`): `randomToken(32)`; default TTL `DEFAULT_TTL_MS` = **12 h** (`:19`);
    **only the token's sha256 is stored**, the raw token goes back to the caller once.
  - `verify` (`:36-44`): hash-lookup; **lazy expiry** — an expired entry is deleted on the
    read path, there is no sweeper.
  - `revoke` (`:46-48`); static `matches` (`:51-53`) = constant-time compare for any direct
    secret comparison.

> **Deliberate stub:** the class comment (`:21-24`) names Redis as the real adapter. In-memory
> means **sessions die on process restart** and are per-process (webmail and admin-console have
> disjoint session stores) — acceptable for the single-box deployment, a seam for anything bigger.

### 4.3 Credential stores (`src/credential-store.ts`)

- Interface (`:9-13`): `setPassword`, `verify`, `has` — all **keyed by lower-cased email**;
  raw passwords are never stored, only scrypt verifiers (class comment `:5-8`, which also
  fixes the process roles: **"admin console writes … webmail reads"**).
- `InMemoryCredentialStore` (`:15-27`) — test/demo default.
- **`FileCredentialStore`** (`:34-83`) — the production store and the pattern every
  service-level JSON store copies:
  - `load` (`:41-56`): `stat` first; **mtime-aware cache** — if the file's `mtimeMs` matches
    the cached one, the parsed map is reused; otherwise re-read. This is what lets the
    **webmail process observe the admin process's writes live** (provision in admin → log in
    on webmail without a restart). `ENOENT` is treated as empty; any other read error is
    loudly logged (`:50-52`).
  - `persist` (`:58-67`): **serialized via a `writeChain` promise** (`:37`, `:59`) so
    same-process writes can't interleave; `mkdir -p`; **atomic write: temp file + `rename`,
    mode `0600`** (`:61-63`); refreshes its own mtime cache after rename (`:64`).

**Risks / stubs.** SessionStore is in-memory (above). `FileCredentialStore`'s atomicity is
per-process — two *processes* writing the same file concurrently could still race (the
deployment avoids this by making admin-console the sole writer).

---

## 5. `@email-platform/config` — typed platform config

**Purpose.** 12-factor typed config (Doc-1 §12.9, SYS-ARCH-004): validate at startup, fail
fast; org-tunable knobs surface as schema, not code edits (`src/index.ts:3-7`). Zod-only.

**Schema** (`src/index.ts:11-40`), every section carrying `.default({})` so a partial config
parses:

| Section | Fields | Defaults |
| --- | --- | --- |
| `org` | `name`, `primaryDomain` (both required non-empty) | — |
| `sending` | `mode: 'direct'\|'relay'` (`SendingModeSchema` `:8`), `relayHost?`, `perMailboxDailyCap`, `recipientsPerMessageCap` | mode **relay**; caps **2000**/day, **500** rcpt/msg (`:20-21`) |
| `retention` | `defaultDays`, `quarantineDays` | **3650** / **30** (`:26-27`) |
| `quotas` | `perMailboxBytes` | **32 GiB** (`:32-37`) |
| `features` | free-form `Record<string, boolean>` (`:39`) | `{}` |

- Numeric fields use `z.coerce.number()` so env-var strings parse (`:20-21`, `:26-27`, `:32`).
- `ConfigError` (`:43`); `loadConfig` (`:45-51`) throws it on any validation failure —
  **fail-fast at startup**.
- `loadConfigFromEnv` (`:53-72`) maps the env names: `ORG_NAME`, `ORG_DOMAIN`,
  `SENDING_MODE`, `RELAY_HOST`, `PER_MAILBOX_DAILY_CAP`, `RECIPIENTS_PER_MESSAGE_CAP`,
  `RETENTION_DEFAULT_DAYS`, `QUARANTINE_DAYS`, `PER_MAILBOX_BYTES` (defaults
  `'Example Org'` / `'acme.test'` for org).

**Risks / gaps.** **No cross-field refine**: `mode: 'relay'` does not force `relayHost` to be
present, so a relay-mode deployment with a missing relay host passes validation and fails at
send time instead of at startup.

---

## 6. `@email-platform/mail-parsing` — defensive header parsing

**Purpose.** Minimal RFC-5322 header handling where **all content is untrusted data**
(Doc-1 §12.5). Depends on `domain-core` only.

**Public surface** (`src/index.ts` re-exports `headers.ts`):

- `parseMessage(raw)` (`src/headers.ts:15-30`): normalizes CRLF→LF (`:16`); splits
  headers/body at the first blank line (`:17-19`); **unfolds folded headers**
  (`\n` + WSP → space, `:21`); splits each line at the **first** colon into trimmed
  name/value (`:25-27`); lines without a colon are silently skipped.
- `getHeader(message, name)` (`:32-35`): case-insensitive first match.
- `assertSafeHeaderValue(value)` (`:38-42`): **throws on `\r`, `\n`, `\0`** — the write-side
  CRLF-injection guard used when constructing outbound headers (mirror of
  `EmailAddress.parse`'s read-side rejection).

**Risks / stubs.** Deliberately minimal: no MIME multipart walking, no RFC 2047
encoded-word decoding, no duplicate-header policy beyond first-match. Services needing real
MIME semantics implement them locally.

---

## 7. `@email-platform/observability` — logger + metrics

**Purpose.** Structured JSON logging with correlation ids (Doc-1 §12.8, SYS-ENG-006 — the
backend of CAP-WAM log search / message tracing) and an in-process metrics registry for the
signals the spec cares about (queue depth, delivery/deferral/bounce rates, classification
latency). Zero dependencies.

**Logger** (`src/logger.ts`):

- `LogRecord` (`:8-14`): `level`, `msg`, `time` (ISO), optional `correlationId`, open map.
- `jsonStdoutSink` (`:18-20`): one JSON object per line to stdout.
- `Logger` (`:22-52`): immutable context objects — `child(context)` (`:28-30`) and
  `withCorrelation(id)` (`:32-34`) return **new** loggers; `emit` merges context + fields
  (`:36-38`); level methods `:40-51`.
- `rootLogger` singleton (`:54`).

**Metrics** (`src/metrics.ts`): `Counter` (`:5-14`), `Gauge` (`:16-25`),
`MetricsRegistry` with get-or-create `counter()`/`gauge()` and a merged `snapshot()`
(`:27-55`), and the `metrics` singleton (`:57`).

> **Correction to older briefs:** there is **no env-gated no-op path in this package** — the
> logger always writes and the registry always accumulates. Env-gating of observability
> (Sentry/OTel being no-ops without DSNs) lives in the app layer, not here.

**Risks / stubs.** No histogram type, no export endpoint — `snapshot()` is only useful if
something polls it; nothing currently ships these metrics off-box.

---

## 8. `@email-platform/testkit` — fake clock + contract-validating event bus

**Purpose.** Deterministic test doubles. Depends on `contracts` (for the schema registry).

**Clock** (`src/clock.ts`): `Clock` interface (`:2-4`); `SystemClock` (`:6-10`);
`FakeClock` (`:12-26`) — default epoch **2026-01-01T00:00:00Z** (`:14`), `advance(ms)`
(`:20-22`), `set(date)` (`:23-25`), and `now()` returns a **defensive copy** (`:17-19`) so
tests can't mutate the clock through the returned Date.

**Event bus** (`src/event-bus.ts`): `FakeEventBus` (`:15-42`) — the in-memory stand-in for the
(optional) NATS adapter:

- `subscribe(type, handler)` (`:20-24`).
- `publish(type, payload, idempotencyKey)` (`:26-41`):
  1. **Contract validation** — looks the type up in `EventSchemas` and `safeParse`s the
     payload, **throwing** on mismatch (`:27-33`), so a drifting producer fails its unit tests.
  2. **Idempotent delivery** — dedupes on `` `${type}:${idempotencyKey}` `` (`:34-36`),
     silently dropping duplicates (Doc-1 §12.6 consumer semantics).
  3. Records every accepted event in the public `published[]` array (`:18`, `:37`) for
     assertions, then dispatches handlers sequentially with `await` (`:38-40`).

**Risks / stubs.** Unknown event types skip validation (registry miss ⇒ no schema ⇒ accepted);
dedupe memory grows unboundedly (irrelevant for tests, do not reuse in production).

---

## 9. `@email-platform/ui` — the vendored design system (~11.5k lines)

**Purpose.** A fully **vendored** shadcn/Radix component library ("own-your-code": ~65
primitives under `ui/src/components/ui/`, no shadcn CLI dependency), plus the platform's
security-critical rendering utilities. Peer deps `react`/`react-dom`; runtime deps are the
Radix primitive set, `lucide-react`, `recharts`, `cmdk`, `react-hook-form`, etc.
(`ui/package.json`). Public surface: `ui/src/index.ts:1-95` (utilities first, then the
primitive re-exports); components are additionally importable by subpath.

### 9.1 `sanitizeEmailHtml` — the email HTML sanitizer (`src/lib/sanitize-html.ts`, 636 lines)

Doc-2 UI-THREAD-002 / UI-RISK-07. **Allowlist-based, dependency-free, deterministic** — string
in, string out, identical on server and in tests (header comment `:1-13`). Paired in production
with a restrictive CSP; the string-level guarantees are what the 564-line test file asserts.
Because sanitization happens **at render time**, allowlist fixes apply retroactively to stored
mail.

**Pipeline** (`sanitizeEmailHtml`, `:551-636`):

1. Strip HTML comments (`:556`) — conditional/script payload carriers.
2. Remove `BLOCK_ELEMENTS` **together with their content** (`:559-564`):
   `script, style, iframe, object, embed, noscript, template, link, meta, base, input, svg,
   math` (`:21-35`). **Deliberately NOT blocked: `button` and `form`** (comment `:16-20`) —
   transactional emails wrap CTA labels in them; they are stripped tag-only by the allowlist
   pass so the label text survives.
3. **Tag-truncation fix**: `encodeGtInsideQuotedAttrValues` (`:484-498`) encodes literal `>`
   *inside quoted attribute values* as `&gt;` so the rebuild regex (whose attribute section is
   `[^>]*`) cannot be terminated early. Before this pass, `<div title="a>b">` was cut at the
   first `>` and the tail (`b">`) leaked into rendered text — content garbling usable for
   spoofing (verified non-escalatable to XSS, comment `:474-483`). The scanner
   (`isTagStart` `:501-506`, `encodeOneTag` `:521-549`) mirrors the HTML tokenizer: a quote
   only opens after `=`, and every bail-out (new tag while quote open, EOF inside tag)
   returns the **raw segment unchanged** so garbling stays confined to the single malformed
   tag. Only `>` is rewritten, never `&`, so the pass is idempotent.
4. Rebuild every remaining tag from `ALLOWED_TAGS` (`:37-82` — Gmail-modelled set including
   tables, `center`, legacy `font`/`small`/`big`), scrubbing attributes (`:571-633`):
   - `on*` event handlers dropped (`:583`).
   - `style` is re-validated per property against `STYLE_VALIDATORS` (`:400-451`), with a
     blanket reject of `url(` / `expression` / `\` / `/*` / `@import` tokens (`:468`);
     `<img>` gets the stricter sizing-only subset `max-width|width|height`
     (`IMG_STYLE_PROPS` `:114`, `sanitizeImgStyle` `:134-146`).
   - Non-style attributes must be in `ALLOWED_ATTRS` (`:84-107`) and are value-validated:
     `align`/`valign` keyword sets (`:598-599`), `bgcolor`/`color` via `isSafeColor`
     (`:600-601`), `face` via `isSafeFontFamily` (`:602`), `size` as `[+-]?[1-7]` (`:603`),
     numeric table attrs `^\d{1,3}$` (`:604-613`), `<img width/height>` **bare integers only**
     (`:615-617`).
   - `<img src>` uses the stricter `isSafeImageSrc` (`:338-346`): https/http/cid/relative, or
     a **`data:image` raster URI (png/jpe?g/gif/webp — SVG excluded because it can carry
     script, `DATA_IMAGE_RE` `:120`) capped at 2 MB** (`MAX_DATA_IMAGE_LEN` `:117`).
     `href`/other `src` use `isSafeUrl` (`:325-330`); both normalize via control-char
     stripping + lowercasing (`normalizeUrl` `:319-323`) so `java\tscript:` can't slip past.
   - Links: incoming `target` is always discarded (not in `ALLOWED_ATTRS`); any `<a href>`
     gets **forced `rel="noopener noreferrer nofollow"` + `target="_blank"`** (`:628-630`).

**The three headline invariants:**

- **Anti-camouflage link affordance** (`enforceLinkAffordance` `:295-302`, comment
  `:287-294`): a link may recolor its text / drop its underline / change weight **only when it
  visibly paints a background** — a missing, `transparent`, or zero-alpha background
  (`isInvisibleColor` `:277-285`) does not qualify, so a sender cannot disguise a link as
  plain body text (phishing). `font` is filtered alongside the longhands because the shorthand
  also sets weight.
- **CSS-bomb guard** (`isSafeFontSize` `:367-372`, comment `:356-366`): `em` and `%` are
  **rejected on `font-size`** because both are parent-relative and *compound* — 20 nested
  `font-size: 10em` from a few hundred bytes computes to an astronomic pixel size and hangs
  the renderer on open. `rem` (root-relative, cannot compound), absolute px/pt, `0` (the
  whitespace-collapse idiom) and keywords stay allowed; relative units remain legal on
  non-compounding properties whose `em` basis is this now-bounded font-size.
- **Overlay / exfiltration exclusion** (`STYLE_VALIDATORS` design, comment `:393-398`):
  `position`, `z-index`, `opacity`, floats, negative margins (`isSafeMarginList` `:189-193`)
  and every `url()`/`@import` form are absent or rejected — nothing in email can position
  itself over the app UI or phone home via CSS. The one displacement primitive that survives,
  `vertical-align`, is **clamped to ±40 px** (`MAX_VERTICAL_ALIGN_PX` `:238`,
  `isSafeVerticalAlign` `:240-245`) — enough for icon baseline nudging, far too little for
  overlay spoofing.

Further notable validators: `isSafeFontFamily` (`:386-391`) is a **character** allowlist, not a
name allowlist — an earlier ~14-font name allowlist silently killed modern stacks and, because a
rejected family kills the whole `font` shorthand, rendered CTA labels at 0px inside
`font-size: 0` wrappers (comment `:374-385`); `isSafeFontShorthand` (`:258-271`) revalidates
each shorthand component; `overflow: hidden` is allowed because it only clips and is half of
the standard preheader-hiding idiom (comment `:435-438`); `display: none` is allowed so
preheader text stays hidden (`:151-152`).

### 9.2 `chat-markdown.ts` — the chat composer transformer (335 lines)

Escape-first defence in depth (header `:1-32`): the raw string is HTML-escaped **first**
(`escapeHtml` `:35-42`), marks are applied over the escaped text emitting a fixed closed tag
set, and the caller **still** runs the result through `sanitizeEmailHtml` at the server-action
boundary with re-sanitization at render — this module never has to be the sole trust boundary.

- Inline marks `*bold* _italic_ ~strike~ \`code\` [text](url)` with **Slack-style flanking
  rules** (`BOLD_SRC`/`ITALIC_SRC`/`STRIKE_SRC` `:95-97`): the opening delimiter must not
  follow an alphanumeric/same delimiter and content must hug it — `2 * 3 * 4`,
  `snake_case_var`, `my_file.txt` stay literal. Kept as **source strings** so
  `hasChatMarkdown`'s `.test()` and `applyMarks`' `.exec()` never share a `/g` `lastIndex`
  (comment `:88-94`).
- `applyMarks` (`:112-160`): span-claiming with an overlap bitmap; precedence links → code →
  emphasis, and code interiors are never re-scanned (`` `a*b*c` `` keeps its asterisks).
  Link URLs run through `isSafeLinkUrl` (`:49-56` — rejects `javascript:`/`vbscript:`/every
  `data:`; control-char-strip + lowercase first); an unsafe URL leaves the literal
  `[text](url)` text rather than a link (`:142`).
- Blocks (`parseBlocks` `:174-225`, matched against **escaped** lines, so the quote marker is
  `&gt;` — `:211`): `#`-`###` headings, `-`/`*` bullets, numbered lists — **a numbered run
  must START at `1.`/`1)`** (`:205-208`) so prose like "2. see item" stays literal and the
  renderer always numbers from 1 — blockquotes, `---` dividers, fenced code (unclosed fence
  swallows the rest, standard markdown behaviour). `renderBlock` (`:228-254`) emits the
  closed block tag set; plain runs keep `\n` → `<br>`.
- `chatMarkdownToHtml` (`:263-269`) = escape → block parse → inline pass.
- `chatHtmlToMarkdown` (`:285-335`) — the exact inverse, used to seed the inline-edit
  textarea: blocks reversed first, each boundary emitted as a **NUL (` `) placeholder**
  (never present in sanitized HTML, `:287`) that collapses to exactly one `\n` at the end
  (`:331` — carrying the deliberate `eslint-disable no-control-regex`); entities unescaped
  **last** (`:319-326`), the inverse of escape-first.
- `hasChatMarkdown` (`:71-85`): cheap heuristic the action layer uses to decide whether a
  body is worth transforming; a body with no markers stays plain text.

### 9.3 `contrast.ts` — machine-verified WCAG contrast (59 lines)

Doc-2 UI-A11Y-015/016/004. Pure functions **so design-token contrast is verified in CI, not by
eye**: `parseHslTriple` parses the token format `"30 8% 11%"` (`:14-20`), `hslToRgb`
(`:22-39`), `relativeLuminance` (WCAG channel linearization, `:41-48`), and
`contrastRatioHsl(a, b)` (`:51-59`) → the 1-21 ratio straight from two token triples.

### 9.4 Image maths (`image-resize.ts`, `optimize-image.ts`)

- `computeScaledDimensions` (`image-resize.ts:25-42`): longest side ≤ maxDim, aspect
  preserved, **integer output, never upscales**, 0/NaN/Infinity-guarded. Integers because the
  editor writes them into the `width`/`height` HTML attributes — bare ints, exactly what the
  sanitizer preserves (header `:1-8`).
- `resizeKeepingAspect` (`image-resize.ts:62-73`): drag physics as a pure function — new
  width clamped to `[minW, maxW]`, height from the original ratio, never below 1. DOM-free so
  the drag is unit-testable without a pointer.
- `optimizeImageFile` (`optimize-image.ts:53-82`): browser-side downscale/re-encode before
  upload (defaults maxDim 1600, quality 0.85). **GIF is excluded to preserve animation**
  (`:16`, `:57`); non-raster/unknown types and canvas-less engines (jsdom) fall back to the
  original file (`canOptimizeInBrowser` `:29-36`); the re-encode is only adopted when it is
  actually smaller AND (the source exceeded maxDim OR was > 512 KB — `:77`), so small images
  are never needlessly re-encoded. Output stays within the upload route's allowlist + 5 MB cap.

### 9.5 `RichTextEditor` (`src/components/rich-text-editor.tsx`, 1197 lines)

Doc-2 UI-COMP-002: a contentEditable surface with a keyboard-operable `role="toolbar"` +
**roving tabindex** (`onToolbarKey` `:725-738`, UI-A11Y-073; toolbar markup `:874-877`) and a
Notion-style floating **bubble toolbar** over a text selection (`updateBubble` `:334-358`;
bubble `role="toolbar"` `:813-814`). The HTML value mirrors into a hidden input so a normal
`<form>` submit carries the body (header `:52-63`). Shared by webmail compose/reply/signatures
and the admin org-signature template.

**The sanitizer-safe-only rule** — the editor offers *only* formatting the sanitizer preserves,
so "what you format is exactly what survives rendering — no silently-dropped styles":

- `FONT_FAMILIES` (`:122-131`) "MUST stay a subset of the sanitizer allowlist" (all web-safe
  names that pass `isSafeFontFamily`).
- `FONT_SIZES` (`:134-140`) are **px presets**; `applyFontSize` (`:451-476`) bypasses
  execCommand's 1-7 scale and wraps the selection in a `<span style="font-size: <px>">` —
  a form `isSafeFontSize` allows.
- `applyLink` (`:534-547`) coerces to `https://` when no scheme is given (`:544`);
  `applyImage` (`:591-597`) **forces https on inserted image URLs** (`:595`) — "the same
  policy the sanitizer enforces on render, so what you insert is exactly what survives."
- `insertTable` (`:499-525`) emits plain `table/tbody/tr/td` (all allowlisted) + a trailing
  paragraph so the caret can escape.
- Image resize writes **bare-integer `width`/`height` attributes** (`resizeSelectedImage`
  `:287-305`) — the only `<img>` sizing form the sanitizer keeps — with a pointer-drag handle
  (`onHandlePointerDown/Move/Up` `:686-711`) and a **keyboard affordance**: ArrowLeft/Right
  on the handle shrinks/grows ~10 px preserving aspect (`onHandleKeyDown` `:713-723`).
- Device upload is **opt-in via `imageUploadUrl`** (`:198-202`, `buildTools` `:82-114`) — no
  endpoint, no dead button; uploads run through `optimizeImageFile` first (`:616`) and insert
  the returned relative URL.

### 9.6 Tokens, tailwind preset, accessibility

- **`src/styles/globals.css`** — the Grovia token sheet: HSL triples for **light (warm
  cream, `:root` `:6-67`)** and **dark (warm charcoal, `.dark` `:69-123`)**, including the
  signature `--highlight` soft yellow (`:33`, dark `:93`), semantic
  success/warning/destructive, 5 pastel chart slots, sidebar tokens, `--radius: 0.875rem`
  (`:56`), `::selection` in highlight (`:136-138`), and utility classes (`.bg-plus-grid`,
  `.bg-paper`, `.scrollbar-soft` `:141-179`). The **high-contrast theme is app-level**, not
  in this package (`apps/webmail/app/globals.css:98` `.hc`), as are the skip-link and
  reduced-motion utilities.
- **`src/tailwind-preset.ts`** — apps spread this into their tailwind config:
  `darkMode: ['class']` (`:9`), every color as `hsl(var(--token))` (`:22-85`), radius scale
  from `--radius` (`:86-91`), **4 shadow tiers** `soft/card/float/pill` (`:92-97`), and the
  accordion/collapsible/caret-blink/fade-in keyframes + `tailwindcss-animate` (`:98-135`).
- **`ACCESSIBILITY.md`** (UI-DS-008): the cross-cutting guarantee table — focus-visible ring
  on every interactive component, **minimum target ≥ 24 px (smallest control h-9 = 36 px)**,
  `prefers-reduced-motion` honored, skip link to `#main` — plus per-primitive do/don't
  (Dialog always gets a `DialogTitle`; alerts use `role="alert"` vs `role="status"`), all
  covered by component + axe-core tests under `apps/*/test/`.
- `src/lib/utils.ts`: `cn` (clsx + tailwind-merge, `:8`) and `formatCompact`
  (Intl compact notation, `:13-18`).

**Risks / stubs (ui).**
- The sanitizer is regex-based tag rebuilding, not a real HTML parser — the
  `encodeGtInsideQuotedAttrValues` pre-pass exists precisely to patch the known parser-mismatch
  class; new mismatches would surface as garbling (contained by design), not XSS, but the seam
  is inherently more delicate than a DOM-based sanitizer.
- `RichTextEditor` rides on `document.execCommand` (deprecated but universally supported);
  every call is try/caught for jsdom (`exec` `:175-181`).
- `SessionStore`-style CSP pairing: the sanitizer's guarantees assume the app CSP stays
  restrictive; relaxing CSP would remove the second layer.

---

## Cross-cutting observations

1. **Layered injection defence.** CRLF is rejected on the read side
   (`EmailAddress.parse`, domain-core) *and* the write side (`assertSafeHeaderValue`,
   mail-parsing); chat bodies are escape-first transformed (ui) *and* re-sanitized at the
   server boundary *and* at render; the sanitizer runs identically server-side and in tests.
2. **Determinism as a testing strategy.** Sanitizer, chat-markdown, contrast maths, image
   maths, FakeClock, FakeEventBus — every security- or correctness-critical path is a pure
   function or a deterministic double, so CI asserts the actual guarantee.
3. **Declared stubs to remember.** DKIM canonicalization is internal-grade
   (`crypto/src/dkim.ts:12-13`); `SessionStore` is in-memory pending a Redis adapter
   (`authn/src/session.ts:21-24`); config lacks the relay-host cross-field refine
   (`config/src/index.ts:16-23`); observability metrics have no exporter.

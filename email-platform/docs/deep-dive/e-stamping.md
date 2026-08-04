# e-stamping — Deep Dive

> India e-stamp service (CAP-EST): acquire a stamp-duty certificate through a provider gateway (or the clearly-marked simulated issuer), or register a user-uploaded e-stamp certificate PDF; suggest duty from state slab tables; hand a denormalized snapshot to doc-authoring so the stamp becomes page 1 of the rendered instrument. System IDs: SYS-EST-001 (stamp record), SYS-EST-002 (duty calculation), SYS-EST-003 (gateway acquisition), SYS-EST-004 (uploaded certificates). Root: `services/e-stamping/`. No pdf-lib anywhere in this service — PDF work stays in doc-authoring/documents.

All paths below are relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/e-stamping/` unless absolute.

---

## 1. Source map

```
src/
├── domain/
│   ├── stamp.ts          (124 lines)  SYS-EST-001 record, validators, transitions
│   └── duty.ts           (58)         SYS-EST-002 duty slab tables + calculator
├── application/
│   └── e-stamping-service.ts (226)    acquire / refresh / upload / read use-cases
├── ports/outbound/
│   └── repositories.ts   (73)         StampRepo, StampBlobStore, EStampGateway
├── adapters/outbound/
│   ├── http-gateway.ts   (178)        real provider client (OAuth2 client-credentials)
│   ├── in-memory.ts      (103)        test repos + SimulatedEStampGateway
│   ├── file-store.ts     (81)         stamps.json JsonKeyedStore
│   └── file-blob-store.ts (72)        stampblob_ <id>.bin + <id>.json sidecars
└── index.ts              (70)         barrel + gatewayFromEnv() + createEStamping()
tests/unit/
├── e-stamping.test.ts    (274)        slabs, validation, simulated + pending gateways, uploads, scoping
└── adapters.test.ts      (202)        file stores + full HttpEStampGateway contract suite
```

### `src/domain/stamp.ts` — SYS-EST-001

- Header (`stamp.ts:1-5`): one record per acquired (or uploaded) Indian e-stamp — who owns it, what instrument it stamps, the duty paid, the certificate the provider issued. Pure entity + transitions; gateway I/O lives behind ports. Errors from the **`/errors` subpath** (`:7`) — keeps the domain `node:crypto`-free for client imports (the webmail e-stamp dialog imports this file directly, see §6).
- `StampDocumentType` — 8-value union `CONTRACT | AGREEMENT | DEED | AFFIDAVIT | MOU | INVOICE | RECEIPT | OTHER` (`:9-21`). `StampStatus = pending | acquired | failed` (`:23`). **`StampProvider = gateway | uploaded | simulated`** — how the stamp entered the system (`:25-26`).
- `StampCertificate` (`:29-35`): `{certificateNumber, issuedBy, issuedAt, validUntil, certificatePem?}` — the certificate the provider issues once duty is paid. `StampReceipt` (`:37-42`): `{receiptId, receiptHash?, receiptUrl?}` (provider-hosted receipt PDF when supplied).
- **`StampRecord`** (`:44-68`) — see §2 table.
- `assertPayableState` (`:72-78`): trim + uppercase, must match `/^[A-Z]{2}$/` (`:70`) — "payable state must be a two-letter state code (e.g. KL)".
- **`assertStampValue`** (`:80-93`): finite check first, then **"Round FIRST: a value in (0, 0.005) would otherwise pass the positivity check and persist as 0"** (`:84-88`) — rounds to 2 decimal places (paise) *before* the `<= 0` check; also rejects anything above ₹1 crore (`:89-92`, "implausibly large").
- `assertDocumentType` (`:95-101`): trim + uppercase, must be a known type. `cleanParties` (`:103-107`): trim, drop blanks, **max 10 parties**.
- Transitions (immutable): `markAcquired` (`:110-118`) — no-op if already acquired; `markFailed` (`:121-124`) — **"an issued stamp never regresses"**: failing an already-`acquired` stamp returns it unchanged (`:122`).

### `src/domain/duty.ts` — SYS-EST-002

- Header (`duty.ts:1-6`): duty depends on instrument type, transaction value, and state; slab tables mirror the reference architecture (Kerala contracts example); **"The UI always allows a manual override — this is a suggestion engine, not a levy."**
- `DutySlab {upTo, duty}` (`:12-15`) — duty applies while `transactionValue <= upTo`; `Infinity` is open-ended. `SlabTable` (`:17`) is a partial per-type map with a required `DEFAULT`.
- **`CONTRACT_SLABS`** (`:20-27`) — the Kerala contract ladder: ≤₹50 000 → ₹100; ≤₹1 L → ₹200; ≤₹5 L → ₹500; ≤₹10 L → ₹1 000; ≤₹50 L → ₹5 000; above → ₹10 000. `AFFIDAVIT_SLABS` (`:29`) — flat ₹200.
- `KERALA` table (`:31-38`): CONTRACT/AGREEMENT/MOU/DEED share the contract slabs; AFFIDAVIT flat; `DEFAULT` = contract slabs.
- **`STATE_TABLES = { KL: KERALA }`** (`:40-43`) — the only configured state; **"unlisted states use Kerala's table as the conservative default"**.
- `calculateStampDuty` (`:45-58`): rejects non-finite/negative transaction values; `table = STATE_TABLES[state] ?? KERALA` (`:53`); `slabs = table[documentType] ?? table.DEFAULT`; first slab with `transactionValue <= upTo` wins.

### `src/application/e-stamping-service.ts`

- `EStampingDeps` (`e-stamping-service.ts:21-27`): repo, blobs, gateway, clock, ids. `Actor {email, canManageAll?}` (`:29-32`). `AcquireStampInput` (`:34-42`): documentType, payableState, **`stampValue?` (explicit duty; when absent it is calculated from `transactionValue`)**, parties, subject. `UploadStampInput` (`:44-53`).
- Constants: `PDF_MAGIC = "%PDF-"` (`:55`), `MAX_UPLOAD_BYTES = 10 MB` (`:56`). `normalizeEmail` (`:58-60`), `isPdfBytes` (`:62-64`).
- `simulated` getter (`:69-72`) — surfaces whether stamps come from a real provider or the local simulator.
- `suggestDuty` (`:74-81`) — validated pass-through to `calculateStampDuty` for the dialog (manual override always allowed).
- **`acquireStamp`** (`:83-130`, SYS-EST-003): validates type/state/parties, then **`stampValue = assertStampValue(input.stampValue ?? (transactionValue !== undefined ? calculateStampDuty(...) : NaN))`** (`:92-97`) — the `NaN` fallback means "neither an explicit duty nor a transaction value" fails the finite check with the same "positive amount" error. Calls `gateway.acquire({documentType, stampValue, payableState, payeeReference: owner, parties, subject})` (`:101-108`), then persists a `StampRecord` whose `status` comes from the gateway result and whose **`provider` is `'simulated'` or `'gateway'` by `gateway.simulated`** (`:110-129`); captures `certificate`, `receipt`, `gatewayStampId`, `paymentUrl`. With the simulated gateway the stamp is issued immediately; with a real provider the record stays `pending` (with a payment URL) until `refreshStamp` observes settlement (doc comment `:83-87`).
- **`refreshStamp`** (`:132-146`): owner-scoped; **no-op unless `status === 'pending' && gatewayStampId`** (`:135` — an acquired stamp is never re-polled, tested at `tests/unit/e-stamping.test.ts:183-186`); polls `gateway.getStatus` once; `acquired`+certificate → `markAcquired`, `failed` → `markFailed(reason ?? 'acquisition failed')`; saves only when the record actually changed (`:144`).
- **`attachUploadedStamp`** (`:148-198`, SYS-EST-004): register a certificate the user already holds (bought from a vendor or a state portal). Validation ladder: type/state/`assertStampValue`/parties → non-empty certificate number (`:158-161`) → **non-empty bytes** (`:162`) → **≤10 MB** (`:163-165`) → **`%PDF-` magic** (`:166-168`). Stores the PDF via the blob store (contentType forced to `application/pdf`, filename truncated to 255, `:172-175`), then persists a record with `status: 'acquired'`, `provider: 'uploaded'`, a **synthesized certificate** `{certificateNumber, issuedBy: "Uploaded e-stamp certificate (<state>)", issuedAt: now, validUntil: now}` (`:186-191`), and `uploadedDocBlobId` (`:192`). The uploaded PDF becomes the stamp's artifact and is prepended to the instrument at render time (doc comment `:148-152`).
- Reads: `getStamp` (`:200-202`), `listStamps` (`:204-207`, owner-scoped, newest first), `getUploadedStampDoc` (`:209-216`, for prepending / download).
- **`requireOwned`** (`:218-225`): missing stamp → `NotFoundError`; **cross-owner access also throws `NotFoundError`, not `PermissionDeniedError`** (`:221-223`) — existence hiding; `canManageAll` is the admin override.

### `src/ports/outbound/repositories.ts`

- `Clock`/`IdGenerator` (`repositories.ts:9-15`). **`StampRepo`** (`:17-21`): save/get/listByOwner — note **no delete** (stamps are financial artifacts; nothing removes them). `StoredStampBlob` (`:23-27`), `StampBlobStore` (`:29-37` — "bytes of user-uploaded e-stamp certificate PDFs (and, later, provider receipts)").
- Gateway contract: `GatewayAcquireRequest` (`:39-46`), `GatewayAcquireResult` (`:48-55` — "Simulated gateways issue immediately; real ones settle via getStatus polling"), `GatewayStatusResult` (`:57-62`), **`EStampGateway`** (`:64-73`): `readonly simulated: boolean` ("whether this gateway issues real, legally valid stamps"), `acquire`, `getStatus`. "OAuth client-credentials REST gateway, or the simulated issuer when no provider is configured. Implemented only in adapters."

### `src/adapters/outbound/http-gateway.ts` — the real provider client

- `HttpEStampGatewayConfig` (`http-gateway.ts:8-17`): apiBaseUrl, clientId, clientSecret, scope?, **injectable `fetchImpl` and `nowMs`** for tests (defaults: global fetch, `Date.now`).
- Provider wire shapes (`:19-52`): snake_case `TokenResponse`, `ProviderCertificate` (`stamp_certificate_number`, `issued_at`, `issued_by`, `valid_until`, `certificate_pem?`), `ProviderReceipt` (`receipt_id`, `pdf_url?`, `receipt_hash?`), `AcquireResponse` (**"Some providers settle synchronously — capture the certificate when they do"**, `:38-45`), `StatusResponse`. `mapCertificate`/`mapReceipt` (`:54-70`) translate to domain camelCase (including `certificatePem` pass-through).
- **`toStatus`** (`:72-78`): `ACQUIRED` → acquired, `FAILED` → failed, **everything else (including unknown provider statuses like `IN_REVIEW`) stays `pending` — "safe to re-poll"**.
- Class doc (`:80-85`): reference architecture §3.2 — OAuth 2.0 client-credentials with the token **cached with a 5-minute expiry buffer**, `POST /v2/stamps/acquire`, `GET /v2/stamps/{id}/status`; "Live only when ESTAMP_* env is configured (platform wiring)." `readonly simulated = false` (`:87`).
- **`ensureToken`** (`:103-125`): reuse the cached token while `tokenExpiryMs > now + 300_000` (`:106`); otherwise POST `<base>/oauth/token` with `grant_type=client_credentials`, client id/secret, `scope` (default `stamp:acquire`); non-OK → `e-stamp authentication failed (<status>)`; caches `access_token` with `expires_in`-derived expiry (`:121-124`).
- `acquire` (`:127-158`): bearer POST `/v2/stamps/acquire` with `{request_id: crypto.randomUUID(), document_type, stamp_value, currency: 'INR', payable_state, payee_reference, metadata: {parties, subject}}` (`:135-143`); non-OK → error; maps `stamp_id`/`status`/`payment_url` **and the sync-settle certificate/receipt** — "without mapping it the record would be acquired-but-certificate-less forever (refresh no-ops on non-pending)" (`:148-157`).
- `getStatus` (`:160-177`): bearer GET `/v2/stamps/<encodeURIComponent(id)>/status`; maps status, `failureReason` only when failed (`reason ?? 'acquisition failed'`), certificate, receipt.

### `src/adapters/outbound/in-memory.ts`

- `SystemClock` (`in-memory.ts:15-19`), `RandomIds` (`:21-26`, "never SequentialIds for a durable store"), `SequentialIds` (`:28-36`).
- `InMemoryStampRepo` (`:38-49`), `InMemoryStampBlobStore` (`:51-67`, mints `stampblob_<16B-b64url>` ids).
- **`SimulatedEStampGateway`** (`:69-103`): "Local issuer for demo/dev and whenever no provider env is configured: stamps are issued immediately with a clearly-simulated certificate — the whole pipeline stays exercisable without gateway credentials (same convention as the calendar connectors' dormant-until-env behaviour)." `readonly simulated = true` (`:75`). `acquire` (`:79-97`): `gatewayStampId = SIM_<4-byte-hex>`, `status: 'acquired'` immediately, certificate number `IN-EST/<state>/<year>/<serial>`, `issuedBy: "e-Stamp (simulated) — <state>"`, **one-year validity** (`:81`), receipt `SIMRCPT_<serial>` with a sha256 receipt hash. `getStatus` (`:99-102`) always `acquired` — "Simulated stamps settle at acquire time; nothing is ever pending."

### `src/adapters/outbound/file-store.ts`

- `JsonKeyedStore<T>` (`file-store.ts:11-64`) — same mtime-aware, atomic (temp+rename, 0600), serialized-write store as documents/doc-authoring; **this copy has no `remove`** (matching the delete-less `StampRepo`).
- `FileStampRepo` (`:67-81`): `<dir>/stamps.json` keyed by id; `listByOwner` filters in memory.

### `src/adapters/outbound/file-blob-store.ts`

- `BLOB_ID = /^stampblob_[A-Za-z0-9_-]+$/` (`file-blob-store.ts:7`) — the strict id gate; get/delete short-circuit on any non-matching id **before** touching the filesystem (`:48,67`), so traversal is impossible.
- `put` (`:22-45`): `stampblob_` + 18 random bytes base64url; bytes at `<id>.bin`, `{contentType, filename≤255}` sidecar at `<id>.json`, both atomic temp+rename 0600; returns `{id,size,sha256}`. `get` (`:47-64`, ENOENT → null), `delete` (`:66-71`, force rm both files).

### `src/index.ts`

- Barrel (`index.ts:1-25`): domain, service, port types, all adapters incl. `HttpEStampGateway`.
- **`gatewayFromEnv`** (`:38-55`): live `HttpEStampGateway` **only when `ESTAMP_API_URL` + `ESTAMP_CLIENT_ID` + `ESTAMP_CLIENT_SECRET` are all set** (optional `ESTAMP_SCOPE`), else `SimulatedEStampGateway` — the dormant-until-env convention.
- `createEStamping(overrides)` (`:57-70`): in-memory defaults; production overrides repo, blobs, gateway.

---

## 2. Domain model

### StampRecord (`src/domain/stamp.ts:44-68`) — SYS-EST-001

| Field | Type | Notes |
|---|---|---|
| `id` | string | `stamp-<uuid>` |
| `ownerId` | string | owner's normalized email |
| `documentType` | `StampDocumentType` | 8-value union, uppercased on input |
| `stampValue` | number | duty paid, INR, rounded to paise |
| `currency` | `'INR'` | literal — nothing else representable |
| `payableState` | string | two-letter code (KL, MH, DL…) |
| `parties` | string[] | trimmed, ≤10 |
| `subject?` | string | |
| `status` | `pending \| acquired \| failed` | |
| `provider` | `gateway \| uploaded \| simulated` | how the stamp entered the system |
| `certificate?` | `StampCertificate` | incl. optional `certificatePem` |
| `receipt?` | `StampReceipt` | id + optional hash + provider-hosted PDF URL |
| `uploadedDocBlobId?` | string | blob id of the uploaded certificate PDF (provider `uploaded`) |
| `gatewayStampId?` | string | provider-side id while an acquisition is in flight |
| `paymentUrl?` | string | real-gateway payment link while `pending` |
| `failureReason?` | string | set by `markFailed` |
| `createdAt` / `updatedAt` | ISO | |

**Invariants:** stamp value is positive, paise-rounded (**round-before-validate**, `stamp.ts:84-88`) and ≤₹1 crore; state is a validated 2-letter code; ≤10 parties; **an issued (`acquired`) stamp never regresses to failed** (`:122`); records are never deleted (no repo delete, `repositories.ts:17-21`); cross-owner reads look like non-existence (`e-stamping-service.ts:221-223`).

### Duty slabs (`src/domain/duty.ts`) — SYS-EST-002

| Transaction value (₹) | CONTRACT/AGREEMENT/MOU/DEED duty | AFFIDAVIT |
|---|---|---|
| ≤ 50 000 | 100 | 200 (flat) |
| ≤ 100 000 | 200 | 200 |
| ≤ 500 000 | 500 | 200 |
| ≤ 1 000 000 | 1 000 | 200 |
| ≤ 5 000 000 | 5 000 | 200 |
| above | 10 000 | 200 |

(`duty.ts:20-38`; boundaries verified in `tests/unit/e-stamping.test.ts:38-47`.) `STATE_TABLES` contains only `KL`; every other state falls back to Kerala's table (`:41-43, 53`), and unknown document types fall back to the table's `DEFAULT` (`:54`). Suggestion only — the UI always allows manual override.

---

## 3. Application logic

**Acquire flow (SYS-EST-003)** — `acquireStamp` (`e-stamping-service.ts:88-130`):
`documentType/payableState/parties` validated → duty = explicit `stampValue` ?? `calculateStampDuty(transactionValue)` ?? NaN (fails validation) → `gateway.acquire` → persist. Simulated gateway: `status: 'acquired'` with certificate immediately, `provider: 'simulated'`. Real gateway: typically `status: 'pending'` + `paymentUrl` + `gatewayStampId`, `provider: 'gateway'`; **synchronously-settling providers' certificates are captured at acquire time** (`http-gateway.ts:152-156`) because `refreshStamp` no-ops on non-pending records.

**Refresh flow** — `refreshStamp` (`:133-146`): one poll per call; pending+gatewayStampId only; settles via `markAcquired`/`markFailed`; unknown provider statuses stay pending (`http-gateway.ts:73-78`) so polling is always safe to repeat. The webmail send-bridge is the only automatic refresh trigger (`apps/webmail/lib/authoring-bridge.ts:27-45`), refusing to render an unpaid or failed instrument.

**Upload flow (SYS-EST-004)** — `attachUploadedStamp` (`:153-198`): full validation ladder (certificate number, non-empty, ≤10 MB, `%PDF-`), blob store, immediately-`acquired` record with `provider: 'uploaded'` and a synthesized certificate. `getUploadedStampDoc` (`:210-216`) later serves the bytes for `prependPdf` at send time.

**Consumption** — the e-stamping service is only ever driven by the webmail app layer: `/api/documents/authoring/estamp` (create-with-stamp flow) and the authoring send-bridge (refresh + prepend). Doc-authoring never imports this service; it sees only the denormalized `DocumentStampInfo` written by `apps/webmail/lib/estamp-snapshot.ts:9-25` (`toStampInfo`: certificateNumber falls back to `gatewayStampId` then `'PENDING'`, `hasUploadedDoc = Boolean(uploadedDocBlobId)`, `simulated = provider === 'simulated'`).

---

## 4. Ports & adapters

Hexagon: application ↔ `ports/outbound/repositories.ts`; adapters `FileStampRepo`, `FileStampBlobStore`, `HttpEStampGateway`, `SimulatedEStampGateway`, in-memory pair. Production wiring: `apps/webmail/lib/platform.ts:457-471` — `createEStamping({gateway: gatewayFromEnv(process.env), repo/blobs: File* under ESTAMP_STORE_DIR})`; "the provider gateway goes live only when ESTAMP_API_URL + ESTAMP_CLIENT_ID + ESTAMP_CLIENT_SECRET are set (same dormant-until-env convention as the calendar connectors); otherwise stamps are issued by the clearly-marked simulated gateway so the whole flow works in demo/dev."

**domain-core `/errors` subpath rule — e-stamping is compliant.** Both domain files import `ValidationError` from `@email-platform/domain-core/errors` (`stamp.ts:7`, `duty.ts:8`), never the barrel (whose `export * from './ids'` drags `node:crypto` into any importer — `packages/domain-core/src/index.ts:5`, `ids.ts:1`). This matters concretely here: the webmail **client** component `estamp-dialog.tsx` imports `calculateStampDuty` and `STAMP_DOCUMENT_TYPES` via the package's domain subpaths (`apps/webmail/app/mail/documents/templates/estamp-dialog.tsx:17-22` — "Pure domain only — subpath imports keep node-only adapter code out of the client bundle"); a barrel import in `duty.ts`/`stamp.ts` would break the browser build. The documents service is the inconsistent barrel importer (see documents.md §4/§8).

---

## 5. Persistence ("DB") schema

Under **`<ESTAMP_STORE_DIR>`** (default `<IDENTITY_STORE_DIR>/e-stamping`, `apps/webmail/lib/platform.ts:461-462`); in-memory when unset. JsonKeyedStore mechanics: atomic temp+rename, mode 0600, mtime reload (`file-store.ts:6-64`).

```
<ESTAMP_STORE_DIR>/
├── stamps.json                 FileStampRepo (file-store.ts:70) — append/update only, never deleted
└── blobs/
    ├── stampblob_<18B-b64url>.bin    uploaded e-stamp certificate PDF bytes
    └── stampblob_<18B-b64url>.json   {"contentType","filename"} sidecar
```

- **`stamps.json`** — array of `StampRecord`. Example (simulated acquisition):

```json
{
  "id": "stamp-2c…", "ownerId": "owner@acme.com",
  "documentType": "AGREEMENT", "stampValue": 500, "currency": "INR",
  "payableState": "KL", "parties": ["Acme Inc", "Globex Corporation"],
  "subject": "Service agreement", "status": "acquired", "provider": "simulated",
  "certificate": { "certificateNumber": "IN-EST/KL/2026/9F3A",
                   "issuedBy": "e-Stamp (simulated) — KL",
                   "issuedAt": "2026-07-14T10:00:00.000Z",
                   "validUntil": "2027-07-14T10:00:00.000Z" },
  "receipt": { "receiptId": "SIMRCPT_9F3A", "receiptHash": "sha256:…" },
  "gatewayStampId": "SIM_9F3A",
  "createdAt": "2026-07-14T10:00:00.000Z", "updatedAt": "2026-07-14T10:00:00.000Z"
}
```

Example (real-gateway, still pending payment):

```json
{
  "id": "stamp-8b…", "ownerId": "owner@acme.com",
  "documentType": "CONTRACT", "stampValue": 500, "currency": "INR",
  "payableState": "KL", "parties": ["A", "B"],
  "status": "pending", "provider": "gateway",
  "gatewayStampId": "GW_1", "paymentUrl": "https://pay.example/1",
  "createdAt": "…", "updatedAt": "…"
}
```

Example (uploaded certificate):

```json
{
  "id": "stamp-d1…", "ownerId": "owner@acme.com",
  "documentType": "AGREEMENT", "stampValue": 500, "currency": "INR",
  "payableState": "KL", "parties": ["A", "B"],
  "status": "acquired", "provider": "uploaded",
  "certificate": { "certificateNumber": "KL/2026/UPL/777",
                   "issuedBy": "Uploaded e-stamp certificate (KL)",
                   "issuedAt": "…", "validUntil": "…" },
  "uploadedDocBlobId": "stampblob_Xk9…",
  "createdAt": "…", "updatedAt": "…"
}
```

- **Blob files** — only uploaded certificate PDFs today (`repositories.ts:29-30` reserves them for provider receipts later). Ids gated by the strict `stampblob_` regex before any filesystem access (`file-blob-store.ts:7,48,67`; traversal test at `tests/unit/adapters.test.ts:52`).
- Secrets: `ESTAMP_CLIENT_SECRET` lives in env, never on disk here; the OAuth access token is held only in gateway memory (`http-gateway.ts:89-90`).

---

## 6. UI flow (webmail)

All under `/Users/syamraju/Projects/Mailbox/email-platform/apps/webmail/`. E-stamping has no page of its own — it surfaces inside the Documents templates picker and the authoring pipeline.

- **Entry point** — `/mail/documents/templates`: the amber **"E-stamped agreement"** starting card ("Acquire an India e-stamp — or attach yours — as page one", `app/mail/documents/templates/templates-view.tsx:81-94`) opens `EStampDialog`.
- **`estamp-dialog.tsx`** — two tabs, **Acquire e-stamp** vs **I have an e-stamp PDF** (`:145-163`). Shared fields: title, document type (all 8 `STAMP_DOCUMENT_TYPES`), state select (10 Indian states listed, `:24-35`), parties. Acquire tab: transaction value → **live client-side suggested duty** via the pure `calculateStampDuty` imported from `@email-platform/e-stamping/domain/duty` (`:17-22, 70-78`) with a "Suggested duty (KL slab): ₹…" hint (`:238-243`) and a manual `stampValue` override. Upload tab: certificate number, duty paid, and the PDF file ("Its pages are placed ahead of the agreement in the final PDF", `:285-287`). Submit = one multipart POST to **`/api/documents/authoring/estamp`** (`:104`), then route to `/mail/documents/editor/<id>`.
- **`/api/documents/authoring/estamp`** (`app/api/documents/authoring/estamp/route.ts:22-101`): 12 MB body cap (10 MB PDF + form slack, `:14, 27-30`); **`file` field presence selects `attachUploadedStamp` vs `acquireStamp`** — with the explicit note that a 0-byte file must fail the service's empty-file validation rather than "silently fall through to a (paid) gateway acquisition" (`:53-55`); then `authoring.createBlank(title)` + `authoring.updateDocument({stamp: toStampInfo(stamp)})` (`:80-83`) — the only stamp-snapshot writer (`lib/estamp-snapshot.ts:4-8`). Response `{id, stampId, stampStatus, paymentUrl}` (`:84-93`) — "Real-gateway acquisitions settle after payment; the client can open this to pay." Domain errors → 400, others → 500.
- **Snapshot integrity** — every client-originating editor patch is stripped to the whitelist (`lib/patch-whitelist.ts:10-19`) precisely so `stamp` can never be forged from the browser; only this route and the send-bridge write it.
- **Editor & send** — the draft opens in `/mail/documents/editor/<id>` showing a `StampBanner` (`editor/[id]/document-editor.tsx:288`); on send, `lib/authoring-bridge.ts:27-45` re-polls a non-acquired stamp once via `estamping.refreshStamp`, updates the snapshot, and refuses to render while `pending`/`failed`; an uploaded certificate's PDF is fetched (`estamping.getUploadedStampDoc`) and **prepended** (`prependPdf`) ahead of the rendered instrument (`:55-63`); otherwise the renderer draws the generated `INDIA e-STAMP CERTIFICATE` page — with the red **SIMULATED — NOT A LEGALLY VALID STAMP** badge when applicable (`services/doc-authoring/src/adapters/outbound/pdf-lib-renderer.ts:350-360`).

---

## 7. Tests & enforced invariants

`tests/unit/e-stamping.test.ts` (274, through `createEStamping` with `FixedClock`/`SequentialIds`):

- **Duty slabs (SYS-EST-002)**: every Kerala contract slab boundary — 0/50 000 → 100, 50 001 → 200, 100 001 → 500, 500 001 → 1 000, 1 000 001 → 5 000, 5 000 001 and 999 999 999 → 10 000 (`:38-47`); **unlisted state (MH) falls back to the default table**, affidavits flat ₹200 (`:49-52`); negative transaction values rejected (`:54-56`).
- **Round-before-validate**: `stampValue: 0.004` → "positive amount" (`:60-71`) — the sub-paisa→0 regression test.
- **Simulated acquisition (SYS-EST-003)**: `service.simulated === true`; lower-case `agreement`/`kl` normalized; duty computed from the 1L–5L slab (₹500 for 250 000); parties trimmed and blanks dropped; owner email lowercased; certificate number matches `IN-EST/KL/<year>/`; `issuedBy` contains "simulated" (`:74-93`). Explicit stamp value accepted; **missing both stampValue and transactionValue rejected** (`:95-107`). Bad state ("Kerala"), unknown type ("TREATY"), 11 parties all rejected (`:109-135`).
- **Pending gateway settlement**: a pending-then-acquired fake gateway — record stays `pending` with `paymentUrl` and `provider: 'gateway'`; first refresh still pending; second refresh acquires with the provider certificate; **refreshing an acquired stamp makes no further polls** (`:138-187`). `markFailed` records the reason; **`markFailed` on an acquired stamp is a no-op — an issued stamp never regresses** (`:189-213`).
- **Uploads (SYS-EST-004)**: stores the PDF, `provider: 'uploaded'`, `uploadedDocBlobId` set, bytes round-trip via `getUploadedStampDoc` (`:217-235`); non-PDF bytes, empty files, blank certificate numbers rejected (`:237-257`).
- **Owner scoping**: other users get `not found` and empty lists; **admin override reads any stamp** (`:261-273`).

`tests/unit/adapters.test.ts` (202):

- File stores: stamps round-trip across instances, owner scoping (`:37-44`); blob store round-trips bytes+metadata, **rejects traversal ids (`../etc/passwd`)**, deletes (`:46-55`).
- **`HttpEStampGateway` contract** (injectable fetch + clock): **token acquired once and reused across calls inside the 5-minute buffer, refreshed when within 5 minutes of expiry** (`:92-127`); provider payloads (snake_case certificate/receipt) mapped to the domain shape (`:129-152`); **unknown provider status `IN_REVIEW` → pending; `FAILED` surfaces `payment timeout`** (`:154-164`); **a synchronously-settling acquire response's certificate/receipt are captured** (`:166-193`); auth/HTTP errors propagate as "authentication failed" (`:195-201`).

---

## 8. Risks / gaps

- **Only Kerala slabs are configured** (`duty.ts:41-43`): every other Indian state silently uses the KL table. Labelled "conservative default", but real duties differ materially by state — the suggestion can be wrong everywhere outside Kerala. The UI's manual override is the mitigation; a per-state table build-out is the fix.
- **`certificatePem` is passed through unvalidated** (`http-gateway.ts:54-63`, `stamp.ts:34`): whatever PEM the provider returns is stored verbatim — never parsed, never verified against the certificate number or any trust anchor. A misbehaving provider (or a compromised response) can plant arbitrary bytes in the record.
- **No provider-side verification of uploaded certificates** (SYS-EST-004): `attachUploadedStamp` checks only that the file is a small PDF and a certificate number was typed — the number is not checked against any state registry; `issuedAt`/`validUntil` are synthesized as `now` (`e-stamping-service.ts:186-191`). Uploaded stamps are user-attested.
- **Payment lifecycle is poll-only and UI-driven**: no webhook, no background poller — a `pending` gateway stamp settles only when the user hits the send path (`authoring-bridge.ts:31`) or some other `refreshStamp` call happens. An abandoned pending acquisition sits forever.
- **`markFailed`'s no-regress guard doesn't cover `pending` overwrites** in odd provider flows — a provider that reports FAILED then later ACQUIRED will stay failed (refresh only runs while `pending`, `e-stamping-service.ts:135`).
- **Stamp records are never deleted** and blobs are never GC'd (no repo delete; `FileStampBlobStore.delete` exists but nothing calls it) — fine as an audit property, unbounded as storage.
- **OAuth token cache is per-process** (`http-gateway.ts:89-90`) — multiple processes each mint their own tokens (harmless, but worth knowing for provider rate limits), and a revoked token is retried only after expiry-buffer lapse.
- **Snapshot drift**: the `DocumentStampInfo` copy in doc-authoring can go stale relative to `stamps.json` between acquisition and send (refresh happens only on the send path) — see doc-authoring.md §8.

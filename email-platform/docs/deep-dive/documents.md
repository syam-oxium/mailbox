# documents — Deep Dive

> Document control + e-signature service (CAP-DOC): owned, shareable containers of immutable versions with check-out locking, ordered approvals, and a sequential capability-token e-sign pipeline that ends in a certificate-stamped, RSA-sealed PDF. System IDs: SYS-DOC-001 (document control), SYS-DOC-002 (ordered approval), SYS-DOC-003 (e-sign envelope), SYS-DOC-004 (audit trail). Root: `services/documents/`.

All paths below are relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/documents/` unless absolute.

---

## 1. Source map

```
src/
├── domain/
│   ├── email.ts          (4 lines)   normalizeEmail — the identity key
│   ├── document.ts       (100)       SYS-DOC-001 record + permission predicates
│   ├── approval.ts       (89)        SYS-DOC-002 ordered approval flow
│   ├── signature.ts      (184)       SYS-DOC-003 e-sign envelope transitions
│   └── audit.ts          (33)        SYS-DOC-004 audit event vocabulary
├── application/
│   └── documents-service.ts (962)    every use-case; per-document write serialization
├── ports/outbound/
│   └── repositories.ts   (98)        all outbound ports
├── adapters/outbound/
│   ├── file-store.ts     (135)       JSON stores: documents / signature-requests / audit
│   ├── file-blob-store.ts (73)       <id>.bin + <id>.json sidecar blobs
│   ├── pdf-stamper.ts    (204)       pdf-lib certificate-page stamper (winAnsiSafe)
│   ├── rsa-sealer.ts     (87)        platform seal: FileRsaSealer / InMemorySealer / verifySeal
│   ├── token-compare.ts  (12)        constant-time token equality
│   └── in-memory.ts      (145)       test/demo adapters (RandomIds, RandomTokens, …)
└── index.ts              (80)        barrel + createDocuments() factory
tests/unit/
├── documents.test.ts     (515)       30-odd behavioural tests through the service
└── adapters.test.ts      (205)       file stores, blob store, sealer, stamper
```

### `src/domain/email.ts`

- `normalizeEmail` (`email.ts:2-4`) — trim + lowercase. Every owner, share, approver and signer key passes through this; the boundary mapper in the app repeats it (see §6) because raw-cased session emails would break every equality comparison downstream.

### `src/domain/document.ts` — SYS-DOC-001

- Header doc comment (`document.ts:1-5`): all helpers pure, mutations return new objects.
- `ShareRole` (`:12`), `ShareEntry` (`:14-20`), `DocumentLock` (`:23-26`), `DocumentVersion` (`:29-39` — `version` 1-based and strictly increasing), `DocumentRecord` (`:41-53`), `DocumentActor` (`:56-59` — `canManageAll` = org-level `documents.manage` override).
- `shareFor` (`:61-64`); `canView` (`:66-74`) — owner / share / admin, **plus**: being a listed approver grants view (`:71-73`) — approvers are emailed "open the document to decide" and need not be separately shared; the grant lasts as long as the flow (a new version resets it because `addVersion` nulls the approval).
- `canEdit` (`:76-80`) — owner/admin or an `editor` share. `canManage` (`:83-85`) — owner/admin only (sharing, deleting, force-unlock, approval + signature requests).
- `currentVersion` (`:87-91`, throws on empty), `versionOf` (`:93-95`), `lockBlocks` (`:98-100`) — lock held by someone else blocks version adds.

### `src/domain/approval.ts` — SYS-DOC-002

- `ApprovalStep` (`approval.ts:11-16`), `ApprovalFlow` (`:18-28` — carries the `version` it applies to).
- `startApproval` (`:30-52`): normalizes approvers, rejects an empty list (`:39`) and duplicates (`:40-42`); every step starts `pending`.
- `currentApprover` (`:55-58`): the **first** pending step is the active one; `null` once decided.
- `applyDecision` (`:61-89`): immutable; `ConflictError` if already decided (`:68`), `PermissionDeniedError` for out-of-turn actors with a "it is X's turn" message (`:71-75`); one rejection settles the whole flow, `allApproved` settles it approved (`:81-88`).

### `src/domain/signature.ts` — SYS-DOC-003

- `SignerStatus` = `waiting | pending | signed | declined` (`signature.ts:10`). `Signer` (`:12-30`): 1-based `order`, an opaque random capability `token` (never reused across signers), `typedName` (consent, always present once signed), `signatureImage` (bounded PNG data URL), IP/UA capture.
- `SealInfo` (`:34-39`) — algorithm + base64 signature over the final PDF's SHA-256 hex + public key PEM. `CompletionInfo` (`:41-46`). `SignatureRequest` (`:48-69`): denormalized `title` (`:53-54`, the public sign page has no document access by token), `linkBase` (`:58-59`, external origin captured at creation so completion emails work without a request context), `finalizeError` (`:64-68`, set when every signer has signed but stamping/sealing failed — the envelope **stays `pending`**, signatures are never lost).
- `MAX_SIGNERS = 10` (`:71-73`) — envelope ceiling that also keeps the sealed PDF (one certificate block per signer, each with up to a 200 KB drawn image) inside the serving size cap.
- `createSigners` (`:75-96`): normalizes/dedupes emails, caps at 10, mints one token per signer via the injected `mintToken`; the first signer starts `pending`, the rest `waiting` (`:90-95`).
- `activeSigner` (`:99-102`) — the first `pending` signer of a `pending` envelope. `signerByToken` (`:104-106`).
- `assertActionable` (`:108-122`): rejects cancelled/declined/completed envelopes and already-signed/declined/`waiting` signers with distinct `ConflictError` messages ("it is not your turn to sign yet…" `:118-120`).
- `applySignature` (`:132-159`): records the signature and **advances the next-ordered `waiting` signer to `pending`** (`:153-155`). `allSigned` (`:161-163`). `applyDecline` (`:166-184`): one decline settles the whole envelope `declined`.

### `src/domain/audit.ts` — SYS-DOC-004

- `AuditAction` — 18-value union (`audit.ts:6-24`) covering create/version/rename/share/lock/approval/signature/seal/delete lifecycles, including `seal_failed` and `completed_sealed`. `AuditEvent` (`:26-33`) — actor is a user email or `signer:<email>` for token-authenticated external signers (header comment `:1-4`).

### `src/application/documents-service.ts` — the whole use-case layer

- `DocumentsDeps` (`documents-service.ts:52-63`) — ten ports: repo, requests, audit, blobs, clock, ids, tokens, notifier, stamper, sealer.
- Constants: `MAX_SIGNATURE_IMAGE_BYTES = 200*1024` (`:86`), `SIGNATURE_IMAGE_PREFIX = 'data:image/png;base64,'` (`:87`), `PDF_MAGIC = "%PDF-"` (`:88`). `esc()` (`:90-98`) is an attribute-safe HTML escaper for every notification template. `isPdfBytes` (`:100-102`), `baseContentType` (`:104-107`, lowercases and drops parameters).

- **Per-document write serialization** (`:109-135`): `private readonly chains = new Map<string, Promise<unknown>>()` (`:119`). Every mutating use-case is a whole-record read→modify→save against JSON stores, so two in-flight requests for the SAME document would both read the pre-mutation snapshot and the loser's write would silently clobber the winner's — double-finalize, cancel reverting a completed envelope, a decided approval dropping a concurrently-added version (doc comment `:110-118`). `serialized()` (`:123-135`) chains `fn` onto the tail promise (`prev.then(fn, fn)` — runs regardless of the predecessor's outcome), stores a settled-swallowing tail, and self-cleans the map entry when the chain drains (`:131-133`). One service instance per process (the platform singleton) makes the in-process chain sufficient — the same single-writer assumption the file stores make.

- Doc control: `createDocument` (`:139-179`) — title falls back to filename, `assertUploadable` gate, blob put, version 1 record, audit `created`. `addVersion` (`:181-228`) — edit right + `lockBlocks` conflict (`:192-194`), monotonically increments the version and **nulls the current approval** (`:216-218`: "a new revision supersedes the current approval — it approved older bytes"). `renameDocument` (`:230-241`), `deleteDocument` (`:243-261`) — refuses while a signature request is `pending` (`:251-254`), deletes every version blob and every completed-envelope blob (`:255-258`). `listDocuments` (`:263-269`) — owned + shared, sorted by `updatedAt` desc with id tiebreak. `getDocument` (`:271-283`) — `canView` failure is a `NotFoundError` (existence hiding), returns document + sorted audit + sorted requests. `getVersionBytes` (`:285-297`).

- Sharing & locking: `share` (`:301-335`) — manage-only, validates the target email, refuses self-share (`:322`), upserts the role. `unshare` (`:337-359`). `lock` (`:361-384`) — edit right; distinct conflicts for "you already hold it" vs "held by X" (`:368-374`). `unlock` (`:386-407`) — holder or manager; an owner force-release audits `'released by owner'` (`:400-405`).

- Approvals: `requestApproval` (`:411-453`) — manage-only, one flow at a time (`:431-433`), builds the flow at the **current version**, audits, then emails the first approver. `decideApproval` (`:455-498`) — being a listed approver is itself the grant (`:474`); on a still-pending flow emails the next approver, on settle emails the requester an Approved/Rejected summary with the escaped comment (`:488-496`).

- **`createSignatureRequest`** (`:502-579`) — manage-only; the current version's content type must be `application/pdf` (`:522-524`); then **the actual bytes are validated NOW**: magic-byte sniff + `stamper.assertReadable` full parse (`:525-532`) — "a mislabeled or corrupt PDF would otherwise sail through and only fail at finalize — after every signer has signed, when there is no clean way out". A non-approved approval blocks sending (pending → "must finish before signing"; rejected → "upload a revised version", `:533-539`). Only one open envelope per document (`:540-544`). **`linkBase` must be exactly an http(s) ORIGIN** (`:545-556`): trailing slash stripped, `new URL` parse, `parsed.origin !== linkBase` or non-http(s) protocol → `ValidationError('invalid link base')` — it is interpolated into outbound email HTML, so a Host-header-derived value with quotes/brackets/paths must never survive to a template. Tokens minted per signer via `this.deps.tokens.mint()` (`:568`); audits the signer chain `a → b → c` (`:571-576`) and invites the first signer.

- `cancelSignatureRequest` (`:581-629`) — manage-only, pending-only; **if `allSigned(request) && !request.finalizeError`** it throws "everyone has signed — retry sealing instead of cancelling" (`:604-610`): cancelling would discard a fully-executed signing round. Once a seal attempt has FAILED (`finalizeError` set), **cancel becomes the escape hatch** so an unsealable envelope can never permanently wedge the document. Pending signers are notified of the cancellation (`:615-627`).

- Public token surface: `viewByToken` (`:631-652`) — locates the envelope, then **re-resolves inside the serialization lock** (`:635-638`, a concurrent sign/cancel may have advanced the envelope); records `viewedAt` exactly once for a pending signer and audits `signature_viewed` as `signer:<email>` (`:640-649`); returns `{request, signer, isActive}`. `getTokenDocumentBytes` (`:654-668`) — serves the completed sealed blob if present, else the source version; **cancelled/declined envelopes stop serving** (`:660-663`, "the token was granted for a signing that is no longer happening").

- **`signByToken`** (`:670-741`) — validates the drawn image BEFORE taking the lock: PNG data-URL prefix and ≤200 KB (`:671-678`). Inside the lock it re-resolves the token (`:685-688`, a double-submit must see the first submit's `signed` state, not race a second finalize), applies the signature, and **persists it BEFORE finalizing** (`:690-692`: "so a stamping/sealing failure never loses it"). The `signed` audit line is best-effort (`:693-704` — an audit-store hiccup must not block finalize or the next-signer invite). If `allSigned`: `finalize()` inside a try/catch (`:705-736`); on error it **re-checks the persisted record** (`:711-717`) — if the completed record IS persisted the failure was post-commit and must not revert a sealed envelope to pending; otherwise it persists `finalizeError`, best-effort audits `seal_failed` as actor `platform`, and emails the creator "Action needed — sealing failed" (`:718-734`). If not all signed, the next signer is invited (`:737-739`).

- `retryFinalize` (`:743-763`) — owner retry after a finalize failure: manage-only, no-op if already `completed` (`:757`), conflicts unless `pending && allSigned` (`:758-760`).

- `declineByToken` (`:765-794`) — decline settles the envelope, audits `sign_declined`, emails the requester with the escaped reason.

- `getSignedBytes` (`:796-811`) — authed download of the completed sealed PDF (view right + matching document + `completed` present).

- Internals: `requireDocument` (`:815-819`), `assertUploadable` (`:821-829`) — non-empty, and a file **claiming** `application/pdf` must actually start with `%PDF-` (a mislabeled file would otherwise pass every check and only fail at finalize). `sourceBlobId` (`:831-836`), `record` (`:838-852`) — actor normalized. `notify` (`:854-866`) — notifications are ADVISORY: by send time the state change is already persisted, so a mail-relay failure must never fail the operation nor propagate into an outer catch that would roll persisted state back; the UI's copy-sign-link affordance is the manual fallback. `notifyApprover` (`:868-879`), `notifySigner` (`:881-892`) — builds `${request.linkBase}/sign/${signer.token}`; all interpolations `esc()`-ed.

- **`finalize`** (`:894-961`) — loads source blob + version, calls `stamper.appendCertificate` with the certificate data (per-signer name/email/signedAt/typedName/ip/signatureImage, `:902-915`), stores the stamped bytes as `<title>-signed.pdf` (filename sanitized `:918`), seals the stored sha256 (`:920`), and builds the `completed` record with `finalizeError: undefined`. **COMMIT POINT** = `await this.deps.requests.save(completed)` (`:927-930`): "the save below makes the envelope completed. Everything after it is best-effort: an audit/email failure past this line must never propagate to a caller whose catch would revert the persisted completed record to pending." Post-commit: best-effort `completed_sealed` audit with the truncated sha (`:931-940`), a download-link email to every signer via their own token (`:941-951`), and a completion email to the creator (`:952-959`).

### `src/ports/outbound/repositories.ts`

- `Clock` (`repositories.ts:5-7`), `IdGenerator` (`:9-11`), `TokenMinter` (`:13-16` — "≥ 32 bytes of entropy, URL-safe"), `DocumentRepo` (`:18-24`), `SignatureRequestRepo` (`:26-32` — `getByToken` is the public /sign lookup), `AuditLog` (`:34-37`), `StoredBlob`/`DocumentBlobStore` (`:39-52`), `Notifier` (`:54-57` — `from` is a platform mailbox, the request/approval creator), `CertificateSigner`/`CertificateData` (`:59-76`), `PdfStamper` (`:78-87`) — `assertReadable` throws `ValidationError` unless the bytes are a PDF this stamper can actually process, and is called BEFORE an envelope is created (`:81-86`), `Seal`/`Sealer` (`:89-98` — signs the final PDF's SHA-256 with the platform key).

### `src/adapters/outbound/file-store.ts`

- `JsonKeyedStore<T>` (`file-store.ts:18-75`) — durable, mtime-aware keyed JSON store: in-memory Map hydrated from a file (`load` `:28-47` re-hydrates when mtime changes, ENOENT → empty map), written through with a serialized write chain and atomic temp+rename at mode 0600 (`persist` `:49-58`). Single writer per file assumed; mirrors the tasks/chat services' JsonKeyedStore.
- `FileDocumentRepo` (`:78-97`) — `<dir>/documents.json` keyed by id; `listFor` filters owner-or-shared in memory (`:89-93`).
- `FileSignatureRequestRepo` (`:100-121`) — `<dir>/signature-requests.json`; **`getByToken` is a full scan comparing every signer token with `tokenEquals`** (`:111-117`), i.e. constant-time comparison per candidate.
- `FileAuditLog` (`:124-135`) — `<dir>/audit.json`, append-only in practice (put keyed by event id).

### `src/adapters/outbound/file-blob-store.ts`

- `BLOB_ID = /^docblob_[A-Za-z0-9_-]+$/` (`file-blob-store.ts:7`) — blob keys are minted here and must stay path-safe; **anything else is rejected on read/delete before any filesystem access** (`get` `:49`, `delete` `:68`), making path traversal impossible.
- `put` (`:23-46`) — id = `docblob_` + 18 random bytes base64url (`:27`); bytes at `<dir>/<id>.bin`, metadata (`contentType`, filename truncated to 255) in a `<id>.json` sidecar; both written atomically (temp + rename, 0600); returns `{id, size, sha256}`.

### `src/adapters/outbound/pdf-stamper.ts`

- A4-portrait constants (`pdf-stamper.ts:10-17`); `SIGNER_BLOCK_H = 118` (`:17`) is the vertical room one signer block needs. `dataUrlToPng` (`:19-22`).
- **`winAnsiSafe`** (`:42-53`): Helvetica is WinAnsi-encoded — `drawText` THROWS on any code point it cannot encode (CJK, Cyrillic, Arabic, emoji), which would fail finalize after every signer has signed. Typographic characters map to ASCII (`TYPOGRAPHIC` `:25-34`), emoji variation selectors are dropped rather than replaced (`:47`), and control chars / anything above 0xFF becomes `?` — with an explicit note that astral code points iterate as length-2 strings and must be replaced too (`:48-50`). The typed-name consent is still recorded verbatim in the envelope JSON; a Unicode-capable embedded font is the phase-2 upgrade.
- `PdfLibStamper.assertReadable` (`:64-73`) — full `PDFDocument.load` parse, **plus a page-tree probe** (`:67-69`): `load()` is lenient and can "succeed" on garbage with a broken catalog; touching `getPageCount()` is what `appendCertificate` will actually need.
- `appendCertificate` (`:75-158`) — appends a human-readable "Signature Certificate" page: title, `Envelope <id> · Completed <at>`, source SHA-256, then per-signer blocks, **paginating** with a "(continued)" header when a block wouldn't fit (`:136-141`), ending with the two-line seal explanation (`:148-155`). `drawSigner` (`:160-203`) draws name/email/signed-at+IP/typed-name lines and embeds the drawn PNG scaled to fit 180×48 (`:186-196`); an unparseable drawn image never blocks completion — the typed-name consent line stands (`:197-199`). The cryptographic tamper-evidence is the seal over the FINAL bytes; this page is the human-facing record (class comment `:55-61`).

### `src/adapters/outbound/rsa-sealer.ts`

- `ALGORITHM = 'RSA-SHA256'` (`rsa-sealer.ts:6`); `generateKey` (`:14-25`) — 2048-bit RSA, SPKI/PKCS8 PEM. `sealWith` (`:27-35`) signs the sha256 **hex string**. `verifySeal` (`:38-42`) — anyone holding the sealed PDF + the stored seal can prove the bytes are untouched. `sha256Hex` (`:44-46`).
- `InMemorySealer` (`:49-55`) — ephemeral key for tests/demo; **a restart mints a new key** (see §8).
- `FileRsaSealer` (`:62-87`) — platform sealing key persisted at **`<dir>/seal-key.json`** (0600, atomic temp+rename, `:79-84`), generated on first use and cached (`:70-76`). One key per deployment: every completed envelope's tamper-evidence chains to it, so **treat the file like a credential** (class comment `:57-61`; it lives beside the identity stores on /data).

### `src/adapters/outbound/token-compare.ts`

- `tokenEquals` (`token-compare.ts:8-12`) — constant-time capability-token comparison: SHA-256 both sides first (equal-length buffers), then `timingSafeEqual`, so neither length nor prefix mismatches leak a timing signal (same rationale as the chat upload token).

### `src/adapters/outbound/in-memory.ts`

- `SystemClock` (`in-memory.ts:19-23`). `RandomIds` (`:29-33`) — collision-resistant `prefix-<uuid>` for PRODUCTION; "a sequential counter resets on restart and collides with persisted ids — never use one for a durable store" (`:25-28`). `SequentialIds` (`:36-43`) — deterministic test ids. `RandomTokens` (`:46-50`) — 32 bytes base64url, the signer capability token.
- `InMemoryDocumentRepo` (`:52-69`), `InMemorySignatureRequestRepo` (`:71-90` — also uses `tokenEquals`), `InMemoryAuditLog` (`:92-101`), `InMemoryDocumentBlobStore` (`:103-120`), `CapturingNotifier` (`:130-135` — records outbound mail for tests + demo), `PassthroughStamper` (`:138-145` — returns input bytes unchanged, `assertReadable` accepts anything).

### `src/index.ts`

- Barrel (`index.ts:1-46`) re-exports the whole domain (`export * from './domain/…'` `:1-4`), the service, port types, and every adapter. `createDocuments(overrides)` (`:63-80`) — in-memory defaults for tests/demo; production overrides repos, blobs, notifier, stamper, sealer.

---

## 2. Domain model

### DocumentRecord (`src/domain/document.ts:41-53`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `doc-<uuid>` (RandomIds) |
| `title` | string | trimmed; falls back to filename at create |
| `ownerId` | string | owner's **normalized** email |
| `createdAt` / `updatedAt` | ISO string | every mutation bumps `updatedAt` |
| `versions` | `DocumentVersion[]` | ascending by `version`; never empty after creation |
| `shares` | `ShareEntry[]` | `{email, role: viewer\|editor, addedBy, addedAt}` |
| `lock` | `DocumentLock \| null` | `{heldBy, acquiredAt}`; holder-only version adds |
| `approval` | `ApprovalFlow \| null` | nulled by every new version |

`DocumentVersion` (`:29-39`): `version` (1-based, strictly increasing), `blobId`, `filename`, `contentType`, `size`, `sha256`, `uploadedBy`, `uploadedAt`, optional `note`.

**Invariants:** versions are immutable once written (only appended, `documents-service.ts:213-219`); permission lattice `canManage ⊂ canEdit ⊂ canView` with the approver-view extension (`document.ts:66-85`); a foreign lock blocks `addVersion` but never viewing (`document.ts:98-100`, `documents-service.ts:192-194`); at most one pending approval (`documents-service.ts:431-433`) and one open envelope (`:540-544`) per document.

### ApprovalFlow (`src/domain/approval.ts:18-28`)

| Field | Type | Notes |
|---|---|---|
| `id` | string | `apr-<n/uuid>` |
| `requestedBy` | string | normalized email |
| `requestedAt` | ISO | |
| `version` | number | version the approval applies to |
| `message?` | string | trimmed, empty → undefined |
| `status` | `pending \| approved \| rejected` | |
| `steps` | `ApprovalStep[]` | ordered; `{approver, status, decidedAt?, comment?}` |
| `decidedAt?` | ISO | set on settle |

**Invariants:** ≥1 approver, no duplicates (`approval.ts:39-42`); only the first pending step's approver may act (`:70-75`); one rejection settles the flow; all-approved settles it (`:81-88`); a decided flow rejects further decisions (`:68`).

### Signer / SignatureRequest / SealInfo (`src/domain/signature.ts`)

`Signer` (`:12-30`):

| Field | Notes |
|---|---|
| `email`, `name?` | normalized / trimmed |
| `order` | 1-based signing order |
| `token` | opaque random capability token — the ONLY handle the public /sign surface accepts; never reused across signers |
| `status` | `waiting → pending → signed` or `declined` |
| `viewedAt?` | first view of the sign page (recorded once) |
| `signedAt?`, `typedName?` | typed name = consent, always present once signed |
| `signatureImage?` | bounded PNG data URL (≤200 KB, validated in `documents-service.ts:671-678`) |
| `ip?`, `userAgent?` | captured from the sign request |
| `declinedAt?`, `declineReason?` | |

`SignatureRequest` (`:48-69`): `id`, `documentId`, `version` (envelope pinned to a version), denormalized `title`, `createdBy`, `createdAt`, `message?`, **`linkBase`** (validated http(s) origin), `status` (`pending|completed|declined|cancelled`), `signers`, `completed?: CompletionInfo`, `cancelledAt?`, `finalizeError?`.

`SealInfo` (`:34-39`): `{algorithm: 'RSA-SHA256', signature: base64 over sha256-hex, publicKeyPem}`. `CompletionInfo` (`:41-46`): `{blobId, sha256, sealedAt, seal}`.

**Invariants:** `MAX_SIGNERS = 10` (`:73`); exactly one signer is `pending` while the envelope is open; signing order is strict (`assertActionable` `:108-122`); a decline settles everything; a signed envelope can never regress (COMMIT POINT + post-commit re-check, `documents-service.ts:711-717, 927-930`); `finalizeError` coexists only with `status: 'pending'` + all-signed.

### AuditEvent (`src/domain/audit.ts:26-33`)

`{id, documentId, at, actor, action, detail?}` — actor is a normalized email, `signer:<email>`, or `platform` (finalize/seal events, `documents-service.ts:722, 933`).

---

## 3. Application logic — the full e-sign lifecycle

1. **Upload** (`createDocument`, `documents-service.ts:139-179`): `assertUploadable` — non-empty and PDF-labeled files must really be PDFs (`:821-829`).
2. **Version / share / lock / approve** as needed. New versions null the approval (`:216-218`). Ordered approval routes one approver at a time (`:411-498`).
3. **Create envelope** (`createSignatureRequest`, `:502-579`). Gates, in order: manage right → current version claims PDF (`:522-524`) → **%PDF- magic sniff on the actual stored bytes** (`:528-531`) → **`stamper.assertReadable` full parse** (`:532`) → approval must be absent or `approved` (`:533-539`) → no other open envelope (`:540-544`) → **`linkBase` must be exactly an http(s) origin** (`:545-556`). Signers minted with per-signer capability tokens; first signer emailed a `/sign/<token>` link.
4. **Sign** (`signByToken`, `:670-741`): image validation → serialized re-resolve → `applySignature` → **persist BEFORE finalize** (`:692`) → best-effort audit → if all signed, `finalize()`; a finalize failure surfaces as `finalizeError` on a still-pending envelope, never as a signing failure for the signer.
5. **Finalize** (`:894-961`): stamp certificate page → store sealed blob → RSA-seal the sha256 → **COMMIT** via `requests.save(completed)` (`:930`) → best-effort audit + emails.
6. **Decline** (`declineByToken`, `:765-794`) settles the envelope; **cancel** (`:581-629`) is owner-only and blocked once all have signed *unless* `finalizeError` is set (escape hatch `:604-610`); **retry** (`retryFinalize`, `:743-763`) is the owner's recovery path for seal failures.
7. **Downloads**: token holders get source-then-sealed bytes (`getTokenDocumentBytes` `:654-668`, dead for cancelled/declined envelopes); authed users get `getSignedBytes` (`:796-811`).

Error taxonomy: `ValidationError` for bad input, `ConflictError` for state races/ordering, `PermissionDeniedError` for rights, `NotFoundError` for both missing *and* unauthorized reads (existence hiding), all from `@email-platform/domain-core`.

---

## 4. Ports & adapters

Hexagonal: the application layer sees only `ports/outbound/repositories.ts`; adapters implement them (`file-store`, `file-blob-store`, `pdf-stamper`, `rsa-sealer`, `in-memory`). Production wiring lives in the webmail app (`/Users/syamraju/Projects/Mailbox/email-platform/apps/webmail/lib/platform.ts:411-440`): file repos + `PdfLibStamper` + `FileRsaSealer`, and a `Notifier` that sends **as the requesting user via their own mailbox** (`platform.ts:419-427`) so external-signer emails need no session.

**The domain-core `/errors` subpath rule.** `@email-platform/domain-core`'s barrel (`packages/domain-core/src/index.ts:1-5`) re-exports `ids.ts`, which imports `randomUUID` from `node:crypto` (`packages/domain-core/src/ids.ts:1`). Client-reachable domain code must therefore import the **`/errors` subpath** (`packages/domain-core/package.json` maps `"./errors": "./src/errors.ts"`), which the doc-authoring and e-stamping domains do consistently. **documents is the inconsistent barrel importer**: `src/domain/approval.ts:6` and `src/domain/signature.ts:7` import `ConflictError`/`PermissionDeniedError`/`ValidationError` from the barrel `@email-platform/domain-core` — so any client component that imports the documents domain pulls `node:crypto` into the browser bundle. Today every webmail import of `@email-platform/documents` domain helpers happens in server components (`app/mail/documents/page.tsx:4`, `app/mail/documents/[id]/page.tsx:4`), so the leak is latent, not active — but it is a standing trap (see §8).

---

## 5. Persistence ("DB") schema

Everything lives under **`<DOCUMENTS_STORE_DIR>`** (default `<IDENTITY_STORE_DIR>/documents`, `apps/webmail/lib/platform.ts:416-418`); demo/dev with neither set runs fully in-memory. All JSON files are arrays of records, written atomically (temp+rename) at **mode 0600**, hydrated into a Map keyed by id, re-read on mtime change (`file-store.ts:18-75`).

```
<DOCUMENTS_STORE_DIR>/
├── documents.json              FileDocumentRepo        (file-store.ts:81)
├── signature-requests.json     FileSignatureRequestRepo (file-store.ts:103)
├── audit.json                  FileAuditLog             (file-store.ts:127)
├── seal-key.json               FileRsaSealer — CREDENTIAL, 0600 (rsa-sealer.ts:72,82)
└── blobs/
    ├── docblob_<18B-b64url>.bin    raw bytes
    └── docblob_<18B-b64url>.json   {"contentType","filename"} sidecar
```

- **`documents.json`** — array of `DocumentRecord` (full shape in §2). Example:

```json
{
  "id": "doc-6f0c…",
  "title": "MSA contract",
  "ownerId": "owner@acme.com",
  "createdAt": "2026-07-10T10:00:00.000Z",
  "updatedAt": "2026-07-10T10:03:00.000Z",
  "versions": [
    { "version": 1, "blobId": "docblob_Qy8…", "filename": "msa.pdf",
      "contentType": "application/pdf", "size": 183220,
      "sha256": "9f2c…", "uploadedBy": "owner@acme.com",
      "uploadedAt": "2026-07-10T10:00:00.000Z", "note": "initial draft" }
  ],
  "shares": [ { "email": "peer@acme.com", "role": "viewer",
                "addedBy": "owner@acme.com", "addedAt": "…" } ],
  "lock": null,
  "approval": { "id": "apr-…", "requestedBy": "owner@acme.com", "requestedAt": "…",
                "version": 1, "status": "approved",
                "steps": [ { "approver": "legal@acme.com", "status": "approved",
                             "decidedAt": "…", "comment": "lgtm" } ],
                "decidedAt": "…" }
}
```

- **`signature-requests.json`** — array of `SignatureRequest`. **The signer `token` values in this file are live signing credentials**; `getByToken` scans every request's signers with the constant-time `tokenEquals` (`file-store.ts:111-117`, `token-compare.ts:8-12`). Example (completed):

```json
{
  "id": "sigreq-…", "documentId": "doc-6f0c…", "version": 1,
  "title": "MSA contract", "createdBy": "owner@acme.com",
  "createdAt": "…", "message": "Please sign by Friday",
  "linkBase": "https://mail.acme.com", "status": "completed",
  "signers": [
    { "email": "alice@ext.com", "name": "Alice", "order": 1,
      "token": "8fQ…32-bytes-b64url", "status": "signed",
      "viewedAt": "…", "signedAt": "…", "typedName": "Alice A",
      "signatureImage": "data:image/png;base64,…", "ip": "1.2.3.4",
      "userAgent": "Mozilla/5.0 …" }
  ],
  "completed": {
    "blobId": "docblob_Zk1…", "sha256": "77ab…", "sealedAt": "…",
    "seal": { "algorithm": "RSA-SHA256", "signature": "base64…",
              "publicKeyPem": "-----BEGIN PUBLIC KEY-----…" }
  }
}
```

- **`audit.json`** — array of `AuditEvent`: `{"id":"aud-…","documentId":"doc-…","at":"…","actor":"signer:alice@ext.com","action":"signed","detail":"as \"Alice A\""}`.

- **Blob files** — ids minted as `docblob_` + 18 random bytes base64url (`file-blob-store.ts:27`); reads/deletes are gated by `BLOB_ID` (`:7,49,68`) so traversal-shaped ids (`../etc/passwd`) never touch the filesystem (tested at `tests/unit/adapters.test.ts:109-111`).

- **`seal-key.json`** — `{"privateKeyPem": "...PKCS8...", "publicKeyPem": "...SPKI...", "createdAt": "…"}` (`rsa-sealer.ts:8-12`). **This is a CREDENTIAL**: the platform's 2048-bit RSA private key, written 0600 (`:82`); every completed envelope's tamper-evidence chains to it. Loss/rotation invalidates verification of previously issued seals only if the stored `publicKeyPem` inside each envelope is disregarded — each envelope carries its own public key, so old seals remain verifiable, but a leaked private key lets an attacker forge new seals.

---

## 6. UI flow (webmail)

All under `/Users/syamraju/Projects/Mailbox/email-platform/apps/webmail/`.

- **Actor boundary** — `lib/documents-actor.ts:12-14`: session actor → `{email: normalizeEmail(email), canManageAll: can(roles,'documents.manage')}`; normalization happens HERE at the boundary because every raw comparison downstream (owner badge, "my turn" gate, lock-holder check) depends on it. `currentDocumentActor` (`:17-20`) falls back to the demo owner.
- **List page** `/mail/documents` — server page `app/mail/documents/page.tsx` (lists via `listDocuments`, maps to `DocumentListItem` `:16-31`); client `documents-view.tsx` uploads via **`fetch('/api/documents', {method:'POST', body: FormData})`** (`documents-view.tsx:58-70`) — an API route, not a server action, because action bodies are size-capped and documents run to 25 MB (`app/api/documents/route.ts:12-16`); the route pre-checks Content-Length then re-checks post-buffer (`:23-39`, cap `MAX_DOCUMENT_BYTES` = 25 MB from `lib/doc-serving.ts:10`).
- **Detail page** `/mail/documents/[id]` — server page `app/mail/documents/[id]/page.tsx` builds `DocumentDetailProps`; **signer tokens are signing capabilities, so only managers get copyable `signPath` links** (`page.tsx:56, 75`). Client `document-detail.tsx` renders: action bar (check out/in, send-for-signature, request-approval, delete `:183-232`), **VersionsCard** (new-version upload via `/api/documents/[id]/versions`, per-version download links `:257-358`), **ApprovalCard** (ordered steps + my-turn decision box `:360-442`), **SigningCard** (per-envelope signer ladder, copy-sign-link, cancel, signed-PDF download, sealed SHA-256 line, and the **"Everyone has signed but sealing failed … Retry sealing"** banner wired to `retrySeal` `:552-573`), **SharingCard** (`:581-650`), **AuditCard** (`:652-672`). Dates use a fixed `en-GB` locale to avoid SSR hydration mismatches (`:108-119`).
- **Server actions** `app/mail/documents/actions.ts` — auth + error envelope wrapper `run()` (`:24-33`); share/unshare/rename/lock/unlock/delete/requestApproval/decideApproval/createSignatureRequest/cancel/retrySeal. `createSignatureRequest` derives `linkBase` via `externalOriginFromHeaders(headers())` (`actions.ts:131`, `lib/request-origin.ts:34-41`: PUBLIC_ORIGIN → X-Forwarded-Host/Proto → Host), which the service then re-validates as an exact origin.
- **Download routes** — `app/api/documents/[id]/versions/[version]/route.ts` (authed version bytes), `app/api/documents/[id]/signed/[requestId]/route.ts` (sealed PDF), both through `serveStoredBlob` (`lib/doc-serving.ts:63-81`): inline only for a safe allowlist, PDFs forced to download on top-level navigation (embedded-JS hazard), dangerous types → octet-stream attachment, fully sandboxed response CSP, `nosniff`, no-store (`:19-53`). Serving cap 30 MB > upload cap 25 MB because finalize appends certificate pages (`:11-17`).
- **Public signer surface** — `app/sign/[token]/page.tsx`: **the token IS the credential** — no session; invalid/cancelled tokens 404 without leaking existence (`:7-20`). `sign-view.tsx`: status banners (completed/declined/cancelled/signed/not-your-turn `:189-248`), inline `<object>` PDF preview from `/api/sign/<token>/document` (`:91-108`), typed-name consent + `SignaturePad` drawn PNG, sign/decline POSTs to `/api/sign/<token>` (`:45-65`). API: `app/api/sign/[token]/route.ts` — token shape gate `/^[A-Za-z0-9_-]{20,128}$/` (`:10,31`), 512 KB body cap (`:12,33-35`), IP from `x-forwarded-for`/`x-real-ip` + UA capture (`:45-49`), `action: 'sign' | 'decline'` dispatch, DomainError → 404/409 mapping (`:72-77`). `app/api/sign/[token]/document/route.ts` serves source-then-sealed bytes with the same hardened serving (`:13-25`).

---

## 7. Tests & enforced invariants

`tests/unit/documents.test.ts` (515 lines, service-level through `createDocuments` with `FixedClock`/`SequentialIds`/`TestTokens`):

- Doc control: create + audit (`:57-68`); version increments and **approval reset on new version** (`:70-77`); mislabeled-PDF rejection (`:79-88`); view/edit/manage via shares + admin override (`:90-103`); lock blocks others, holder passes, owner force-release (`:105-115`); delete blocked while envelope pending (`:117-125`).
- Approvals: ordered routing + out-of-turn rejection + settle mails (`:129-153`); **approver-can-view without share** (`:155-164`); one rejection blocks signature requests (`:166-177`).
- Signing: non-PDF rejected (`:181-194`); full sequential walk — queue-jump rejected, viewedAt recorded, seal verifies against the final sha and fails against a wrong one, completion mails to all parties, token + authed downloads, audit chain (`:196-257`); decline settles + notifies (`:259-272`); cancel notifies pending signers and blocks signing (`:274-286`); single-open-envelope (`:288-301`); drawn-image PNG/size validation (`:303-322`); unknown tokens (`:324-328`); **cancelled envelope token stops serving the document** (`:330-341`); **linkBase must be a bare http(s) origin** — path, quote-injection, `javascript:`, garbage all rejected (`:343-359`); 10-signer cap (`:361-370`); **seal-failure keeps the envelope pending with `finalizeError`, signer's signing still succeeds, creator alerted, only owner may retry, retry completes and is idempotent** (`:372-415`); **post-commit notification failure never reverts a completed envelope** (`:417-444`); **corrupt PDF passing the magic sniff is rejected at envelope creation by `assertReadable`** (`:446-464`); **cancel unlocks after seal failure and the document becomes deletable** (`:466-490`); **double-submitted final signature finalizes exactly once** — one fulfilled, one `already signed` rejection, exactly one completion mail set (`:492-514`).

`tests/unit/adapters.test.ts` (205 lines): file repos round-trip across instances (fresh hydrate) (`:54-97`); blob store round-trip + **traversal-id rejection** (`:100-114`); **FileRsaSealer reuses one key file across instances and seals verifiably** (`:117-126`); stamper appends a certificate page per signer, **paginates 12 signers past 2 pages**, **survives CJK/Cyrillic/emoji names via winAnsiSafe**, rejects non-PDF bytes (`:128-205`).

---

## 8. Risks / gaps

- **Phase-2 signature embedding**: the certificate page + detached RSA seal is not a PAdES-embedded signature; Acrobat-style validation UX and long-term validation material are future work (`pdf-stamper.ts:55-61`).
- **WinAnsi/Helvetica only**: non-Latin-1 names render as `?` on the certificate page (verbatim consent survives only in the envelope JSON); a Unicode-embedded font is phase 2 (`pdf-stamper.ts:36-41`).
- **`InMemorySealer` restart breaks seal continuity**: demo mode (no `DOCUMENTS_STORE_DIR`/identity dir) regenerates the platform key on every restart (`rsa-sealer.ts:48-55`), so seals from before a restart chain to a key that no longer exists anywhere except inside each envelope record.
- **`seal-key.json` is a plaintext private key on disk**: 0600 and atomic writes, but no KMS/HSM, no rotation story, no passphrase (`rsa-sealer.ts:62-87`).
- **node:crypto barrel leak in the documents domain**: `src/domain/approval.ts:6` and `src/domain/signature.ts:7` import the `@email-platform/domain-core` barrel (which re-exports `ids.ts` → `node:crypto`); doc-authoring/e-stamping use the `/errors` subpath. Latent client-bundle breakage if any client component ever imports these domain modules.
- **`getByToken` is O(requests × signers)** per lookup (`file-store.ts:111-117`) with a constant-time compare per candidate — fine at current scale, a scan nonetheless.
- **Audit log durability is best-effort around finalize/sign** by design (`documents-service.ts:693-704, 931-940`): a persistent audit-store outage silently drops audit lines while envelope state stays correct.
- **`listFor`/`listByDocument` filter in memory** over full-file hydrations — acceptable for the JSON-store scale, not indexed.
- **Notifications are fire-and-forget** (`documents-service.ts:854-866`): a broken relay means invites silently don't arrive; the copy-sign-link affordance in the SigningCard is the documented manual fallback.

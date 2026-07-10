# Document signing & document control — plan

Status: phase 1 in progress · Owner: webmail · Date: 2026-07-10

## Scope

A new **Documents** module (own app-rail section) providing:

- **Doc control**: upload documents, immutable versioning, per-document sharing
  (viewer/editor), check-out locking, ordered approval workflow, full audit trail.
- **Doc signing (phase 1)**: e-signature envelopes — internal users and **external
  signers via tokenized email links** draw/type a signature; on completion the
  platform appends a signature-certificate page to the PDF, hashes it (SHA-256)
  and **seals it with a platform RSA key** (tamper-evident), then emails all parties.
- **Phase 2 (later)**: PAdES/X.509 signatures embedded in the PDF so Adobe
  validates them natively; drag-drop signature field placement; SSE live status.

## Architecture

Follows the existing hexagon-library pattern (`services/tasks`, `services/chat`):
a new **`services/documents`** library imported by the webmail app — no new
deployed container. Durable state on `/data` via the `JsonKeyedStore` pattern
(atomic temp+rename 0600, mtime reload) + a content-addressed blob store
mirroring `FileAttachmentBlobStore`.

```
services/documents/
  src/domain/        document.ts (Document, DocumentVersion, shares, lock, access rules)
                     approval.ts (ordered steps, pure transitions)
                     signature.ts (SignatureRequest, signers, tokens, transitions)
                     audit.ts (AuditEvent union)
  src/ports/outbound repositories.ts (DocumentRepo, SignatureRequestRepo, AuditLog,
                     DocumentBlobStore, Clock, IdGenerator, Notifier, PdfStamper, Sealer)
  src/application/   documents-service.ts (all use-cases + authz)
  src/adapters/      in-memory.ts (tests/demo), file-store.ts, file-blob-store.ts,
                     pdf-stamper.ts (pdf-lib certificate page), rsa-sealer.ts (node:crypto)
```

### Key decisions

- **Ids**: crypto-random (`RandomIds` pattern) — never `SequentialIds` for a
  persisted store (chat/mailbox collision lesson).
- **Signer tokens**: 32-byte base64url random, one per signer, stored on the
  request; the public `/sign/<token>` page and its API resolve by token only.
  Internal signers get the same link (works signed-in or not).
- **Signing order**: sequential (DocuSign default); each signer is emailed when
  it becomes their turn.
- **Seal**: on completion, append a certificate page (signer names/emails,
  timestamps, IPs, source-doc SHA-256, drawn signatures as embedded PNGs) via
  `pdf-lib`, then RSA-SHA256-sign the final PDF's hash with a platform key
  generated on first use and persisted at `<store>/seal-key.json`. Signature +
  public key stored on the request; `verifySeal` helper for audits. Only PDFs
  can be sent for signature (any file type is fine for doc control).
- **Signature images**: stored as bounded (≤200 KB) PNG data URLs on the signer
  record — small, atomic with the request JSON.
- **Emails**: `Notifier` port wired in `platform.ts` to
  `mailboxFor(from).service.sendComposed(...)` (same as calendar iMIP), `from` =
  request/approval creator, so completion emails work with no session (external
  signer request context).
- **Locking**: manual check-out `{heldBy, acquiredAt}`; new versions blocked
  while another user holds the lock; owner/admin can force-release.
- **Approval**: ordered approvers; document gains `approval` state
  pending/approved/rejected with per-step comments; sending for signature
  requires approval to be absent-or-approved.
- **Audit**: per-document append-only event log in the documents store
  (created/version_added/shared/…/signed/sealed), rendered on the detail page.
- **Permissions**: add `documents.use` (user/agent/supervisor/delegated_admin)
  and `documents.manage` (delegated_admin; `*` covers super_admin) to
  `packages/authn`. Admin override = manage on any document.

## Webmail integration

- `platform.ts`: `DOCUMENTS_STORE_DIR` → else `<IDENTITY_STORE_DIR>/documents`
  → else in-memory (demo). Blobs under `<store>/blobs`.
- App rail: `Documents` entry (`FileSignature` icon) → `/mail/documents`.
- Routes: library `app/mail/documents/`, detail `app/mail/documents/[id]/`,
  server actions for share/lock/approval/signature-request; multipart API
  routes for upload (`POST /api/documents`, `POST /api/documents/[id]/versions`)
  and authed downloads (`GET /api/documents/[id]/versions/[n]`, signed PDF at
  `GET /api/documents/[id]/signed/[requestId]`) with the attachments route's
  header hardening (25 MB cap, CSP sandbox for inline PDF).
- Public signer surface: `app/sign/[token]/page.tsx` (view + draw/type + decline)
  backed by `GET /api/sign/[token]/document` (inline PDF) and
  `POST /api/sign/[token]` (sign/decline). Links built with `externalOrigin`.

## Test plan

- Unit (vitest, per service convention): domain transitions (approval order,
  signing order, lock rules, access rules), service flows (create→version→
  share→approve→sign-request→sign-all→sealed; decline; cancel; token misuse;
  locked-version rejection), file adapters round-trip, seal sign/verify,
  stamper produces a valid PDF with +1 page.
- Manual preview: full happy path via the UI incl. external sign page.

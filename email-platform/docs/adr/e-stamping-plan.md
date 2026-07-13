# India e-stamping in the document creation pipeline — plan

Status: phase 1 in progress · Owner: webmail · Capability: CAP-EST
Source architecture: `ESTAMPING_DSC_SIGNING_IMPLEMENTATION.md` (user-provided reference,
Node/Express + MySQL + e-stamp gateway + DSC/PKCS#7/TSA), adapted to this repo's
hexagon-library + JSON-file-store + Next.js composition pattern.

## Scope (confirmed ask)

An **“E-stamped agreement” option on the Create-a-document starting page**
(`/mail/documents/templates`): one button that collects the e-stamp details — document
type, state, stamp duty (auto-calculated from the transaction value per the Indian
Stamp Act slabs), parties — and optionally the user's **existing e-stamp certificate
PDF** (“the e-stamp doc”). The stamp then travels the whole pipeline: the authored
document carries it, the rendered PDF opens with the e-stamp certificate page (and the
uploaded e-stamp PDF is prepended when provided), and the existing e-sign flow
(envelope → certificate page → RSA seal → audit) runs unchanged on top.

## Architecture

New hexagon **`services/e-stamping`** (CAP-EST), composed by the webmail app — no new
container, no cross-service imports.

```
services/e-stamping/
  src/domain/       stamp.ts (StampRecord, status transitions, validation)
                    duty.ts  (stamp-duty slab tables per state + calculateStampDuty)
  src/ports/outbound repositories.ts (EStampGateway, StampRepo, StampBlobStore,
                    Clock, IdGenerator)
  src/application/  e-stamping-service.ts (acquire / refresh / upload / read)
  src/adapters/     in-memory.ts (repos + SimulatedEStampGateway),
                    file-store.ts, file-blob-store.ts,
                    http-gateway.ts (real provider REST client)
```

### Gateway port (from the reference doc's API contract)

`EStampGateway.acquire()` → `{gatewayStampId, status, paymentUrl?, certificate?}`;
`getStatus()` → `{status, certificate?, receipt?}`. Two adapters:

- **`HttpEStampGateway`** — OAuth 2.0 client-credentials (`/oauth/token`, cached with a
  5-minute expiry buffer), `POST /v2/stamps/acquire`, `GET /v2/stamps/{id}/status`
  (poll with exponential backoff capped at 10 s), `POST /v2/certificates/verify`.
  Built on injectable `fetch` (testable, no axios). Live only when
  `ESTAMP_API_URL` + `ESTAMP_CLIENT_ID` + `ESTAMP_CLIENT_SECRET` are set — the same
  “dormant until env” convention as the calendar OAuth connectors.
- **`SimulatedEStampGateway`** — instant `acquired` with a generated certificate number
  (`IN-EST/<state>/<year>/…`), clearly marked simulated. Default in demo/dev and
  whenever the provider env is absent, so the whole flow works end-to-end locally.

### Duty calculation

`calculateStampDuty(documentType, transactionValue, state)` with the slab table from
the reference (Kerala contracts: ₹100 → ₹10,000 across value bands) plus a default
table for other states; manual override always allowed (the dialog shows the computed
duty, the user can change it).

### Stamp in the authoring pipeline

- `AuthoredDocument.stamp?: DocumentStampInfo` — a **denormalized snapshot** defined in
  doc-authoring's own domain (stampId, certificateNumber, documentType, value, state,
  issuedBy, issuedAt, validUntil, parties, hasUploadedDoc, simulated) — services never
  import each other; the webmail app copies the snapshot from the e-stamping service.
- `PdfLibRenderer` renders an **e-stamp certificate page as page 1** when a stamp is
  present (bordered certificate block: number, issuer, date, duty, parties, state) and
  writes the stamp identifiers into the PDF metadata (subject/keywords — the pragmatic
  stand-in for the reference's custom XMP namespace, which pdf-lib cannot author).
- When the user uploaded their own e-stamp certificate PDF, the send bridge fetches its
  bytes from the e-stamping blob store and **prepends its pages** to the rendered PDF
  (`prependPdf` helper exported by doc-authoring's pdf adapter). PDF-only, magic-byte
  sniffed — same rule as the signing pipeline.
- After that, the existing bridge continues unchanged:
  `documents.createDocument` → `createSignatureRequest` → seal + audit.

### Deliberately out of scope (phase 2, documented in the reference)

- **DSC/PKCS#7 + RFC 3161 TSA** embedded PDF signatures — this is the already-scoped
  PAdES phase 2 of `services/documents`; the platform RSA seal remains the
  tamper-evidence in phase 1.
- Real payment-URL redirect flow (the HTTP gateway surfaces `paymentUrl` and a
  `refreshStamp` poll; the UI treats a `pending` stamp as acquirable-later).
- LibreOffice DOCX→PDF conversion (authoring already produces PDFs natively).

## Webmail integration

- `platform.ts`: `estamping` service; store at `ESTAMP_STORE_DIR` →
  `<IDENTITY_STORE_DIR>/e-stamping`; gateway from env else simulated.
- Starting page: **E-stamped agreement** card → dialog (title, document type, state,
  transaction value → auto duty, parties, optional e-stamp PDF upload) → multipart
  `POST /api/documents/authoring/estamp` acquires the stamp, creates the authored
  document with the snapshot, and opens the editor.
- Editor: a stamp banner (certificate number · duty · state · simulated/pending badge).
- Send: bridge renders (stamp page first), prepends the uploaded e-stamp PDF if any,
  then the normal signing flow.

## Test plan

Unit: duty slabs (band boundaries), simulated acquire, uploaded-stamp validation
(PDF magic, size caps), owner scoping, HTTP gateway (token caching, poll backoff,
failure paths — injected fetch), file-store round-trips, renderer stamp page
(pageCount + metadata), prependPdf merge. Manual preview: starting-page option →
editor banner → send → stamped PDF → envelope.

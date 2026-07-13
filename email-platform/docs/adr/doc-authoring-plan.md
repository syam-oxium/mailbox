# Document authoring & templates (PandaDoc-style editor) — plan

Status: phase 1 in progress · Owner: webmail · Capability: CAP-DAU

## Scope

A block-based document **authoring** tool (the PandaDoc "create a document/template"
flow): compose a document from content blocks, drop in **merge variables**
(`[Client.Company]`) and **recipient-assigned fillable fields** (signature, text,
date, checkbox), save reusable **templates**, create a document from a template, and
**send it into the existing e-sign pipeline** (`services/documents`).

This is the authoring counterpart to `services/documents`, which handles a document's
*lifecycle* (versioning, sharing, approvals, e-signatures over PDF blobs). Authoring
produces the PDF that the lifecycle service then signs.

Phase-1 decisions (confirmed with the user):
- **Editor core first**, end-to-end (author → save template → create doc → render → sign).
- **In-house block model** (no TipTap/ProseMirror) — a JSON block tree rendered by
  React on the canvas and by a browserless renderer to PDF.
- **Render to PDF → existing e-sign pipeline** — no new signing surface.

## Architecture

New hexagon **`services/doc-authoring`** (CAP-DAU), mirroring the repo pattern.

```
services/doc-authoring/
  src/domain/       blocks.ts     (Block union, BlockDocument, pure block ops)
                    variables.ts  (variable defs, substitution over runs)
                    template.ts   (Template entity + validation)
                    document.ts   (AuthoredDocument entity, recipient roles + values)
  src/ports/outbound repositories.ts (TemplateRepo, AuthoredDocRepo, Clock, IdGenerator,
                    PdfRenderer, ImageStore)
  src/application/  authoring-service.ts (template CRUD, create-from-template,
                    save-as-template, update content/recipients/values)
  src/adapters/     in-memory.ts, file-store.ts (JsonKeyedStore),
                    pdf-lib-renderer.ts (PdfRenderer via pdf-lib — browserless, no React,
                    runs inside the Next server; frameworks allowed only in adapters)
```

### Block model (domain, pure)

`Block` is a discriminated union; a `BlockDocument` is an ordered `Block[]`.

- `heading` `{ level: 1|2|3, runs: Run[] }`
- `text` `{ runs: Run[] }`
- `image` `{ src: string (data URL / stored id), alt, width: 0..1 }`
- `table` `{ header: boolean, rows: Run[][][] }` (rows → cells → runs)
- `divider` `{}`
- `page-break` `{}`
- `field` `{ fieldType, roleId, label, required }` — a placed fillable field

`Run` (inline): `{ text, bold?, italic?, underline? }` or `{ variable: string }`.
Marks + variables cover the PandaDoc inline model without a heavyweight editor.

`fieldType`: `signature | initials | text | date | checkbox` (v1). The remaining
PandaDoc fields (dropdown, radio, card, collect-files, stamp) and the pricing/quote
blocks are phase 2.

### Variables & recipients

- A `Template`/`AuthoredDocument` declares **variables** (`{ name, label, sample }`)
  and **recipient roles** (`{ id, name, color }`, e.g. Client/Sender).
- Placed `field` blocks reference a `roleId`. An `AuthoredDocument` binds each role to a
  concrete recipient (email/name) and holds `variableValues`.
- `substituteRuns(runs, values)` (pure) resolves `{ variable }` runs to text for render.

### Render → sign bridge (app layer)

`PdfRenderer.render(blockDocument, { variableValues, roleColors })` returns PDF bytes.
The webmail app composes the two services (never a cross-service import). Because
`@react-pdf/renderer` breaks against Next's vendored React, the renderer uses `pdf-lib`
(no React), and the render→send step runs in a **Route Handler** (`runtime = 'nodejs'`)
rather than a Server Action:

1. `authoring.renderPdf(docId)` → PDF bytes (pdf-lib).
2. `documents.createDocument(actor, title, { contentType: 'application/pdf', bytes })`.
3. `documents.createSignatureRequest(actor, documentId, { signers, linkBase })` — reuses
   the certificate-page + RSA-seal + audit pipeline already shipped.

Field placement fidelity (exact x/y anchored signature boxes in the PDF) is phase 2;
v1 renders fields as labeled inline blocks and maps them to envelope signers by role.

## Webmail integration

- Documents section gains a **Templates** view and a **New document** action.
- Editor route `app/mail/documents/editor/[id]` — canvas of pages/blocks + a **Content**
  panel (Blocks + recipient Fillable fields), merge-variable inserter, recipients,
  top bar (title, Save, Send). Autosave via a server action.
- `POST /api/doc-authoring/*` for image upload; server actions for block/content updates
  and the render→send bridge.

## Test plan

- Unit: block ops (insert/move/update/delete, immutability), variable substitution,
  template↔document round-trip, service flows, file-store round-trip, renderer emits a
  valid multi-page PDF.
- Manual preview: author blocks, insert a variable + a signature field, save as template,
  create a document, render to PDF, send for signature end-to-end.

# doc-authoring — Deep Dive

> PandaDoc-style block-document authoring service (CAP-DAU): templates + block editor + merge variables + recipient roles, rendered browserlessly to PDF via pdf-lib and handed to the documents service for e-signing — the two services never import each other. System IDs: SYS-DAU-001 (block model), SYS-DAU-002 (merge variables), SYS-DAU-003 (recipient roles), SYS-DAU-004 (templates), SYS-DAU-005 (authored document), SYS-DAU-006 (e-stamp snapshot / stamped rendering). Root: `services/doc-authoring/`.

All paths below are relative to `/Users/syamraju/Projects/Mailbox/email-platform/services/doc-authoring/` unless absolute.

---

## 1. Source map

```
src/
├── domain/
│   ├── blocks.ts        (452 lines)  SYS-DAU-001 block union, pure ops, assertBlockDocument
│   ├── variables.ts     (72)         SYS-DAU-002 merge variables + {{token}} round-trip
│   ├── recipients.ts    (54)         SYS-DAU-003 roles, bindings, signer derivation
│   ├── template.ts      (38)         SYS-DAU-004 template entity + validators
│   ├── document.ts      (36)         SYS-DAU-005 authored document entity
│   └── stamp-info.ts    (67)         SYS-DAU-006 denormalized e-stamp snapshot
├── application/
│   └── authoring-service.ts (299)    templates + documents + render + send bookkeeping
├── ports/outbound/
│   └── repositories.ts  (43)         TemplateRepo, AuthoredDocumentRepo, PdfRenderer
├── adapters/outbound/
│   ├── pdf-lib-renderer.ts (676)     Layout engine, measurement, sections, stamp page, prependPdf
│   ├── file-store.ts    (107)        templates.json + authored-documents.json
│   └── in-memory.ts     (83)         test repos + StubPdfRenderer (minimal valid PDF)
└── index.ts             (49)         barrel + createAuthoring() factory
tests/unit/
├── blocks.test.ts       (317)        pure ops, sections, boundary validation, variables
├── authoring.test.ts    (246)        service behaviour incl. stamp snapshot patching
└── adapters.test.ts     (330)        file stores + full pdf-lib renderer suite
```

### `src/domain/blocks.ts` — SYS-DAU-001

- Header (`blocks.ts:1-5`): ordered list of content blocks; every helper pure; domain framework-free — no React, no PDF library. Errors come from the **`/errors` subpath** (`:7`) to keep `node:crypto` out of client bundles (see §4).
- **`Run`** (`:10-11`): a styled text span `{text, bold?, italic?, underline?}` **or** a merge-variable placeholder `{variable}` resolved at render time.
- Block interfaces: `HeadingBlock` (level 1–3, `:15-20`), `TextBlock` (`:22-25`), `ImageBlock` (`:28-36` — `src` data URL or stored id; `width` is a fraction of content width in (0,1]), `TableCell = Run[]` (`:38-39`, single line for v1), `TableBlock` (`:41-46`), `DividerBlock` (`:48-51`), `PageBreakBlock` (`:53-56`), **`FieldBlock`** (`:58-66` — a placed fillable field `{fieldType: signature|initials|text|date|checkbox, roleId, label, required}` completed by the recipient bound to that role), `SectionStyle` (`:69-76` — hex fill/border + padding in PDF points), **`SectionChild`** (`:78-83`: leaf blocks only — "Sections cannot nest (keeps the editor, renderer and measurement single-level) and page breaks cannot split a container"), **`SectionBlock`** (`:85-95` — a styled container laying children out in 1–3 side-by-side columns; one block type covers both a "coloured div" and a horizontal layout).
- `Block` union (`:97-105`), `BlockDocument = Block[]` (`:109`), `FIELD_TYPES` (`:111-117`), `BLOCK_TYPES` (`:119-128`), `MAX_SECTION_COLUMNS = 3` (`:130`).
- Run helpers: `isVariableRun` (`:134-136`), `runsToPlainText` (`:139-141`, variables render as `[Name]`), `plainRun` (`:143-145`).
- Pure block ops (all return new arrays): `insertBlock` (`:149-152`, clamped index, append by default), `removeBlock` (`:154-156`), `updateBlock` (`:159-161`), `moveBlock` (`:164-173`, clamped, same-ref no-op for out-of-range), `findBlock` (`:175-177`).
- **`flattenBlocks`** (`:184-191`): document order with section children expanded in place — "the single walker behind field/variable collection and previews, so a block inside a coloured container behaves exactly like one at the top level". `fieldsForRole` (`:194-196`) and `allFields` (`:198-200`) build on it — these feed the **signature envelope**.
- Section ops: `sectionInsertChild` (`:205-220`, out-of-range column → same section), `sectionRemoveChild` (`:222-227`), `sectionUpdateChild` (`:230-239`), `sectionMoveChild` (`:242-259`, boundary moves return the same reference), **`sectionSetColumns`** (`:265-276`): clamp 1..3; growing appends empty columns; shrinking merges dropped columns' children into the last kept column — "content is never lost".
- **`updateRunsById`** (`:284-310`): replace only the runs of a heading/text block wherever it lives (top level or inside a section column); every other property is read from the CURRENT block, "so a caller holding just an id can never write back a stale snapshot of the rest of the document"; unknown id → same reference. (This is what the editor's insert-variable path uses.)
- **Runtime boundary validation** (`:312-439`). Bounds (`:315-322`): `MAX_BLOCKS = 1000`, `MAX_SECTION_PADDING = 48`, `MAX_TABLE_ROWS = 200`, `MAX_TABLE_COLS = 20`, `MAX_COLUMN_CHILDREN = 200`, `MAX_TEXT_LENGTH = 20 000`, `MAX_IMAGE_SRC_LENGTH = 4 000 000` (data-URL images), `HEX_COLOR = /^#[0-9a-f]{6}$/i`. `fail()` throws `ValidationError` with a JSONPath-ish location (`:324-326`). `checkRuns` (`:332-344`), `checkColor` (`:346-350`), **`checkBlock`** (`:352-426`): per-type shape checks; **`page-break` inside a section fails** (`:386-388`); field type/roleId/label/required checks (`:389-395`); section checks (`:397-422`): **`if (insideSection) fail(path, 'sections cannot nest')`** (`:398`), padding must be a finite number in 0..48 (`:400-407`), colours strict hex, columns must be a non-empty array of ≤3 arrays each ≤200 children, children re-checked with `insideSection = true` (`:416-419`); unknown types rejected (`:423-424`).
- **`assertBlockDocument`** (`:434-439`): the runtime shape check for client-supplied content — "TypeScript types don't exist at runtime. Rejects what the type system can't: nested sections (whose fields would render in the PDF but be invisible to the signature envelope), page breaks inside containers, unbounded column/table fan-outs, hostile style values" (`:428-433`). The nested-section rule is a **signing-envelope-bypass** defence: `allFields`/`flattenBlocks` expand exactly one level, so a field hidden two levels deep would be drawn in the PDF yet never produce a signer.
- `paginate` (`:442-452`): split at every `page-break`; never returns an empty page list.

### `src/domain/variables.ts` — SYS-DAU-002

- `VariableDef` (`variables.ts:8-14`): dotted `name` (e.g. `Client.Company`, unique per document), `label`, optional `sample`. `VariableValues = Record<string,string>` (`:16`).
- **`resolveVariable`** (`:19-25`): bound value → sample → `[name]`. `substituteRuns` (`:28-32`) collapses variable runs to plain text runs immutably.
- **Editor round-trip** (`:34-57`): `VARIABLE_TOKEN = /\{\{\s*([^{}]+?)\s*\}\}/g` (`:40`); `runsToEditableText` (`:42-44`) renders runs as `{{name}}` text; `parseEditableText` (`:46-57`) parses it back — the block editor uses a plain textarea (robust) while the model keeps structured variable runs. Marks are not represented in this textarea form (v1 produces text + variable runs only).
- `referencedVariables` (`:60-72`): every variable actually referenced, deduped in first-seen order, across headings/text/tables **including section columns** (via `flattenBlocks`, `:65-71`).

### `src/domain/recipients.ts` — SYS-DAU-003

- `RecipientRole` (`recipients.ts:9-14`): `{id, name, color}` — a slot ("Client") fields are assigned to; the colour is the editor accent. `RecipientBinding` (`:17-21`): role bound to a real person `{roleId, email, name?}`.
- `ROLE_COLORS` (six hex accents, `:23`), `roleColorFor` (`:25-27`), `normalizeEmail` (`:29-31`).
- **`signerBindings`** (`:34-48`): ordered signer emails for the roles that own ≥1 field, in role order, only when the binding has a plausible email — the free-function twin of `AuthoringService.signersFor`. `assertValidRole` (`:50-54`).

### `src/domain/template.ts` — SYS-DAU-004

- `Template` (`template.ts:11-23`): `{id, title, ownerId, category, content, variables, roles, createdAt, updatedAt}` — a reusable named block document with declared variables and roles; documents are created FROM it. `assertTitle` (`:25-30`, trimmed, ≤200 chars), `assertUniqueVariables` (`:33-38`, resolution is name-keyed so duplicates are rejected up front).

### `src/domain/document.ts` — SYS-DAU-005

- `AuthoredDocument` (`document.ts:14-32`): `templateId` kept for provenance only — content is a copy; `content`, `variables`, `variableValues`, `roles`, `bindings`; **`stamp: DocumentStampInfo | null`** (SYS-DAU-006); `status: 'draft' | 'sent'`; **`signingDocumentId`** — set once sent: the services/documents document id the rendered PDF became. `bindingFor` (`:34-36`).

### `src/domain/stamp-info.ts` — SYS-DAU-006

- `DocumentStampInfo` (`stamp-info.ts:11-29`): a **DENORMALIZED copy** of the e-stamping service's record — "services never import each other; the composing app copies the snapshot" (`:1-7`). Fields: `stampId` (for blob lookup at send time), `certificateNumber`, `documentType`, `stampValue` (INR), `currency`, `payableState`, `issuedBy`, `issuedAt`, `validUntil`, `parties`, `status: pending|acquired|failed`, **`hasUploadedDoc`** (user uploaded their own e-stamp certificate PDF), **`simulated`** (stamp came from the non-legal simulated issuer).
- **`assertStampInfo`** (`:38-67`): defence-in-depth shape check before persisting — the composing app is the only legitimate writer, but a malformed snapshot (e.g. non-numeric `stampValue`) would otherwise crash rendering later. Non-empty strings for the eight string fields, finite positive `stampValue`, string parties, known status, boolean flags.

### `src/application/authoring-service.ts`

- `AuthoringDeps` (`authoring-service.ts:22-28`): templates, documents, clock, ids, renderer. `Actor` (`:30-33`). `TemplateInput` (`:35-41`), `ContentPatch` (`:43-52` — `stamp?: DocumentStampInfo | null`, explicit null detaches).
- `defaultRoles` (`:55-60`): two roles — Client, Sender — so a fresh document can place fields immediately. `owns` (`:65-67`): admin override or normalized-owner match.
- Templates: `createTemplate` (`:71-89`) — `assertTitle`, `assertUniqueVariables`, **`assertBlockDocument` on supplied content** (`:81`), category defaults to `'General'`. `updateTemplate` (`:91-107`) — same guards per patched key. `listTemplates` (`:109-112`, owner-scoped, sorted desc). `getTemplate` (`:114-118`, non-owner → `NotFoundError`). `deleteTemplate` (`:120-126`). `saveAsTemplate` (`:129-138`) — persist an authored document's current content/variables/roles as a new template.
- Documents: `createBlank` (`:142-150`); **`createFromTemplate`** (`:152-163`): "Deep copy so edits to the document never touch the template" — `structuredClone` of content, variables and roles (`:159-161`). `persistNewDocument` (`:165-184`) seeds `{variableValues:{}, bindings:[], stamp:null, status:'draft', signingDocumentId:null}`.
- **`updateDocument`** (`:186-212`): owner-only; **`if (doc.status === 'sent') throw ValidationError('a sent document can no longer be edited')`** (`:190`); `assertUniqueVariables` on patched variables; **`assertBlockDocument` on patched content** (`:195-197` — "a forged patch can't smuggle nested sections, absurd fan-outs or hostile style values past the TypeScript-only types"); bindings cleaned/normalized (`cleanBindings` `:214-218`); stamp handling (`:202-207`): `undefined` keeps, `null` detaches, otherwise `assertStampInfo`.
- `listDocuments` (`:220-223`), `getDocument` (`:225-229`), `deleteDocument` (`:231-236`).
- **`renderPdf`** (`:241-253`): refuses an empty document; builds `RenderInput` (title/content/variables/values/roles/stamp) and delegates to the renderer port.
- **`markSent`** (`:260-272`): flips `status` to `'sent'` and records `signingDocumentId`. Doc comment (`:255-259`): "The app layer does the render → createDocument → createSignatureRequest wiring (cross-service composition is not allowed inside a service), then calls this to close the loop."
- **`signersFor`** (`:275-286`): ordered signers for roles that own ≥1 field (via `allFields`) and have a bound plausible email — this ordering becomes the e-sign envelope order.

### `src/ports/outbound/repositories.ts`

- `Clock`/`IdGenerator` (`repositories.ts:8-14`), `TemplateRepo` (`:16-21`), `AuthoredDocumentRepo` (`:23-28`), **`RenderInput`** (`:30-38` — includes `stamp?: DocumentStampInfo | null`: "When present, the renderer opens the PDF with the e-stamp certificate page"), **`PdfRenderer`** (`:40-43` — "Renders a block document to PDF bytes (browserless). Implemented in adapters only.").

### `src/adapters/outbound/pdf-lib-renderer.ts` — the layout engine

- Chosen over react-pdf: "pdf-lib runs cleanly inside the Next server runtime (react-pdf's reconciler breaks against Next's vendored React)" (`pdf-lib-renderer.ts:481-486`). A4 constants (`:13-19`), `hexColorOrNull`/`hexColor` (`:22-31`, strict 6-digit hex; invalid → MUTED).
- **`winAnsiSafe`** (`:50-60`): same crash class as the documents stamper — Helvetica (WinAnsi) cannot encode code points outside Latin-1; drawText would THROW mid-render on Devanagari/CJK party names, emoji, or a typed `₹`. Typographic map (`:34-43`), variation selectors dropped, astral/control/>0xFF → `?`. Unicode-embedded font is phase 2.
- Text plumbing: `breakWord` (`:63-77`) hard-breaks a single token wider than the strip (emails/URLs in narrow section columns — "otherwise they'd draw across the neighbouring column or past the section border" `:86-91`); `wrapText` (`:80-110`) is a greedy word-wrap honouring explicit newlines, sanitizing **after** the newline split (winAnsiSafe would turn `\n` into `?`, `:83-84`); `fitText` (`:113-120`) single-line ellipsize for labels.
- **`Layout`** class (`:132-394`): flowing single-column layout with automatic pagination. Holds `page`, cursor `y`, and an optional `region {x,width}` — section columns render through the same drawing methods inside `renderRegion` (`:183-191`), a fixed strip where **`ensure()` disables pagination** (`:160-163`: "region content is pre-measured to fit — never paginate mid-region"). Methods: `newPage` (`:155-158`), `space`/`getY`/`setY` (`:165-175`), `fit` (`:178-180`, the section-level page-break check), `paragraph` (`:193-212`, line-height 1.4×size, per-line `ensure`), `divider` (`:214-223`), **`table`** (`:225-264`): equal column widths; "Wrap with the font the row is actually drawn in — wrapping bold header text with the regular font under-measures it and the drawn text crosses the cell border" (`:232-235`); header row gets a tinted fill (`:249`). **`field`** (`:266-308`): role-coloured label (uppercased `ROLE · LABEL *`, ellipsized so "a long role/label combination must not draw across a neighbouring column" `:275-283`) above a 34 pt bordered box with a muted placeholder. **`stampCertificate`** (`:310-393`): double-bordered certificate block at the top of a fresh page, centred heading, **the red `SIMULATED — NOT A LEGALLY VALID STAMP` badge when `simulated`** (`:350-360`), label/value rows, wrapped footnote.
- `FIELD_PLACEHOLDER` (`:396-402`), `HEADING_SIZE = {1:22, 2:16, 3:13}` (`:404`), `SECTION_COLUMN_GAP = 12` / `SECTION_AFTER_GAP = 10` (`:407-408`), `cellText` (`:410-412`).
- **Measurement** (`:414-478`): `measureParagraph` (`:414-422`), `measureTable` (`:424-436` — same font selection as the draw path: "a bold header row wraps wider"), **`measureBlock`** (`:443-478`): "MUST mirror the Layout drawing math above (paragraph: lines×size×1.4 + gap; divider: 18; table rows: maxLines×13 + 10, +10 after; field: 14 label + 34 box + 12 after). Sections use this to pre-fit themselves onto a page." Images measure as the `[image]` placeholder paragraph (`:472-473`); section/page-break measure 0 (they cannot appear inside a column, `:474-476`).
- **`PdfLibRenderer.render`** (`:488-524`): create doc, set title, embed Helvetica + bold; **when a stamp is present**, stamp identifiers go into PDF metadata — Subject `e-Stamp <cert> · ₹<value> · <state>` and Keywords `[e-stamp, cert, stampId, state]` (`:495-508`: "the pragmatic stand-in for the reference doc's custom XMP namespace, which pdf-lib cannot author"); **the generated e-stamp certificate page is drawn as page 1 ONLY when `stamp && !stamp.hasUploadedDoc`** (`:510-514`: "When the user uploaded their actual e-stamp paper, THAT PDF is the legal artifact and the bridge prepends it as page 1 — drawing a generated certificate page too would duplicate it"); then `paginate(content)` pages render through `renderBlock`.
- `renderStampPage` (`:527-553`): heading `INDIA e-STAMP CERTIFICATE`, rows Certificate No. / Issued by / Issued on / Valid until / Document type / Stamp duty paid `INR <v> (…)` / State / Instrument / Parties (when present) / STATUS, plus the verification footnote.
- `renderBlock` (`:555-606`): headings and text run through `substituteRuns`→`runsToPlainText`; fields resolve their role name/colour (`:584-594`); **images render as a muted `[image]` placeholder for v1** (`:595-598`: "a browserless base layout skips them rather than block on binary decoding"); sections delegate.
- **`renderSection`** (`:614-663`): defence-in-depth clamps for data persisted before `assertBlockDocument` existed — padding clamped to 0..96 (`:617`), children filtered to leaf blocks (`:618-625`). Measures each column at its computed width (`colW = (innerW − gap×(cols−1))/cols`, `:626-631`); `sectionH = max(column heights) + 2×pad`. **A section taller than a full page degrades to normal stacked flow (no background) — content is never dropped, only the decoration** (`:633-637`). Otherwise: `layout.fit(sectionH)` (page-break if it no longer fits), draw the background/border rectangle (`:640-655`), then draw each column into its own fixed-width `renderRegion` (`:656-661`), and drop the cursor below the box (`:662`).
- **`prependPdf`** (`:670-676`): copy the front PDF's pages and insert them before the body's — used by the app bridge to put a user-uploaded e-stamp certificate PDF ahead of the rendered instrument. "Metadata of the body document wins."

### `src/adapters/outbound/file-store.ts`

- `JsonKeyedStore<T>` (`file-store.ts:12-69`) — identical pattern to the documents/tasks/chat stores: mtime-aware Map cache, serialized atomic writes (temp+rename, 0600).
- `FileTemplateRepo` → `<dir>/templates.json` keyed by id (`:71-88`); `FileAuthoredDocumentRepo` → `<dir>/authored-documents.json` (`:90-107`); both `listByOwner` filter in memory.

### `src/adapters/outbound/in-memory.ts`

- `SystemClock`, `RandomIds` (production, `:20-24`), `SequentialIds` (tests, `:27-34`), `InMemoryTemplateRepo` (`:36-50`), `InMemoryAuthoredDocumentRepo` (`:52-66`).
- `STUB_PDF` (`:68-74`) — "the smallest well-formed PDF" so service/flow tests run without the real renderer; `StubPdfRenderer` (`:77-83`) records the last `RenderInput` and returns it.

### `src/index.ts`

- Barrel (`index.ts:1-25`) — `export * from` all six domain modules + service, port types, adapters (including `PdfLibRenderer, prependPdf` `:25`). `createAuthoring(overrides)` (`:37-49`) — in-memory defaults; production overrides repos + renderer.

---

## 2. Domain model

### Block union (SYS-DAU-001)

| Block | Key fields | Constraints (assertBlockDocument) |
|---|---|---|
| `heading` | `level: 1\|2\|3`, `runs` | level ∈ {1,2,3} (`blocks.ts:357-359`) |
| `text` | `runs` | runs ≤20 000 chars each (`:341-343`) |
| `image` | `src`, `alt`, `width` | src ≤4 MB, width ∈ (0,1] (`:365-372`) |
| `table` | `header`, `rows: TableCell[][]` | ≤200 rows × ≤20 cols (`:373-383`) |
| `divider` | — | — |
| `page-break` | — | **never inside a section** (`:386-388`) |
| `field` | `fieldType`, `roleId`, `label`, `required` | known type, roleId ≤128, label ≤300 (`:389-395`) |
| `section` | `style {backgroundColor?, borderColor?, padding}`, `columns: SectionChild[][]` | **no nesting** (`:398`), padding 0..48, strict hex colours, 1..3 columns × ≤200 children (`:397-422`) |

Global: ≤1000 blocks (`:436`), block ids non-empty ≤128 chars (`:354-355`).

**SectionBlock no-nesting rationale** (`:78-83, 428-433`): one flatten level keeps editor, renderer and measurement single-level, and — critically — keeps every `field` visible to `allFields`, which builds the signing envelope. A nested section's field would render in the PDF but be invisible to `allFields` → a signature box no one is ever asked to sign: the **signing-envelope bypass** that `assertBlockDocument` exists to stop.

### RecipientRole / RecipientBinding (SYS-DAU-003)

`RecipientRole {id, name, color}` declared on templates/documents; `FieldBlock.roleId` points at one. `RecipientBinding {roleId, email, name?}` binds the role to a person on an authored document. Envelope derivation (`authoring-service.ts:275-286`): roles in declaration order → keep roles owning ≥1 field → keep bound plausible emails → that ordered list is the sequential signer list.

### Template (SYS-DAU-004) / AuthoredDocument (SYS-DAU-005)

See §1 tables. Invariants: template↔document isolation via `structuredClone` (`authoring-service.ts:156-162`, tested `tests/unit/authoring.test.ts:71-84`); `sent` documents are immutable (`:190`, tested `:97-98`); variable names unique (`template.ts:33-38`); owner-scoping everywhere with `canManageAll` admin override (`authoring-service.ts:65-67`).

### DocumentStampInfo (SYS-DAU-006) — a denormalized snapshot

The stamp record is **copied**, not referenced: `stamp-info.ts:1-7` — services never import each other; the composing app (`apps/webmail/lib/estamp-snapshot.ts`) is the only legitimate writer. The snapshot travels with the authored document into `RenderInput` and drives (a) the generated certificate page vs uploaded-paper prepend decision (`hasUploadedDoc`), (b) the red simulated badge (`simulated`), (c) the metadata stamp identifiers, and (d) the send-time settled-stamp gate (§3). `assertStampInfo` (`:38-67`) re-validates shape at every persist.

---

## 3. Application logic

**Create-from-template** — `createTemplate` validates title/variables/content; `createFromTemplate` deep-clones template content/variables/roles into a fresh draft (`authoring-service.ts:152-163`); `createBlank` seeds the two default roles (`:55-60, 142-150`); `saveAsTemplate` round-trips a draft back into the gallery (`:129-138`).

**Update** — `updateDocument` (`:186-212`) is the single write path for the editor: sent-lock, `assertBlockDocument`, `assertUniqueVariables`, `cleanBindings`, and `assertStampInfo`/null-detach on the stamp key. The **app layer additionally whitelists client patches** so a client can never write `stamp` at all (`apps/webmail/lib/patch-whitelist.ts` — "a client could forge an 'acquired, non-simulated' e-stamp page by smuggling a `stamp` key into the autosave/send payload"; applied at `apps/webmail/app/mail/documents/authoring-actions.ts:70-71` and `apps/webmail/app/api/documents/authoring/[id]/send/route.ts:36-43`).

**Render** — `renderPdf` (`:241-253`) → `PdfLibRenderer.render` (§1). Empty documents refuse to render.

**Send** (app-layer bridge, `apps/webmail/lib/authoring-bridge.ts:14-87` — cross-service composition is not allowed inside a service):

0. A stamped agreement must carry a **settled** stamp: if `stamp.status !== 'acquired'`, poll the provider once via `estamping.refreshStamp`, re-snapshot onto the document, and refuse to render an unpaid (`pending`) or `failed` instrument (`authoring-bridge.ts:27-45`).
1. `signersFor` then `renderPdf` (`:47-53`) — the renderer opens with the generated e-stamp certificate page when a stamp snapshot is present and `!hasUploadedDoc`.
2. If `stamp.hasUploadedDoc`: fetch the uploaded e-stamp PDF from the e-stamping service and **`prependPdf`** it ahead of the rendered instrument (`:55-63`).
3. `documents.createDocument` with the final bytes (`:65-70`).
4. If any role with fields has a bound email, `documents.createSignatureRequest` in role order (`:72-82`); otherwise it's a plain document the owner can send later from the Documents detail page.
5. `authoring.markSent(authoredDocId, created.id)` locks the draft and records the link (`:84-86`).

---

## 4. Ports & adapters

Ports: `TemplateRepo`, `AuthoredDocumentRepo`, `Clock`, `IdGenerator`, `PdfRenderer` (`ports/outbound/repositories.ts`). Adapters: file stores, in-memory stores, `StubPdfRenderer`, `PdfLibRenderer`. Production wiring: `apps/webmail/lib/platform.ts:445-456` — `createAuthoring({renderer: new PdfLibRenderer(), templates/documents: File* repos})` under `DOC_AUTHORING_STORE_DIR`.

**domain-core `/errors` subpath rule — doc-authoring is compliant.** Every domain file imports `ValidationError` from `@email-platform/domain-core/errors` (`blocks.ts:7`, `recipients.ts:6`, `stamp-info.ts:9`, `template.ts:6`), never the barrel — the barrel re-exports `ids.ts` → `node:crypto` (`packages/domain-core/src/index.ts:5`, `packages/domain-core/src/ids.ts:1`) and would break client bundles. Only the server-only application layer uses the barrel (`authoring-service.ts:1`). The webmail client components correspondingly import **domain subpaths** of this package, never its own barrel (the barrel exports `PdfLibRenderer` → pdf-lib): `apps/webmail/app/mail/documents/editor/[id]/block-editors.tsx:6-29` ("Pure domain only — subpath imports keep react-pdf / node:fs out of the client bundle"), `document-editor.tsx:39-50`. The documents service is the inconsistent barrel importer (see documents.md §4/§8).

---

## 5. Persistence ("DB") schema

Under **`<DOC_AUTHORING_STORE_DIR>`** (default `<IDENTITY_STORE_DIR>/doc-authoring`, `apps/webmail/lib/platform.ts:445-447`); in-memory when unset. Same JsonKeyedStore mechanics as documents (atomic temp+rename, 0600, mtime reload — `file-store.ts:7-69`).

```
<DOC_AUTHORING_STORE_DIR>/
├── templates.json            FileTemplateRepo          (file-store.ts:74)
└── authored-documents.json   FileAuthoredDocumentRepo  (file-store.ts:93)
```

- **`templates.json`** — array of `Template`:

```json
{
  "id": "tpl-9a…", "title": "NDA", "ownerId": "owner@acme.com",
  "category": "Legal",
  "content": [ { "id": "h", "type": "heading", "level": 1,
                 "runs": [ { "text": "NDA for " }, { "variable": "Client.Co" } ] } ],
  "variables": [ { "name": "Client.Co", "label": "Company", "sample": "Acme" } ],
  "roles": [ { "id": "role-…", "name": "Client", "color": "#2563eb" },
             { "id": "role-…", "name": "Sender", "color": "#d97706" } ],
  "createdAt": "…", "updatedAt": "…"
}
```

- **`authored-documents.json`** — array of `AuthoredDocument`:

```json
{
  "id": "adoc-41…", "title": "Service Agreement 2026",
  "ownerId": "owner@acme.com", "templateId": "tpl-9a…",
  "content": [ { "id": "s", "type": "section",
                 "style": { "backgroundColor": "#eef2ff", "padding": 12 },
                 "columns": [ [ { "id": "f1", "type": "field", "fieldType": "signature",
                                  "roleId": "role-…", "label": "Signature", "required": true } ],
                              [ { "id": "t1", "type": "text",
                                  "runs": [ { "text": "Right column." } ] } ] ] } ],
  "variables": [ { "name": "Client.Co", "label": "Company" } ],
  "variableValues": { "Client.Co": "Globex" },
  "roles": [ { "id": "role-…", "name": "Client", "color": "#2563eb" } ],
  "bindings": [ { "roleId": "role-…", "email": "client@globex.com", "name": "Jo" } ],
  "stamp": { "stampId": "stamp-…", "certificateNumber": "IN-EST/KL/2026/AB12",
             "documentType": "AGREEMENT", "stampValue": 500, "currency": "INR",
             "payableState": "KL", "issuedBy": "e-Stamp (simulated) — KL",
             "issuedAt": "…", "validUntil": "…",
             "parties": ["Acme Inc", "Globex Corporation"],
             "status": "acquired", "hasUploadedDoc": false, "simulated": true },
  "status": "sent", "signingDocumentId": "doc-6f0c…",
  "createdAt": "…", "updatedAt": "…"
}
```

The rendered PDF itself is **not** stored here — it lands in the documents service's blob store at send time; `signingDocumentId` is the pointer.

---

## 6. UI flow (webmail)

All under `/Users/syamraju/Projects/Mailbox/email-platform/apps/webmail/`.

- **Actor** — `lib/authoring-actor.ts:7-15`: session actor → authoring actor; `canManageAll` mirrors `documents.manage`.
- **Templates picker** `/mail/documents/templates` — server page `app/mail/documents/templates/page.tsx` lists templates (with a `flattenBlocks`-based preview so section content shows, `:22-27`) and draft documents. Client `templates-view.tsx`: **Blank document**, **E-stamped agreement** (opens `EStampDialog`), template cards (create-from-template → editor), draft list, deletes (`:68-165`). Every create pushes to `/mail/documents/editor/<id>` (`:47-58`).
- **E-stamp dialog** `templates/estamp-dialog.tsx` — the "E-stamped agreement" starting option (SYS-EST-003/004): tabs **Acquire e-stamp** vs **I have an e-stamp PDF** (`:145-163`); document type + state selects; on the acquire tab the suggested duty is computed **client-side** with the pure `calculateStampDuty` via the e-stamping domain subpath import (`:18-22, 70-78` — "Pure domain only — subpath imports keep node-only adapter code out of the client bundle") with manual override; on the upload tab: certificate number + duty paid + PDF file. Submits one multipart POST to **`/api/documents/authoring/estamp`** (`:104`) and routes to the editor. The route (`app/api/documents/authoring/estamp/route.ts:22-101`): 12 MB body cap; **file-field presence selects the upload path — "a 0-byte file must fail the service's 'empty file' validation, never silently fall through to a (paid) gateway acquisition"** (`:53-66`); acquire path passes explicit or transaction-derived duty (`:67-78`); then `createBlank` + `updateDocument({stamp: toStampInfo(stamp)})` — the **server-side** snapshot writer (`:80-83`, `lib/estamp-snapshot.ts:9-25`); returns `{id, stampId, stampStatus, paymentUrl}` (real-gateway acquisitions settle after payment; the client can open `paymentUrl` to pay).
- **Block editor** `/mail/documents/editor/[id]` — server page `editor/[id]/page.tsx` loads the document; client `document-editor.tsx`: title bar with **SaveIndicator** and Sent badge; **debounced 700 ms autosave** of the whole editor state (`:128-141`) — suspended while a send is in flight ("a debounce timer firing mid-send would race the document's draft→sent transition"); autosave goes through the server action `saveDocument` → **`clientContentPatch` whitelist** (`authoring-actions.ts:66-76`). Canvas renders `BlockEditor` per block; right panel: Blocks / Layout (Box, 2–3 columns → `newSection`) / Fillable fields (per-role) / Variables / Recipients. **Insert-variable** tracks only the focused textarea's block id and resolves against CURRENT content via `updateRunsById` (`:113-116, 179-187` — "no stale snapshot"). `block-editors.tsx` implements per-type editors and section child manipulation with the pure domain ops (`sectionInsertChild` etc., imported via subpath `:6-29`). **Send** (`:214-241`): POST `/api/documents/authoring/[id]/send` with `{patch, message}` — "Route handler (nodejs runtime): saves the latest state, renders the blocks to a PDF, and opens the e-sign request — keeping the large block JSON off the Server-Action transport"; on success routes to `/mail/documents/<signingDocumentId>`. The route (`app/api/documents/authoring/[id]/send/route.ts:20-60`) applies the whitelisted patch then calls `sendAuthoredForSignature` (§3) with `externalOrigin(request)` as linkBase.
- **Stamp banner** — the editor shows a `StampBanner` when the draft carries a stamp (`document-editor.tsx:288`).

---

## 7. Tests & enforced invariants

`tests/unit/blocks.test.ts` (317): pure ops never mutate (insert/remove/update/move with clamping, `:34-57`); pagination never yields zero pages (`:59-66`); field collection by role (`:68-83`); section child insert/update/remove/reorder with same-ref no-ops (`:102-133`); **`sectionSetColumns` merges dropped columns' children — content never lost** (`:135-152`); **fields inside section columns reach the signing envelope** (`:154-161`); flatten order (`:163-170`); `updateRunsById` top-level + nested, only runs change, unknown id → same ref (`:172-192`); **`assertBlockDocument`**: valid doc round-trips (`:212-214`), non-arrays/unknown types/missing ids rejected (`:216-220`), **forged sections — nesting ("the signing-envelope bypass"), page-breaks inside, empty/oversized/non-array columns, giant/negative/NaN padding, `url(javascript:x)` colours — all rejected** (`:222-252`), malformed runs/fields/images rejected (`:254-266`); variables: bound→sample→`[name]` (`:270-282`), `{{token}}` round-trip incl. whitespace tolerance (`:284-292`), referenced variables across blocks and **inside section columns** (`:294-316`).

`tests/unit/authoring.test.ts` (246): default roles + blank-title rejection (`:40-46`); duplicate variable names (`:48-59`); owner scoping + admin override (`:61-67`); **template↔document isolation** (`:71-84`); update + normalized bindings + **sent-lock** (`:86-99`); **forged content the type system can't stop: nested-section field bypass and a 200-column fan-out ("RangeError DoS in the renderer") rejected on document update AND template create** (`:101-153`); **stamp snapshot attach/keep/detach via ContentPatch + malformed-snapshot rejection (`stampValue: 'lots'`, `status: 'forged'`)** (`:155-193`); save-as-template (`:195-202`); render refuses empty documents, renderer receives raw content + values (`:206-220`); **signersFor: only roles that own a field and have a bound email** (`:222-245`).

`tests/unit/adapters.test.ts` (330): file stores round-trip + owner scoping across instances (`:34-67`); renderer: **every block type → valid multi-page PDF, split at the page-break** (`:69-110`); **stamped agreement opens with the certificate page + Subject/Keywords metadata; no stamp → 1 page; `hasUploadedDoc` → no generated page** (`:112-150`); **non-Latin text everywhere survives (winAnsiSafe)** — Devanagari title/labels/roles, CJK body, ₹ amounts (`:152-198`); **sections draw side-by-side columns with a field inside and the children are actually drawn** (content-stream size delta assertion, `:200-260`); **a section that no longer fits moves to a fresh page instead of splitting** (`:262-288`); **a taller-than-a-page section degrades to stacked flow without losing content** (`:290-312`); **`prependPdf` puts the uploaded pages first and body metadata wins** (`:314-329`).

---

## 8. Risks / gaps

- **Image blocks don't render** — v1 draws a `[image]` placeholder (`pdf-lib-renderer.ts:595-598, 472-473`); data-URL decoding/embedding is phase 2. The editor lets users add image blocks that will silently degrade in the sent PDF.
- **No field-coordinate anchoring**: fields render as labelled boxes in the PDF, but the e-sign flow (documents service) collects signatures on a certificate page, not at the field positions — "Field-coordinate anchoring in the signed PDF is phase 2" (`pdf-lib-renderer.ts:484-485`).
- **WinAnsi-only fonts**: non-Latin-1 content renders as `?` in the PDF (`:50-60`); the block JSON keeps the verbatim text. Unicode-embedded font is phase 2.
- **Table cells are single-line run lists** (`blocks.ts:38-39`) and section-column tables can get cramped; `stampCertificate` draws only the first wrapped value line per row (`pdf-lib-renderer.ts:371-378`).
- **Marks lost in the textarea round-trip**: bold/italic/underline runs aren't representable in `{{token}}` editable text (`variables.ts:34-39`), so editing a styled block through the textarea flattens its marks.
- **`markSent` doesn't verify the signing document exists** (`authoring-service.ts:260-272`) — it trusts the app bridge's ordering; a bridge crash between `createDocument` and `markSent` leaves an orphan signable document and a still-draft authored doc (retryable, but duplicated on retry).
- **Legacy persisted content** predating `assertBlockDocument` relies on the renderer's defensive clamps (`pdf-lib-renderer.ts:614-625`).
- **Stamp snapshot staleness**: the denormalized `DocumentStampInfo` is refreshed only on the send path (`authoring-bridge.ts:27-45`); a stamp that failed after acquisition shows stale on the draft until send.

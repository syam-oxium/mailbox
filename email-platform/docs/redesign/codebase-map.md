# Documents Feature — Complete Codebase Map (verified against source 2026-08-26)

Repo root: /Users/syamraju/Projects/Mailbox/.claude/worktrees/document-section-redesign-10b91e
All paths below relative to `email-platform/`.

Three hexagonal services + one webmail UI section + 8 API routes + 3 file-store dirs.
Deep-dive docs (docs/deep-dive/documents.md, doc-authoring.md, e-stamping.md, ui-flows.md §14) verified accurate.

## 1. services/documents — e-signing hexagon (CAP-DOC)

| Path | Role |
|---|---|
| src/domain/email.ts | normalizeEmail — identity key everywhere |
| src/domain/document.ts (100) | DocumentRecord, DocumentVersion, ShareEntry, DocumentLock, DocumentActor + canView/canEdit/canManage/lockBlocks |
| src/domain/approval.ts (89) | ApprovalFlow/ApprovalStep, startApproval, currentApprover, applyDecision |
| src/domain/signature.ts (184) | Signer, SignatureRequest, SealInfo, CompletionInfo, createSigners, applySignature, applyDecline, MAX_SIGNERS=10 |
| src/domain/audit.ts (33) | 18-value AuditAction union + AuditEvent |
| src/application/documents-service.ts (962) | All use-cases; per-document write serialization via promise-chain map |
| src/ports/outbound/repositories.ts (98) | 10 ports: DocumentRepo, SignatureRequestRepo, AuditLog, DocumentBlobStore, Notifier, PdfStamper, Sealer, Clock, IdGenerator, TokenMinter |
| src/adapters/outbound/file-store.ts (135) | JsonKeyedStore<T> (mtime-aware, atomic temp+rename, 0600) |
| src/adapters/outbound/file-blob-store.ts (73) | docblob_<18B-b64url>.bin + .json sidecar; BLOB_ID regex traversal gate |
| src/adapters/outbound/pdf-stamper.ts (204) | PdfLibStamper — certificate-page appender + assertReadable + winAnsiSafe |
| src/adapters/outbound/rsa-sealer.ts (87) | FileRsaSealer / InMemorySealer / verifySeal / sha256Hex — RSA-SHA256 platform seal |
| src/adapters/outbound/token-compare.ts (12) | tokenEquals — SHA-256 both sides + timingSafeEqual |
| src/adapters/outbound/in-memory.ts (145) | RandomIds, RandomTokens (32B b64url), CapturingNotifier, PassthroughStamper |
| src/index.ts (80) | Barrel + createDocuments(overrides) factory |

Key types: SignerStatus = waiting|pending|signed|declined. SignatureRequestStatus = pending|completed|declined|cancelled.
Signer: email, name?, order (1-based), token (capability), status, viewedAt?, signedAt?, typedName? (consent), signatureImage? (PNG data URL ≤200KB), ip?, userAgent?, declinedAt?, declineReason?.
SignatureRequest: id, documentId, version (pinned), title (denormalized), createdBy, createdAt, message?, linkBase (validated http(s) origin), status, signers[], completed? {blobId, sha256, sealedAt, seal{algorithm, signature, publicKeyPem}}, cancelledAt?, finalizeError?.
DocumentRecord: id, title, ownerId, createdAt, updatedAt, versions[] (append-only, never empty), shares[], lock, approval (nulled by every new version). ShareRole = viewer|editor.

Public /sign/<token>: viewByToken (records viewedAt once, audits signature_viewed), getTokenDocumentBytes (sealed if completed else source; cancelled/declined stop serving), signByToken (PNG prefix + ≤200KB before lock; persist before finalize; double-submit finalizes once), declineByToken (one decline settles envelope). Token lookup = full scan w/ tokenEquals.

Seal: RSA-SHA256 2048-bit; FileRsaSealer persists <DOCUMENTS_STORE_DIR>/seal-key.json 0600 atomic; seals SHA-256 hex of final stamped PDF; envelope stores own publicKeyPem (rotation-safe). InMemorySealer new key per restart.

Audit 18 actions: created, version_added, renamed, shared, unshared, locked, unlocked, approval_requested, approval_approved, approval_rejected, signature_requested, signature_viewed, signed, sign_declined, signature_cancelled, completed_sealed, seal_failed, deleted. Actor = email | signer:<email> | platform.

Envelope creation gate (documents-service.ts:512-578): manage right → PDF contentType → %PDF- magic sniff → stamper.assertReadable full parse → approval absent-or-approved → no other open envelope → linkBase exactly http(s) origin.
finalize() (:895-961): appendCertificate → blob put <title>-signed.pdf → sealer.seal(sha256) → COMMIT = requests.save(completed) → post-commit best-effort audit + emails.

## 2. services/doc-authoring — block editor engine (CAP-DAU)

| Path | Role |
|---|---|
| src/domain/blocks.ts (452) | full block union, pure ops, section ops, assertBlockDocument, paginate |
| src/domain/variables.ts (72) | VariableDef, resolveVariable, substituteRuns, {{token}} round-trip, referencedVariables |
| src/domain/recipients.ts (54) | RecipientRole, RecipientBinding, ROLE_COLORS (6 hex), signerBindings |
| src/domain/template.ts (38) | Template, assertTitle ≤200, assertUniqueVariables |
| src/domain/document.ts (36) | AuthoredDocument, bindingFor |
| src/domain/stamp-info.ts (67) | DocumentStampInfo denormalized snapshot + assertStampInfo |
| src/application/authoring-service.ts (299) | Templates + documents + renderPdf + markSent + signersFor |
| src/ports/outbound/repositories.ts (43) | TemplateRepo, AuthoredDocumentRepo, RenderInput, PdfRenderer |
| src/adapters/outbound/pdf-lib-renderer.ts (676) | Layout engine: Layout class, measurement mirror, sections, stamp page, prependPdf |
| src/adapters/outbound/file-store.ts (107) | templates.json + authored-documents.json |

Block model:
- Run = {text, bold?, italic?, underline?} | {variable}
- FieldType = signature|initials|text|date|checkbox
- HeadingBlock {level 1|2|3, runs}, TextBlock {runs}, ImageBlock {src (data URL or stored id), alt, width 0..1}
- TableCell = Run[] (single line v1); TableBlock {header, rows}
- DividerBlock, PageBreakBlock
- FieldBlock {fieldType, roleId, label, required} — inline in flow, NO coordinates
- SectionStyle {backgroundColor?, borderColor?, padding (pts)}; SectionChild = heading|text|image|table|divider|field; SectionBlock {style, columns: SectionChild[][] 1..3}
- Bounds: MAX_BLOCKS=1000, MAX_SECTION_PADDING=48, MAX_TABLE_ROWS=200, MAX_TABLE_COLS=20, MAX_COLUMN_CHILDREN=200, MAX_TEXT_LENGTH=20000, MAX_IMAGE_SRC_LENGTH=4000000, HEX_COLOR /^#[0-9a-f]{6}$/i. MAX_SECTION_COLUMNS=3.
- LOAD-BEARING: blocks.ts:398 sections cannot nest — envelope-bypass defence (flattenBlocks expands ONE level; a field 2 levels deep renders but is invisible to allFields → unsigned signature box). Any nesting redesign must make allFields recursive.

Variables: VariableDef {name (dotted, unique), label, sample?}; VariableValues = Record<string,string>; token /\{\{\s*([^{}]+?)\s*\}\}/g.
Recipients: RecipientRole {id, name, color}; RecipientBinding {roleId, email, name?}; ROLE_COLORS ['#2563eb','#d97706','#059669','#7c3aed','#db2777','#0891b2'].
Template {id, title, ownerId, category, content, variables, roles, createdAt, updatedAt}.
AuthoredDocument {id, title, ownerId, templateId|null (provenance), content, variables, variableValues, roles, bindings, stamp: DocumentStampInfo|null, status: draft|sent, signingDocumentId|null, createdAt, updatedAt}.
ContentPatch {title?, content?, variables?, roles?, variableValues?, bindings?, stamp?} — client NEVER sends stamp (whitelist).

Renderer: A4 portrait, Helvetica/Helvetica-Bold only, winAnsiSafe (ASCII mapping; astral→?). Layout: flowing single-column auto-pagination + renderRegion(x,width,y,fn) for section columns (pre-measured, ensure() disabled). measureBlock is a HAND-MAINTAINED MIRROR of draw math (paragraph lines×size×1.4+gap; divider 18; table row maxLines×13+10 +10 after; field 14 label + 34 box + 12 after) — must stay in sync. Fields render as role-coloured uppercase "ROLE · LABEL *" caption above 34pt bordered box. Images render as [image] placeholder (NOT embedded, v1). Stamp page = page 1 when stamp && !hasUploadedDoc; red "SIMULATED — NOT A LEGALLY VALID STAMP" when simulated; identifiers in PDF Subject/Keywords. prependPdf(front, body).

signersFor(doc) (:275-286): roles in declaration order → keep roles owning ≥1 field (allFields) → keep bound plausible emails → ordered sequential e-sign envelope.

## 3. services/e-stamping — India e-stamp (CAP-EST)

StampDocumentType = CONTRACT|AGREEMENT|DEED|AFFIDAVIT|MOU|INVOICE|RECEIPT|OTHER. StampStatus = pending|acquired|failed. StampProvider = gateway|uploaded|simulated.
StampRecord {id, ownerId, documentType, stampValue, currency 'INR', payableState, parties[] ≤10, subject?, status, provider, certificate?, receipt?, uploadedDocBlobId?, gatewayStampId?, paymentUrl?, failureReason?, createdAt, updatedAt}.
Files: domain/stamp.ts (124), domain/duty.ts (58, pure client-importable slabs; only KL configured, fallback), application/e-stamping-service.ts (226: acquireStamp, refreshStamp, attachUploadedStamp, getUploadedStampDoc, suggestDuty), adapters http-gateway.ts (178, OAuth2 CC + 5-min buffer), in-memory.ts (SimulatedEStampGateway), file-store/file-blob-store. StampRepo has NO delete. MAX_UPLOAD_BYTES=10MB, %PDF- magic, markFailed no-regress (issued never → failed).

Integration (app-layer only, services never import each other):
1. apps/webmail/lib/estamp-snapshot.ts → toStampInfo(StampRecord): DocumentStampInfo — ONLY legitimate snapshot writer.
2. Snapshot persisted on AuthoredDocument.stamp via updateDocument({stamp}).
3. RenderInput.stamp drives page-1 certificate OR (hasUploadedDoc) prependPdf of user's e-stamp PDF.
4. apps/webmail/lib/authoring-bridge.ts:27-45 — only auto-refresh trigger; refuses render if stamp pending/failed.

## 4. Webmail UI

Nav: components/app-rail.tsx:43 → {href: '/mail/documents', label: 'Documents', icon: FileSignature}.

Routes:
- /mail/documents → app/mail/documents/page.tsx [server] → DocumentsView documents-view.tsx (164) [client]; upload POST /api/documents 25MB.
- /mail/documents/templates → templates/page.tsx (43) → TemplatesView templates-view.tsx (168): Blank card, EStampDialog (estamp-dialog.tsx 324; tabs Acquire | I have an e-stamp PDF → POST /api/documents/authoring/estamp), template cards, drafts list.
- /mail/documents/editor/[id] → editor/[id]/page.tsx (33) → DocumentEditor document-editor.tsx (597): header (title input, SaveIndicator, Save as template, Send for signature), StampBanner, canvas content.map(BlockEditor) in block-editors.tsx (721): BlockEditor → BlockBody → Heading|Text|Image|Table|Section(AddChildMenu)|Field|hr|page-break bar; AutoTextarea shared. Right panel w-80 aside, 5 sections: Blocks (text/heading/image/table/divider/page-break), Layout (1/2/3 col section), Fillable fields (role select + 5 types), Variables (add/name/value/insert PenLine), Recipients (role + email binding). Send dialog → POST /api/documents/authoring/[id]/send.
- /mail/documents/[id] → [id]/page.tsx (92) → DocumentDetailView document-detail.tsx (849): action bar (check out/in, send-for-signature, request-approval, delete), VersionsCard :257, ApprovalCard :360, SigningCard :444 (signer ladder, copy link, cancel, sealed SHA-256, Retry sealing), SharingCard :581, AuditCard :652, RequestApprovalDialog :674, SendForSignatureDialog :743.
- /sign/[token] → app/sign/[token]/page.tsx (38) [server PUBLIC] → SignView sign-view.tsx (248): StatusBanner, <object> inline PDF, typed-name consent, SignaturePad (components/signature-pad.tsx), Agree & sign / Decline → POST /api/sign/<token>.

Server actions: app/mail/documents/actions.ts (160) — run() envelope; share/unshare/rename/lock/unlock/delete/requestApproval/decideApproval/createSignatureRequest/cancel/retrySeal; linkBase via externalOriginFromHeaders. authoring-actions.ts (119) — createBlankDocument, createDocumentFromTemplate, saveDocument (autosave), saveAsTemplate, deletes. Render→send lives in route handler (nodejs runtime, comment at :118).

Editor internals: 6 useState pieces + selectedId + fieldRoleId; NO undo; autosave 700ms debounce, suspended while sending; insertion after selection; reorder via ArrowUp/Down buttons only (GripVertical at block-editors.tsx:142 is DECORATIVE, no dnd anywhere); plain textarea per block; runs↔text via runsToEditableText/parseEditableText ({{Name}} tokens) — FLATTENS bold/italic marks; field placement appends inline; section toolbar (1/2/3 cols, 7 bg presets + color input, border toggle #cbd5e1, padding 8/16/24, inkFor() luminance); canvas fixed max-w-[820px], no pages/zoom/preview; sent → read-only.

## 5. API routes

| Route | Notes |
|---|---|
| POST /api/documents | multipart, 25MB pre+post check |
| POST /api/documents/[id]/versions | new immutable version + note |
| GET /api/documents/[id]/versions/[version] | authed bytes via serveStoredBlob |
| GET /api/documents/[id]/signed/[requestId] | sealed PDF |
| POST /api/documents/authoring/estamp | 12MB; file field selects upload vs acquire; creates blank doc + stamp snapshot |
| POST /api/documents/authoring/[id]/send | whitelisted patch → sendAuthoredForSignature + externalOrigin |
| POST /api/sign/[token] | PUBLIC; token /^[A-Za-z0-9_-]{20,128}$/, 512KB cap, IP/UA capture, sign|decline |
| GET /api/sign/[token]/document | PUBLIC; source-then-sealed bytes |

lib/doc-serving.ts (81): MAX_DOCUMENT_BYTES 25MB up / MAX_SERVE_BYTES 30MB serve; inline allowlist; PDFs forced attachment on top-level nav (Sec-Fetch-Dest); sandboxed CSP; nosniff; no-store; RFC 5987.

## 6. Data stores (wired platform.ts:533-593; all JSON atomic 0600, in-memory fallback)

<DOCUMENTS_STORE_DIR> (default <IDENTITY_STORE_DIR>/documents): documents.json, signature-requests.json (tokens = LIVE CREDENTIALS), audit.json, seal-key.json (CREDENTIAL), blobs/docblob_*.
<DOC_AUTHORING_STORE_DIR>: templates.json, authored-documents.json (rendered PDF NOT here; signingDocumentId is pointer).
<ESTAMP_STORE_DIR>: stamps.json (no delete), blobs/stampblob_*.
Env: DOCUMENTS_STORE_DIR, DOC_AUTHORING_STORE_DIR, ESTAMP_STORE_DIR, IDENTITY_STORE_DIR, PUBLIC_ORIGIN, ESTAMP_API_URL/CLIENT_ID/CLIENT_SECRET/SCOPE.

## 7. Legal machinery — MUST PRESERVE

- RSA-SHA256 platform seal (rsa-sealer.ts); seal-key.json 0600 credential; verifySeal(seal, sha).
- Certificate page (pdf-stamper.ts:75-203): title, envelope id, completed-at, source SHA-256, per-signer name/email/signed-at/IP/typed-name/drawn PNG, paginated, seal explanation.
- winAnsiSafe (both services) — prevents drawText throw post-signing.
- Typed-name consent mandatory (signature.ts:139-140, sign-view.tsx:176-180).
- IP + UA capture (api/sign/[token]/route.ts:45-49) printed on certificate.
- Append-only audit (18 actions).
- Immutable versions; envelope pinned to version.
- Approval-blocks-signing (:533-539); new version nulls approval (:216-218).
- Capability tokens 32B b64url, never reused, constant-time compare.
- linkBase exactly http(s) origin (:545-556) — lands in email HTML.
- assertReadable pre-gate (corrupt PDF can't strand a signed envelope).
- Commit-point discipline (:927-930): requests.save(completed) is commit; sign persists BEFORE finalize.
- finalizeError recovery: retryFinalize + cancel escape hatch.
- Existence hiding: NotFoundError not PermissionDenied.
- signPath only for managers ([id]/page.tsx:56,75).
- Blob-id regex traversal gates.
- clientContentPatch whitelist (lib/patch-whitelist.ts) — client can NEVER write stamp.
- assertStampInfo / assertBlockDocument; nested-section rule = envelope-bypass defence.
- SIMULATED red badge (renderer :350-360).
- Settled-stamp gate (authoring-bridge.ts:27-45).
- hasUploadedDoc → prependPdf (real paper in front, no duplicate page).
- markFailed no-regress.
- documents.manage permission (packages/authn/src/permissions.ts:23,35) via documentActor().

Known legal gaps (stated in code): no PAdES (detached seal only, phase 2), no LTV, no Unicode font, no field-coordinate anchoring, uploaded e-stamps user-attested, certificatePem unverified.

## 8. Current editor gaps (vs PandaDoc)

No drag-drop (decorative grip); no free-positioned fields; recipients can't fill fields (SignatureData = typedName+image only — text/date/checkbox/initials fields decorative); no themes (Helvetica hardcoded, heading sizes {1:22,2:16,3:13}); no content library; no comments/collab/presence; no realtime multi-user; no undo/redo; rich-text marks flattened by textarea round-trip; no size/colour/alignment/lists; no pricing tables/quote/line-item math; no conditional logic; images not embedded in PDF; single-line table cells; no nested sections (deliberate); no headers/footers/page numbers/watermarks; no paginated WYSIWYG/zoom; no doc analytics; no approvals on drafts; no version history on drafts; no template sharing/org library/categories UI; no keyboard drag a11y; fixed-width desktop-only.

## 9. Send pipeline (authoring-bridge.ts)

0. stamp not acquired → refreshStamp → re-snapshot → refuse pending/failed.
1. signersFor(doc) — role order ∩ has-field ∩ has-email.
2. renderPdf (PdfLibRenderer, + stamp page when !hasUploadedDoc).
3. hasUploadedDoc → getUploadedStampDoc → prependPdf.
4. documents.createDocument(bytes).
5. documents.createSignatureRequest (assertReadable, linkBase, tokens).
6. authoring.markSent(id, created.id).
Then /mail/documents/<signingDocumentId>, email → /sign/<token>, signByToken → persist → finalize → certificate → seal → COMMIT.

Seam rules: services never import each other (authoring-bridge is composition point); DocumentStampInfo revalidated at every persist; clientContentPatch at BOTH write boundaries (authoring-actions.ts:71, send/route.ts:36-42); render→send stays nodejs Route Handler; client imports use subpath (@email-platform/doc-authoring/domain/blocks — barrel pulls pdf-lib/node:fs); documents/src/domain/{approval,signature}.ts import barrel → node:crypto trap if made client-reachable.

## 10. Extension points for PandaDoc-style rebuild

Blocks: Block union + BLOCK_TYPES (+ checkBlock switch + measureBlock + renderBlock cases); section ops pure/tested (dnd can call directly); insertBlock/removeBlock/updateBlock/moveBlock pure index-clamped (sufficient for dnd reorder — only UI missing); flattenBlocks/allFields/fieldsForRole single walker (make recursive before nesting); bounds constants; Run already has bold/italic/underline (need non-lossy replacement for parseEditableText/runsToEditableText); FieldBlock: add page/x/y/w/h for free positioning (+ coordinate renderer + signer overlay).
Entities: Template add theme/sharedWith/tags; AuthoredDocument add theme/revisions/comments/analytics; ContentPatch + patch-whitelist must both gain any new client key.
Rendering: PdfRenderer port (swap engine); RenderInput add theme/fonts/headerFooter; Layout primitives; measureBlock mirror; winAnsiSafe → embedFont(customTtf) unlocks Unicode; prependPdf generic.
E-sign: PdfStamper port (PAdES plugs here); Sealer port (KMS/HSM); SignatureData = seam for field-value collection; Notifier; AuditAction union; DocumentsService.serialized() for new mutations.
App: authoring-bridge (pre-send steps), estamp-snapshot (single writer), doc-serving (byte policy), documents-actor/authoring-actor (actor boundary), EStampGateway + duty.ts STATE_TABLES (KL only).

Note: apps/admin-console org-documents.tsx is unrelated (identity-service file upload).

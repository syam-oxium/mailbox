# Documents section redesign — reference documentation

This directory charts the PandaDoc-style redesign of the Documents section: what the
target experience is (screen by screen, frame by frame), what exists in this codebase
today, and how the rebuild maps onto the existing services without touching the legal
machinery.

## Contents

- **[codebase-map.md](./codebase-map.md)** — the verified map of the current feature:
  `services/documents` (e-sign), `services/doc-authoring` (block editor),
  `services/e-stamping`, the webmail UI, API routes, on-disk stores, the complete
  legal/compliance inventory that must be preserved, the current editor's capability
  line, and the extension points the rebuild plugs into.
- **[flows/](./flows)** — one file per captured PandaDoc web flow (50 flows, 264 frames),
  each with a frame-by-frame narrative, an exhaustive verbatim UI inventory,
  interaction/motion details, visual design notes, and the data-model implications.
  The seven `_batch-*-summary.md` files synthesize cross-flow architecture:
  - `_batch-shell-summary.md` — app shell, navigation, home lists, create/import wizard
  - `_batch-editor-summary.md` — canvas/page model, drag grammar, block toolbars, theming hooks
  - `_batch-fields-summary.md` — fillable-field palette, placement, properties, ceremonies
  - `_batch-variables-library-summary.md` — variables, conditional rules, content library
  - `_batch-recipients-collab-summary.md` — recipients vs collaborators, comments/chat/suggestions
  - `_batch-lifecycle-summary.md` — send pipeline, automations, versioning, templates, export
  - `_batch-design-commerce-summary.md` — themes, layout setup, currency/value, payment/attachments

## The one-page synthesis

The three content primitives the whole editor rests on:

1. **Blocks** — recipient-agnostic sender content (text, image, table, pricing table, …).
2. **Fields** — recipient-owned inputs, painted in each recipient's identity color.
3. **Variables** — sender data merged into text as live `[bracket]` tokens.

Everything else is panels over those three plus the document lifecycle
(Draft → Sent → Viewed → Completed/Declined/Expired), which drives the home list's
status tabs, the automations (expiration, reminders, renewal), and the send gates.

## Delivery status (2026-08-27, branch claude/document-section-redesign)

Delivered on this branch, verified end-to-end in the running app and by unit tests
(doc-authoring 69, documents 46, webmail 747):

- **Editor** — the five-zone shell (top bar, modal context toolbar, paged canvas,
  exclusive panel slot, icon rail); pointer drag & drop with the full charted grammar
  (ghost chip, blue indicators, columns by side-drop); mark-preserving rich text over
  `Run[]` with live variable chips; floating dark block toolbars; global undo/redo;
  auto-focused insertion; panels for Content (two-tier palette), field properties,
  Recipients (signing order), Variables (derived groups), Library, Design, Info.
- **Domain/renderer** — dropdown + radio field types with options; document themes
  (font family, accent, sizes) rendered into the PDF; styled-run drawing via a shared
  measure/draw line-breaker; embedded PNG/JPEG images; per-type field renderings.
- **Legal loop** — signer field specs denormalized onto the envelope, values collected
  on `/sign` with required gates, validated by `cleanFieldValues`, persisted on the
  signer, and printed on the sealed certificate page.
- **Lifecycle** — envelope expiration (signing refused after lapse, record intact),
  auto reminders via `runReminderPass` on the platform pump, sentence-style lifecycle
  controls in the send dialog; append-only draft revisions with restore-as-new-head;
  content library (save/insert block bundles); draft PDF download; unified Documents
  home with status tabs and the dialog create flow.

Still open (from Part VIII of the blueprint): comments/collaboration, pricing-table
block with totals, free-positioned fields (renderer + signer overlay), template
sharing, document analytics, PAdES/LTV (phase 2 as before).

## Ground rules for the rebuild

- `services/documents`, `services/doc-authoring`, and `services/e-stamping` never import
  each other; `apps/webmail/lib/authoring-bridge.ts` stays the only composition point.
- The seal, certificate page, audit trail, consent capture, capability tokens, and every
  validation gate listed in the codebase map ship unchanged; extensions happen behind the
  existing ports (`SignatureData`, `PdfStamper`, `Sealer`, `Notifier`, `PdfRenderer`).
- Every new client-writable key is added to `ContentPatch` **and**
  `clientContentPatch()` together; server-only keys stay out of the whitelist.
- New block/field capabilities ripple through all three domain cases
  (`checkBlock`, `measureBlock`, `renderBlock`) or they will desync layout and PDF.

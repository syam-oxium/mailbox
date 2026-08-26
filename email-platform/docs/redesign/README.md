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

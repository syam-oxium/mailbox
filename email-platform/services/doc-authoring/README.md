# doc-authoring (CAP-DAU)

Block-based document **authoring** and templates for the Workspace-class Email Platform.

Compose documents from content blocks (headings, text, images, tables, dividers, page
breaks) with inline **merge variables** and recipient-assigned **fillable fields**; save
reusable **templates**; create a document from a template; and render the result to PDF.
Authoring is the counterpart to the `documents` module (CAP-DOC), which then signs the
rendered PDF — this module never imports it; the webmail app composes the two.

## Capability & traceability

| Field | Value |
| --- | --- |
| Capability | CAP-DAU |
| Acceptance criteria | SYS-DAU-001 (blocks), SYS-DAU-002 (variables), SYS-DAU-003 (recipients), SYS-DAU-004 (templates), SYS-DAU-005 (documents) |

## Contracts

This module communicates with other modules **only** through versioned schemas in
`packages/contracts` (API/event contracts). It never imports another module's internal
code and shares no database (SYS-ARCH-002).

## Architecture

Hexagonal (ports & adapters), per SYS-ARCH-003 / SYS-ENG-001:

- `src/domain` — pure block model, variable substitution, recipient roles, template and
  authored-document entities; no I/O, no framework imports.
- `src/application` — `AuthoringService`: template CRUD, create-from-template,
  save-as-template, content/recipient/value updates, and render orchestration.
- `src/ports` — outbound ports (`TemplateRepo`, `AuthoredDocumentRepo`, `PdfRenderer`,
  `Clock`, `IdGenerator`).
- `src/adapters` — in-memory fakes back the unit tests; durable mtime-aware JSON stores
  back production; `PdfLibRenderer` renders blocks to PDF with `pdf-lib` (browserless — no
  headless Chromium, and no React runtime, so it works inside the Next server). Frameworks
  live only in adapters (SYS-ENG-002).

The dependency direction (adapters → application → domain) is enforced in CI by
dependency-cruiser (`pnpm depcruise`).

## Testing

```bash
pnpm --filter @email-platform/doc-authoring test:unit
```

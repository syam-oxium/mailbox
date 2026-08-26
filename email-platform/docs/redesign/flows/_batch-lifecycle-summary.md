# Batch summary — Document lifecycle, automation, versioning, templates, export/present

Covers: Send-a-document, Turning-on-auto-reminder, Setting-up-renewal-date, Downloading-a-document, Present-document, Restoring-document-version, Converting-document-to-template, Transferring-document-data. (All frames show a dark "curated by Mobbin" capture footer — not product UI.)

## 1. The send pipeline

Sending is a gated pipeline, not a form submit:

1. **Recipients exist** — avatar strip `sender / recipients` in the top bar with `Manage`; roles per person: Signer (red label) or CC; recipient groups supported.
2. **Channel choice** — green `Send ▾` split button opens "Send document via": `Email / Text (SMS)`, `Link`, `Sign in person`.
3. **Field-assignment gate** — toolbar progress bar + "You have 1 unassigned field" tooltip + ▲▼ field stepper + `Assign all`; each field carries a floating black toolbar (`15 | Assign | duplicate/link/properties/delete`) whose Assign popover lists recipients (with role tags) and inline `Add recipient` / `Add recipient group`.
4. **Payment gate** (when a payment element exists) — "Assign a payer" modal (`Cancel`/`Configure`) → Payment panel: CONNECT PAYMENT GATEWAY (Stripe, Authorize.net, Square, QuickBooks Payments, PayPal — hover reveals blue `Connect ↗`), `$0.00 PandaDoc Fee ⓘ`, HELP TOPICS links, `Remove payment app`.

Document header state throughout: `● Draft • $0.00/SGD 0.00 • All documents • Updated …`, `DOCUMENTS` pill, pages count. Lifecycle statuses implied by copy: **Draft → Sent → Viewed → Completed / Expired** ("until a document is completed or expired", "Expire sent document in 60 days", "If sent today, it will expire on Jun 21, 2024", renewal "months from document completion date").

## 2. Post-send automation (Info → Settings)

The ⓘ **Info panel** (tabs `Details | Latest activity | Settings`) is the automation dashboard; every setting renders as a human sentence and opens a dedicated modal on click:

- **EXPIRATION** — "Expire sent document in 60 days." + computed preview date.
- **AUTO REMINDERS** — modal: master toggle "Turn on/off auto reminders"; Delivery method (Email | Text (SMS)); First reminder "Send in [5] days"; optional "Repeat reminders" → "Every [7] days"; `Cancel/Apply`; success toast "Auto reminder settings have been saved."; summary becomes "Send first reminder in 5 days via email, … every 7 days until the document is completed or expired."
- **RENEWAL** — modal: RENEWAL DATE radios `Not set` | `[12] months from document completion date` | `[12] months from specific date [April 22nd, 2024]` with live resolved preview "Renewal date is: April 22nd, 2025"; NOTIFICATION EMAIL checkbox "Notify document owner [90] days before renewal." Renewal notifies the **owner** (internal), unlike reminders (signers).
- Also listed: **DOCUMENT SEQUENCE** ("No sequence applied"), **RECIPIENT VIEW LANGUAGE** ("English (United States)"), **TAGS** (add-a-tag input).

Reminder model: `{enabled, channel, firstAfterDays, repeatEveryDays?}` — terminates on Completed/Expired. Renewal model: `{mode, months, specificDate?, resolvedDate, notifyOwnerDaysBefore?}`.

## 3. Versioning

- Entry: ⋮ menu → **Version history**; full-screen route with `← Back`, centered version timestamp, read-only snapshot preview, `1 of 1 document` bundle stepper.
- Right timeline: day groups (`TODAY`), rows = bold date + time + author (`Jane Doe`), `Current version` tag on head; snapshots are automatic and frequent (8 within a day).
- Selecting a row previews it; a restore (history) icon appears on selected non-current rows; confirm modal "Restore this version — Are you sure? Your current document will be restored to the version from Apr 22, 2024, 3:19 PM" with **blue** `Restore`.
- **Append-only restore**: creates a new head "Current version • Restored from Apr 22, 2024, 3:19 PM"; no history is deleted. The versioning subsystem uses blue accents vs the editor's green.

## 4. Templates & data transfer

- **Convert to Template** (⋮ menu, instant): creates `<name> template` in `All templates`; template editor signals mode via blue `TEMPLATES` pill, dotted-grid canvas, no lifecycle status, primary CTA `Use this template`, roles (`RO`, `Role 1`) instead of people, extra `Smart content` block and automation (lightning) rail icon. Field assignees are polymorphic: Recipient | Role.
- **Transfer data to** (⋮ menu): wizard modal — (1) `New document` template picker (`My templates`/`Shared templates` tabs, `Recent` list: New Template; Website Development Proposal & Agreement; Sample Sales Quote; Sample Invoice; Start exploring here! (Product guide); Sample Sales Proposal); (2) `Assign people to roles` (Client/Sender comboboxes with contact typeahead, `Add new contact`, `Add <query>`, `Assign to me`; transferred CC chips + `Remove all CC recipients`); (3) `Start editing` → opens the new Draft with variables pre-resolved (`Jessica Smith` filled; `[Client.Company]` still a highlighted token).
- Variables are entity-scoped tokens (`[Client.FirstName]`, `[Client.Company]`, sender values) rendered as yellow chips until resolved.

## 5. Export & present

- **Download**: ⋮ menu → `Download ›` → `Download as .pdf` / `Download as .docx`; async server generation (toast "Generating DOCX file..." with spinner, bottom-left); multi-file bundles trigger the "Allow multiple file downloads" explainer modal (`Got it`) about the browser's Allow prompt. `Layout setup: US Letter` and `Print` sit in the same menu group.
- **Present/preview**: eye icon toggles a clean full-width recipient-fidelity view — toolbar row, icon rail, panels, page cards and token highlights all removed; top action bar persists. Same renderer family serves presentation, version previews, and export.

## 6. Rebuild checklist (cross-flow invariants)

- One top bar everywhere: title + type pill + status sentence; avatar chips with per-person hue reused in field toolbars, popovers, tokens, and role selectors.
- Right sidebar is a swappable panel host (Content / Payment / Info) beside a persistent icon rail; blocks & fillable-field tiles form the Content grid (Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break [, Smart content in templates] / Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp).
- Settings = summary sentence rows → modals with `Cancel`/`Apply` and progressive disclosure; confirmations via dark toasts.
- Menus: single ⋮ kebab groups meta / collaboration / data ops / output / destructive (Delete last).
- Store structured rules and generate the sentences; keep version history append-only; treat templates and documents as sibling entities sharing the block model.

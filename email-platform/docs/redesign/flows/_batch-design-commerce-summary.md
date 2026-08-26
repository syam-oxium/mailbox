# Batch summary — Design/Theming, Page Layout, and Pricing/Payments/Attachments

Covers 7 flows: Changing-document-theme, Saving-a-theme, Deleting-a-theme, Changing-layout-setup, Changing-currency, Adding-a-payment-extension, Adding-an-attachment-from-Google-Drive. All captured in the PandaDoc document editor on the document "JDMobbin Contract".

## 1. The design/theming system

**Architecture.** Every document references one **theme** — a reusable, workspace-scoped style bundle. The Design panel (palette icon in the right icon rail) is the single surface, with a two-level stack: Design root (current theme + style sections) ⇄ Themes list (browse/search/create/apply/delete).

**Theme contents** mirror the Design root's section tree exactly, which is the schema to rebuild:
- **COLORS** → `Theme color` (single accent swatch: black on Basic, blue on Modern).
- **TYPOGRAPHY** → `Headings`, `Text` (drill-in sub-panels).
- **TABLES** → `Table`, `Pricing table`, `Table of contents`.
- **PAGE** → `Background`, `Header and Footer`.

**Built-ins vs custom.** Three system themes (Basic — black sans, Classic — red serif, Modern — blue rounded sans) are non-deletable; user themes (e.g. "JDMobbin Theme") expose a kebab menu (Save as new / Delete). Every theme card shows a live typography preview: "Aa" in the theme's heading font/color plus rule strokes for body text.

**Dirty-state model (the key mechanic).** Editing design settings while a theme is applied puts the document into a **"Changes made"** state — a per-document override diff on top of the referenced theme. This state drives three things: the subtitle on the theme card, the appearance of the solid-green **"Save as new"** button, and a **discard-confirmation dialog** ("Apply new theme? … your unsaved changes in the Basic theme will be discarded.") when switching themes.

**Lifecycle flows.**
- *Apply*: Themes list → hover a card → live canvas preview + inline green **Apply** button → (confirm if dirty) → panel pops to root, theme-color swatch updates, toast "Theme applied."
- *Save as new*: modal titled "Save as new" ("Changes will be saved to your new theme. Your current theme will remain unchanged."), name prefilled `"<name> copy"`, Save → new theme entity, document re-pointed, dirty flag cleared, toast "Theme saved as new."
- *Delete*: card kebab → Delete (red on hover) → dialog "Delete theme? If you delete this theme, its styles will remain applied to documents. This action cannot be undone." → hard delete, list reflows, **documents keep their rendered styles** — proof that documents embed a resolved style snapshot and the theme reference is only for editing/sync.

## 2. The page-layout system

Layout is **document geometry, deliberately separate from themes**. Entry: top-bar kebab (⋮) menu row **"Layout setup"** (which previews the current value, "US Letter", inline). The panel has three controls:
- **ORIENTATION** — select (Portrait observed).
- **PAGES SIZE** — preset select with name + dimensions: **US Letter 8.5"×11"**, **A4 8.27"×11.69"**, **Slide 7.5"×13.333"** (the Slide preset covers deck-style documents). Current row shows a green check.
- **MARGINS** — a miniature page schematic with four inline-editable inch values at their physical sides (observed defaults 0.68 top/bottom, 0.53 left/right).

Changes apply instantly (canvas reflow, repagination, autosave) with no confirmation. Model: `{ orientation, pageSize: preset, margins: {top,right,bottom,left} }` per document.

## 3. Pricing, payments, and attachments extensions

**Document value & currency.** The top-bar meta shows `status • value` ("Draft • SGD 0.00"); clicking the value opens the **Document value** panel: CURRENCY select (pinned popular currencies + full ISO list, `CODE + name` rows), SOURCE radios (**Custom amount** vs **Document total** — the latter sums pricing tables/quotes, with a nudge linking to the content block builder when none exist), a live summary row, and a **`Document.Value`** merge variable. Choosing a currency different from the workspace default surfaces a warning that the doc will not appear in Dashboard/Reporting. Currency changes reformat (SGD 0.00 → $0.00) but never convert amounts.

**Extensions system.** The apps-grid rail icon opens an **Extensions** catalog ("READY TO ACTIVATE") of one-click add-ons: **Payment**, **HubSpot**, **Pipedrive**, **Profit margin**, **Netsuite**, **Greenhouse**, … Two families: native computed features (Payment, Profit margin) and CRM/ATS links ("Link your document to a Deal/Vendor/Candidate … and import data"). Activating an extension (a) persists per document, (b) injects its own icon into the right rail (green $ for Payment), (c) opens a dedicated settings panel, (d) fires a toast ("You have successfully added Payment app.").

**Payment extension.** Panel copy: "Your customers will receive a payment request when they sign your document." — payment is bound to the signing lifecycle and draws its amount from the document-value/pricing model. CONNECT PAYMENT GATEWAY list: **Stripe, Authorize.net, Square, QuickBooks Payments, PayPal**; fee line "$0.00 PandaDoc Fee ⓘ"; HELP TOPICS external links (Set up Payment / Recurring charges / Customer perspective); gray **"Remove payment app"** uninstall.

**Attachments.** The paperclip rail panel stores supporting files ("All attachments will be stored here and can be downloaded."), grouped **ATTACHED BY SENDER** (recipient uploads arrive via the "Collect files" field). "Add attachment" opens the universal file-picker modal — left rail (Pages / Upload file / LIBRARY: My content, Shared with me, Made by PandaDoc / MEDIA: Image Library, Canva), dashed dropzone + "Select file", and bottom source tabs: local, **Google Drive, Dropbox, Box, OneDrive**. Limits: **10 files per document, 50 MB each**. The Drive tab embeds a mini Drive browser (account name, Disconnect link, My Files/Shared/Starred/Team drives/Search, TITLE/SIZE table); picking a file imports a converted copy (Google Sheet → .xlsx) and renders it both in the panel and in a visible **ATTACHMENT** section under the document pages. First use auto-activates the "Attachments app" (same registry as extensions).

## 4. Cross-cutting UI grammar (rebuild checklist)

- **Right sidebar** = icon rail (+ Content, people, variables, fields, palette/Design, form, [extension icons], link/Attachments, apps/Extensions) + a 360–400px panel; active icon gets a blue tint + indicator bar. Some panels (Layout setup, Document value) replace the whole rail area.
- **Panels**: 18px semibold header + ×, 11px uppercase gray section labels, 40px controls, chevron drill-in rows.
- **Buttons**: solid green primary → tinted-green soft primary ("Add attachment") → green-text outline tertiary ("Choose another theme", "Create new") → gray secondary (Cancel/Remove) → red destructive only for irreversible theme deletion.
- **Confirmations**: floating anchored cards (not scrimmed modals) for apply/delete guards; centered modals for create/name flows and file picking.
- **Toasts**: dark charcoal bottom-center bar, green circled check, message + Dismiss/×, for every successful mutation ("Theme applied." / "Theme saved as new." / "You have successfully added Payment app." / "…added the Attachments app.").
- **Autosave everywhere**: the "Updated … ago" timestamp is the only save indicator; no explicit save buttons outside modals.

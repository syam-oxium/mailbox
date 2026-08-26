# Flow: Saving a theme (4 frames)

Source folder: `pandadoc-flows/Saving-a-theme/` — frames `PandaDoc Web Saving a theme 0.png` … `3.png`.

## 1. Purpose

The user has customized the design of a document whose applied theme ("Basic") is now in a **"Changes made"** (dirty) state. Using **"Save as new"** in the Design panel, they persist those customizations as a brand-new reusable theme, name it via a modal ("Basic copy" default → renamed "JDMobbin Theme"), and the document is thereafter bound to the newly created theme. The original "Basic" theme is left untouched.

## 2. Frame-by-frame narrative

### Frame 0 — Design panel with dirty theme ("Basic / Changes made")
- The Design panel (right sidebar) is open at its root. Panel content:
  - Header **"Design"** + `×`.
  - **THEME** label, then the theme card: **"Basic"** with subtitle **"Changes made"**, kebab (⋮) top-right, and a black **"Aa"** typography preview above thick/thin rule strokes.
  - Solid-green full-width button **"Save as new"** — the flow's entry point.
  - Green text button **"Choose another theme"**.
  - **COLORS**: "Theme color" row with **black** circular swatch.
  - **TYPOGRAPHY**: "Headings ›", "Text ›".
  - **TABLES**: "Table ›", "Pricing table ›", "Table of contents ›".
  - **PAGE**: "Background ›", "Header and Footer ›".
- Document canvas: "JDMobbin Contract", **2 pages**, black square logo with white M, black H1 **"JDMobbin Web Design Agreement"**, yellow-highlighted token **"[Client Address]"**, YouTube video block ("Going down a curved hill"). Top-bar meta: "Draft • SGD 0.00 • All documents • Updated less than a minute ago". Collaborators JD/JS/JS + "Manage", "+ Invite", green "Send ▾".

### Frame 1 — "Save as new" modal with default name
- **User action:** clicked **"Save as new"**.
- A centered modal dialog (white, rounded, drop shadow, ~640px wide) overlays the canvas:
  - Title: **"Save as new"** (bold, left-aligned) with `×` close at top-right.
  - Body copy (two lines): **"Changes will be saved to your new theme."** / **"Your current theme will remain unchanged."**
  - A single text input, light-gray fill with darker bottom border, prefilled with the default name **"Basic copy"** (derived from current theme name + " copy").
  - Footer: **"Cancel"** (light-gray secondary, left) and **"Save"** (solid green primary, right).
- Background changes worth noting (this frame comes from a slightly later editing session): document meta now reads **"$0.00"** (USD) instead of "SGD 0.00", page count shows **"3 pages"**, the H1 is rendered on one line, and the top bar shows an extra **"T5"** avatar followed by a "/" separator before JD/JS/JS. The icon rail also shows a green **$** (payment) icon in place of one gray icon — evidence that a payment extension has been added by this point in the capture session. These do not affect the theme flow.
- The Design panel remains visible to the right of the modal, unchanged (Basic / Changes made, Save as new, etc.).

### Frame 2 — Renaming the theme in the modal
- **User action:** cleared the input and typed a custom name.
- The modal is identical except the input now contains **"JDMobbin Theme"**.
- Everything else is unchanged (same title, copy, Cancel/Save buttons).

### Frame 3 — Theme saved; document now on "JDMobbin Theme"
- **User action:** clicked **"Save"**.
- The modal closes. The Design panel's THEME card now reads **"JDMobbin Theme"** (kebab ⋮ still top-right) with the same black "Aa" preview — the saved theme captures the customized styles.
- The card no longer shows "Changes made"; consequently **"Save as new" is gone** and only **"Choose another theme"** remains beneath the card.
- **COLORS → "Theme color"** still shows the black swatch (theme color captured as-is).
- A dark **toast** appears bottom-center: green circled check icon + **"Theme saved as new."** + **"Dismiss"** button.
- Document canvas is unchanged visually (same styling — saving does not restyle anything, it just snapshots the current design).

## 3. Exhaustive UI inventory

### Top bar
- Left: ☰; **"JDMobbin Contract"** + gray chip **"DOCUMENTS"**; sub-line: status dot + **"Draft"** • **"SGD 0.00"** (frame 0) / **"$0.00"** (frames 1–3) • folder icon **"All documents"** • "Updated less than a minute ago" / "Updated 1 minute ago" (frames 1–2).
- Right: avatar stack (frames 1–3: **T5** / **JD JS JS**), **"Manage"**, **"+ Invite"**, **"Send ▾"** (green), eye icon, comment bubble, info "i", kebab ⋮, **"? Need help"**, avatar **JD**.

### Editor sub-bar
- Page-copies icon + badge "1"; **"+ Document"**; undo/redo; right: **"Editing ▾"** mode chip (pencil icon, pale-green).

### Canvas header
- "JDMobbin Contract" (bold), **"2 pages"** (frame 0) → **"3 pages"** (frames 1–3), center `+`, right `…`.

### Right icon rail
- Frames 0: `+` (blue circle), people, variables, frame-field icon, **palette (active, blue + indicator bar)**, doc-signature icon, link, apps-grid.
- Frames 1–3: same but a green **$** circle icon appears (payments/pricing extension icon) mid-rail — an installed extension adds an icon to the rail.

### Design panel (root)
- Header **"Design"** + `×`.
- **THEME** section: theme card (name bold 16px; optional gray subtitle "Changes made"; kebab ⋮; "Aa" preview + rule strokes).
- **"Save as new"** — solid green, full width (dirty state only).
- **"Choose another theme"** — bordered text button, green label, full width.
- **COLORS**: "Theme color" + right-aligned filled circle swatch (black).
- **TYPOGRAPHY**: "Headings ›", "Text ›".
- **TABLES**: "Table ›", "Pricing table ›", "Table of contents ›".
- **PAGE**: "Background ›", "Header and Footer ›".

### "Save as new" modal
- Title: **"Save as new"**; `×` close.
- Copy: **"Changes will be saved to your new theme. Your current theme will remain unchanged."** (rendered on two lines).
- Text input: full-width, light-gray background, single line; default value **"Basic copy"**; edited value **"JDMobbin Theme"**.
- Buttons: **Cancel** (gray fill, dark text) / **Save** (green fill, white text). Modal corners ~8px radius; buttons bottom-left and bottom-right respectively.

### Toast (frame 3)
- Bottom-center dark charcoal bar: green check-in-circle + **"Theme saved as new."** + **"Dismiss"**.

### Misc
- Floating circular chat button (dark green, white chat glyph) bottom-right with small dismiss `×` (frames 1–3).

## 4. Interaction & motion details

- "Save as new" opens a **modal** (screen-centered, with dimmed/plain overlay covering the canvas but not the right panel area) rather than an inline rename.
- The name input is prefilled with `"<current theme name> copy"` and fully editable; user replaces it wholesale.
- Save = create-new-theme operation: snapshots current document design (theme base + local overrides) into a new theme entity, re-points the document at it, clears the dirty flag, closes the modal, pops a "Theme saved as new." toast.
- Cancel / `×` abandons with no changes.
- After save, the panel's action area collapses from two buttons to one ("Choose another theme"), signaling a clean state.

## 5. Visual design notes

- Modal: white card, ~8px radius, generous 24–32px padding, title ~20px semibold, body 14–15px gray-800, input 40px tall with subtle underline emphasis, right-aligned primary button.
- Theme card preview always renders in the theme's actual heading font/color ("Aa" ~40px + two rule strokes for body/paragraph representation).
- Green = single accent color for all primary actions (Save as new, Save, Send); secondary buttons are neutral gray fills; tertiary are green-text outline buttons.
- Toast style matches the rest of the product: dark bar, icon + message left, action right.

## 6. Data-model implications

- **Save-as-new** is non-destructive: `POST /themes` with the merged style payload (base theme + document overrides), then `document.themeId = newTheme.id`, `document.themeOverrides = {}` (dirty flag cleared). The source theme is never mutated — exactly what the modal copy promises.
- Theme name defaults to `"{sourceName} copy"`, uniqueness not enforced visibly; user-editable at creation time.
- Theme entity must capture at minimum: theme color, heading typography, text typography, table styles, pricing-table styles, TOC styles, page background, header/footer settings (the panel's full section tree).
- The dirty state ("Changes made") is tracked per document against the referenced theme; saving or switching are the only exits from it (plus presumably manual revert).
- The toast + subtitle change indicate the operation is synchronous-ish and optimistic in UI.

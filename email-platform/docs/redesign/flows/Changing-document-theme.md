# Flow: Changing document theme (6 frames)

Source folder: `pandadoc-flows/Changing-document-theme/` — frames `PandaDoc Web Changing document theme 0.png` … `5.png`.

## 1. Purpose

The user opens the document editor's **Design** panel, browses the list of saved **Themes** (Basic / Classic / Modern), and applies a different theme to the current document. A theme instantly restyles the whole document (heading color/font, text, tables, page background, etc.). Because the current theme ("Basic") has unsaved local modifications, PandaDoc interposes a confirmation dialog warning that those unsaved changes will be discarded before the new theme is applied. The flow ends with a "Theme applied." success toast and the Design panel now rooted on the new theme ("Modern").

## 2. Frame-by-frame narrative

### Frame 0 — Editor with the Content panel open (starting state)
- The document editor shows the document **"JDMobbin Contract"** on a light-gray canvas. The right-hand sidebar shows the **Content** panel (the block/field palette) — this is the default panel bound to the `+` (plus-in-circle) icon at the top of the icon rail.
- The page contains: a black square logo (white "M" mark), the H1 **"JDMobbin Web Design Agreement"** in black text, and an embedded YouTube video block titled "Going down a curved hill" with a red play button, "Watch Later" and "Share" chips, and a "Watch on YouTube" badge.
- No action has happened yet; this frame establishes where the user starts (Content tab active) before switching to the Design tab.

### Frame 1 — Design panel opened (Theme root view)
- **User action:** clicked the **palette icon** (🎨, fifth icon in the right icon rail). The rail icon is now shown in blue/active state with a vertical indicator bar.
- The right panel header now reads **"Design"** with an `×` close button.
- Panel content (top to bottom): section label **THEME**; a **theme card** titled **"Basic"** with subtitle **"Changes made"** and a kebab (⋮) menu at its top-right; inside the card a large typography preview — "Aa" glyphs plus three horizontal rule strokes (thick + thin lines) rendered in black, representing the theme's heading/text styles; a full-width solid-green primary button **"Save as new"**; a full-width text/outline button **"Choose another theme"** (green text).
- Below the theme card: section **COLORS** with row **"Theme color"** and a black filled circle swatch on the right; section **TYPOGRAPHY** with drill-in rows **"Headings ›"** and **"Text ›"**; section **TABLES** with rows **"Table ›"**, **"Pricing table ›"**, **"Table of contents ›"**; section **PAGE** with rows **"Background ›"** and **"Header and Footer ›"**. Every row has a right-chevron affordance (drill into sub-panel).
- In the document canvas a highlighted variable token **"[Client Address]"** (yellow highlight) is now visible under the title. Top bar now also shows collaborator avatars **JD, JS, JS** and a **"Manage"** button (people icon) left of "Invite".
- The card's "Changes made" subtitle means the document's design deviates from the stored "Basic" theme — this is what later triggers the discard warning, and it is why **"Save as new"** is being offered.

### Frame 2 — Themes list panel
- **User action:** clicked **"Choose another theme"**.
- The panel slides to a second-level view titled **"Themes"** with a **back chevron (‹)** on the left of the header and `×` on the right.
- Contents top-to-bottom: a **search input** with magnifier icon and placeholder **"Search..."** (focused, caret visible); a full-width button **"Create new"** (green text, bordered); then a vertical list of theme cards:
  1. **"Basic"** — subtitle **"Changes made"**, black "Aa" typography preview + black rule strokes. The card has a **green outline** marking it as the currently applied theme.
  2. **"Classic"** — preview shows two capital-A glyphs ("AA") in **red serif** styling with black rule strokes underneath.
  3. **"Modern"** — preview shows **"Aa"** in **blue rounded sans-serif** with black rule strokes underneath.
- Each card = white background, 1px light-gray border, rounded corners, name top-left in bold dark text, preview area below.
- Document canvas is unchanged (title still black).

### Frame 3 — Hovering "Modern" shows Apply + live preview
- **User action:** hovered (or selected) the **Modern** theme card.
- The Modern card now has a **green outline**, and a solid green **"Apply"** button appears inside the card's bottom-right corner (hover-revealed action).
- Simultaneously the document canvas **live-previews the Modern theme**: the H1 "JDMobbin Web Design Agreement" is now rendered in the Modern theme's **blue** heading color/typeface. The `[Client Address]` token is still highlighted yellow. This demonstrates non-destructive hover preview before committing.
- Basic card still shows "Changes made" but no longer carries the selected outline emphasis (selection emphasis has moved to Modern).

### Frame 4 — "Apply new theme?" confirmation dialog
- **User action:** clicked **"Apply"** on the Modern card.
- A floating confirmation dialog (white card with shadow, anchored over the lower-right of the canvas near the panel) appears:
  - Title: **"Apply new theme?"** (bold, ~18px) with an `×` close icon top-right.
  - Body: **"If you apply a new theme, your unsaved changes in the Basic theme will be discarded."** — the word **"Basic"** is bold.
  - Footer buttons: **"Cancel"** (light-gray filled secondary, left) and **"Apply"** (solid green primary, right).
- This dialog only appears because the current theme has unsaved modifications ("Changes made"); applying from a pristine theme would presumably skip it.
- Top bar timestamp now reads "Updated 1 minute ago". The themes list behind the dialog is partially covered.

### Frame 5 — Theme applied; Design root shows "Modern"
- **User action:** clicked **"Apply"** in the dialog.
- The panel returns to the root **"Design"** view. The THEME card now reads **"Modern"** (no "Changes made" subtitle — the doc matches the stored theme) with kebab menu, and its preview shows the blue "Aa". Below the card there is now only **"Choose another theme"** (the "Save as new" button is gone, since there are no unsaved changes to save).
- **COLORS → "Theme color"** swatch is now a **blue circle** (was black under Basic).
- The remaining sections are unchanged in structure: TYPOGRAPHY (Headings ›, Text ›), TABLES (Table ›, Pricing table ›, Table of contents ›), PAGE (Background ›, Header and Footer ›).
- A **toast/snackbar** appears bottom-center over the canvas: dark charcoal pill, green check icon in a circle, text **"Theme applied."**, and a **"Dismiss"** button (white text on slightly lighter dark rectangle) on the right.
- The document keeps the blue Modern heading styling.

## 3. Exhaustive UI inventory

### Global top bar (identical across frames)
- Left: hamburger menu (☰); document title **"JDMobbin Contract"** (bold) with a gray chip label **"DOCUMENTS"**; second line: gray status dot + **"Draft"** • **"SGD 0.00"** (document value in currency) • folder icon + **"All documents"** • **"Updated less than a minute ago"** (becomes "Updated 1 minute ago" in frame 4).
- Right: collaborator avatar stack (**JD**, **JS**, **JS** — circular initial badges, frames 1–5) + **"Manage"** (people icon button); **"+ Invite"** button (person-plus icon, white bg, bordered); **"Send"** solid-green split button with dropdown caret; eye icon (preview); speech-bubble icon (comments); "i" info icon; vertical kebab (⋮); **"? Need help"** with circled question mark; user avatar **"JD"** (orange circle).

### Editor sub-bar
- Left: page-stack icon with badge **"1"**; **"+ Document"** button; undo (↶) and redo (↷) arrows (redo disabled/gray).
- Right: **"Editing"** dropdown button (pencil icon, light-green tint background, dropdown caret) — the mode switcher.

### Canvas header
- **"JDMobbin Contract"** (bold, ~20px), below it **"2 pages"** (gray). Centered `+` icon button (add page/content between sections) and right-aligned `…` overflow.

### Right icon rail (top→bottom; ~28px gray icons)
1. `+` in filled blue circle — Content palette (active in frame 0).
2. People/recipients icon.
3. Variables icon (letter tiles).
4. Fields-in-frame icon.
5. **Palette icon — Design (active frames 1–5, shown blue with left indicator bar).**
6. Signature/approvals icon.
7. Link/chain icon.
8. Add-apps/grid icon.

### Content panel (frame 0 only)
- Header "Content" + `×`.
- Section **BLOCKS** — 2-column grid of bordered tiles, each label + line icon: **Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break**.
- Section **FILLABLE FIELDS FOR** — search select: magnifier icon + placeholder **"Start typing name or email"** + caret.
- Field tiles grid: **Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp**.
- Floating chat bubble button (dark green circle, bottom-right) with small `×` above it.

### Design panel — root (frames 1, 5)
- Header **"Design"** + `×`.
- **THEME** section label (small caps gray).
- Theme card: name (bold), optional subtitle **"Changes made"** (gray), kebab ⋮ top-right, typography preview ("Aa" + two/three rule strokes in theme colors).
- Buttons: **"Save as new"** (solid green, only when changes exist) and **"Choose another theme"** (green text button).
- **COLORS**: row "Theme color" + circular color swatch (black for Basic, blue for Modern).
- **TYPOGRAPHY**: rows "Headings", "Text" (chevrons).
- **TABLES**: rows "Table", "Pricing table", "Table of contents" (chevrons).
- **PAGE**: rows "Background", "Header and Footer" (chevrons).

### Themes list panel (frames 2–4)
- Header: back ‹, title **"Themes"**, `×`.
- Search field ("Search...").
- **"Create new"** button (full width, green text).
- Theme cards: **Basic** ("Changes made"), **Classic**, **Modern** — name, preview, green outline on current/hover, hover-revealed **"Apply"** green button (bottom-right inside card).

### Confirmation dialog (frame 4)
- Title **"Apply new theme?"**; body **"If you apply a new theme, your unsaved changes in the Basic theme will be discarded."**; buttons **Cancel** (gray) / **Apply** (green); `×` close.

### Toast (frame 5)
- Dark pill, bottom-center: green circled check + **"Theme applied."** + **"Dismiss"** action.

## 4. Interaction & motion details

- Panel navigation is a two-level stack: Design (root) → Themes (list), with back-chevron navigation; the header title swaps ("Design" ⇄ "Themes").
- Theme cards live-preview on hover: the document canvas restyles immediately when hovering "Modern" (frame 3 shows the blue heading before Apply is clicked). Preview is reverted if the user moves off / cancels.
- The **Apply** button is hidden until hover/selection of a non-current theme card.
- Guard rail: applying a theme while the current theme has unsaved edits raises the discard-confirmation dialog; Cancel keeps everything, Apply commits and discards local design overrides.
- On success: panel pops back to Design root, theme card swaps to the new theme, theme-color swatch updates, and a dismissible toast confirms.
- The "Save as new" button only renders while the theme is in the "Changes made" (dirty) state.

## 5. Visual design notes

- Panel width ≈ 360px, white background, 1px left border. Section labels are 11–12px uppercase gray with letterspacing. Rows are ~44px tall with 16px side padding and right-aligned chevrons.
- Theme cards: white, 1px `#E0E0E0` border, ~6px radius; selected state = 2px green (#2E7D32-ish PandaDoc green) outline. Preview area shows "Aa" at ~40px in the theme's heading font & color plus rule strokes representing body text.
- Primary buttons: PandaDoc green (#3D8158 approx), white text, ~6px radius. Secondary: light gray fill. Tertiary/text buttons: green text on white with border ("Choose another theme", "Create new").
- Toast: near-black (#2B2B2B) rounded bar with white text and a lighter inset "Dismiss" button, green check-in-circle icon at left.
- Modern theme heading font is a rounded geometric sans in medium blue; Classic preview is a red serif "AA"; Basic is black sans "Aa".

## 6. Data-model implications

- **Theme entity**: `{ id, name, colors: { themeColor }, typography: { headings: {font, size, color…}, text: {...} }, tables: { table, pricingTable, tableOfContents }, page: { background, headerFooter } }` — exactly mirroring the panel's section tree (COLORS / TYPOGRAPHY / TABLES / PAGE).
- **Document ↔ theme relation**: a document references one theme (`themeId`) plus an optional **local override diff** ("Changes made" state). Overrides live on the document until either (a) "Save as new" materializes them into a new theme entity, or (b) applying another theme discards them (after confirmation).
- Themes are workspace-level, reusable across documents (hence a searchable list and "Create new").
- The dirty flag drives three UI behaviors: "Changes made" subtitle, presence of "Save as new", and the discard-confirmation dialog on switching.
- Theme application is a document-level mutation that re-renders all styled blocks; it also updates the document's `themeColor` used by accents/swatches.
- Toast confirms an async apply operation; document `updatedAt` refreshes ("Updated less than a minute ago").

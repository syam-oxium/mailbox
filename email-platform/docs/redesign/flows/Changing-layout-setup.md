# Flow: Changing layout setup (4 frames)

Source folder: `pandadoc-flows/Changing-layout-setup/` — frames `PandaDoc Web Changing layout setup 0.png` … `3.png`.

## 1. Purpose

The user opens the document's page-layout settings (orientation, page size, margins) via the top-bar kebab (⋮) overflow menu's **"Layout setup"** entry, then changes the page size from **US Letter (8.5" × 11")** to **A4 (8.27" × 11.69")** using a dropdown. The canvas re-renders at the new page proportions immediately.

## 2. Frame-by-frame narrative

### Frame 0 — Document overflow menu open (entry point)
- **User action:** clicked the vertical kebab (⋮) in the top bar (between the info "i" icon and "? Need help").
- A wide white dropdown menu appears below the top bar, right-aligned, layered over the right panel (Content panel visible at its edges behind it). Menu items top→bottom, each with a left gray line icon; separators split groups:
  1. **"Settings"** — gear icon, right-chevron **›** (submenu).
  2. **"Workflow"** — flow icon.
  3. **"Version history"** — clock-with-arrow icon.
  4. **"Resolved comments/suggestions"** — comment-check icon.
  — separator —
  5. **"Collaborate"** — no icon (indented text).
  — separator —
  6. **"Transfer data to"** — no icon; right-aligned gray **ⓘ** info icon.
  — separator —
  7. **"Convert to Template"** — no icon.
  — separator —
  8. **"Layout setup"** — page icon; right-aligned current-value hint **"US Letter"** (gray).
  9. **"Download"** — download-arrow icon, right-chevron **›** (submenu).
  10. **"Print"** — printer icon.
  — separator —
  11. **"Delete"** — trash icon.
- Note the menu previews the current page size ("US Letter") inline before the panel is even opened.
- Document header area now reads **"Agreement 1  JDMobbin Contract"** (a gray "Agreement 1" prefix before the bold title — the capture session renamed/segmented the doc); meta "Draft • $0.00 • All documents • Updated 1 minute ago"; **3 pages**. Canvas: black M logo, two-line H1 (a text-block frame with drag handle ⠿ is faintly visible around the title), `[Client Address]`, YouTube block. The Content panel's right column tiles (Image, Table, Quote builder, Page break, "…FIELDS FOR", "…Doe (you)" recipient dropdown, Text field/Signature/Initials/Date/Checkbox/Radio buttons/Dropdown/Card details/Collect files/Stamp) are partially visible behind the menu.

### Frame 1 — "Layout setup" panel open
- **User action:** clicked **"Layout setup"** in the menu.
- The right sidebar is replaced by a **"Layout setup"** panel (header + `×`; note: this panel has no icon-rail association — the rail is hidden while it is open). Contents:
  - **ORIENTATION** (section label) → full-width select showing **"Portrait"** with caret.
  - **PAGES SIZE** (section label) → full-width select showing **"US Letter"** on the left and **"8.5\" × 11\""** right-aligned in gray, with caret.
  - **MARGINS** (section label) → a schematic **page diagram**: a rectangle with inset dashed/thin guide lines, plus four editable numeric values placed around it, each shown above a short underline (inline-edit affordance): top **"0.68"**, left **"0.53"**, right **"0.53"**, bottom **"0.68"** (inches).
- Meta now "Updated 7 minutes ago". Canvas unchanged (still US Letter proportions).

### Frame 2 — Page-size dropdown open
- **User action:** clicked the **PAGES SIZE** select.
- A dropdown overlays below the select with three options, each a row "name (left) — dimensions (right, gray)":
  1. ✓ **US Letter** — **8.5" × 11"** (checkmark on the left, row text in green = current selection)
  2. **A4** — **8.27" × 11.69"**
  3. **Slide** — **7.5" × 13.333"**
- The margins diagram is partially covered by the open dropdown. Meta reads "Updated less than a minute ago".

### Frame 3 — A4 applied
- **User action:** clicked **"A4"**.
- The dropdown closes; the PAGES SIZE select now reads **"A4"** with right-aligned **"8.27\" × 11.69\""**.
- The **canvas page re-renders**: the sheet is slightly narrower/taller (A4 ratio) — the visible page edges move inward relative to frame 1, the title/logo block shifts accordingly, and a table's top edge becomes visible at the bottom of the viewport (content reflow). Orientation still "Portrait"; margins unchanged (0.68 / 0.53 / 0.53 / 0.68).
- No confirmation dialog and no toast — the change is applied instantly and autosaved ("Updated less than a minute ago").

## 3. Exhaustive UI inventory

### Overflow (kebab) menu — exact items in order
`Settings ›` · `Workflow` · `Version history` · `Resolved comments/suggestions` · — · `Collaborate` · — · `Transfer data to ⓘ` · — · `Convert to Template` · — · `Layout setup    US Letter` · `Download ›` · `Print` · — · `Delete`
- White sheet, ~8px radius, subtle shadow; rows ~40px; icons 20px gray; value hints and chevrons right-aligned.

### Layout setup panel
- Header: **"Layout setup"** (bold, ~18px) + `×` close (top-right). Panel width ≈ 400px, white.
- **ORIENTATION**: uppercase gray 11px label; select control (light-gray fill, 1px border, 40px tall, value "Portrait", caret right). (Only Portrait observed; presumably Landscape is the other option.)
- **PAGES SIZE**: same select style; composite value: left-aligned name ("US Letter" → "A4"), right-aligned dimension string ("8.5\" × 11\"" → "8.27\" × 11.69\"") in gray, caret.
- Page-size dropdown rows: checkmark column (✓ only on current, green), name, right-aligned dimensions; current row tinted green; white sheet with shadow.
- **MARGINS**: diagram of a portrait page (light gray rectangle ~130×170px) with inner margin guide lines; four numeric fields around it — top `0.68`, left `0.53`, right `0.53`, bottom `0.68` — each rendered as a small centered number with an underline (click-to-edit inline inputs). Units are inches (implied by the size strings).

### Chrome
- Top bar/meta/avatars/Send/etc. identical to sibling flows; document title area shows gray **"Agreement 1"** prefix + bold **"JDMobbin Contract"** in both the top bar and canvas header; "3 pages".
- The right icon rail is NOT visible while Layout setup is open (the panel replaces the full rail+panel area); closing it returns to the rail-based panels.

## 4. Interaction & motion details

- Entry: kebab menu → "Layout setup" (with live current-value hint in the menu row).
- The panel is document-scoped (not theme-scoped): orientation, page size, margins live outside the Design/theme system.
- Page size is a preset list (US Letter / A4 / Slide) with fixed dimensions — no custom size input observed. "Slide" (7.5" × 13.333") is a 16:9-ish landscape-deck preset, implying page size also drives presentation-style docs.
- Selection applies immediately: canvas reflows to the new geometry, page count may change due to reflow, autosave updates the timestamp; no confirm step, no toast.
- Margins are edited inline on the diagram (numbers with underline affordance); the diagram gives spatial context for which value is which side.

## 5. Visual design notes

- The panel follows the same visual grammar as Design: uppercase section labels, full-width 40px selects, gray-on-white.
- The margins widget is the one bespoke control: a miniature page schematic with the four values placed at their physical sides — clearer than four labeled inputs.
- Dropdown selected row uses green text + leading check, consistent with PandaDoc's green-accent selection language.
- The overflow menu mixes navigation (Settings, Version history), actions (Print, Delete), and state hints ("US Letter") — value-preview rows double as status indicators.

## 6. Data-model implications

- **Page-setup model (per document, possibly per section)**: `{ orientation: 'portrait' | 'landscape', pageSize: 'us_letter' | 'a4' | 'slide', margins: { top: 0.68, right: 0.53, bottom: 0.53, left: 0.68 } }` with sizes resolved from a preset table: `us_letter = 8.5×11in`, `a4 = 8.27×11.69in`, `slide = 7.5×13.333in`.
- Margins are stored in inches with two-decimal precision; defaults observed: 0.68 top/bottom, 0.53 left/right.
- Layout is orthogonal to themes (themes own colors/typography/table styles/background/header-footer; layout owns geometry) — rebuilders should keep these as separate sub-objects.
- Changing geometry triggers server-persisted autosave + full canvas reflow/pagination recompute.
- The kebab row's "US Letter" hint means the menu model reads the current document layout value for display.

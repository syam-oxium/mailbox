# Flow: Formatting text (10 frames)

Source: `pandadoc-flows/Formatting-text/PandaDoc Web Formatting text 0..9.png`

## 1. Purpose

The user formats text two ways: (a) **globally via the Design panel** — inspecting a theme, editing the Headings type styles (Heading 2: italic, line spacing) which restyle every matching block document-wide; and (b) **locally via the inline rich-text toolbar** — selecting a text block on canvas and switching its paragraph style from Heading 1 to Heading 2 through the style dropdown, which also offers pushing local changes back into the theme.

Document state throughout: 2 pages; page 1 shows a black logo image (top-left), the theme-styled blue Poppins heading "JDMobbin Web Design Agreement", a yellow-highlighted variable token `[Client Address]`, and a YouTube video block ("Going down on a curved hill"). Top bar now also shows collaborator avatars `JD JS JS` + `👥 Manage` button before Invite.

## 2. Frame-by-frame narrative

### Frame 0 — Design panel, "Theme applied." toast
- Right rail palette icon active (blue) → **Design** panel:
  - `Design` header + `×`.
  - `THEME` label; theme card: **Modern** (bold) + `⋮` kebab; large preview area with blue "Aa" and mock text lines; button **`Choose another theme`** (blue text, bordered).
  - `COLORS`: row `Theme color` + solid blue circle swatch (right).
  - `TYPOGRAPHY`: rows `Headings ›`, `Text ›` (chevrons right).
  - `TABLES`: rows `Table ›`, `Pricing table ›`, `Table of contents ›`.
  - `PAGE`: rows `Background ›`, `Header and Footer ›`.
- Canvas heading is already blue Poppins (theme applied); a **dark toast** overlays the video's bottom edge: green ✓ + **"Theme applied."** + `Dismiss` button (white-bordered).
- Cause: user applied the "Modern" theme just before this frame.

### Frame 1 — Headings sub-panel
- Clicked `Headings ›` → panel replaced by **Headings** sub-panel: `‹` back arrow, title **Headings**, `×`.
- `GENERAL` section (applies to all heading levels):
  - `Font` → value `Poppins ▾`
  - `Color` → blue circle swatch
  - `Text style` → three toggle buttons `B` `I` `U` (**B active** — dark background)
  - `Capitalization` → `None ▾`
  - `Line spacing` → `1.25 ▾`
  - `Text alignment` → 4 icon toggles (left active), center, right, justify
- Collapsed accordion rows: `HEADING 1 ⌄`, `HEADING 2 ⌄`, `HEADING 3 ⌄`, `HEADING 4 ⌄`, `HEADING 5 ⌄` (grey uppercase, hairline separators). Toast dismissed.

### Frame 2 — HEADING 2 expanded
- Clicked `HEADING 2` → chevron flips up; per-level controls:
  - `Color` → blue swatch
  - `Font size` → `24 ▾`
  - `Text style` → `B`(active) `I` `U`
  - `Capitalization` → `None ▾`
  - `Line spacing` → `1.25 ▾`
  - `Text alignment` → 4 toggles (left active)
  - `Auto-numbe…` (truncated "Auto-numbering") → `None ▾`
  - `Tiered numbers` → toggle switch (off, grey)
  - `Space before` → `0` + unit `px`
  - `Space after` → `0` + unit `px`
  - `BORDER` section label visible at the cut-off bottom.

### Frame 3 — Italic enabled on Heading 2
- Clicked `I` in HEADING 2's Text style → **B and I both active**. (Timestamp bumps to "less than a minute ago" — style saved immediately; no explicit Save button.)

### Frame 4 — Line spacing dropdown open
- Clicked HEADING 2's `Line spacing` select → value text `1.25` highlighted blue; white dropdown below with options top→bottom: `1`, `1.25` (highlighted/current), `1.5`, `2`.

### Frame 5 — Line spacing = 1
- Chose `1` → select now reads `1`. GENERAL's own line spacing remains 1.25 (per-level override wins).

### Frame 6 — Selecting the heading on canvas
- Clicked into the canvas heading ("JDMobbin Web Design Agreement", still Heading 1: blue, bold, 30, two lines) → block selected: caret in text, 1px outline, ⠿ drag handle at block's left, **green vertical line** along the text column's left edge (column indicator), dark 6-icon block toolbar floating above (insert, duplicate, comment, settings, lock, trash).
- Second app bar swaps to the text toolbar: `Heading 1 ▾ | Poppins ▾ | 30 ▾ | B(active) I U A̲ ⋯ | ≡(left active) ≡ ≡ ≡ | lists | indents | ⋯ | Editing ▾`. Headings side panel stays open.

### Frame 7 — Paragraph-style dropdown open
- Clicked `Heading 1 ▾` → white dropdown, **each row rendered in its own live style**, each with a right chevron `›`:
  - `Normal text ›` — plain black
  - `✓ Heading 1 ›` — checkmark, large bold blue
  - `Heading 2 ›` — blue italic (reflects the just-edited theme: italic!)
  - `Heading 3 ›` — blue, smaller
  - `Heading 4 ›` — blue, smaller
  - `Heading 5 ›` — blue, smallest
- Menu overlaps the canvas top-left; the block toolbar remains behind it.

### Frame 8 — Heading 2 submenu
- Hovered `Heading 2 ›` (row highlighted grey) → right-side submenu with two items:
  - **`Apply 'Heading 2'`**
  - **`Update 'Heading 2' in theme design`**

### Frame 9 — Heading 2 applied
- Clicked Apply → canvas heading is now **Heading 2 style: blue italic bold Poppins 24**, fits one line. Toolbar reads `Heading 2 | Poppins | 24 | B(active) I(active) U`. `[Client Address]` token moves up with the shorter heading. Headings panel still open; HEADING 2 section shows Color blue, size 24, B+I active, line spacing 1.

## 3. Exhaustive UI inventory

(App chrome — top bar, second bar, canvas header "JDMobbin Contract / 2 pages / + / …", icon rail, green chat FAB — identical to the Adding-a-text-block doc §3, plus:)

- Top bar collaborators cluster: circular avatars `JD` (gold), `JS` (purple), `JS` (grey) overlapping + `👥 Manage` bordered button.
- **Design panel** (see Frame 0 for full copy: THEME/Modern/Choose another theme; COLORS/Theme color; TYPOGRAPHY/Headings, Text; TABLES/Table, Pricing table, Table of contents; PAGE/Background, Header and Footer).
- **Headings sub-panel** controls (Frames 1–5, full list above). Control layout: label left (~14px dark grey), value/control right; selects are borderless with bottom hairline + chevron; toggles are icon buttons that fill dark grey when active; numeric fields show unit `px` right-aligned in grey.
- **Toast**: dark rounded bar, left green-circle ✓, white text "Theme applied.", right `Dismiss` ghost button.
- **Style dropdown + submenu** (Frames 7–8, full copy above).
- Canvas content blocks: image block (black square logo), heading text block, `[Client Address]` variable token (yellow highlight #fdf3c8-ish, black text, bracket syntax), video embed (YouTube iframe preview with avatar, title "Going down on a curved hill", Watch Later, Share, big red play button, "Watch on YouTube" badge).

## 4. Interaction & motion details

- **Two-tier styling system:** Design panel = theme-level named styles (GENERAL + per-level overrides for H1–H5); inline toolbar = per-block application of those styles. The submenu's `Apply` vs `Update … in theme design` is the bridge: apply pulls the style onto the selection; update pushes the selection's formatting into the theme.
- Theme edits **re-style existing blocks live** (heading turned blue/Poppins when the theme applied; became italic 24 when H2 was applied after the theme edit).
- Style menu rows preview their actual current style (live-rendered menu), including the checkmark on the active style.
- Accordion pattern for per-level settings; instant persistence (timestamp updates, no save button).
- Selects open small white dropdowns with the current value highlighted; toasts confirm bulk operations (theme application) with a Dismiss affordance.
- Selecting a text block always brings: caret, outline, left ⠿ handle, floating dark toolbar, and swaps the app-bar toolbar into rich-text mode showing the block's current style/font/size state.

## 5. Visual design notes

- Theme "Modern": headings Poppins, theme color medium blue (≈ #4a90d2); H1 ~30px bold; H2 24px bold italic after edits.
- Panel typography: section labels 11px grey uppercase letterspaced; control labels 14px #444; values 14px black.
- Active toggle = dark grey (#3d3d3d) fill, white glyph; inactive = transparent, dark glyph.
- Dropdown menus: white, 4px radius, shadow, 40px rows, hover #f5f5f5.
- Green column indicator line (~2px, brand green) marks the layout column containing the selected block; grey vertical hairline separates image/text columns.
- Yellow variable highlight for unresolved tokens like `[Client Address]`.

## 6. Data-model implications

- **Theme object** per document: `{ name: "Modern", themeColor, headings: { general: { font, color, bold/italic/underline, capitalization, lineSpacing, alignment }, h1..h5: { color, fontSize, textStyle, capitalization, lineSpacing, alignment, autoNumbering, tieredNumbers, spaceBeforePx, spaceAfterPx, border } }, text: {...}, tables: {...}, pricingTable: {...}, toc: {...}, page: { background, headerFooter } }`.
- Per-level settings **override** GENERAL (H2 line spacing 1 vs general 1.25).
- Paragraphs store a **style reference** (normal/h1..h5); rendering resolves via theme; changing the theme restyles all references.
- Auto-numbering + tiered numbers on heading levels imply legal-style clause numbering support.
- Spacing model: line-spacing multipliers {1, 1.25, 1.5, 2} + px-valued space-before/after per style.
- Theme operations: apply (with toast), choose-another, per-theme kebab (rename/delete etc.), and update-style-from-selection.
- Variables (`[Client Address]`) are inline tokens distinct from plain text; they keep highlight styling across theme changes.

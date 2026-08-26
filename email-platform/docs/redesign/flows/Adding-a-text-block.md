# Flow: Adding a text block (6 frames)

Source: `pandadoc-flows/Adding-a-text-block/PandaDoc Web Adding a text block 0..5.png`

## 1. Purpose

The user inserts the first content block — a Text block — into an empty PandaDoc document by dragging the "Text" tile from the right-hand Content side panel onto the page canvas, then types a title ("JDMobbin Web Design Agreement") and converts it from Normal text to Heading 1 via the rich-text toolbar. This flow establishes the core block-insertion loop: palette tile → drag → drop target on page → focused editable block → contextual formatting toolbar.

## 2. Frame-by-frame narrative

### Frame 0 — Empty document, Content panel open
- Full editor with an empty document. The page canvas shows a centered dashed-outline placeholder chip labeled `Text` with a small text-block glyph, above two lines of helper copy: **"Drag and drop content blocks from the sidebar, or choose from the options below."**
- Bottom of the canvas has a "Get started" overlay strip: breadcrumb `Content Library › Get started`, an `Upload` control (up-arrow icon + label + chevron-down) at right, five template page thumbnails ("Large Header" light template, dark "DOCUMENT TITLE" template, "Large Header" cream template, yellow "Document Title" photo template, "Large Header" coral template), horizontal carousel arrows `‹` `›` on either side, and a small `×` close.
- Right side: icon rail + Content panel (full inventory in §3). Status line reads "Draft • SGD 0.00 • All documents • Updated less than a minute ago". Page header on canvas: **JDMobbin Contract**, "1 page", centered `+`, right `…`.
- No block is selected; no formatting toolbar; the second app bar shows only page counter, `+ Document`, undo/redo, and `Editing ▾`.

### Frame 1 — Mouse down on the "Text" tile
- Cursor is on the `Text` tile in the BLOCKS grid. The tile becomes active: border darkens and a **drag-handle affordance (⠿ two-column dot grid) appears docked to the tile's left edge**, signalling "grab me". Everything else unchanged (timestamp now "Updated 4 minutes ago").

### Frame 2 — Dragging the tile over the canvas
- A **floating ghost chip** — a white rounded card reading `Text` with the same text-block glyph, drop shadow — follows the cursor and is currently over the upper-right area of the page.
- The source tile in the panel stays in place but renders **dimmed/greyed** (label light grey) to show it is being dragged.
- The dashed placeholder chip and helper copy remain visible on the empty page (the empty page itself is the drop target). Timestamp "Updated 5 minutes ago".

### Frame 3 — Dropped: empty text block created and focused
- The page now contains an **empty text block at the top**: a full-width (margin-to-margin) rectangle with a 1px light-grey border and a blinking caret at its left inside edge.
- A **dark floating block toolbar** hovers horizontally centered above the page's top edge with 6 icon buttons (left→right): add-saved-block/insert (`☰+`), duplicate (`⧉+`), comment (`💬+`), block settings (sliders), lock (open padlock), delete (trash). Icons are white on a near-black (#3a3a3a) rounded bar, with a thin divider before the trash.
- The **second app bar swaps to the rich-text formatting toolbar**: `Normal text ▾ | Arial ▾ | 15 ▾ | B I U A̲(font color) ⋯(more) | ≡left(active) ≡center ≡right ≡justify | • list  1. list | outdent indent | ⋯ | Editing ▾`. Undo/redo and the page counter stay at far left.
- The empty state (dashed chip, helper copy, Get-started strip) is gone.

### Frame 4 — Typing content
- User typed **"JDMobbin Web Design Agreement"**. Renders in Normal text: ~15px Arial, black, left-aligned; "JDMobbin" has a red spell-check squiggle.
- A **drag handle (⠿ vertical dot grid in a small white rounded tab)** now sits at the block's left, just outside the page margin, vertically centered on the block.
- Block toolbar still floating above; caret after the last character.

### Frame 5 — Converted to Heading 1
- Paragraph style dropdown now reads `Heading 1`, size `30`, and `B` is active (highlighted); text renders large bold black ~30px Arial.
- Everything else unchanged — this was done via the toolbar style menu (see the Formatting-text flow for the opened menu).

## 3. Exhaustive UI inventory

### Top app bar (56px, white, bottom hairline)
- Left: hamburger menu (3 lines) · Document title **"JDMobbin Contract"** (bold, ~18px) · grey pill tag `DOCUMENTS` (uppercase, ~10px).
- Second line under title: grey status dot + `Draft` · `SGD 0.00` · folder icon + `All documents` · `Updated less than a minute ago` (grey ~13px, separated by `•`).
- Right: `+👤 Invite` (white button, grey border) · **`Send ▾`** (solid green #2e7d5b, white text, attached chevron) · eye icon (preview) · speech-bubble icon (comments) · `ⓘ` info icon · `⋮` kebab · `? Need help` (grey) · round avatar `JD` (white initials on grey/gold ring).

### Second bar (idle state)
- Pages icon with counter `1` · `+ Document` · undo `↶` · redo `↷` (redo greyed when unavailable).
- Right: `✎ Editing ▾` — pencil icon + green text on pale-green pill; dropdown chevron (mode switcher).

### Second bar (text-editing state, frames 3–5)
`Normal text ▾` (paragraph style) · `Arial ▾` (font family) · `15 ▾` (font size) · `B` `I` `U` · `A̲` with color underbar (font color) · `⋯` (more text options) · alignment group: left (active, darker bg), center, right, justify · bulleted list · numbered list · decrease indent · increase indent · `⋯` overflow · `✎ Editing ▾`.

### Canvas
- Light grey workspace (#f2f2f2). Above the page: left **JDMobbin Contract** (bold ~20px) with `1 page` beneath; centered `+` (add page/section); right `…`.
- White page, US-Letter proportions, subtle drop shadow, ~64px side margins. Below-page white space.
- Empty state (frames 0–2): dashed 1px grey rounded rect chip `Text` + glyph; helper copy in grey ~15px, center-aligned, two lines.
- Get-started strip (frames 0–2): white card overlapping page bottom; `Content Library` (grey) `›` `Get started` (bold black); `⤒ Upload ⌄`; 5 template thumbnails ~170×230px with 1px borders; `‹` `›` circular arrows; `×`.
- Green circular chat FAB, bottom-right, with a small `×` dismiss above it.

### Right icon rail (~48px wide, top to bottom)
1. **`+` in solid blue circle** — Content panel (active in this flow; active icon shows a blue left-edge indicator bar next to the panel).
2. People/recipients icon.
3. Content-library icon (heart + boxes glyph).
4. Variables icon (`[ ]` brackets).
5. Palette icon — Design panel.
6. Fields-setup icon (page with sliders).
7. Chain-link icon.
8. Apps/integrations grid (`⊞+`).

### Content panel (~350px, white, left hairline)
- Header row: **Content** (bold ~17px) · `×` close.
- Section label `BLOCKS` (grey uppercase ~11px, letterspaced).
- 2-column grid of bordered tiles (~76×56px, label left, grey glyph right):
  - `Text` (T over lines glyph) · `Image` (picture glyph)
  - `Video` (play-button glyph) · `Table` (grid glyph)
  - `Pricing table` ($ + lines glyph) · `Quote builder` (briefcase/bag glyph)
  - `Table of contents` (indented lines glyph) · `Page break` (scissors + dashed line glyph)
- Section label `FILLABLE FIELDS FOR`.
- Search/select row: magnifier icon + placeholder **"Start typing name or email"** + chevron-down (recipient picker).
- 2-column grid of field tiles:
  - `Text field` (A| glyph) · `Signature` (pen glyph)
  - `Initials` (IN glyph) · `Date` (calendar glyph)
  - `Checkbox` (checked-box glyph) · `Radio buttons` (radio glyph)
  - `Dropdown` (boxed caret glyph) · `Card details` (credit-card glyph)
  - `Collect files` (upload glyph) · `Stamp` (stamp glyph)

### Floating block toolbar (frames 3–5)
Dark (#3a3a3a) rounded bar, white icons, centered above the selected block, 6 buttons: insert/add-to-library (`☰+`), duplicate (`⧉+`), add comment (`💬+`), block settings (horizontal sliders), lock (open padlock), thin divider, delete (trash).

## 4. Interaction & motion details

- **Insertion = drag & drop from panel.** Press on a palette tile → tile grows a ⠿ grip and darkens; drag → dimmed source tile + floating ghost chip (tile replica with shadow) follows the cursor; drop on the page → block instance created full-width at the drop position and immediately focused for typing.
- An empty page acts as one large implicit drop target (dashed chip marks where content will land).
- **Selection model:** focused text block = 1px grey outline + caret; floating dark toolbar appears above the page/block; left-edge ⠿ drag handle appears for reordering (used in the Reordering-blocks flow).
- **Contextual toolbar swap:** the second app bar is modal — document controls when nothing is selected, rich-text toolbar while editing text. Undo/redo persist.
- Typography changes apply at block/paragraph level via the paragraph-style dropdown (Normal text → Heading 1 changed size 15→30 and enabled bold automatically).

## 5. Visual design notes

- Chrome: white bars, hairline #e0e0e0 dividers; workspace grey ≈ #f2f2f2; page white with soft shadow.
- Brand green ≈ #2e7d5b (Send, Select file, chat FAB); "Editing" state green on pale green pill.
- Panel tiles: white, 1px #dcdcdc border, 4px radius, ~13px medium-grey labels, light-grey glyphs; hover/pressed = darker border + grip dots.
- Dark toolbar: near-black rounded bar (~#3a3a3a), white icons ~16px, ~4px gaps, divider before destructive action.
- Text defaults: Normal text = Arial 15; Heading 1 = Arial 30 bold. Spellcheck shown with red squiggles.
- Placeholder/dashed affordances grey ~#bdbdbd; helper copy grey ~#8a8a8a.

## 6. Data-model implications

- **Document → pages → blocks.** A block has a `type` (text, image, video, table, pricing-table, quote-builder, table-of-contents, page-break) plus type-specific props.
- Text block props: rich-text content (inline runs with bold/italic/underline/color), paragraph style (`normal`, `h1..h5` — see Formatting flow), font family, size, alignment, list type, indent level.
- Paragraph styles are named presets bound to a document theme (style dropdown + "Update in theme design" seen later), i.e. style refs, not just inline attrs.
- Fillable fields are a separate palette category and are **assigned to a recipient** (the "FILLABLE FIELDS FOR" picker) — fields carry an `assignee` where content blocks do not.
- Block-level operations implied by the toolbar: duplicate, delete, lock, comment-anchor, settings — all per-block properties/actions.
- Documents track page count, currency (`SGD 0.00`), draft status, and last-updated time at the document level.

# Flow: Adding a table (6 frames)

Source: `pandadoc-flows/Adding-a-table/PandaDoc Web Adding a table 0..5.png`

## 1. Purpose

The user drags the **Table** block from the Content panel to the bottom of page 1 (below the video block), gets a default 2×2 table (header row + one body row), types header text ("Header Column 1", "Header Column 2") and body text ("Row 1" twice), then uses the table's dedicated floating toolbar ("Add row below", confirmed by tooltip) to insert an empty row directly beneath the header row.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline page, hovering the image block
- Page 1 ("1 page") shows: black **"JDMobbin Web Design Agreement"** H1 (Arial-style, pre-theme), black logo image block, YouTube video block ("Going down on a curved hill").
- Cursor hovers the logo image → **hover toolbar for the image block** appears between logo and video: dark bar with 7 icons: **pencil (edit/replace)**, insert (`☰+`), duplicate (`⧉+`), comment (`💬+`), settings (sliders), lock, trash. The video block shows its left-edge ⠿ drag handle (hover reveal).
- Content panel open on the right (standard inventory).

### Frame 1 — Dragging the Table tile
- User drags `Table` from BLOCKS: the panel tile renders **greyed/disabled-looking** (drag source), and a floating white ghost chip **`Table` + grid glyph** hangs at the cursor, positioned at the lower-right of the video block.
- **Drop indicator:** a horizontal **blue line spanning the full content width** directly beneath the video block — the insertion point between existing blocks.
- Canvas is scrolled down; only a black sliver of the logo shows at top. Timestamp "Updated 1 minute ago".

### Frame 2 — Dropped: default table created
- A **2-column × 2-row table** appears below the video, full content width:
  - Row 1 = **header row**: light-grey background cells; first header cell focused (green-tinted selection, caret at left).
  - Row 2 = body row: white cells, thin grey borders all around; column split at 50%.
- A **table-specific dark floating toolbar** appears (overlapping the video's bottom edge), ~16 icons left→right:
  1. Add row above (row glyph with +, top)
  2. Add row below (row glyph with +, bottom)
  3. Add column left (column glyph with +, left)
  4. Add column right (column glyph with +, right)
  5. divider — Header row toggle (highlighted row glyph)
  6. Delete row (row glyph, red accent)
  7. Delete column (column glyph, red accent)
  8. divider — Merge/split cell grid glyph #1 (filled quadrant)
  9. Cell grid glyph #2 (dot grid)
  10. divider — Fill color (paint bucket)
  11. Insert image in cell (picture glyph)
  12. divider — Insert/saved block (`☰+`)
  13. Duplicate (`⧉+`)
  14. Comment (`💬+`)
  15. Settings (sliders)
  16. Lock (padlock) · divider · Delete block (trash)
- Second app bar switches to text toolbar (`Normal text | Arial | 15 | B(active) I U …`) because the caret is in a cell.

### Frame 3 — Cell text typed
- Cells now read: header `Header Column 1` (caret after, cell focused with green border) and `Header Column 2` (bold header styling), body `Row 1` / `Row 1` (regular).
- A **green horizontal strip** runs along the table's top edge above the header row (selected-row / header indicator). Table toolbar persists.

### Frame 4 — Tooltip on "Add row below"
- Cursor rests on toolbar icon #2 → **dark tooltip `Add row below`** appears beneath the icon. No document change yet.

### Frame 5 — Row inserted
- Clicked it → a **new empty body row** appears **directly under the header row** (because the reference row was the header/first row): table is now 3 rows — header (`Header Column 1 | Header Column 2`), empty row, `Row 1 | Row 1`.
- Toolbar and green header strip persist; timestamp "Updated less than a minute ago".

## 3. Exhaustive UI inventory

(Standard chrome per Adding-a-text-block §3: top bar, `Editing ▾`, icon rail, Content panel with BLOCKS/FILLABLE FIELDS tiles, chat FAB.)

Flow-specific:
- **Image-block hover toolbar** (7 icons; the pencil is unique to media blocks).
- **Ghost chip** `Table` with grid glyph while dragging.
- **Blue insertion line**: ~2px solid blue (#2f80ed-ish), full content width, shown only while dragging between blocks.
- **Default table**: header row grey (#f1f1f1) + bold text; body cells white; 1px #cfcfcf borders; ~44px row height; caret in first header cell on creation.
- **Table toolbar**: single dark rounded bar, white icons, thin vertical dividers grouping (row/col ops | header/delete | merge | fill/image | generic block ops).
- **Tooltip**: dark rounded rect, white ~12px text, `Add row below`.
- Text toolbar in app bar while a cell has focus: `Normal text ▾ | Arial ▾ | 15 ▾ | B I U A̲ ⋯ | alignment ×4 | bullet/numbered | outdent/indent | ⋯`.

## 4. Interaction & motion details

- Same universal drag-insert loop: press tile → dim source + ghost chip → **blue line indicates the gap** where the block will land between existing blocks → drop → block created with sensible default (2×2, header row on) and focus in first cell.
- The table gets a **superset toolbar**: structural ops (rows/columns/merge/fill) prepended to the universal block ops (insert/duplicate/comment/settings/lock/delete).
- Row/column ops are **relative to the focused cell**; tooltips disambiguate each icon.
- Header row is visually distinct (grey bg, bold) and marked by a green strip when the header/first row is active; focused cell gets a green border.
- Cell text editing is full rich text (app-bar toolbar active per cell).

## 5. Visual design notes

- Table borders 1px light grey; header fill ~#f1f1f1; header text bold 15px Arial; body 15px regular.
- Selection accents: green (brand) for focused cell/header strip; blue reserved for drag-drop indicators and image selection handles.
- The table toolbar can overlap the block above (video) — floating layer, not in-flow.
- Icons ~16px, white on #3a3a3a; destructive row/col deletes carry a red accent inside the glyph.

## 6. Data-model implications

- Table block: `{ type:'table', columns:[{width%}], rows:[{ isHeader?, cells:[richText] }], headerRow:boolean, cellFills?, borders? }`.
- Default instantiation: 2 columns at 50/50, 1 header row + 1 body row, empty rich-text cells.
- Structural mutations: addRowAbove/Below(refRow), addColumnLeft/Right(refCol), deleteRow/Column(ref), merge/split cells, per-cell fill color, image-in-cell.
- Each cell hosts the same rich-text model as a Text block (same formatting toolbar).
- Header-row styling comes from the theme's TABLES section (see Design panel in Formatting-text flow), so header appearance is themable, not hard-coded.
- Tables participate in the generic block system: duplicate/lock/comment/delete/settings all apply to the whole block.

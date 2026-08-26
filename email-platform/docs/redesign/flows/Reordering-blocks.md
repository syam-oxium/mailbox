# Flow: Reordering blocks (5 frames)

Source: `pandadoc-flows/Reordering-blocks/PandaDoc Web Reordering blocks 0..4.png`

## 1. Purpose

The user rearranges existing blocks by grabbing a text block's left-edge drag handle and dropping it **beside** the image block, converting a vertical stack (heading above image above video) into a **two-column row** (image left, heading right). Demonstrates the drop-indicator semantics: a horizontal blue line = insert between blocks; a **vertical blue line = create/join a column** next to a block.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline stack
- Page 1 ("1 page"): heading text block "JDMobbin Web Design Agreement" (H1 black), black logo image (cursor hovering → its 7-icon hover toolbar with pencil/edit shown between logo and video), YouTube video block with ⠿ handle visible on its left. Content panel open, idle second bar.

### Frame 1 — Heading block selected
- Clicked the heading ("2 pages" now — the doc gained a page between recordings): caret at text end, block outline, ⠿ drag handle in a white tab at the block's left margin, dark 6-icon block toolbar floating above the page, app bar in text mode (`Heading 1 | Arial | 30 | B active`).

### Frame 2 — Dragging the heading beside the image
- User drags via the ⠿ handle. Feedback:
  - The heading's original text renders **greyed-out placeholder** in place ("JDMobbin Web Design Agreement" in light grey inside its outline).
  - A floating white **ghost chip `Text` + glyph** rides at the cursor, currently to the right of the image block.
  - A **vertical blue drop indicator line** appears along the **right edge of the image block's row**, spanning the image row's height — signalling "drop here to place this block in a new column to the right of the image".
  - The image block shows a light outline as the drop context. App bar back to idle mode during the drag.

### Frame 3 — Dropped: two-column row
- The page reflows: **logo image left column, heading text right column**, same row. The heading wraps to two lines ("JDMobbin Web Design / Agreement") in the narrower column, caret restored.
- Selected-state chrome on the moved block: 6-icon dark toolbar above, ⠿ handle at the text column's left, **green vertical column-boundary line** between/left of the text column marking the active column.
- Video below still spans full width. "2 pages".

### Frame 4 — Deselected final state
- Clicked away: clean layout — image + heading side by side (heading black bold, left-aligned in its column), video full-width below, no selection chrome. Second bar idle. "2 pages".

## 3. Exhaustive UI inventory

(Standard chrome per Adding-a-text-block §3: top bar, second bar, canvas header "JDMobbin Contract / 2 pages / + / …", icon rail, Content panel, chat FAB.)

Flow-specific:
- **⠿ drag handle**: two-column grid of ~6 dots in a small white rounded tab, positioned just outside the block's left edge, vertically centered; appears on hover/selection of any block.
- **Ghost chip during block drag**: same white card used for palette drags, labeled with the block type (`Text`).
- **In-place placeholder**: dragged block's content remains visible but greyed at its origin until drop.
- **Vertical blue drop line**: ~2px solid blue, full height of the target row — column creation/join indicator (horizontal line = stack insertion; see Adding-a-table frame 1).
- **Green column indicator**: thin green vertical line at the left boundary of the column containing the selected block (post-drop).
- Image hover toolbar (7 icons incl. pencil), text block toolbar (6 icons) — as in other flows.

## 4. Interaction & motion details

- Reordering is **handle-based drag & drop** of whole blocks; the same ghost-chip visual language as palette insertion keeps the mental model uniform.
- Drop targets are computed against existing blocks: hovering above/below a block gives a horizontal line (reorder in the stack); hovering a block's left/right edge gives a **vertical line** and produces a multi-column row on drop (implicit grid — no explicit "column block" needed beforehand).
- After a side-by-side drop, each column becomes an independent container; blocks inside show the green column boundary when selected.
- Text reflows to the column width automatically (H1 wraps to 2 lines).
- Selection chrome (toolbar/handle/outline) reattaches to the block at its new position after drop; deselection removes all chrome.

## 5. Visual design notes

- Drop indicators: blue (#2f80ed) 2px lines — orientation encodes semantics (horizontal = between rows, vertical = new column).
- Drag origin ghosting: content at ~35% opacity grey.
- Columns split the content width (~40/60 here: image column sized to image, text takes the rest); a faint grey vertical hairline separates columns while editing.
- All other tokens (page, chrome, toolbar) identical to prior flows.

## 6. Data-model implications

- Layout model: **page → rows/sections → columns → blocks**. A vertical drop mutates the tree from `row{block}` stacking to `row{col[image], col[text]}`.
- Blocks are position-independent objects; drag moves re-parent them without content loss (caret/selection restored post-move).
- Column widths are auto-computed on creation (content-based) and presumably adjustable; text blocks must support reflow to arbitrary column widths.
- The green indicator implies the editor tracks an "active column" concept for insertion targeting.
- Undo/redo (persistent in the bar) must capture structural moves, not just text edits.

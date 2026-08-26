# PandaDoc Web — Flow: Adding a text field (4 frames)

Source frames: `pandadoc-flows/Adding-a-text-field/PandaDoc Web Adding a text field 0..3.png`
("curated by Mobbin" footer = capture watermark, not UI.)

## 1. Purpose

First field of the session: the user scrolls from the cover page to the content page and drags a **Text field** from the fillable-fields palette onto the page. Shows the cover-page chrome, the mid-drag "layout x-ray" (block outlines + ghost preview), and the placed text field with its toolbar.

## 2. Frame-by-frame narrative

### Frame 0 — Cover page
- Canvas scrolled to the very top. Above the page, a full-width light strip labeled **"COVER PAGE"** (uppercase, small gray text, left) with a centered **+** button and a **"⋯"** (more) button at the right end of the strip.
- The cover page itself (white) contains:
  - An image-upload placeholder box (~400×85 px, light gray fill): mountain/photo icon + text **"Click to upload an image"**.
  - Large **"Document Title"** heading mid-page.
  - **"Document subtitle"** below it.
- Right: standard **Content** panel (BLOCKS + FILLABLE FIELDS FOR; recipient selector shows "Start typing name or email"; icons green). No fields exist anywhere yet.
- Header has **no** JD/Manage pill (no recipients yet).

### Frame 1 — Content page (scrolled down)
- User scrolled below the cover page to the first content page: "Document Title", "Document subtitle", "Created by:" / "Prepared for:" columns with yellow merge tokens.
- No selection, no fields. Panel unchanged.

### Frame 2 — Mid-drag: ghost + block outlines
- The user is **dragging the "Text field" tile** from the palette onto the page:
  - In the palette, the **Text field tile is grayed out** (label and icon washed out — its "being dragged" state).
  - The page reveals its underlying block structure: thin light-gray outlines appear around each content block (title block, subtitle block, the Created-by and Prepared-for column blocks) — a drag-time "x-ray" that hints at layout regions.
  - The drop preview: a **text-field ghost** rendered under the subtitle at the drop point — rectangle with light-green fill/border and placeholder text **"Enter value"**.
- Cursor is on the ghost (implicitly; cursor itself not rendered in capture).

### Frame 3 — Dropped: field selected
- Drop complete. The **text field** sits under the subtitle: ~210×34 px, white fill, **green 2px border**, gray placeholder **"Enter value"**, round resize handle at bottom-right.
- Floating dark toolbar above it: **`15`** (font size chip) | **`👤+ Assign`** | divider | **duplicate** | **link** (chain) | **properties** (sliders) | **delete** (trash).
- In the palette, the Text field tile is back to normal but shows a **6-dot drag grip** on its left edge (hover affordance) with a subtle green left-edge highlight.
- Block outlines are gone (drag ended).

## 3. Exhaustive UI inventory

Standard chrome as documented in Adding-a-signature.md §3 (top bar without Manage pill in this flow, editor row, icon rail, Content panel, chat FAB). Flow-specific:

- **Cover page strip**: label "COVER PAGE", center `+`, right `⋯`.
- **Image placeholder**: icon + "Click to upload an image".
- **Text field (placed)**: placeholder text "Enter value"; single-line; green border; bottom-right handle.
- **Text field toolbar**: `15 | 👤+ Assign | ⧉ | 🔗 | ☰ | 🗑` — segments: font-size chip; assign CTA; then icon group duplicate / copy-and-link / properties / delete.
- **Palette tile hover state**: left-edge 6-dot grip + green edge tint; **drag state**: whole tile grayed/ghosted.

## 4. Interaction & motion details

- **Drag & drop from palette**: press on a tile (grip appears on hover), drag over the page; while dragging, (a) the source tile grays out, (b) content-block outlines appear over the page, (c) a live ghost of the field follows the cursor at the prospective drop point.
- Drop = field created at that absolute position, immediately **selected** with toolbar open.
- Fields float above the text layout (free positioning), but the block outlines suggest drops are position-anchored relative to the page.
- The `15` chip implies clicking it edits the field's font size (numeric stepper/dropdown).
- "Enter value" is the editable placeholder; typing while selected fills the field's value ("Value 1" in later flows — i.e., the owner can pre-fill).

## 5. Visual design notes

- Ghost preview uses a translucent light-green fill — same hue as the unassigned green, ~20% opacity.
- Block outlines: 1px light gray (#e3e3e3-ish) rectangles, no fill.
- Text field metrics: ~34px tall; placeholder gray (#9aa0a6-ish) 15px; padding ~8px.
- Toolbar identical styling across fields: near-black rounded bar, white 18px icons, vertical dividers.

## 6. Data-model implications

- **Text field**: `{ type: text, assignee|null, value|placeholder ("Enter value"), fontSize (default 15), position, size (resizable), required?, fieldId, mergeField?, linkedGroup? (via copy-and-link) }`.
- Owner can pre-fill a value at design time; the assigned recipient can overwrite at fill time.
- The chain ("copy and link") icon duplicates a field sharing the same field ID so values autofill across instances (confirmed by the dropdown flow's info box: "Fields sharing the same field ID will be linked and autofilled.").
- The document has distinct page types (cover page vs content pages); cover pages have their own strip controls (+ add, ⋯ menu) and don't host fields in this flow.

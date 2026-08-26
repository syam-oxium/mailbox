# Flow: Adding an image (7 frames)

Source: `pandadoc-flows/Adding-an-image/PandaDoc Web Adding an image 0..6.png`

## 1. Purpose

The user drags the **Image** block from the Content panel below the document heading, which creates an upload placeholder; clicking it opens the **Upload file** modal (drag-drop zone, file picker, library and cloud sources); after upload the image lands centered and selected with resize handles; finally the user left-aligns it with the image toolbar.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline: heading only
- Page 1 ("1 page") contains a single focused text block: **"JDMobbin Web Design Agreement"** (Heading 1, Arial 30, bold; toolbar reads `Heading 1 | Arial | 30 | B active`). Dark 6-icon block toolbar floats above the page; ⠿ handle left of the block. Content panel open.

### Frame 1 — Dragging the Image tile
- `Image` tile pressed and dragged: panel tile dims (glyph/label grey), floating white ghost chip **`Image` + picture glyph** follows the cursor into the empty canvas area below the heading. Second app bar has returned to idle (no text toolbar) since focus left the text block. Timestamp "Updated 1 minute ago".

### Frame 2 — Dropped: upload placeholder block
- New **image block** inserted directly below the heading, full content width:
  - Light-grey inner rectangle with centered up-arrow icon + text **"Click to upload an image"** (grey ~15px).
  - Blue selection outline around the block; below the outline's bottom edge a small blue **`+`** pill (quick-insert next block).
  - At the page's right edge, floating **blue comment bubble button** (`💬+`, square with rounded corners).
- The dark 6-icon block toolbar now floats above, overlapping the heading text ("JDMobbin We___ent" is partially covered).

### Frame 3 — Upload file modal
- Clicked the placeholder → modal **Upload file** over a dimmed-white app (panel and canvas still faintly visible):
  - Left nav column (white): `Pages` (page icon) · **`Upload file`** (up-arrow icon, selected with grey pill) · section `LIBRARY`: `My content` (heart-grid icon), `Shared with me` (people icon), `Made by PandaDoc` (pd icon) · section `MEDIA`: `Image Library` (picture icon), `Canva` (grey `C` badge).
  - Main area: title **Upload file** + `×` close (top-right); large dashed-border drop zone containing centered bold **"Drag and drop your file here"**, below it **"Supported files: JPG, PNG, GIF, WebP"**, and a solid green **`Select file`** button.
  - Bottom-left inside the zone: checkbox (unchecked) + label **"Automatically add image to Image Library"**.
  - Bottom-center source row (icon buttons): local upload (up-arrow, boxed/selected), Google Drive triangle, Dropbox, `box`, OneDrive cloud.

### Frame 4 — Uploading state
- After choosing a file: the modal's main area swaps to centered bold **"Uploading..."** with the filename beneath: `WAbQ8jX__400x400.png`. Left nav unchanged.

### Frame 5 — Uploaded, image selected (centered)
- Modal closed. The block now shows the uploaded **black square logo (white "M")** centered horizontally in the block.
- Selection state: blue outline around the whole block plus **8 blue circular resize handles** on the image itself (4 corners + 4 edge midpoints).
- **Image toolbar** (dark, floating, overlapping the heading), 11 buttons: align-left, align-center, align-right, **link (chain)**, **replace/upload (up-arrow)**, divider, insert (`☰+`), duplicate (`⧉+`), comment (`💬+`), settings (sliders), lock, divider, trash.
- Blue `+` pill under the block; blue comment bubble at page right edge. "1 page".

### Frame 6 — Left-aligned
- Clicked align-left (first toolbar icon) → the image (natural size preserved) moves flush to the **left margin** of the block; handles/outline remain; toolbar unchanged.

## 3. Exhaustive UI inventory

(Standard chrome per Adding-a-text-block §3.)

Flow-specific:
- **Ghost chip** `Image` with picture glyph.
- **Placeholder image block**: grey (#ececec) rect, dark-grey upload glyph, copy "Click to upload an image".
- **Upload file modal** — verbatim copy: `Pages`, `Upload file`, `LIBRARY`, `My content`, `Shared with me`, `Made by PandaDoc`, `MEDIA`, `Image Library`, `Canva`, `Upload file` (title), "Drag and drop your file here", "Supported files: JPG, PNG, GIF, WebP", `Select file`, "Automatically add image to Image Library", `Uploading...`, filename echo.
- **Image toolbar** (11 icons, listed above) — media alignment + link + replace prepended to universal block ops.
- **Resize handles**: blue filled circles ~8px on image corners/edges.
- **Quick affordances**: blue `+` pill below selected block (insert-after), floating blue comment button at right page edge.

## 4. Interaction & motion details

- Insert = drag tile → ghost chip → drop under the last block (no blue line needed on empty space — block appends below the heading).
- Media blocks are **two-stage**: placeholder first (click-to-upload), content second (modal flow). The modal supports local drag-drop, file picker, library reuse, Canva, and cloud sources (Google Drive/Dropbox/Box/OneDrive).
- Upload feedback = inline "Uploading..." + filename inside the modal; modal auto-closes on success and returns to canvas with the image selected.
- Image selection shows both block outline (blue) and object handles (8 blue dots) — resize by handles, align by toolbar (left/center/right within the block width).
- The comment affordance appears both in the block toolbar and as a floating right-edge bubble anchored to the selected block.
- The optional checkbox persists uploads into the shared Image Library (asset reuse).

## 5. Visual design notes

- Placeholder grey ~#ececec on white block; instructional text grey #8a8a8a.
- Modal: white, ~12px radius, heavy shadow; dashed zone border #cfcfcf; green `Select file` = brand green; left-nav selected item = light grey pill + bold label.
- Selection blue ≈ #2f80ed for outline/handles (blue = object/drag accents; green = text/table/brand accents).
- Image keeps natural aspect (square 400×400 source rendered ~245px).
- Toolbar groups (alignment | link/replace | block ops) separated by thin dividers.

## 6. Data-model implications

- Image block: `{ type:'image', src|assetId, naturalSize, displaySize (via handles), alignment:'left'|'center'|'right', link?, addToLibrary?:boolean }`.
- Alignment is a block-level property (image floats within a full-width block), not text wrap.
- Asset pipeline: upload → asset store; optional flag copies into a reusable **Image Library**; images can also be sourced from Content Library ("My content", "Shared with me", "Made by PandaDoc"), Canva, and cloud drives — so the block references an asset, not a raw URL.
- Replace-in-place (toolbar upload icon) swaps `src` while keeping block position/size settings.
- Link property makes the image clickable in the rendered/sent document.

# Flow: Adding items from content library

Source frames: `pandadoc-flows/Adding-items-from-content-library/PandaDoc Web Adding items from content library 0..5.png` (6 frames)

## 1. Purpose

From inside the document editor, the user opens the **"Content Library highlights"** side panel, multi-selects two pre-built content blocks ("Advantages: three columns" and "Advantages: three columns with icons"), and inserts both into the document with one action. The panel is a quick-pick surface over the full Content Library (which has its own "Open Content Library" entry point).

## 2. Frame-by-frame narrative

### Frame 0 — Content Library highlights panel opened
**User action:** clicked the third icon in the right vertical rail (a "shapes/library" glyph — now blue with the active indicator bar).

Layout:
- Panel header: **"Content Library highlights"** + "×" close.
- Tab row: **"Recent"** (inactive gray) and **"Featured"** (active — dark text with dark underline indicator).
- Search input: 🔍 + placeholder **"Search..."** (full panel width, bordered, rounded).
- Below, a scrollable **2-column card grid** of library items. Each card = a tall portrait **thumbnail** (an actual miniature render of the block on a white page, gray 1px border) + a **caption** under it (dark, semibold, center-aligned, wraps to 2 lines). Visible cards top→bottom:
  - **"About us: centered with video"** — thumbnail: mini "About us" heading + embedded video still of a woman presenter.
  - **"About us: left align"** — thumbnail: "About us" heading left + paragraph text.
  - **"About us: small image"** — thumbnail with a small tilted photo of a person + heart doodle.
  - **"About us: two images bottom"** — thumbnail: paragraph + collage of two photos with sticker doodles.
  - **"Advantages: three columns"** — thumbnail: "Our advantages" heading + 2 rows × 3 columns of label+paragraph text.
  - **"Advantages: three columns with icons"** — same layout but each cell has a line-art icon.
  - Two more cards are partially visible at the bottom (another "Our advantages" pair) behind the footer overlay.
- Pinned at panel bottom: **"Open Content Library"** (green text button, full-width white bar overlaying the grid).
- Canvas: page 1 of "JDMobbin Contract" (logo, heading, YouTube embed) unchanged. Top bar shows collaborator avatars JD/JS/JS + "Manage".

### Frame 1 — Hovering a card
**User action:** moved the pointer over the **"Advantages: three columns"** card.

Changes vs frame 0:
- The card enters hover state: its caption text turns **green**, and an empty **selection circle** (white ring) appears at the thumbnail's top-left corner.
- Everything else unchanged ("Updated 1 minute ago").

### Frame 2 — First card selected
**User action:** clicked the card (or its selection circle).

Changes vs frame 1:
- The thumbnail now has a **2px green border** and the selection circle became a solid **green badge with the number "1"** (selection order).
- Caption stays green.
- The panel's bottom overlay is replaced by a **selection action bar**: text button **"Deselect all"** on top, and a full-width solid-green button **"+ Add 1 items"**.
- ("Open Content Library" is hidden while a selection exists.)

### Frame 3 — Second card selected
**User action:** clicked **"Advantages: three columns with icons"**.

Changes vs frame 2:
- That card also gets the green border + green badge **"2"**; the first card keeps badge "1".
- The action button updates to **"+ Add 2 items"** (with "Deselect all" still above).
- Header "Updated 2 minutes ago".

### Frame 4 — Insertion in progress
**User action:** clicked **"+ Add 2 items"**.

Changes vs frame 3:
- The panel clears its selection state (cards return to normal; the "Open Content Library" footer returns).
- The document canvas auto-scrolls toward the insertion point (document end). Visible: the bottom of the video block, then an existing two-column table showing header cells **"Header Column 1"** / **"Header Column 2"**, and a centered gray pill **"Loading..."** where the new content is being inserted.
- Title header area shows the doc title scrolled half off ("2 pages" row still pinned).

### Frame 5 — Items inserted
**User action:** none — load finished.

Changes vs frame 4:
- The canvas now shows the two inserted sections appended after the table (table rows "Row 1" / "Row 1" visible at top):
  1. **"Our advantages"** (centered H2) with a 2×3 grid of centered text cells: **Reliability, Experience, Innovation** / **Stability, Technology, Security**, each followed by the body line **"We are a solid, trusted, accountable partner."**
  2. A second **"Our advantages"** section where each cell has a large black line-art icon above the label: rocket → **Innovation**, briefcase → **Reliability**, org-chart → **Technology**, head-with-gear → **Experience**, target/bullseye → **Security**, document-with-pen → **Stability** (same body line under each).
- In the left page margin a dashed marker reads **"PDF page break"** (indicating where pagination falls).
- Panel unchanged (Featured grid + "Open Content Library").
- Header "Updated less than a minute ago" (content saved).

## 3. Exhaustive UI inventory

### Panel: Content Library highlights
| Element | Details |
|---|---|
| Header | "Content Library highlights" (bold, ~16px) + "×" |
| Tabs | "Recent" · "Featured" — active tab dark with 2px dark underline; inactive gray |
| Search | 🔍 icon + "Search..." placeholder; bordered rounded input |
| Card grid | 2 columns, ~12px gutters; card = thumbnail (portrait, ~3:4, white bg, 1px #E5E5E5 border) + caption below (semibold ~13px, centered, dark) |
| Card captions (verbatim) | "About us: centered with video", "About us: left align", "About us: small image", "About us: two images bottom", "Advantages: three columns", "Advantages: three columns with icons" (+2 more cropped) |
| Hover state | caption → green; empty white selection ring appears top-left of thumbnail |
| Selected state | 2px green border around thumbnail; green circular badge with selection index number ("1", "2"); caption green |
| Footer (no selection) | "Open Content Library" — green text button on white bar pinned to panel bottom |
| Footer (selection active) | "Deselect all" (plain dark text button) above "+ Add N items" (solid green, white text, full width) — N updates live |

### Canvas artifacts in this flow
- Existing table with header cells "Header Column 1" / "Header Column 2" and body cells "Row 1" / "Row 1".
- "Loading..." placeholder: small gray rounded pill, centered, during insertion.
- Inserted section A (text-only): centered H2 "Our advantages"; 3-column grid, cell = bold title + 2-line body "We are a solid, trusted, accountable partner."; titles row 1: Reliability, Experience, Innovation; row 2: Stability, Technology, Security.
- Inserted section B (icons): centered H2 "Our advantages"; cells with ~64px black line icons (rocket, briefcase, org-chart, head-gear, target, doc-pen) above bold titles Innovation, Reliability, Technology / Experience, Security, Stability + same body line.
- Margin annotation: dashed-bordered label "PDF page break" floating in the left gutter.

### Global chrome
Identical to other flows (top bar with avatars JD/JS/JS + Manage, + Invite, Send ▾, eye/comment/info/⋮, ? Need help, JD avatar; second row: pages "1", + Document, undo/redo, "✎ Editing ▾"; right icon rail with the library icon active in frames 0–5).

## 4. Interaction & motion details

- **Entry**: the highlights panel is a rail-level panel (like Content/Variables), not a modal; "Recent" vs "Featured" tabs switch the item source; search filters the grid.
- **Multi-select with ordered badges**: clicking cards toggles selection; badges show selection order (1, 2, …); the CTA counts items ("+ Add 1 items" → "+ Add 2 items" — the label always uses plural "items"); "Deselect all" clears in one tap.
- **Batch insert**: one click inserts all selected items sequentially **at the end of the document** (after existing content), showing a transient "Loading..." pill while server-side content is fetched/instantiated; insertion order follows the selection order.
- After insert the selection resets — the panel is ready for another pick, and the editor scrolls so the inserted content is visible.
- **Escape hatch**: "Open Content Library" navigates to the full library management surface (separate from this quick panel).
- Library items are **block bundles** (rich sections with headings, grids, icons, videos) — inserting one recreates its full block structure, which then paginates naturally ("PDF page break" marker).

## 5. Visual design notes

- Cards read as "mini page previews": true-to-scale renders on white, so users recognize layouts, not icons.
- Selection color is PandaDoc green (border, badge, caption, CTA) — consistent with the app's primary; badge is a solid green circle (~22px) with white numeral, top-left overlapping the thumbnail inset ~8px.
- The pinned footer overlays the grid with a white background bar (slight top hairline), keeping either the library link or the action bar within thumb reach.
- The "Loading..." indicator is deliberately minimal (gray pill, dark text) — no skeletons.
- Inserted sections use centered typography: H2 ~28px bold; cell titles ~20px bold; body ~15px; generous vertical padding between grid rows.
- The "PDF page break" gutter marker: tiny gray text with a dashed rule, positioned outside the page edge — an editor-only annotation, not printed content.

## 6. Data-model implications

- **Content library item**: `{ id, name (caption string, colon-namespaced "Group: variant" naming convention), thumbnail (rendered preview), content: block subtree, flags: featured/recent }`.
- The panel exposes two computed collections — Recent (usage-based) and Featured (curated) — plus text search over names; the full corpus lives behind "Open Content Library".
- Insertion is **by value** (a copy of the item's blocks is instantiated into the document content tree), asynchronous (loading state), and appended at the document tail rather than at the caret in this surface.
- Multi-select implies the API supports batch instantiation with deterministic ordering.
- Items can contain any block types (text grids, images, video embeds), so the library serializes the same block schema the editor uses.
- Selection order badge is UI state only, but preserved as insert order — worth modeling as an ordered list, not a set.

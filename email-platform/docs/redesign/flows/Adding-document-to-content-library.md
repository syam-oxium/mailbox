# Flow: Adding document to content library

Source frames: `pandadoc-flows/Adding-document-to-content-library/PandaDoc Web Adding document to content library 0..6.png` (7 frames)

## 1. Purpose

The user saves an entire **document** into the Content Library as a reusable library item. Entry point is the document's overflow menu in the left page-navigator sidebar ("Add to Content Library"), followed by an "Add to Library" modal (create new item vs. append to existing), naming the item ("Web Design"), and finally verification inside the full **Content Library** modal, where the saved document appears as an item card alongside samples.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline editor
Standard editor for "JDMobbin Contract" (2 pages): top bar ("JDMobbin Contract" + DOCUMENTS badge; "● Draft · SGD 0.00 · 📁 All documents · Updated less than a minute ago"; + Invite; green Send ▾; eye/comment/ⓘ/⋮; ? Need help; JD avatar), toolbar row (pages "1", + Document, undo/redo, "✎ Editing ▾"), canvas page 1 (black M logo, "JDMobbin Web Design Agreement" heading, YouTube embed "Going down on a curved hill"), right Content panel (BLOCKS grid: Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break; "FILLABLE FIELDS FOR" with empty search "Start typing name or email"; field cards Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp). No left sidebar.

### Frame 1 — Agreement context with page navigator
**State jump between captures** (several minutes later; the working doc has grown):
- The top-left title is now a **breadcrumb**: gray **"Agreement 1"** + **"JDMobbin Contract"** (bold) + DOCUMENTS badge. Status line now says **"$0.00"** (currency display changed from "SGD 0.00") and "Updated 5 minutes ago". Avatar cluster adds a **"T5"** chip before "/" then JD/JS/JS + Manage.
- A **left sidebar (page navigator)** is now open: header row **"Agreement 1 JDMobbin Co…"** with a collapse chevron **"^"** and subtitle **"3 pages"**; below, numbered page thumbnails:
  1. Page 1 thumbnail (selected: green border, light-green backdrop) — miniature of logo, heading, yellow [Client Address] token, video still, table, "Our advantages" sections.
  2. Page 2 thumbnail — the "Document Title / Document subtitle" demo/fields page.
  3. Row **"📎 Dummy Data…"** — an attachment-style item (paper-clip icon + truncated name in a bordered row, no page preview).
- Canvas heading area now includes the yellow token **"[Client Address]"** under the title. Canvas header row reads "Agreement 1 JDMobbin Contract / 3 pages" with "+" and "⋯".
- The right icon rail gained a green **"$"** icon (pricing/billing panel) among the previous icons.
- Content panel identical to frame 0 except "FILLABLE FIELDS FOR" now shows **"● Jane Doe (you)"**.

### Frames 2–3 — Document overflow menu
**User action:** clicked the **"⋮"** (vertical three-dot) button that appears on the sidebar header row next to "Agreement 1 JDMobbin…".

- A white dropdown opens below the header with two rows:
  - **"Add to Content Library"** with a "list-plus" icon (≡+) — enabled, dark text.
  - **"Delete"** with a trash icon — rendered gray (lower emphasis).
- Frames 2 and 3 are near-identical captures of this menu (frame 3 = cursor moving onto "Add to Content Library").
- Everything else unchanged.

### Frame 4 — "Add to Library" modal (empty)
**User action:** clicked **"Add to Content Library"**.

- Centered modal, white card with shadow:
  - Title **"Add to Library"** (bold, left) + **"×"** (right).
  - Radio group:
    - ○ **"Add to an existing library item"** (unselected)
    - ● **"Create new library item"** (selected — green filled radio)
  - Beneath the selected option: an underlined text input, placeholder **"Item name"** (focused caret).
  - Footer: **"Cancel"** (gray filled, left-ish) and **"Add"** (green, right) — Add is in a pale/disabled state while the name is empty.
- Status line "Updated 2 minutes ago".

### Frame 5 — Item name entered
**User action:** typed `Web Design`.

- Input shows **"Web Design"**; the **"Add"** button is now fully enabled (solid green, white text).
- No other changes.

### Frame 6 — Verification in the full Content Library modal
**User action:** clicked **"Add"** (modal closed, toast presumably), then later opened the **Content Library** browser (e.g. via "Open Content Library" in the highlights panel — which is visible in the background on the right).

The large **Content Library** modal is open over the editor:
- Left nav column (white):
  - **"Pages"** (page icon) and **"Upload file"** (upload icon) — top actions, gray.
  - Section label **"LIBRARY"**: rows **"My content"** (heart/blocks icon; active — bold with light-gray highlight bar), **"Shared with me"** (folder-person icon), **"Made by PandaDoc"** (panda logo icon).
  - Section label **"MEDIA"**: rows **"Image Library"** (image icon, gray) and **"Canva"** (Canva "C" logo).
- Main area:
  - Title **"Content Library"** + "×" close (top-right of the modal).
  - Search input: 🔍 + placeholder **"Search and use #tags"**.
  - Section label **"ITEMS"** (small caps gray).
  - Card grid (5 per row), each card = portrait thumbnail + centered caption:
    - **"Untitled"** (blank white thumbnail)
    - **"Untitled"** (blank white thumbnail)
    - **"Web Design"** — thumbnail is a miniature of the saved document page: dark logo bar, "JDMobbin Web Design Agreement" heading, video still, table, "Our advantages" grid — the item just created from this flow.
    - **"Sample 2 Column Layout - Landscape"** — landscape-ish thumbnail with food photos.
    - **"Sample Testimonials Block"** — "What our customers say" with two portrait photos and quote cards.
    - Second row: **"Sample Multi Column Layout"** ("Solution overview" text layout with illustrations), **"Sample Team Intro"** ("Meet the team" with 3 photos + names), **"Sample Signature Block"** (mostly blank with a small signature area), **"Sample Pricing Table"** (table with a price column).
- Background: the editor with the "Content Library highlights" panel open on the far right (Featured tab, cards "About us: centered with video", "About us: left align", "About us: small image", "About us: two images bottom", "Advantages: three columns", "Advantages: three columns with icons", footer "Open Content Library"). The top-bar avatar cluster now shows "TL / JS JS" + a photo avatar (different session/user context in this capture) and "Updated 1 minute ago".

## 3. Exhaustive UI inventory

### Left page-navigator sidebar (frames 1–5)
- Header: "Agreement 1" (gray) + "JDMobbin Co…" (bold, truncated) · "⋮" overflow (appears on hover/click) · "^" collapse chevron; subtitle "3 pages".
- Items: numbered thumbnails ("1", "2" with ~120px page miniatures; selected = green border + tinted backdrop) and "3" as an attachment row: 📎 + "Dummy Data…" in a bordered pill row.

### Overflow menu (frames 2–3)
- White card, shadow, ~270px wide, 2 rows with 16px icons:
  - "Add to Content Library" (≡+ icon, dark text)
  - "Delete" (trash icon, gray text)

### "Add to Library" modal (frames 4–5)
- Title "Add to Library"; × close.
- Radios: "Add to an existing library item" / "Create new library item" (green selected dot).
- Input: underline style, placeholder "Item name" → value "Web Design".
- Buttons: "Cancel" (gray fill) · "Add" (green; disabled/pale until name non-empty).

### Content Library modal (frame 6)
- Left nav: "Pages", "Upload file"; LIBRARY → "My content" (active), "Shared with me", "Made by PandaDoc"; MEDIA → "Image Library", "Canva".
- Header "Content Library" + ×.
- Search: "Search and use #tags".
- "ITEMS" grid captions (verbatim): "Untitled", "Untitled", "Web Design", "Sample 2 Column Layout - Landscape", "Sample Testimonials Block", "Sample Multi Column Layout", "Sample Team Intro", "Sample Signature Block", "Sample Pricing Table".
- Cards: white thumbnails with 1px borders; captions semibold ~14px centered below.

### Global chrome deltas worth copying
- Breadcrumbed title: "Agreement 1 / JDMobbin Contract" — agreements act as containers for documents.
- Avatar cluster variations: "T5" pill + "/" separator + JD/JS/JS; later "TL / JS JS + photo avatar".
- Right rail gains a green "$" (pricing) icon in agreement context.

## 4. Interaction & motion details

- **Save-to-library entry point** is on the *document* (sidebar header ⋮), not on a block — the whole document (all pages/blocks) becomes the library item's content.
- The modal offers **two write modes**: create a new library item (name required; Add stays disabled until non-empty) or append/attach to an *existing* item (radio 1 — would presumably reveal an item picker).
- After Add, the item is immediately visible in **Content Library → My content**, rendered with a live thumbnail of its first page and the given name ("Web Design").
- The Content Library modal is the full management surface: source tabs (mine/shared/vendor), media libraries (images, Canva integration), file upload, and tag-aware search ("Search and use #tags").
- "Untitled" cards demonstrate that items can exist without names (blank thumbnails) — naming is not strictly enforced elsewhere.
- The highlights panel and this modal are two views over the same repository ("Open Content Library" bridges them).

## 5. Visual design notes

- The library modal is a large centered sheet (~80% viewport) with an internal two-column layout: 280px nav + fluid grid; nav active row uses a light-gray background and bold label.
- Thumbnails are true page renders (white page, gray border, no shadow), captions center-aligned under each card; grid gutters ~24px.
- The "Add to Library" modal mirrors the "Add new variable" modal styling: bold title, underline input, gray Cancel + green Add, disabled state = reduced opacity.
- Sidebar page thumbnails: selected page gets a 2px green border and pale green surround; attachments render as compact rows instead of page previews.
- Menu rows use 8px icon-text gap, ~40px row height, hover = light gray.

## 6. Data-model implications

- **Library item** = named container of document content: `{ id, name ("Web Design" | "Untitled"), thumbnail (first-page render), content: full block tree (pages, blocks, fields, tokens), owner scope }`.
- Scopes/collections: **My content**, **Shared with me**, **Made by PandaDoc** (vendor samples) — plus separate **media** stores (Image Library, Canva) and raw **file upload**; "Pages" suggests page-level granularity too.
- Search supports **#tags**, implying items carry a tag list.
- "Add to an existing library item" implies a library item can hold multiple content versions/parts appended over time — model item→content as one-to-many.
- Saving is a **copy** of the document at save time (the later-edited doc doesn't need to sync with the item).
- Documents can live inside an **Agreement** container (breadcrumb "Agreement 1"), which also introduces attachments ("Dummy Data…") as sibling artifacts of pages — the library save action operates on the document node of that tree.

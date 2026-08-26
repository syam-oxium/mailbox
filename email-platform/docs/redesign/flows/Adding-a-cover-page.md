# Flow: Adding a cover page (3 frames)

Source: `pandadoc-flows/Adding-a-cover-page/PandaDoc Web Adding a cover page 0..2.png`

## 1. Purpose

The user appends a **Cover page** to the document using the `+` add-page affordance below the last page. The `+` opens a page-insertion menu (Cover page / Blank page / Content Library / Upload file / Add attachment / Canva); choosing "Cover page" inserts a special pre-templated page (image placeholder + Document Title + Document subtitle) labeled `COVER PAGE` in the canvas header.

## 2. Frame-by-frame narrative

### Frame 0 — End of the document, add-page affordance
- Canvas scrolled to the bottom of page 1: video block, then the 3-row table from the table flow (`Header Column 1 | Header Column 2`, empty row, `Row 1 | Row 1`) with its dark table toolbar still floating over the video's bottom edge and the green header strip above the header row.
- Below the page's bottom edge, centered in the grey workspace: a **`+` button** (plus glyph in a subtle circular/hover area) — the add-page/insert-content affordance ("Updated less than a minute ago"; second bar in text mode `Normal text | Arial | 15 | B active` because a cell is still focused).

### Frame 1 — Page-insert menu open
- Clicked the `+` → a **white dropdown card** opens upward over the page bottom, rows top→bottom (icon left, ~15px label):
  1. `Cover page` — page icon
  2. `Blank page` — page icon (lighter)
  3. `Content Library` — heart-grid icon
  4. `Upload file` — up-arrow icon
  5. — separator —
  6. `Add attachment` — paperclip icon
  7. — separator —
  8. `Canva` — grey `C` badge
- Document unchanged behind the menu.

### Frame 2 — Cover page inserted
- Chose `Cover page` → the canvas now shows a **new special page** whose header strip reads **`COVER PAGE`** (small grey uppercase, left) with centered `+` and right `…` — replacing the usual "JDMobbin Contract / n pages" header while this page type is in view.
- Cover page contents (pre-templated placeholders):
  - Upper-left: light-grey placeholder box with image glyph + **"Click to upload an image"** (smaller than a standard image block — a logo slot).
  - Vertically centered-left: **"Document Title"** (very large ~34px bold black placeholder text).
  - Lower: **"Document subtitle"** (~20px bold black placeholder).
- Right Content panel unchanged; second bar back to idle. The cover page is inserted as its own page (page thumbnails in the Deleting-a-page flow show it as page 2 of 3).

## 3. Exhaustive UI inventory

(Standard chrome per Adding-a-text-block §3.)

Flow-specific:
- **Add-page `+` button**: grey plus below the last page, centered on the workspace; also mirrored as the centered `+` in the canvas header.
- **Page-insert menu** — verbatim rows: `Cover page`, `Blank page`, `Content Library`, `Upload file`, `Add attachment`, `Canva`; white card, ~44px rows, icons left, separators before `Add attachment` and `Canva`.
- **COVER PAGE header strip**: uppercase letterspaced grey label at canvas top-left + `+` + `…`.
- **Cover page template**: small image placeholder ("Click to upload an image"), `Document Title` placeholder, `Document subtitle` placeholder — pre-arranged with large vertical spacing (title ~1/3 down, subtitle below the middle).

## 4. Interaction & motion details

- Pages are appended/inserted through a single `+` entry point offering **typed pages** (cover/blank), **library content**, **file import** (upload converts to pages), **attachments** (non-page payload), and **Canva** design import.
- A cover page is not free-form: it ships with fixed placeholder slots (logo image, title, subtitle) that the user clicks to fill — same click-to-upload pattern as the image block.
- The canvas header is contextual per page type (`COVER PAGE` label instead of document title/page count).
- No drag-drop involved; this is a click-menu insertion.

## 5. Visual design notes

- Menu identical in style to other dropdowns: white, 4px radius, shadow, grey icons, dark ~15px labels, hairline separators.
- Cover-page placeholders use the standard placeholder grey box + grey instructional text; title/subtitle placeholders are real text blocks with bold black placeholder strings.
- The `COVER PAGE` label: ~11px, grey #9a9a9a, uppercase, letterspaced — consistent with panel section labels.

## 6. Data-model implications

- Page model supports **page types**: `content`, `cover`, plus imported/uploaded pages and attachments living in the same page list (see Deleting-a-page: an attachment row appears in the thumbnail list).
- A cover page = page with a fixed template of predefined slots (imageSlot, titleText, subtitleText) — slots are editable blocks but the layout is provided.
- The `+` menu implies constructors: `insertCoverPage()`, `insertBlankPage()`, `insertFromLibrary()`, `insertFromUpload()`, `addAttachment()`, `insertFromCanva()` — all inserting at the clicked position (here: end of document).
- Canvas header binds to the current page's type/metadata, so pages need `type` and display-label fields.

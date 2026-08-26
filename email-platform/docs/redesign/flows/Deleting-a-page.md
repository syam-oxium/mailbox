# Flow: Deleting a page (2 frames)

Source: `pandadoc-flows/Deleting-a-page/PandaDoc Web Deleting a page 0..1.png`

## 1. Purpose

The user deletes page 1 of a 3-page document from the **page thumbnail sidebar**: each thumbnail has a kebab (`…`) context menu with page-level operations; choosing **Delete page** removes the page and renumbers the rest.

Document state differs from earlier flows: the doc now belongs to a bundle — top bar title reads **`Agreement 1` / `JDMobbin Contract`** + `DOCUMENTS` tag; status "Draft • **$0.00** • All documents • Updated 3 minutes ago" (currency switched to $); collaborator cluster `T5 / JD JS JS` + `👥 Manage`. The right panel's FILLABLE FIELDS FOR now shows a selected recipient **`● Jane Doe (you)`** (orange dot) and the field tiles render in the recipient's **orange** accent.

## 2. Frame-by-frame narrative

### Frame 0 — Thumbnail panel + page context menu
- Left sidebar (page navigator) is open, ~320px wide:
  - Header: `Agreement 1 JDMobbin Co… ˄` (collapse chevron) + `3 pages`.
  - Numbered thumbnail list:
    1. **Page 1** — selected: green border, light-green backdrop; miniature of page 1 (logo, heading, video, table, two-column text sections, "Our advantages"); kebab `…` at its top-right (open).
    2. **Page 2** — cover page miniature (image placeholder, Document Title, Document subtitle, small field boxes).
    3. **Page 3** — attachment row: paperclip icon + **`Dummy Data…`** (truncated) in a bordered card (not a page miniature).
  - **Context menu** anchored to page 1's kebab, rows: `Page properties` (sliders icon) · `Duplicate` (copy icon) · `Merge with page above` (merge icon — **disabled/greyed**, page 1 has nothing above) · `Add to Content Library` (library icon) · `Delete page` (trash icon).
- Main canvas: header `Agreement 1 JDMobbin Contract` + `3 pages` + `+` + `…`; page 1 content (logo, blue Poppins heading, `[Client Address]`, video).
- Right: Content panel with orange recipient-assigned field tiles; rail unchanged (a `$` icon appears in the rail in this doc state — pricing/billing entry).

### Frame 1 — Page deleted
- Clicked `Delete page` → immediate deletion, no confirmation dialog visible:
  - Sidebar header now `2 pages`; list renumbered: **1 = former cover page** (selected, green border), **2 = `Dummy Data…` attachment**.
  - Canvas header `Agreement 1 JDMobbin Contract` + `2 pages`; canvas shows the cover page: "Click to upload an image" placeholder, **Document Title**, **Document subtitle**, and recipient-colored fillable fields laid onto it: text field `Value 1` (green border), `Initials` box (olive/green), radio group `● Yes / ○ No` (Yes selected, green), dropdown `Please select... ▾`, `✎ Signature` box.
  - Status "Updated less than a minute ago".

## 3. Exhaustive UI inventory

(Standard chrome per Adding-a-text-block §3, plus this doc's bundle header `Agreement 1` and `$0.00` currency.)

Flow-specific:
- **Page navigator sidebar**: collapse chevron; document group header (`Agreement 1 JDMobbin Co…`, `N pages`); vertical list of numbered thumbnails (number in grey left gutter); selected thumbnail = 2px green border + pale green surround; hover kebab `…` per thumbnail; attachments render as compact paperclip cards, not miniatures.
- **Page context menu** — verbatim: `Page properties`, `Duplicate`, `Merge with page above` (disabled state: grey icon+label), `Add to Content Library`, `Delete page`. White card, icons left, ~44px rows; destructive action last, no divider.
- **Recipient-assigned field tiles** (right panel): same tiles as always (Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp) but tinted **orange** (border/label/glyph) matching `● Jane Doe (you)`.
- Cover page with live fillable fields: bordered input `Value 1`, filled `Initials` chip, radio `Yes`(selected)/`No`, `Please select...` dropdown, `Signature` slot with pen icon.

## 4. Interaction & motion details

- Page management lives on **thumbnails**, not the canvas: select (click), per-page kebab menu for properties/duplicate/merge/library/delete.
- `Merge with page above` is context-sensitive (disabled for the first page) — pages can be merged into continuous flows.
- Deleting selects the next page automatically and renumbers; deletion appears immediate (undo presumably available via the persistent undo button).
- Selection color for pages is the brand green, consistent with block/table selection accents.
- Recipient assignment recolors field affordances everywhere (panel tiles and on-page fields) to the recipient's color — an at-a-glance ownership system (orange = Jane Doe here; green fields on the cover page belong to another recipient).

## 5. Visual design notes

- Thumbnails ~200px wide, white with 1px grey border; selected = green border + soft green halo; numbers ~13px grey.
- Context menu identical style to all other menus (white, shadow, grey icons, dark labels; disabled row at ~40% opacity).
- Attachment card: white, 1px border, paperclip glyph + bold truncated name.
- Field colors: each recipient gets a hue (orange, green…); fields draw border/fill tints from it.

## 6. Data-model implications

- Page list is an ordered collection containing heterogeneous entries: **content pages, cover pages, attachments** — all addressable in the navigator.
- Page-level operations: delete, duplicate, merge-with-previous (concatenate flows), export-to-content-library, properties (per-page settings) — page must be a first-class object with its own id/metadata.
- Documents can be grouped into a bundle/"Agreement" wrapper (`Agreement 1 / JDMobbin Contract` breadcrumb) with bundle-level page counting.
- Fillable fields are placed on pages with `{ assigneeRecipientId, type, value/state }`; recipient color derives from the recipient record, and the panel's picker (`Jane Doe (you)`) sets the active assignee for newly placed fields.
- Deleting a page cascades to its blocks/fields; numbering and "N pages" metadata recompute reactively.

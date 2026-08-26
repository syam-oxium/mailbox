# PandaDoc block editor — architecture summary (from 7 documented flows)

Synthesized from: Adding-a-text-block, Formatting-text, Adding-a-table, Adding-an-image, Reordering-blocks, Adding-a-cover-page, Deleting-a-page.

## 1. Shell layout

Three-region shell, always present:
1. **Top app bar** — hamburger, document title + `DOCUMENTS` tag (optionally prefixed by a bundle name, e.g. `Agreement 1 /`), status line (`Draft • <currency> 0.00 • All documents • Updated …`), collaborator avatars + `Manage`, `Invite`, green `Send ▾`, preview (eye), comments, info, kebab, `? Need help`, avatar.
2. **Second bar** — left: page counter, `+ Document`, undo/redo; right: `✎ Editing ▾` mode pill. This bar is **modal**: when a text context is focused it swaps to the rich-text toolbar (`<Paragraph style> ▾ | <Font> ▾ | <Size> ▾ | B I U A̲ ⋯ | align ×4 | bullet/numbered | outdent/indent | ⋯`), and returns to idle when focus leaves.
3. **Workspace** — grey canvas holding white letter-size pages with drop shadows; optional **left page-navigator sidebar** (numbered thumbnails, per-page kebab menus); **right icon rail** (Content `+`, Recipients, Content Library, Variables, Design palette, Fields, Link, Apps, and per-doc extras like `$`) that opens ~350px panels; green chat FAB bottom-right.

Canvas header above the pages: document title, `N pages`, centered `+` (add content/page), `…` overflow — replaced by a contextual label (e.g. `COVER PAGE`) on special page types.

## 2. Canvas / page model

- Document → **ordered page list**; entries may be content pages, **typed pages** (cover page with fixed template slots), or **attachments** (paperclip cards in the navigator).
- Page 1..N render as separate white sheets; add-page `+` appears below the last page and in the canvas header, opening the insert menu: `Cover page / Blank page / Content Library / Upload file / — / Add attachment / — / Canva`.
- Page operations live on thumbnails: `Page properties / Duplicate / Merge with page above (context-disabled) / Add to Content Library / Delete page`.
- Layout inside a page: **rows → columns → blocks**. Everything defaults to a single full-width column; dropping a block at another block's left/right edge creates side-by-side columns automatically; text reflows to column width.

## 3. Block palette (Content panel)

- `BLOCKS` grid (2-col tiles, label + glyph): **Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break**.
- `FILLABLE FIELDS FOR` + recipient picker ("Start typing name or email" → e.g. `● Jane Doe (you)`), then tiles: **Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp**. Tiles and placed fields tint to the selected recipient's color (orange, green, …) — fields carry an assignee, content blocks don't.
- Empty documents show an on-canvas empty state (dashed `Text` chip + "Drag and drop content blocks from the sidebar, or choose from the options below.") plus a "Content Library › Get started" template strip with `Upload`.

## 4. Insertion & drag-and-drop system

One visual grammar for all drags:
- **Press** a palette tile → tile darkens and grows a ⠿ grip; **drag** → source dims, a white **ghost chip** (type label + glyph, drop shadow) follows the cursor.
- **Drop indicators:** horizontal blue ~2px line between blocks = insert into the stack; **vertical** blue line at a block's side = create/join a column beside it; an empty page is one big target.
- **Drop** → block instantiates with sensible defaults (table = 2×2 with header row; image = "Click to upload an image" placeholder) and takes focus.
- **Reordering** uses the identical mechanic via each block's left-edge ⠿ handle; the origin shows greyed ghost content until drop.
- Media are two-stage: placeholder block → **Upload file modal** (drag-drop zone "Drag and drop your file here", "Supported files: JPG, PNG, GIF, WebP", green `Select file`, sources: local/Google Drive/Dropbox/Box/OneDrive, library nav: Pages / Upload file / My content / Shared with me / Made by PandaDoc / Image Library / Canva, "Automatically add image to Image Library" checkbox, `Uploading...` + filename progress state).

## 5. Selection model & per-block chrome

On hover/selection a block gets:
- 1px outline (grey for text, blue for media objects) + left ⠿ drag handle;
- a **floating dark toolbar** above it — universal suffix: insert (`☰+`), duplicate (`⧉+`), comment (`💬+`), settings (sliders), lock, | trash; type-specific prefix:
  - image: pencil-edit (hover) / align-left·center·right, link, replace-upload;
  - table: add row above/below, add col left/right, header toggle, delete row/col, merge/split, cell fill, cell image;
- media selection adds **8 blue resize handles**; tables add green focused-cell border + green header strip; selected blocks in columns show a green column-boundary line;
- side affordances: blue `+` pill below a selected block (insert-after) and a floating blue comment bubble at the page's right edge;
- tooltips (dark, white text, e.g. "Add row below") on toolbar icons.

Accent semantics: **blue = drag/drop + object selection**, **green = brand, text/table focus, page selection**, **yellow = variable tokens** (`[Client Address]`), **recipient hue = fillable fields**.

## 6. Toolbar & styling behaviors

- Rich text lives in the swapped second bar; paragraph-style dropdown renders each option **in its live style** (`Normal text`, ✓`Heading 1`…`Heading 5`, each with `›`), and hovering a style opens `Apply '<style>'` / `Update '<style>' in theme design`.
- **Theme system** (Design panel): theme card (`Modern`, kebab, `Choose another theme`), `Theme color`, TYPOGRAPHY (`Headings`, `Text`), TABLES (`Table`, `Pricing table`, `Table of contents`), PAGE (`Background`, `Header and Footer`). Headings sub-panel: GENERAL (font, color, B/I/U, capitalization, line spacing 1/1.25/1.5/2, alignment) + per-level accordions H1–H5 (color, font size, text style, capitalization, line spacing, alignment, auto-numbering, tiered-numbers toggle, space before/after px, border). Theme edits restyle matching blocks document-wide, instantly persisted; applying a theme fires a "Theme applied." toast with `Dismiss`.
- Defaults observed: pre-theme Normal = Arial 15, H1 = Arial 30 bold; theme "Modern" = Poppins, blue, H1 30 / H2 24.

## 7. Data model implied

- `Document { bundle?, title, status, currency, pages[], theme, recipients[], updatedAt }`
- `Page { id, type: content|cover|attachment, rows[] , properties }` → `Row { columns[] }` → `Column { blocks[] }`
- `Block { id, type, locked, comments[], settings, …typeProps }`
  - text: rich runs + paragraph-style refs into the theme
  - image: assetId, displaySize, alignment, link
  - table: columns/rows, headerRow flag, per-cell rich text/fill
- `Field { type, assigneeRecipientId, value/state, position }` — placed like blocks but recipient-owned and recipient-colored.
- Assets are library objects (Image Library / Content Library) referenced by blocks; uploads can auto-register.
- Everything edits in place with implicit persistence (timestamp churn), global undo/redo, and per-block locking for collaboration.

## 8. Rebuild checklist (the ten load-bearing mechanics)

1. Modal second bar (document controls ⇄ rich-text toolbar swap on focus).
2. Palette-tile drag with ghost chip + dim source.
3. Blue line drop indicators, horizontal vs vertical semantics (stack insert vs column creation).
4. Floating dark block toolbar = universal ops + type-specific prefix, with tooltips.
5. Left ⠿ handle on every block for re-drag; greyed origin during drag.
6. Two-stage media blocks with the multi-source Upload modal.
7. Default-shaped instantiation (2×2 table, placeholder image) + immediate focus.
8. Theme-referenced paragraph styles with live-styled dropdown and Apply/Update-in-theme split.
9. Page navigator with typed pages, attachment entries, and per-page kebab operations.
10. Recipient-colored fillable-field layer over the content-block layer.

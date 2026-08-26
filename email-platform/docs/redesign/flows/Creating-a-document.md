# Flow: Creating a document (7 frames)

Source folder: `pandadoc-flows/Creating-a-document/` — files `PandaDoc Web Creating a document 0.png` … `6.png`

## 1. Purpose

The user starts from an existing document in the editor, opens the global nav, launches the **"Create a document"** wizard, chooses **Blank document**, names it ("JDMobbin Contract"), skips/continues past recipients, and lands in a fresh empty document editor ready for block-based authoring. Demonstrates the 3-step create pipeline: **Get started → Add recipients → Review content**.

## 2. Frame-by-frame narrative

### Frame 0 — Starting point: full document editor
- Screen: editor for "**Website Development Proposal & Agreement**" with grey `DOCUMENTS` badge next to the title. Status line under the title: "◦ Draft • $0.00 • 📁 All documents • Updated 5 minutes ago".
- Top bar right cluster: avatar chips **JS**, **JD** + "👥 Manage" (bordered pill), "**+👤 Invite**" (bordered pill), green "**Send ▾**" split button, then icon buttons: eye (preview), speech bubble (comments), ⓘ (info), ⋮ (kebab/more), separator, "**? Need help**", **JD** user avatar.
- Second toolbar: page-copies icon with count "**1**", "**+ Document**", undo ↶, redo ↷ (both grey/disabled-looking); right side "**✏ Editing ▾**" mode selector (light-green tinted pill).
- Canvas (grey `#f0efec` background): document header block "Website Development Proposal & Agreement" (bold ~20px), "8 pages" grey subline, a centered **+** insert button, "**…**" overflow at top right of page area. First page renders a full-bleed dark aerospace photo cover with white overlaid text: "WEBSITE DEVELOPMENT PROPOSAL & AGREEMENT / For / **[Client.Company]**" ([Client.Company] is a variable token — dark text on yellow-olive highlight with border), "Created by:" then tokens `Jane` `Doe` `JDMobbin` (each in yellow-outlined token boxes), "Prepared for:" then `Jessica` `Smith` `[Client.Company]` tokens, plus a white geometric logo top-right.
- Right side: slim vertical **tool rail** (icons top-to-bottom): blue circle **+** (Content, active), people (Recipients), approvals icon, brackets-[i] (Variables), palette (Design), doc-gear (Fields?), paperclip/link (Attachments), grid-plus (Integrations/apps). Then the open **Content panel** (~350px, white): header "**Content**" + X close; section "BLOCKS" — 2-column grid of bordered tiles, each label + small icon: **Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break**; section "FILLABLE FIELDS FOR" with recipient selector "🟢 **Jessica Smith** ▾" (green presence dot); grid of field tiles: **Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp** (field tiles have a warm/tan tint vs the grey block tiles).
- Bottom-right chat FAB with ×.

### Frame 1 — Nav drawer opened
- User clicked the hamburger (top-left). The **navigation drawer** slides over the editor (identical composition to Home frame 0): JDMobbin workspace header, **+ Create new…**, Home / Inbox / Reports(🔒) , APPS: Documents (expanded: My documents [active], Templates, Content library, Catalog, Forms), Automations ˅, Contacts, EXPLORE: Marketplace, Template gallery, bottom Invite people + Jane Doe row.
- Editor remains visible to the right of the drawer, unchanged.

### Frame 2 — "Create a document" wizard (modal)
- User clicked **+ Create new…** (choosing Document). A **full-screen modal** (white sheet, ~95% viewport, rounded corners, dark scrim leaking at edges) replaces the view.
- Modal top bar: centered 3-step **stepper**: "● **Get started**" (green dot + green bold text) → chevron › → "● Add recipients" (grey dot, dark text) → chevron › → "● Review content" (grey). Far right: **✕** close.
- Left rail of modal (~330px): group 1 (with icons): **Quick access** (clock icon; active = grey pill), **My templates** (page icon), **Shared with me** (people icon). Group heading "**Import From**" (bold ~15px): **Local file** (upload-tray icon), **Google Drive** (grey drive triangle), **Dropbox** (grey box glyph), **OneDrive** (grey cloud), **Box** ("box" wordmark glyph). Group heading "**Template Gallery ✦**" (sparkle icon): links **Featured**, **Community Gallery**, **Presentations**, "**More ˅**".
- Main column: H1 "**Create a document**"; search input "🔍 Search templates" (full-width, bordered, rounded); large **drag-and-drop zone** — dashed 1px border rectangle: centered bold "Drag and drop your files here", grey "Supported files: PDF, Word, PowerPoint, JPG, PNG", and a white bordered button "**⬆ Select files**" (green text + green upload icon).
- Section header row: "**Create a document from a template, or start with a blank document**" (bold), right-aligned **view toggle**: list icon (≡, inactive grey) + grid icon (⊞, active dark on grey pill).
- Template **grid** (6 columns × 2 rows visible; card = 3:4 portrait thumbnail with hairline border + centered caption below):
  - Row 1: **Blank document** (white card with large grey +), **New Template** (plain white card), **Website Development Proposal &…** (dark aerospace cover thumb), **Sample Sales Quote** (white doc thumb with green accents), **Sample Invoice** (white invoice thumb), **Start exploring here! (Product guide)** (thumb: "Welcome to PandaDoc!" with blue scribble).
  - Row 2: **Sample Sales Proposal** ("Sales Proposal for [Client.Company]" thumb), **Conversion Rate Optimization Propos…** (lavender geometric thumb), **HVAC Proposal Template** (yellow thumb), **Business Proposal Template UK** (purple thumb "Business Proposal Template for [Client.Company]"), **Advertising Sales Proposal Template** (blue swirl thumb), **Mortgage Proposal Template** (beige interior-photo thumb).

### Frame 3 — Step 2: Add document recipients (default name)
- User clicked **Blank document**. The wizard advances: stepper now "✓ **Get started**" (green check) → "● **Add recipients**" (green dot, active) → "● Review content" (grey). Top-left gains "**← Back**".
- Content (left-aligned column, ~1100px wide): H1 "**Add document recipients**", subtitle "Who'll be receiving this document?".
- Field label "**Document name** *" (red asterisk) over a full-width bordered input, focused, containing default value "**New document**" (dark 1px focus border).
- Below, a **recipient card**: white card with a 4px **orange left accent bar**; inside, bold label "**Add recipient**" and an underlined input with placeholder "Start typing name, email or group" (grey fill, bottom border only).
- Under the card, left: "**👤+ Add recipient**" text button (adds another recipient card). Right: "**Skip**" (grey rounded button) and "**Continue**" (solid green rounded button, white text).

### Frame 4 — Document renamed
- Only change: the user cleared the name and typed "**JDMobbin Contract**" into Document name. All other elements identical (recipient input left empty).

### Frame 5 — Creating: editor skeleton + "Connecting…"
- User clicked **Continue** (with no recipients ⇒ acts like Skip). The wizard closes; a **loading editor shell** shows: top bars empty/placeholder (grey block where the title goes, "+ Document", undo/redo), canvas shows a white page with grey **skeleton rectangles** (two-column block, then two full-width blocks), and a centered dark toast pill near the bottom: "**Connecting…**".
- Right panel already renders "**Content**" with "FILLABLE FIELDS FOR" and a search select "🔍 Start typing name or email ▾" plus the 10 field tiles (Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp). BLOCKS section not yet rendered. Left tool rail shows a reduced icon set while loading.

### Frame 6 — New empty document ready
- Editor fully loaded for "**JDMobbin Contract**" `DOCUMENTS` — status line "◦ Draft • SGD 0.00 • 📁 All documents • Updated less than a minute ago". Top-right: Invite, green Send ▾, eye, comment, ⓘ, ⋮, Need help, JD avatar (no recipient chips — none added).
- Canvas: doc header "JDMobbin Contract", "1 page", + and … controls. The page is empty except: a dashed drop target tile "**Text** ⊤" (dashed border, centered upper-middle) and helper copy "Drag and drop content blocks from the sidebar, or choose from the options below."
- Bottom sheet/drawer docked over the page: breadcrumb "**Content Library** › **Get started**" (Content Library grey, Get started bold), right side "**⬆ Upload**" button + collapse chevron ˅; below, a horizontal **carousel of 5 starter page thumbnails** (Large Header text page, dark "DOCUMENT TITLE" cover, Large Header variant, yellow "Document Title" cover with photo, Large Header with coral graphic) with ‹ › arrows at the sides.
- Right Content panel now full: BLOCKS grid (Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break) + FILLABLE FIELDS FOR with "Start typing name or email ▾" search select + 10 field tiles.

## 3. Exhaustive UI inventory

### Editor top bar (frames 0, 6)
- Left: hamburger ☰ (frame 0) — after creation the hamburger is present too; **Document title** (bold 16px) + grey uppercase badge "DOCUMENTS" (rounded rect, ~10px letters); status line: grey status dot + "Draft" • currency amount ("$0.00" / "SGD 0.00") • folder icon + "All documents" • "Updated X ago".
- Right: recipient avatar chips (when recipients exist) + "Manage" with people icon (bordered pill); "+ Invite" (bordered pill, person-plus icon); **Send ▾** (solid green, white text, dropdown caret — primary CTA); icon group: eye, comment bubble, info ⓘ, kebab ⋮; "? Need help"; user avatar JD.
- Secondary bar: pages icon + count "1"; "+ Document"; undo/redo; right-aligned "**✏ Editing ▾**" (mode dropdown, light green tint — implies other modes e.g. previewing/suggesting).

### Wizard modal chrome (frames 2–4)
- Stepper labels exactly: "Get started", "Add recipients", "Review content"; states: green dot+green text (current), green check ✓ (done), grey dot+dark text (pending); chevron separators. "Back" (← arrow + text) appears from step 2. "✕" close at top right (same position all steps).

### Wizard left rail (frame 2)
- **Quick access / My templates / Shared with me** (icon rows, active = light grey rounded fill).
- "Import From" header; **Local file, Google Drive, Dropbox, OneDrive, Box** — grey monochrome icons at rest.
- "Template Gallery ✦" header; **Featured, Community Gallery, Presentations, More ˅** text links (dark grey).

### Create-a-document main area (frame 2)
- H1 "Create a document" ~30px bold.
- Search field placeholder "Search templates".
- Dashed dropzone: copy verbatim — "Drag and drop your files here" (bold 16px), "Supported files: PDF, Word, PowerPoint, JPG, PNG" (grey 14px), button "Select files" (upload icon, green label, white bg, hairline border, subtle shadow).
- Section title "Create a document from a template, or start with a blank document"; list/grid toggle (two icon buttons; active has darker icon on grey pill).
- 12 template cards (named above). Card anatomy: bordered portrait thumbnail, 8px radius, caption centered under card, 1–2 lines, bold 14px.

### Add recipients step (frames 3–4)
- H1 "Add document recipients" (~30px bold); subtitle "Who'll be receiving this document?" (grey 15px).
- "Document name *" label (bold 14px, red asterisk); text input 100% width, 44px tall, 4px radius.
- Recipient card: white, hairline border, 4px orange-vermilion left edge; inner label "Add recipient" bold 15px; underline-style input, placeholder "Start typing name, email or group".
- "Add recipient" secondary action: person-plus icon + text, dark grey.
- Buttons: "Skip" — grey `#eee` fill, dark text; "Continue" — solid green, white text; both ~40px tall, 6px radius, right-aligned pair.

### Loading state (frame 5)
- Skeletons: grey rounded rectangles in page layout positions; toast "Connecting…" — charcoal pill, white 14px text, centered near bottom of canvas.

### Empty document canvas (frame 6)
- Page header: title (bold ~20px, editable), "1 page" grey caption, centered "+" (insert page/block), "…" page overflow menu.
- Dashed "Text" quick-drop tile: ~160×64px, dashed 1.5px grey border, label "Text" + text-block icon.
- Helper: "Drag and drop content blocks from the sidebar, or choose from the options below." (grey, centered, 15px).
- Content Library bottom drawer: header row breadcrumb "Content Library › Get started"; "Upload" button (upload icon + label, hairline border) + chevron collapse; thumbnail carousel with paging arrows.

### Content side panel (frames 0, 5, 6)
- Header "Content" (bold 16px) + ✕.
- "BLOCKS" label (grey uppercase 11px). Tiles 2-col grid, each ~150×56px, hairline border, 6px radius, label left + glyph right: Text (⊤ lines), Image (mountain), Video (play), Table (grid), Pricing table ($≡), Quote builder (bag), Table of contents (list), Page break (scissors dashed).
- "FILLABLE FIELDS FOR" label; recipient selector variants: named "🟢 Jessica Smith ▾" (frame 0) or search "🔍 Start typing name or email ▾" (frames 5–6).
- Field tiles (tan/beige tint + darker warm icons): Text field (A|), Signature (pen), Initials (IN), Date (calendar), Checkbox (☑), Radio buttons (◉), Dropdown (▼ box), Card details (credit card), Collect files (⬆), Stamp (stamp).
- Left vertical tool rail (~56px wide, icons stacked): blue "+" active dot(Content), people, layers/approvals, tokens, palette, form-gear, link, apps-grid. Active tool gets the filled blue circle.

## 4. Interaction & motion details
- Hamburger → drawer overlay (editor stays interactive-looking behind, dimmed only by the drawer's shadow).
- "+ Create new…" → full-screen modal wizard (route-level takeover with scrim), closable with ✕ at any step; step 2+ adds Back.
- Choosing "Blank document" advances the stepper (card click = primary action, no confirm).
- Document name field is pre-focused with a default value ("New document"), enabling immediate rename-by-typing.
- Continue with no recipients behaves like Skip (both proceed; Continue is emphasized).
- Creation shows an optimistic editor skeleton + "Connecting…" toast rather than a blocking spinner.
- Empty state offers three entry paths simultaneously: drag blocks from side panel, dashed quick "Text" tile, or pick a starter page from the bottom Content Library carousel; the carousel pages horizontally with ‹ › and can collapse via chevron.
- "Editing ▾" suggests a mode switcher popover on the toolbar.

## 5. Visual design notes
- Same system palette as Home: brand green CTAs, white surfaces, `#f0efec` canvas grey, hairline `#e6e5e1` borders, 6–8px radii.
- Wizard uses generous whitespace: single centered content column, 32px+ paddings; H1s ~30px.
- Orange-vermilion accent bar on the recipient card is a deliberate "attention/required" cue distinct from the green action color.
- Variable tokens in documents render as yellow-highlight boxes with thin olive borders — visually distinct from normal text.
- Field tiles use a warm sand tint (#f7f2ea-ish) to separate "fields assigned to a person" from neutral grey "content blocks".
- Skeleton loading = flat grey rounded blocks, no shimmer visible in stills.

## 6. Data-model implications
- **Document creation sources**: blank, new template, existing template (My/Shared/Gallery), imported file (local/Drive/Dropbox/OneDrive/Box) — one wizard, one pipeline.
- **Wizard state machine**: get-started → add-recipients → review-content; recipients optional (skip); document name required (`*`), defaulting to "New document" or derived from source file.
- **Document**: name, status Draft on create, currency (workspace default — SGD here), folder ("All documents"), pages count, updatedAt.
- **Recipients**: entered by name/email/group; groups are a first-class recipient type; multiple recipient cards supported ("Add recipient" repeater).
- **Blocks** taxonomy: Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break.
- **Fillable fields** taxonomy (assigned to a specific recipient): Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp — the "FILLABLE FIELDS FOR <person>" selector implies field→recipient ownership.
- **Variables**: `[Client.Company]`, `Jane`/`Doe` etc. — token objects bound to document/recipient properties, rendered inline in content.
- **Content Library**: reusable page/section snippets, browsable in a drawer, plus "Upload" into it.
- Currency mixed per document ($ vs SGD) confirms currency is a document attribute, not global.

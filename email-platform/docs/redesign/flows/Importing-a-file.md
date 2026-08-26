# Flow: Importing a file (6 frames)

Source folder: `pandadoc-flows/Importing-a-file/` — files `PandaDoc Web Importing a file 0.png` … `5.png`

## 1. Purpose

From the "Create a document" wizard the user browses the wizard's left-rail sections ("Shared with me", then "Local file"), uploads a local **.pptx** file, watches the uploading state, gets an auto-named document on the recipients step, and continues into the editor where the file's pages have been converted into an editable document with an "UPLOADED" section. Demonstrates the file-import branch of the create pipeline and the accepted file types.

## 2. Frame-by-frame narrative

### Frame 0 — Wizard default ("Quick access")
- The "Create a document" modal exactly as described in *Creating-a-document* frame 2: stepper (**Get started** active, Add recipients, Review content), ✕ close; left rail (Quick access active, My templates, Shared with me; Import From: Local file, Google Drive, Dropbox, OneDrive, Box; Template Gallery ✦: Featured, Community Gallery, Presentations, More ˅); main area: H1 "Create a document", "Search templates" input, dashed drop zone ("Drag and drop your files here" / "Supported files: PDF, Word, PowerPoint, JPG, PNG" / "⬆ Select files"), template grid ("Blank document", "New Template", "Website Development Proposal &…", "Sample Sales Quote", "Sample Invoice", "Start exploring here! (Product guide)", "Sample Sales Proposal", "Conversion Rate Optimization Propos…", "HVAC Proposal Template", "Business Proposal Template UK", "Advertising Sales Proposal Template", "Mortgage Proposal Template"). Behind the modal, the previous editor (dark cover page) peeks at the bottom edge.

### Frame 1 — "Shared with me" (empty state)
- User clicked **Shared with me** in the left rail (row now active with grey pill highlight; icons row order unchanged).
- Main area replaced by: H1 "**Shared with me**" and a centered **empty state**: a playful black ink-blob illustration with two white eyes (panda-esque), caption below in bold dark 15px: "**Your library is empty**". No CTA button.
- Everything else (stepper, rail) unchanged.

### Frame 2 — "Local File" import pane
- User clicked **Local file** under "Import From" (now the active/highlighted rail row).
- Main area: H1 "**Local File**"; subtitle "Upload your own file or convert a .docx file into an editable PandaDoc".
- A very large dashed-border rectangle fills the pane (~1200×880px) with centered stack: bold "Drag and drop your files here", grey "Supported files: PDF, Word, PowerPoint, JPG, PNG", white bordered "**⬆ Select files**" button (green icon+text).

### Frame 3 — Uploading state
- User picked a file via Select files (or dropped it). The dashed zone is replaced by a plain bordered panel with a centered stack: bold "**Uploading**…" (trailing ellipsis dots), filename line "**Green minimalist professional Business Proposal Presentation.pptx**" (grey, 15px), and a grey "**Cancel**" button.
- Note: the trial banner is now visible above the modal top edge ("Your PandaDoc trial ends in 13 days…" partially occluded) — captures were taken in a different session (13 days vs 9).

### Frame 4 — Auto-advanced to "Add document recipients"
- Upload finished → wizard automatically moves to step 2. Stepper: ✓ Get started → ● **Add recipients** (active) → ● Review content; "← Back" top-left.
- H1 "Add document recipients"; subtitle "Who'll be receiving this document?".
- "**Document name** *" input prefilled with "**Green Business Proposal Presentation**" — the platform auto-derived and shortened the name from the filename (dropped "minimalist professional", dropped extension).
- Orange-accented "Add recipient" card with "Start typing name, email or group" underline input; "👤+ Add recipient" button below-left; "Skip" (grey) and "Continue" (green) bottom-right.

### Frame 5 — Imported document in the editor
- User clicked Continue. Editor loads: trial banner on top ("Your PandaDoc trial ends in **13 days**. Start your subscription today" with ✕), then the standard editor chrome.
- Title bar: "**Green minimalist professional Business Proposal Presentation**" + `DOCUMENTS` badge (full original filename—without extension—is the internal document title; the typed short name appears not to have replaced it in the header, indicating title in header = document name shown post-create; here it displays the original long name) — status "◦ Draft • SGD 0.00 • 📁 All documents • Updated 1 minute ago".
- Toolbar: pages "1", + Document, undo/redo, "✏ Editing ▾".
- Canvas: doc heading "Green minimalist professional Business Proposal Presentation", "**13 pages**", + and … controls. First converted page renders the deck's cover: white slide, left dark-green vertical band, "Arowwai Industries" text logo, green pill "Presentation 2023", huge dark-green serif-ish "BUSINESS PROPOSAL", "www.reallygreatsite.com". Below the first page a section divider label "**UPLOADED**" (grey uppercase) with its own centered + and … controls, and the top sliver of the next converted page.
- Right: full Content panel (BLOCKS grid + FILLABLE FIELDS FOR with "🔍 Start typing name or email ▾" and the 10 field tiles). Left vertical tool rail present. Chat FAB bottom-right.

## 3. Exhaustive UI inventory

### Wizard left rail (constant across frames 0–4)
- Rows and exact labels: **Quick access** (clock), **My templates** (file), **Shared with me** (two people); header "**Import From**"; **Local file** (tray-up), **Google Drive**, **Dropbox**, **OneDrive**, **Box**; header "**Template Gallery ✦**"; **Featured**, **Community Gallery**, **Presentations**, **More ˅**.
- Active row: light-grey rounded-rect fill, label bolded; icons stay grey.

### "Shared with me" pane (frame 1)
- H1 "Shared with me" 30px bold; empty-state illustration ~130px wide (black blob, white oval eyes, small motion strokes); caption "Your library is empty" bold 15px, centered under illustration; whole stack vertically centered in the pane.

### "Local File" pane (frames 2–3)
- H1 "Local File"; subtitle: exact copy "Upload your own file or convert a .docx file into an editable PandaDoc" (grey 15px).
- Idle: dashed 1px rounded rectangle; center stack: "Drag and drop your files here" (bold 16px), "Supported files: PDF, Word, PowerPoint, JPG, PNG" (grey 14px), "Select files" button (white, hairline border, green upload icon + green semibold label, ~40px tall).
- Uploading: solid hairline-bordered panel (no dash); "Uploading…" bold 18px; filename grey 15px; "Cancel" — grey `#eee` fill button, dark 14px text; all centered.

### Recipients step (frame 4)
- Identical anatomy to Creating-a-document frames 3–4 (H1, subtitle, "Document name *", orange-accent recipient card with underline input placeholder "Start typing name, email or group", "Add recipient" text button, Skip + Continue). Only the name value differs: "Green Business Proposal Presentation".

### Post-import editor (frame 5)
- Trial banner: pale yellow, "Your PandaDoc trial ends in **13 days**." + green link "Start your subscription today", ✕ right.
- Header/status/toolbar/right-panel: identical component inventory to Creating-a-document frame 6.
- Page area: converted pages stack vertically; "13 pages" count under the doc title; a grey uppercase band label "**UPLOADED**" between the title header block and/or after page 1 marking the imported-content section, with its own + (insert) and … (section menu) controls.

## 4. Interaction & motion details
- Rail rows switch the wizard's main pane in place (no step change) — the stepper only advances on choosing a creation source that produces a document.
- Drag-and-drop AND file-picker are both supported (dashed affordance + Select files).
- Upload is cancellable mid-flight (Cancel button); progress shown as an indeterminate "Uploading…" label (no percentage bar visible).
- On success the wizard auto-advances to Add recipients with a pre-filled, cleaned-up document name (editable).
- Conversion result: each source page/slide becomes a rendered page inside an "UPLOADED" document section; the doc is immediately editable and gets the standard block/field tooling around it.
- Empty state for "Shared with me" is purely informational (no CTA) — the illustration adds brand personality.

## 5. Visual design notes
- The dashed dropzone uses ~4px dash spacing, grey `#c9c8c4` stroke, 4–6px radius, generous inner whitespace (~300px tall idle, ~880px when opened from Local file pane).
- Empty-state illustration is monochrome black — consistent with the promo-card line-art style on Home.
- "Uploading…" state swaps dash→solid hairline to signal an in-progress container.
- The pptx conversion preserves slide colors (dark green #244b35-ish band, script/serif display type) inside the neutral editor canvas — imported content keeps its own art direction.
- Section label "UPLOADED" mirrors the date-group labels on Home: 11px uppercase grey on a light band.

## 6. Data-model implications
- **Import sources**: local file, Google Drive, Dropbox, OneDrive, Box (integrations), plus templates/shared libraries — all funnel into document creation.
- **Accepted formats**: PDF, Word, PowerPoint, JPG, PNG; .docx gets special "convert into editable PandaDoc" treatment (copy explicitly calls this out).
- **Upload job**: file → async upload (cancellable) → conversion → document with N pages; original filename retained; a suggested display name is derived (trimmed) and user-editable at the recipients step.
- **Document sections**: imported content lands in a named section ("UPLOADED"), implying documents = ordered sections = ordered pages/blocks.
- **Shared with me**: a per-user library of templates/documents shared by teammates (empty here) — separate from "My templates".
- Trial metadata again surfaces (13 days) — banner is rendered above every screen including the editor.

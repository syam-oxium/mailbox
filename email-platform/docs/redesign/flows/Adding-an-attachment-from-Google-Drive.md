# Flow: Adding an attachment from Google Drive (5 frames)

Source folder: `pandadoc-flows/Adding-an-attachment-from-Google-Drive/` — frames `PandaDoc Web Adding an attachment from Google Drive 0.png` … `4.png`.

## 1. Purpose

The user attaches a supporting file to the document from a connected **Google Drive** account. Path: **Attachments** panel (paperclip icon in the right icon rail, empty state) → **"Add attachment"** → **"Upload file"** dialog (drag-and-drop + cloud-source tabs) → switch source to **Google Drive** → browse the connected account's **My Files** → pick a file. The file lands in (a) the Attachments panel under "ATTACHED BY SENDER" and (b) a visible **ATTACHMENT** section under the document pages. A toast reports "You have successfully added the Attachments app." (attachment capability is itself an app that gets added on first use).

## 2. Frame-by-frame narrative

### Frame 0 — Starting state: page 1, Content panel
- Standard editor: "JDMobbin Contract" (2 pages, "Draft • SGD 0.00", "Updated less than a minute ago"), black logo tile, black H1 "JDMobbin Web Design Agreement", YouTube block. Right panel = **Content** with BLOCKS grid (Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break), **FILLABLE FIELDS FOR** search select ("Start typing name or email"), field tiles (Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp). Icon rail: `+` (active), people, variables, fields, palette, form, **link/paperclip**, apps-grid. Avatars JD/JS/JS.

### Frame 1 — Attachments panel, empty state
- **User action:** clicked the **paperclip/link icon** in the icon rail (now active with indicator bar).
- Right panel header: **"Attachments"** + `×`. Empty state, vertically centered:
  - Large gray **paperclip glyph**.
  - Bold **"No attachments"**.
  - Gray helper: **"All attachments will be stored here and can be downloaded."**
  - **"Add attachment"** button — pale-green tinted fill, green label (soft-primary style).
- Canvas note: the H1 currently shows blue italic/underlined styling ("JDMobbin Web Design Agreement" mid-edit with dotted underline — the capture session was experimenting with heading styles) and the `[Client Address]` token is present. Meta "Updated 4 minutes ago".

### Frame 2 — "Upload file" dialog (local-upload tab)
- **User action:** clicked **"Add attachment"**.
- A large two-pane modal opens over the canvas (leaving the Attachments panel visible at right):
  - **Left rail (file-source navigator, ~280px)**:
    - **"Pages"** (page icon)
    - **"Upload file"** (upload icon) — active row with light-gray highlight
    - Section **LIBRARY**: **"My content"**, **"Shared with me"**, **"Made by PandaDoc"** (each with icon)
    - Section **MEDIA**: **"Image Library"**, **"Canva"** (C logo)
  - **Right pane**: title **"Upload file"** + `×`; helper line **"Our per-document upload limit is 10 files (50 MB each)."**; a huge dashed-border dropzone with centered bold **"Drag and drop your file here"** and a solid-green **"Select file"** button.
  - **Bottom source-switcher bar** (icon tabs centered under the dropzone): **local upload** (tray-arrow icon, currently selected with gray tile), **Google Drive** (triangle logo), **Dropbox**, **box** (wordmark), **OneDrive** (cloud logo).
- This dialog is the generic file-picker used across PandaDoc (same one used for importing pages); "Upload file" left-rail context + source tabs at bottom.

### Frame 3 — Google Drive source: connected account browser
- **User action:** clicked the **Google Drive** icon tab (now highlighted as the active source tile).
- The dropzone is replaced by a Drive browser:
  - **Left column (account/nav)**: bold **"Jane"** (connected account label); gray link **"Disconnect from Google Drive"**; nav items: **"My Files"** (active), **"Shared with me"**, **"Starred"**, **"Team drives"**, **"Search"**.
  - **Right column (file list)**: heading **"My Files"**; column headers **"TITLE"** and **"SIZE"**; rows with file-type glyphs:
    1. (sheet icon) **"Dummy Data - Oceania Fisherman - Data"** — **8.9 KB** (native Google Sheet)
    2. (sheet icon) **"Dummy Data - Oceania Fisherman - Data.csv"** — **71 KB**
    3. (slides icon) **"Green minimalist professional Business Proposal Presentation.pptx"** — **19 MB**
- Canvas behind shows the document scrolled with blue "Document Title" heading visible at top. The modal chrome (title "Upload file", 10-files/50MB helper, left rail) is unchanged.
- The account was already connected (see the separate "Connecting-to-Google-Drive" flow); otherwise an OAuth connect step would appear here.

### Frame 4 — Attachment added (panel + canvas + toast)
- **User action:** clicked a file row (the .xlsx/Sheet "Dummy Data - Oceania Fisherman - Data"); the dialog closed and the file was imported.
- **Attachments panel** now shows a populated state:
  - Helper line at top: **"All attachments will be stored here and can be downloaded."**
  - **"Add attachment"** button (same tinted-green style) now sits above the list.
  - Section label **"ATTACHED BY SENDER"**; entry: bold truncated name **"Dummy Data - Oc... Data.xlsx"** with meta line **"47 KB • APR 22, 2024"**.
- **Canvas**: below the last page a gray strip **"ATTACHMENT"** (uppercase, with center `+`) and a white attachment card: paperclip icon + **"Dummy Data - Oceania Fisherman - Data.xlsx"** + **"47 KB"** — recipients will see/download this from the document itself.
- **Toast** (dark, bottom-center): green circled check + **"You have successfully added the Attachments app."** + `×` — first use of attachments installs the "Attachments app" (same app-activation pattern as Payment).
- The canvas page shown is the fields page (Document subtitle, Value 1, Initials, Signature, checkboxes, Yes/No, Please select..., upload button, Created by / Prepared for tokens). Meta "Updated less than a minute ago".

## 3. Exhaustive UI inventory

### Attachments panel
- Header **"Attachments"** + `×`.
- Empty state: paperclip glyph, **"No attachments"**, "All attachments will be stored here and can be downloaded.", **"Add attachment"** (tinted green).
- Populated state: helper sentence, **"Add attachment"**, section **"ATTACHED BY SENDER"**, attachment rows (bold truncated filename; meta "size • date" in caps-gray, e.g. "47 KB • APR 22, 2024"). (Implied counterpart section for recipient-collected files.)

### Upload file dialog
- Modal ~1000×850px, white, rounded; `×` top-right.
- Title **"Upload file"**; helper **"Our per-document upload limit is 10 files (50 MB each)."** — hard limits worth replicating: 10 files/document, 50 MB/file.
- Left source rail: **Pages / Upload file / LIBRARY: My content, Shared with me, Made by PandaDoc / MEDIA: Image Library, Canva** — the same chooser is reused for page import and library insertion; "Upload file" is the attachment-relevant mode.
- Dropzone: dashed 1px border, centered **"Drag and drop your file here"** + green **"Select file"**.
- Source tabs (bottom, centered icon tiles ~56px): Local upload (tray icon), **Google Drive**, **Dropbox**, **Box**, **OneDrive**; active tab has a light-gray rounded tile.

### Google Drive browser (inside dialog)
- Account column: account first name **"Jane"**, link **"Disconnect from Google Drive"**, nav **My Files / Shared with me / Starred / Team drives / Search**.
- File table: headers **TITLE** / **SIZE**; rows = type icon + name + right-aligned human-readable size; hairline separators. Native Google files (no extension) and uploaded files (.csv, .pptx) both listed; sizes from Drive (8.9 KB / 71 KB / 19 MB).

### Canvas ATTACHMENT section
- Gray band labeled **"ATTACHMENT"** with a centered `+` (add more), then card rows: paperclip icon, filename bold, size below; the section sits after the last page, before the trailing add-`+`.

### Toast
- **"You have successfully added the Attachments app."** with green check and `×` dismiss.

## 4. Interaction & motion details

- Attachments are managed from a rail panel; the add flow reuses the universal file-picker modal with cloud-source tabs.
- Google Drive is a persistent per-user connection (account name + Disconnect link surfaced inside the picker); selection imports a copy into PandaDoc storage (the Sheet became a 47 KB `.xlsx` — native Google formats are converted on import).
- Attachment additions render in two places simultaneously: sender-facing panel list and recipient-facing ATTACHMENT section under the document.
- First-time use auto-activates an "Attachments app" (extension-style), confirmed by toast — capability gating matches the Payment extension pattern.
- Limits are enforced at the picker level (10 files, 50 MB each, per document).

## 5. Visual design notes

- The picker modal is a classic two-pane chooser: gray-highlight active row on the left, content pane right, icon source-switcher docked bottom-center — third-party logos in full color.
- "Add attachment" uses the soft/tinted green button style (vs solid green for global primaries like Send/Save) — a secondary-primary tier.
- Attachment metadata style: bold filename (middle-truncated with ellipsis when long), caps gray meta "47 KB • APR 22, 2024".
- The canvas ATTACHMENT band uses the same section-strip language as page separators (uppercase gray label + centered + on a light-gray background).

## 6. Data-model implications

- **Attachment model**: `{ id, filename, sizeBytes, addedAt, addedBy: 'sender' | recipient, source: 'upload' | 'gdrive' | 'dropbox' | 'box' | 'onedrive', fileRef }` — grouped in UI by "ATTACHED BY SENDER" (implying a recipient-uploaded group as well, fed by the "Collect files" field type).
- Files are copied into platform storage at attach time (Drive-native files converted to Office formats; subsequent size shown is the converted artifact's 47 KB, not Drive's 8.9 KB listing).
- **Cloud connections** are user-scoped integrations `{ provider, accountLabel, status }` with connect/disconnect lifecycle, reused by the generic picker across features.
- Per-document constraints: `maxFiles = 10`, `maxFileSize = 50 MB` — validated in the picker.
- Attachments are part of the send payload: recipients can download them from the delivered document (the visible ATTACHMENT section is the recipient surface).
- The "Attachments app" activation implies a document-apps registry shared with extensions (Payment etc.): `documentApps: ['attachments', 'payment', ...]`.

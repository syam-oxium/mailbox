# Flow: Connecting to Google Drive (3 frames)

Source folder: `pandadoc-flows/Connecting-to-Google-Drive/` — files `PandaDoc Web Connecting to Google Drive 0.png` … `2.png`

## 1. Purpose

Within the "Create a document" wizard, the user opens the **Google Drive** import source, sees the not-yet-connected state with an OAuth connect CTA, and (after connecting) gets an embedded Drive file browser (My Files / Shared with me / Starred / Team drives / Search) from which files can be imported. Demonstrates third-party storage integration UX: pre-auth pitch → OAuth handoff → authenticated browser.

## 2. Frame-by-frame narrative

### Frame 0 — Wizard default
- The standard "Create a document" modal (see *Creating-a-document* frame 2 for the full inventory): stepper (Get started active), ✕; left rail with Quick access (active), My templates, Shared with me, "Import From" (Local file, Google Drive, Dropbox, OneDrive, Box — all grey monochrome icons), "Template Gallery ✦" (Featured, Community Gallery, Presentations, More ˅); main pane with H1 "Create a document", search, dashed dropzone ("Drag and drop your files here" / "Supported files: PDF, Word, PowerPoint, JPG, PNG" / "Select files"), section "Create a document from a template, or start with a blank document" with grid of 12 template cards.

### Frame 1 — Google Drive pane, disconnected
- User clicked **Google Drive** in the rail. The row is now active (grey pill) and its icon switched from grey to the **full-color Google Drive triangle** (green/yellow/blue).
- Main pane: H1 "**Google Drive**"; subtitle "Upload your own file or convert a .docx file into an editable PandaDoc" (same subtitle as Local File).
- A large hairline-bordered panel fills the pane with a vertically centered stack:
  - Bold ~24px heading: "**Upload a file from Google Drive**".
  - Two-line grey copy: "Get files from your Google account." / "We play nice. You just need to login."
  - Primary button: "**Connect to Google Drive**" — solid **Google blue** (#4285F4-ish), white 16px text, ~52px tall, radius 6px. (Notably blue, matching Google branding, not PandaDoc green.)
  - Helper line under the button (grey 14px): "We will open a new page to connect your Google Drive account."

### Frame 2 — Google Drive pane, connected (file browser)
- After the OAuth window completes, the same pane now hosts an embedded **Drive browser** inside the bordered panel:
  - Inner-left column (~200px): account name "**Jane**" (bold ~20px); grey link stack "Disconnect from Google Drive" (wraps to 3 lines); then nav list: **My Files** (active), **Shared with me**, **Starred**, **Team drives**, **Search** (plain dark text items, ~15px, generous spacing).
  - Inner-main: heading "**My Files**" (bold ~20px); table header row "TITLE" / "SIZE" (grey uppercase 11px, right column right-aligned); hairline-separated file rows:
    1. Google Sheets icon (tiny grid glyph) — "Dummy Data - Oceania Fisherman - Data" — **8.9 KB**
    2. CSV/file icon — "Dummy Data - Oceania Fisherman - Data.csv" — **71 KB**
    3. Google Slides icon (small colored slide glyph) — "Green minimalist professional Business Proposal Presentation.pptx" — **19 MB**
  - Rows are click targets for import (clicking a file would start the import → recipients step, mirroring the Local file flow).

## 3. Exhaustive UI inventory

### Left rail state change
- Google Drive rail row: rest = grey monochrome glyph + "Google Drive"; active = light-grey pill + colored brand glyph. (Dropbox/OneDrive/Box presumably behave the same.)

### Disconnected state (frame 1)
- H1 "Google Drive" ~30px; subtitle grey 15px.
- Centered stack inside bordered panel: heading "Upload a file from Google Drive" bold ~24px; body "Get files from your Google account. We play nice. You just need to login." (centered, grey-black); CTA "Connect to Google Drive" (Google-blue fill); caption "We will open a new page to connect your Google Drive account." (grey).

### Connected state (frame 2)
- Account block: first name only ("Jane"); "Disconnect from Google Drive" — quiet grey multi-line link.
- Drive nav labels exactly: "My Files", "Shared with me", "Starred", "Team drives", "Search".
- File table: columns TITLE / SIZE; file-type glyphs (Sheets grid, generic csv, Slides); human-readable sizes ("8.9 KB", "71 KB", "19 MB"); no modified-date, no checkbox — single-click import model.

## 4. Interaction & motion details
- Source panes swap in place inside the wizard (stepper untouched).
- OAuth is a new browser window/tab ("We will open a new page…"); on return the pane re-renders into the authenticated browser without leaving the wizard.
- Connection is persistent per user account (shows "Jane" + Disconnect) — subsequent visits go straight to frame-2 state.
- Drive nav switches the listing (My Files / Shared with me / Starred / Team drives); "Search" is a nav mode rather than an inline field.
- Selecting a file starts the same import pipeline as Local file (upload/convert → auto-named doc → Add recipients step).

## 5. Visual design notes
- The Connect CTA adopts the third party's brand color (Google blue) — an intentional exception to the green primary; rebuilders should treat integration CTAs as brand-colored.
- Colored source icon doubles as a "connected/active" signal in the rail.
- Embedded browser stays inside the single hairline panel — the wizard chrome never changes, keeping the 3-step mental model.
- Type hierarchy inside the pane: pane H1 30px → panel headings 20–24px → rows 15px → table headers 11px uppercase.

## 6. Data-model implications
- **Integration connection** entity: provider (googledrive/dropbox/onedrive/box), connected account (display name), auth tokens, disconnect action; scoped per user.
- **Remote file listing**: provider file id, title, mime/type (iconography), size; folders/spaces: My Files, Shared with me, Starred, Team drives; server-side search.
- Import of a remote file re-enters the standard conversion pipeline (same accepted formats: PDF, Word, PowerPoint, JPG, PNG; .docx → editable conversion).
- The same .pptx uploaded in the Local-file flow also lives in Drive (19 MB) — sources are interchangeable entry points to one importer.

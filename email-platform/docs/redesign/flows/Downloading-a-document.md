# Flow: Downloading a document (4 frames)

> Source: `pandadoc-flows/Downloading-a-document/PandaDoc Web Downloading a document 0..3.png`
> Dark "curated by Mobbin" footer band = capture artifact.

## 1. Purpose

Export the document to a file. The user opens the top-bar **⋮ (kebab) document menu**, hovers **Download** to reveal format choices (**.pdf** / **.docx**), triggers generation (async toast "Generating DOCX file..."), and — when the export is a multi-file bundle — is shown a browser-permission explainer modal ("Allow multiple file downloads").

## 2. Frame-by-frame narrative

### Frame 0 — Document menu opened
Editor for `Agreement 1  JDMobbin Contract` (Draft, $0.00, 3 pages, avatars `T5 / JD JS JS`). Clicking the **⋮** kebab in the top bar opens a right-aligned white dropdown (~390px wide) that overlaps the Content panel:
- ⚙ **Settings** › (chevron — submenu)
- 🔀 **Workflow**
- 🕘 **Version history**
- ✅ **Resolved comments/suggestions**
- (separator)
- **Collaborate**
- (separator)
- **Transfer data to** — ⓘ info icon right-aligned
- (separator)
- **Convert to Template**
- (separator)
- 📄 **Layout setup** — right-aligned grey value `US Letter`
- ⬇ **Download** › (chevron — submenu)
- 🖨 **Print**
- (separator)
- 🗑 **Delete**

### Frame 1 — Download submenu
Hovering/clicking **Download** opens a nested flyout to the right of the item:
- **Download as .pdf**
- **Download as .docx**
(Plain text rows, no icons, white card with shadow.)

### Frame 2 — Generation toast
Menus closed; back to normal editor with the Content panel. A dark snackbar toast is anchored **bottom-left**: **"Generating DOCX file..."** with a circular spinner at its right end. (Timestamp "Updated 6 minutes ago".) This confirms export is asynchronous server-side generation, with the file delivered via browser download when ready.

### Frame 3 — "Allow multiple file downloads" modal
A centered modal (with X) appears for bundle downloads. Top half is an illustration area showing overlapping white file-preview cards with name tabs: `Design Services....pdf` ⌃, `Offer Letter.pdf` ⌃, `Design Quot…` (third clipped). Below:
- Heading (large, bold, centered): **Allow multiple file downloads**
- Body (centered): *"Only one file from this bundle downloaded. To download multiple files, select **Allow** when prompted by your browser. (This will not grant PandaDoc further access to your device.)"* — the word **Allow** is bold.
- Centered grey button: **`Got it`**

## 3. Exhaustive UI inventory

### Kebab menu (full transcription, order preserved)
| Row | Left icon | Label | Right adornment |
|---|---|---|---|
| 1 | gear | Settings | › chevron |
| 2 | workflow (flowchart) | Workflow | — |
| 3 | clock-history | Version history | — |
| 4 | comment-check | Resolved comments/suggestions | — |
| — | separator | | |
| 5 | — | Collaborate | — |
| — | separator | | |
| 6 | — | Transfer data to | ⓘ |
| — | separator | | |
| 7 | — | Convert to Template | — |
| — | separator | | |
| 8 | page | Layout setup | `US Letter` (grey) |
| 9 | download-arrow | Download | › chevron |
| 10 | printer | Print | — |
| — | separator | | |
| 11 | trash | Delete | — |

Rows ~44px, 15px text, icons grey, hover = light grey fill. Items without icons are indented to the same text x-position as icon rows in the middle group (Collaborate / Transfer data to / Convert to Template render without leading icons).

### Download flyout
Two rows: `Download as .pdf`, `Download as .docx`; opens aligned to the Download row's right edge, slightly overlapping.

### Toast (frame 2)
Charcoal rounded rectangle, bottom-left; white 15px text `Generating DOCX file...`; indeterminate spinner (thin ring) right; no dismiss X visible.

### Multiple-downloads modal (frame 3)
- ~640px wide; X close top-right of the modal (in the white illustration zone).
- Illustration: three stacked/overlapping "file card" previews, each with a small pill tab at its bottom containing a doc glyph + filename + collapse chevron (`^`): `Design Services....pdf`, `Offer Letter.pdf`, `Design Quot…`.
- Heading + 4-line centered body copy (transcribed above).
- Single action `Got it` — light grey fill, dark text, centered.

## 4. Interaction & motion details
- Export lives in the document overflow menu, not a dedicated toolbar button; format selection via nested submenu (hover-open).
- Async pattern: request → immediate toast with spinner → browser download starts when generation completes.
- Bundle case: PandaDoc downloads the first file, then educates the user to click the browser's "Allow" prompt for the rest — a one-time informational modal with a single acknowledgement button (no cancel/confirm pair).
- The kebab menu is the same component reused by Version history, Convert to Template, and Transfer data flows.

## 5. Visual design notes
- Menu groups are separated by hairlines into: document meta (Settings/Workflow/Version history/Resolved comments), collaboration (Collaborate), data operations (Transfer data to; Convert to Template), output (Layout setup/Download/Print), destructive (Delete) — Delete isolated at the bottom.
- Right-aligned secondary values inside menu rows (`US Letter`) preview current state without opening the item.
- Toasts: bottom-left for background jobs (generating) vs bottom-center for setting confirmations (reminders) — position communicates scope.

## 6. Data-model implications
- Export formats: PDF and DOCX generated from the canonical block/page model (documents are not stored as files; they are rendered on demand — hence "Generating DOCX file...").
- Documents can contain **multiple sub-documents/attachments forming a bundle** (see "1 of 1 document" counter in Version history and the bundle filenames here); a bundle export = N separate files, requiring multi-download browser permission.
- `Layout setup` (US Letter) is a document-level page-size property that feeds the export renderer.
- Print is a distinct path (browser print of rendered pages) alongside file export.

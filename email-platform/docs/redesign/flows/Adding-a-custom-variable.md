# Flow: Adding a custom variable

Source frames: `pandadoc-flows/Adding-a-custom-variable/PandaDoc Web Adding a custom variable 0..5.png` (6 frames)

## 1. Purpose

The user opens the Variables panel inside the PandaDoc document editor and creates a brand-new **custom variable** ("Client Address") for the document. After creation the variable appears in the panel's variable list (initially with no value, therefore sorted into the "NOT USED" group until it is placed in the document), and a confirmation toast offers to copy the variable token to the clipboard so it can be pasted into document text.

## 2. Frame-by-frame narrative

### Frame 0 — Editor with the Content panel open (baseline)
The document editor shows the document "JDMobbin Contract" with the right-hand side panel open on the **Content** tab (blocks + fillable fields). This is the starting state before the user switches to the Variables tab.

- Top bar (white, full width):
  - Left: hamburger menu icon (3 lines); document title **"JDMobbin Contract"** in bold; a small light-gray pill badge with uppercase text **"DOCUMENTS"**.
  - Second line under the title: a gray status dot + **"Draft"** · **"SGD 0.00"** · folder icon + **"All documents"** · **"Updated less than a minute ago"**.
  - Right side: **"+ Invite"** button (person-plus icon, white button w/ border), green **"Send"** split button with caret, then four icon buttons: eye (preview), speech bubble (comments), circled "i" (document info), vertical 3-dot overflow; then **"? Need help"** (question-mark in circle + text) and an orange circular avatar with initials **"JD"**.
- Editor toolbar row (below top bar): pages icon with count **"1"**, **"+ Document"** button, undo (↶) and redo (↷) arrows; on the right a light-green pill dropdown **"✎ Editing ▾"**.
- Canvas (light gray background): document header area with title **"JDMobbin Contract"**, subtitle **"2 pages"**, a centered **"+"** (add block between pages) and a **"⋯"** at the right of the page header row.
- Page 1 (white sheet): black square logo with a white "M" mark top-left; heading text **"JDMobbin Web Design Agreement"** (large bold, first word underlined in red — spellcheck squiggle style); below, an embedded YouTube video block titled **"Going down on a curved hill"** with avatar, "Watch Later" and "Share" controls, red play button, and "Watch on YouTube" badge.
- Right rail (vertical icon strip between canvas and the panel, top→bottom):
  1. Blue circular **"+"** (Content/add panel — currently active)
  2. People icon (Recipients)
  3. Field-variants icon (approvals/workflow style icon)
  4. **Variables** icon (looks like `[ ]` brackets around a dot — a rectangle with brackets)
  5. Palette icon (Design/theme)
  6. Page/formatting icon
  7. Link/integrations icon (chain link)
  8. Blocks/apps icon (squares with +)
- Panel (right, white, titled **"Content"** with an **"×"** close at top-right):
  - Section label **"BLOCKS"** (small gray caps) with a 2-column grid of bordered cards, each card = label left + gray glyph right:
    - Row 1: **"Text"**, **"Image"**
    - Row 2: **"Video"**, **"Table"**
    - Row 3: **"Pricing table"**, **"Quote builder"**
    - Row 4: **"Table of contents"**, **"Page break"**
  - Section label **"FILLABLE FIELDS FOR"** followed by a search/select input: magnifier icon + placeholder **"Start typing name or email"** + dropdown caret.
  - 2-column grid of field cards:
    - Row 1: **"Text field"**, **"Signature"**
    - Row 2: **"Initials"**, **"Date"**
    - Row 3: **"Checkbox"**, **"Radio buttons"**
    - Row 4: **"Dropdown"**, **"Card details"**
    - Row 5: **"Collect files"**, **"Stamp"**
- Bottom-right: floating dark-green circular chat/help bubble with an **"×"** dismiss dot above it.
- Bottom band: dark footer strip "PandaDoc" logo left, "curated by Mobbin" right (this is the screenshot frame chrome from Mobbin, not product UI).

### Frame 1 — Variables panel opened
**User action that caused it:** clicked the **Variables** icon (the bracket icon, 4th item) in the vertical icon rail.

Changes vs frame 0:
- Panel header now reads **"Variables"** (with the same "×" close).
- The Variables rail icon now shows an active state (blue icon + a thin vertical blue indicator bar on its right edge).
- Top bar now also shows a collaborator avatar cluster left of "+ Invite": three overlapping circular avatars **"JD"** (orange), **"JS"** (yellow), **"JS"** (gray) plus a **"Manage"** button with people icon. ("Updated 1 minute ago" now.)
- Panel content (top→bottom):
  - Intro copy, three short paragraphs:
    - "Using a variable helps save time."
    - "Simply add it once, then let it populate throughout your document or template automatically."
    - "A variable is enclosed within brackets such as **[YourVariable.Name]** — you can choose from our list or create your own." (the token `[YourVariable.Name]` is bold)
  - An illustration/animation area (currently showing a text caret "|", i.e., the looping explainer animation between states).
  - **"Learn more ↗"** button (light green tint, external-link icon).
  - **"Hide"** text link (centered, collapses the intro).
  - Full-width dark-green primary button: **"+ Add custom variable"**.
  - Search input: magnifier icon + placeholder **"Search..."**.
  - Count row: **"12 VARIABLES SHOWN"** (small caps, gray) with a sort/filter icon at right.
  - Group card **"CUSTOM"** (caps) with a collapse chevron **"^"**, description **"These variables are created and named by users."**, then variable rows:
    - **"Client.Company"** shown as a yellow-highlighted token followed by a small usage-count badge **"1"**, and a **"⋯"** overflow at the row's right. Beneath it a value input showing **"None"** (gray, meaning empty value).
    - **"Client.FirstName"** (yellow token) with badge **"1"** and **"⋯"** (its value input is cut off at panel bottom).
  - (The floating chat bubble with "×" overlaps the bottom-right of the panel.)

### Frame 2 — "Add new variable" modal open
**User action:** clicked **"+ Add custom variable"**.

Changes vs frame 1:
- A centered modal dialog appears over the canvas (page behind is dimmed by the modal's shadow only; the background is still visible):
  - Title: **"Add new variable"** (bold, left) with **"×"** close (right).
  - A single underlined text input with placeholder **"Variable Name"** (material-style bottom border only; border is dark/focused).
  - Footer, right-aligned pair: **"Cancel"** (light gray filled button) and **"Add variable"** (green button, currently in a disabled/50%-opacity state because the input is empty).
- In the panel behind, the explainer animation area now displays a large yellow-highlighted example token **"[Signer.Company]"** (bold black text on yellow highlight) — the looping animation advanced.

### Frame 3 — Variable name typed
**User action:** typed `Client Address` into the input.

Changes vs frame 2:
- Input now contains **"Client Address"** (dark text; placeholder gone).
- **"Add variable"** button is now fully opaque/enabled (solid green, white label).
- Panel explainer animation advanced again: now a mini document illustration (gray page with text lines) where two lines contain small yellow tokens **"[Signer.Company]"** — visualizing the same variable populating in multiple places of a document.

### Frame 4 — Variable created; toast confirmation
**User action:** clicked **"Add variable"**.

Changes vs frame 3:
- Modal is closed.
- A dark toast/snackbar appears bottom-center over the page (overlaying the video block): green check-in-circle icon + text **"Client Address** has been added." (variable name bold) + a white-outlined button **"Copy variable"** + an **"×"** dismiss.
- The Variables panel has auto-scrolled down to show where the new variable landed. Visible panel content top→bottom:
  - A value input containing **"JDMobbin"** (this is the bottom of the CUSTOM group — the value of the last custom variable above the fold, e.g. Sender.Company).
  - **"Sender.FirstName"** row with badge **"1"**, "⋯", value input **"Jane"**.
  - **"Sender.LastName"** row with badge **"1"**, "⋯", value input **"Doe"**.
  - Group header **"NOT USED"** (caps) with collapse chevron and description **"These variables haven't been added to the document."** Rows (each: plain dark name text, NO yellow highlight because they are not used in the document, a "⋯" overflow, and a value input below):
    - **"Document.CreatedDate"** → value **"2024-04-22"** (gray/auto)
    - **"Document.ExpirationDate"** → **"None"**
    - **"Document.RefNumber"** → **"None"**
    - **"Document.SentDate"** → **"None"**
    - **"Document.SeqNumber"** → **"None"**
    - **"Document.Value"** → **"$ 0.00"**
    - **"Client Address"** (the newly created variable; briefly shown with a subtle yellow flash/highlight on the name in this frame) → value **"None"**
- Header "Updated less than a minute ago" again (save happened).

### Frame 5 — Settled state
**User action:** none (highlight flash finished / minor settle).

Changes vs frame 4:
- Identical layout; the **"Client Address"** row now renders in the normal un-highlighted style (dark text + "⋯" + value input "None"), confirming it is listed under **NOT USED** until inserted into the document. The toast **"Client Address has been added. / Copy variable / ×"** is still visible.

## 3. Exhaustive UI inventory

### Top bar (all frames)
| Element | Exact text / icon | Notes |
|---|---|---|
| Hamburger | ☰ | far left |
| Doc title | "JDMobbin Contract" | bold, dark |
| Type badge | "DOCUMENTS" | gray pill, uppercase, tiny |
| Status line | "● Draft · SGD 0.00 · 📁 All documents · Updated less than a minute ago / Updated 1 minute ago" | gray, small; dot separators |
| Avatars (frames 1–5) | "JD" (orange), "JS" (yellow), "JS" (gray) overlapping + "👥 Manage" | collaborator presence |
| Invite | "+👤 Invite" | white button |
| Send | "Send ▾" | dark-green primary split button |
| Icon buttons | eye, speech-bubble, ⓘ, ⋮ | gray icons |
| Help | "? Need help" | circled ? |
| Account avatar | "JD" | orange circle |

### Editor toolbar
- Pages chip: copy icon + "1"
- "+ Document"
- Undo ↶ / Redo ↷
- Mode pill right: "✎ Editing ▾" (light green background)

### Canvas
- Doc header: "JDMobbin Contract", "2 pages", centered "+", right "⋯"
- Page: black logo w/ white "M"; H1 "JDMobbin Web Design Agreement"; YouTube embed "Going down on a curved hill" (avatar, "Watch Later", "Share", red play, "Watch on YouTube").

### Right icon rail (top→bottom)
1. "+" in blue filled circle (Content)
2. people (Recipients)
3. checklist/approval glyph
4. variables `[·]` glyph — active in frames 1–5 (blue + right-edge indicator bar)
5. palette (Design)
6. page-with-pencil glyph
7. chain link (Integrations)
8. grid-with-plus glyph (Add-ons/blocks)

### Variables panel (frames 1–5)
- Header: "Variables" + "×"
- Intro block (collapsible via "Hide"):
  - "Using a variable helps save time."
  - "Simply add it once, then let it populate throughout your document or template automatically."
  - "A variable is enclosed within brackets such as [YourVariable.Name] — you can choose from our list or create your own."
  - Animated illustration cycling: caret "|" → typed yellow token "[Signer.Company]" → mini-page showing "[Signer.Company]" repeated on two lines
  - "Learn more ↗" (tinted button), "Hide" (link)
- Primary button: "+ Add custom variable" (full-width, dark green, white text)
- Search field: 🔍 "Search..."
- Counter row: "12 VARIABLES SHOWN" + sort icon
- Group: "CUSTOM ^" / "These variables are created and named by users."
  - Row anatomy: `<token name>` (yellow highlight when used in doc) + usage-count badge ("1") + "⋯" menu; below it a full-width value input ("None" placeholder when empty)
  - Visible custom rows: "Client.Company" [1] → "None"; "Client.FirstName" [1] → …; (scrolled view) value "JDMobbin"; "Sender.FirstName" [1] → "Jane"; "Sender.LastName" [1] → "Doe"
- Group: "NOT USED ^" / "These variables haven't been added to the document."
  - "Document.CreatedDate" → "2024-04-22"
  - "Document.ExpirationDate" → "None"
  - "Document.RefNumber" → "None"
  - "Document.SentDate" → "None"
  - "Document.SeqNumber" → "None"
  - "Document.Value" → "$ 0.00"
  - "Client Address" → "None" (new)

### "Add new variable" modal (frames 2–3)
- White card, rounded corners, drop shadow, centered horizontally, upper-middle vertically
- Title "Add new variable" + "×"
- Single input, bottom-border-only style, placeholder "Variable Name"
- Buttons right-aligned: "Cancel" (gray filled) · "Add variable" (green; disabled at 50% opacity until input non-empty)

### Toast (frames 4–5)
- Dark charcoal rounded bar, bottom-center of canvas
- ✅ green circle-check icon; text "**Client Address** has been added."; outlined white button "Copy variable"; "×" dismiss

## 4. Interaction & motion details

- **Opening the panel**: clicking the rail's variables icon swaps the side panel content in place (no page navigation); the icon gets a blue active tint plus a vertical indicator bar.
- **Educational intro**: the intro block plays a small looping animation demonstrating typing a token (`[Signer.Company]`) and it propagating into a mini document; "Hide" collapses this whole intro.
- **Creating**: "+ Add custom variable" → modal. The "Add variable" CTA is disabled (reduced opacity) while the name input is empty and enables as soon as text exists. The name typed is a plain human name with a space ("Client Address") — no brackets required; the system derives the token `[Client Address]` from it.
- **Post-create feedback**: modal closes instantly; a toast confirms "<name> has been added." with a **Copy variable** action (copies the bracketed token for pasting into text). The panel auto-scrolls to reveal the new row, which flashes with a yellow highlight then settles.
- **Placement semantics**: because the variable has no occurrence in the document yet, it is grouped under **NOT USED** rather than CUSTOM/used; the usage-count badge is absent (badges like "1" only appear for used variables).
- **Value inputs**: every variable row has an inline value input directly beneath the name; "None" is placeholder for empty; system-derived values are pre-filled ("2024-04-22", "$ 0.00").
- **Token styling in the list**: used variables render their names as yellow-highlighted chips (matching how tokens render inside the document body); unused ones render as plain text.

## 5. Visual design notes

- Panel width ≈ 330–350 px; white background; 1 px light-gray dividers between groups (groups look like flat cards separated by hairlines).
- Variable token highlight: warm yellow (#F6E58D-ish) behind dark text, only around the text itself (chip-like, square corners, tight padding).
- Usage-count badge: tiny light-gray rounded square with the number, sitting right after the token.
- Primary actions are PandaDoc dark green (#2F7D5D-ish); secondary tinted buttons are pale green; "Cancel" is neutral gray fill.
- Modal uses material-style underline input, not boxed input.
- Toast: near-black (#1F2A2A-ish) rounded rectangle, white text, outlined secondary action button inside the toast.
- Section headers in the panel are 11px-ish uppercase gray with wide letter-spacing; helper copy is ~13px gray.
- The rail active state = blue icon + 2–3 px vertical blue bar hugging the rail's right edge.

## 6. Data-model implications

- **Variable entity**: `{ name: string (free text, spaces allowed), token: "[<name>]", value: string | null, usageCount: number, kind: system | custom }`.
- **Grouping is computed, not stored**: panel groups = CUSTOM (user-created, used), other system groups (Sender.*, Document.*, Client.* namespaces), and NOT USED (any variable with usageCount = 0). A new custom variable with no value and no occurrences lands in NOT USED.
- **System variables** are pre-provisioned per document: `Document.CreatedDate`, `Document.ExpirationDate`, `Document.RefNumber`, `Document.SentDate`, `Document.SeqNumber`, `Document.Value` (auto-valued where possible: created date, `$ 0.00` doc value); `Sender.FirstName/LastName/Company` auto-fill from the sending user ("Jane", "Doe", "JDMobbin").
- **Namespaced naming convention**: dotted names (`Client.Company`, `Sender.FirstName`) for the built-in list; user-created names can be arbitrary strings ("Client Address") — the dot is a convention, not a requirement.
- **Values live at document scope** and are editable inline in the panel; usage count tracks occurrences of the token in the document body.
- **Copy-to-clipboard** of the token is the bridge between the registry (panel) and the document body — insertion is by pasting/typing the bracketed token into text.
- Panel count ("12 VARIABLES SHOWN") reflects the post-filter list length, implying search filters this count live.

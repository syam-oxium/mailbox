# PandaDoc Web — Flow: Adding a signature (6 frames)

Source frames: `pandadoc-flows/Adding-a-signature/PandaDoc Web Adding a signature 0..5.png`
(All screenshots carry a dark "PandaDoc … curated by Mobbin" footer bar — that is the capture watermark, NOT product UI. Ignore it when rebuilding.)

## 1. Purpose

The document owner (Jane Doe, editing her own draft "JDMobbin Contract") drags a **Signature** field from the fillable-fields palette onto the document page, then signs it herself. Clicking an unsigned signature field that belongs to you opens a **Signature modal** (Draw / Type / Upload) where the user types her name, picks a script font, and confirms with "Accept and sign". The signed image is then rendered inside the field, and the field is assigned to her (orange recipient color).

## 2. Frame-by-frame narrative

### Frame 0 — Baseline: initials field selected, no signature field yet
- Document editor view. Page shows: "Document Title" (large bold H1), "Document subtitle" (bold H2), and at the bottom two columns "Created by:" / "Prepared for:" with yellow-highlighted merge tokens (`[Sender.FirstName] [Sender.LastName]`, `[Sender.Company]` / `[Client.FirstName] [Client.LastName]`, `[Client.Company]`).
- Mid-page left: a small square **Initials field already signed** — hand-drawn "JD" inside a rectangle with an **orange 2px border** (~130×90 px), with a small circular resize handle at its bottom-right corner.
- Directly above the initials field floats its dark **field toolbar**: `● Jane D.` (orange recipient dot + name, white text on near-black pill) then a divider, then three white icons: **duplicate** (square with +), **properties** (sliders), **delete** (trash).
- Partially hidden behind the toolbar: the top edge of an existing text field (empty rectangle) from an earlier flow.
- Right side: **Content panel** open (full inventory in §3). Palette field-tile icons are drawn in **green** at this point.
- Header (top-left→right): hamburger; "JDMobbin Contract" + gray `DOCUMENTS` badge; sub-row `● Draft • SGD 0.00 • [folder] All documents • Updated less than a minute ago`. Right cluster: `JD` avatar + "Manage" pill, `+ Invite`, green `Send ▾`, eye icon, comment-bubble icon, ⓘ, kebab (⋮), `? Need help`, orange `JD` avatar.
- Second row: page counter (doc icon + "1"), `+ Document`, undo/redo arrows; far right gray pill `✎ Editing ▾` (green pencil).

### Frame 1 — Signature field dropped on the page (unassigned)
- New: a **Signature field** placed under the initials field: rectangle ~255×85 px, **green 2px border**, white fill, centered green content `✎ Signature` (pen-nib icon + label), circular resize handle at bottom-right corner.
- Its floating toolbar (dark) now reads: **`👤+ Assign`** (person-plus icon + word "Assign") | divider | duplicate | sliders | trash. "Assign" replaces the recipient name because the field is not yet assigned.
- The text field at top now shows the typed value **"Value 1"** (green border).
- Cause: user dragged the **Signature** tile from the palette onto the page (drop position under the initials field). Field is green = unassigned/default state.

### Frame 2 — Signature modal, Type tab
- Modal (~800×710 px, white, rounded corners, page behind dimmed with a dark overlay) opened by clicking the signature field (owner self-signing).
- Title top-left: **"Signature"**; close **X** top-right.
- Tab row under the title: **Draw | Type | Upload** — "Type" is active (bold dark text + green underline); inactive tabs gray.
- Body: light-gray inner canvas panel. Top-left inside it: **"Choose font ▾"** (gray text + caret). Top-right inside it: three ink color dots — **black (selected, shows white ✓)**, **blue**, **red**.
- Center: typed signature preview **"Jane Doe"** in a large cursive script, sitting on a thin horizontal baseline rule.
- Below the panel, consent legalese (small gray text): "I understand that PandaDoc uses my name, email address and limited information will be used to complete the signature process and to enhance the user experience. To learn more about how PandaDoc uses information, please see our **Privacy Policy**. By signing this document with an electronic signature, I agree that such signature will be as valid as handwritten signatures and considered originals to the extent allowed by applicable law." ("Privacy Policy" is a green link.)
- Footer: left **`Cancel`** (light-gray button), right **`Accept and sign`** (solid green button, white text).
- Note the name was pre-filled from the account profile (user typed nothing visible between frames; the field auto-populates "Jane Doe").

### Frame 3 — "Choose font" dropdown open
- Clicking "Choose font ▾" opened a white dropdown card overlapping the canvas panel, listing **four renderings of "Jane Doe"**, each in a different script typeface, stacked vertically (largest/boldest first, smallest last). The **first option has a dark ✓ checkmark** on its left (current selection).
- Rest of modal unchanged; main preview still visible behind the dropdown's right edge.

### Frame 4 — Font changed
- Dropdown closed. Preview now renders "Jane Doe" in the **fourth (small, thin formal script)** font, centered on the baseline. Everything else unchanged.
- Cause: user clicked the last font option.

### Frame 5 — Signed; field assigned; palette re-tinted
- Modal closed (user clicked **Accept and sign**).
- The signature field on the page now renders the **script "Jane Doe"** image inside a rectangle with **orange border** (assigned color), resize handle at bottom-right; its toolbar shows **`● Jane D.`** | duplicate | sliders | trash (Assign replaced by the recipient chip).
- Right panel change: the "FILLABLE FIELDS FOR" selector now shows **`● Jane Doe (you)` ▾** (orange dot) instead of the search placeholder, and **all field-tile icons in the palette are now tinted orange** (the selected recipient's color) — Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp all show orange glyphs.
- Header unchanged (JD + Manage pill was already present).

## 3. Exhaustive UI inventory

### Top app bar (identical across the whole batch)
- Left: hamburger menu (3 lines). Title **"JDMobbin Contract"** (bold, ~17px) + light-gray rounded badge **"DOCUMENTS"** (uppercase, ~10px).
- Status row beneath title: gray dot ● + **"Draft"** • **"SGD 0.00"** • folder icon + **"All documents"** • **"Updated less than a minute ago"** (or "1 minute ago" in some frames).
- Right cluster: `JD` circular avatar overlapping a white pill **"👥 Manage"** (only present once at least one recipient exists); white bordered button **"+👤 Invite"**; solid green split button **"Send ▾"**; icon buttons: eye (preview), speech bubble (comments), ⓘ (info), ⋮ (more); pill **"? Need help"**; orange circular avatar **"JD"**.

### Editor toolbar row
- Doc icon + **"1"** (page/document count), **"+ Document"**, undo **↶**, redo **↷**.
- Right: gray pill **"✎ Editing ▾"** (green pencil icon; a mode switcher dropdown).

### Vertical icon rail (between canvas and right panel, top→bottom)
1. **Blue filled circle with white +** (opens the Content panel — active).
2. People/recipients icon.
3. Approvals icon (checkmark-and-boxes glyph).
4. Variables icon (square brackets around a square).
5. Color-palette icon (theme/design).
6. Page-with-sliders icon (document settings/fields).
7. Chain-link icon.
8. Grid-with-plus icon (add-ons/integrations).
All are thin gray outline glyphs, ~24px, vertically spaced ~40px.

### Right "Content" panel (~420px wide, white, full height)
- Header: **"Content"** (bold) + **X** close at far right.
- Section label: **"BLOCKS"** (uppercase, letterspaced, gray, ~11px).
- 2-column grid of white bordered tiles (~150×52 px, label left-aligned dark text, gray outline icon right):
  1. **Text** (text-alignment icon) | 2. **Image** (picture icon)
  3. **Video** (play-button icon) | 4. **Table** (grid icon)
  5. **Pricing table** ($ + list icon) | 6. **Quote builder** (bag icon)
  7. **Table of contents** (list icon) | 8. **Page break** (scissors icon)
- Section label: **"FILLABLE FIELDS FOR"**.
- Recipient selector: full-width underlined combo. Empty state: magnifier icon + placeholder **"Start typing name or email"** + caret ▾. After a recipient exists/selected: **● Jane Doe (you) ▾** (orange dot, no magnifier).
- 2-column grid of field tiles (same tile style; icons green when no recipient is selected, orange once Jane is the active recipient):
  1. **Text field** (A| icon) | 2. **Signature** (pen-nib icon)
  3. **Initials** ("IN" glyph) | 4. **Date** (calendar icon)
  5. **Checkbox** (checked-square icon) | 6. **Radio buttons** (radio-dot icon)
  7. **Dropdown** (box with ▼ icon) | 8. **Card details** (credit-card icon)
  9. **Collect files** (upload-arrow icon) | 10. **Stamp** (stamp icon)
- Bottom-right of viewport: floating green circular chat FAB (speech-bubble) with a small ✕ dismiss above it.

### Canvas
- Light gray workspace; white page (US-letter proportions) centered with subtle shadow; centered **+** button below the page (add page/content).
- Page content: "Document Title", "Document subtitle", "Created by:"/"Prepared for:" columns with yellow-highlighted `[Merge.Tokens]`.

### Field toolbar (floating, dark #222 rounded bar above the selected field)
- Signature field, unassigned: `👤+ Assign | ⧉ | ☰(sliders) | 🗑`.
- Signature field, assigned/signed: `● Jane D. | ⧉ | ☰ | 🗑` (orange dot; name truncated "Jane D.").
- Dividers are thin vertical lines; icons white, ~18px.

### Signature modal (Type tab)
- Title "Signature"; X; tabs **Draw / Type / Upload**; active tab dark with green underline.
- Gray canvas panel: "Choose font ▾"; ink dots black✓/blue/red; script preview over baseline rule.
- Consent paragraph (verbatim in §2 frame 2); link "Privacy Policy".
- Buttons: `Cancel` (gray), `Accept and sign` (green).
- Font dropdown: 4 script samples of "Jane Doe", first row has ✓.

## 4. Interaction & motion details

- **Placement model = free-position drag-and-drop.** Field tiles are dragged from the right palette onto the page; the field lands where dropped (absolute position over the page), not inline in the text flow.
- On drop, the field materializes in **green "unassigned" style** with its floating toolbar open and the field selected.
- **Selection**: clicking a field shows a 2px colored border, one round resize handle at bottom-right, and the dark floating toolbar above-left of the field.
- **Self-signing**: clicking an unsigned signature field you own opens the Signature modal; completing it stamps the rendered signature into the field, assigns the field to you, adds you as a document recipient (avatar/Manage pill in header), and switches the palette's "FILLABLE FIELDS FOR" selector to you.
- **Recipient color propagation**: once "Jane Doe (you)" is the active palette recipient, all palette tile icons and subsequently placed/assigned fields render in her orange color.
- Modal buttons: "Accept and sign" commits; "Cancel"/X dismisses without signing.

## 5. Visual design notes

- Brand green (≈`#2F7D5B`) for: Send button, active tab underline, Accept-and-sign, palette icons (unassigned state), new-field borders, links.
- Recipient color (Jane) is **orange** (≈`#E58F3D`): recipient dot, assigned-field borders, signed content border, palette icon tint, panel recipient dot.
- Field toolbar: near-black (#26262b) rounded rectangle, white icons/text, thin vertical dividers, drop shadow.
- Fields: white fill, 2px solid border (green unassigned → orange assigned), single round white resize handle bottom-right with gray ring.
- Modal: white, ~16px radius, heavy shadow, dim overlay behind.
- Merge tokens in body text get a **yellow highlighter** background.

## 6. Data-model implications

- **Signature field**: `{ type: signature, assignee: recipient|null, status: unsigned|signed, signatureImage (vector/raster of drawn|typed|uploaded), inkColor: black|blue|red, font (for typed), position {x,y,w,h}, page }`.
- Field lifecycle: placed (unassigned) → assigned (recipient) → completed (signed). Unassigned fields show an "Assign" CTA in the toolbar.
- Signing as the owner implicitly creates/uses a recipient record for the owner ("Jane Doe (you)", role Signer) and binds the field to it.
- Signature capture modes: **Draw / Type / Upload** (initials fields expose only Draw/Type — see the initials flow), with typed mode offering a 4-font script picker and 3 ink colors.
- Legal consent text is part of the signing ceremony and must be shown before accept.

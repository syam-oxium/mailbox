# PandaDoc Web — Flow: Adding initials (7 frames)

Source frames: `pandadoc-flows/Adding-initials/PandaDoc Web Adding initials 0..6.png`
(The dark "PandaDoc … curated by Mobbin" footer is a capture watermark, not product UI.)

## 1. Purpose

The user drags an **Initials** field from the palette onto the page, repositions it, then self-signs it via the **Initials modal** (Draw / Type tabs). She draws "JD" on the Draw tab and confirms with "Accept and sign". This flow also demonstrates the draw-tab validation banner and how completing a first field turns the owner into a document recipient (the header gains the avatar + "Manage" pill).

Chronologically this flow happens right after "Adding a text field" and before "Adding a signature": frame 0 still shows the freshly placed text field selected.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline: text field selected
- Page shows Document Title / subtitle / Created-by / Prepared-for as usual.
- A **text field** ("Enter value" placeholder, green 2px border, ~210×34 px, round handle bottom-right) sits under the subtitle. Its dark floating toolbar is open above it and reads, left→right: **`15`** (font-size chip in its own dark segment) | **`👤+ Assign`** | divider | **duplicate** (square+) | **link** (chain) | **properties** (sliders) | **delete** (trash).
- Header right shows only `+ Invite` / `Send ▾` etc. — **no JD avatar/Manage pill yet** (no recipients exist).
- Right Content panel: recipient selector shows placeholder "Start typing name or email"; palette icons green.

### Frame 1 — Initials field dropped
- The text field is deselected and now displays typed content **"Value 1"**.
- New **Initials field** below it: ~130×90 px square, **green border**, centered green label **"Initials"**, resize handle bottom-right.
- Its floating toolbar: **`👤+ Assign`** | duplicate | sliders | trash (no font-size chip, no link icon for initials).
- Cause: user dragged the **Initials** tile from the palette and dropped it below the text field.

### Frame 2 — Initials field repositioned
- Same elements, but the initials field has been **dragged upward** (~100 px) so it sits directly under the "Value 1" text field; the floating toolbar now overlaps the text field above.
- Cause: user dragged the field body to move it (free repositioning after placement).

### Frame 3 — Initials modal, Type tab
- Clicking the initials field (owner self-signing) opened the **Initials modal** — same construction as the Signature modal but title **"Initials"** and only **two tabs: Draw | Type** (no Upload). "Type" active (green underline).
- Gray canvas panel: "Choose font ▾" top-left; ink dots black✓ / blue / red top-right; centered preview **"J.D."** in script over the baseline rule (auto-generated from the profile name initials).
- Same consent paragraph + Privacy Policy link; `Cancel` / green `Accept and sign`.
- Header status now reads "Updated 1 minute ago".

### Frame 4 — Draw tab, empty canvas, validation banner
- User switched to the **Draw** tab (now underlined). Canvas panel shows **"Clear"** at top-left (replacing "Choose font"), same three ink dots top-right, and an empty drawing area with the baseline rule.
- Below the consent text a **pale-yellow warning banner** appears: **"To make your signature valid, please use at least two alphanumeric characters or continue signing."**
- **`Accept and sign` is disabled** (washed-out green) while the canvas is empty.

### Frame 5 — "JD" drawn
- The user has drawn **"JD"** freehand in black ink on the canvas (large, centered above the baseline).
- Warning banner gone; **`Accept and sign` re-enabled** (solid green).

### Frame 6 — Signed initials on the page
- Modal closed via Accept and sign. The initials field now renders the **hand-drawn "JD"**, border switched to **orange** (assigned), toolbar shows **`● Jane D.`** | duplicate | sliders | trash.
- Header right cluster now includes the **`JD` avatar + "Manage" pill** — completing the first field created the owner-recipient.
- Status back to "Updated less than a minute ago". Palette icons still green and recipient selector still shows the search placeholder in this frame (the palette recipient wasn't auto-switched here; it switches in the signature flow).

## 3. Exhaustive UI inventory

Everything from the Adding-a-signature inventory applies (top bar, editor row, icon rail, Content panel with BLOCKS + FILLABLE FIELDS FOR and the 10 field tiles, canvas, chat FAB). Flow-specific items:

- **Text-field toolbar** (frame 0): `15 | 👤+ Assign | ⧉ | 🔗 | ☰ | 🗑` — the leading `15` is the current font size of the field value; the chain icon is "copy and link field".
- **Initials field (empty)**: green-bordered square, green "Initials" label, handle bottom-right.
- **Initials toolbar (unassigned)**: `👤+ Assign | ⧉ | ☰ | 🗑`.
- **Initials toolbar (signed)**: `● Jane D. | ⧉ | ☰ | 🗑`.
- **Initials modal**:
  - Title "Initials", X close.
  - Tabs: **Draw**, **Type** only.
  - Type tab: "Choose font ▾", ink dots (black selected ✓, blue, red), preview "J.D." over baseline.
  - Draw tab: **"Clear"** action top-left, same ink dots, freehand canvas, baseline rule.
  - Consent paragraph identical to Signature modal.
  - Validation banner (Draw, empty): pale yellow rounded box, text verbatim: "To make your signature valid, please use at least two alphanumeric characters or continue signing."
  - Buttons: `Cancel` (gray) / `Accept and sign` (green; disabled state is a lighter green with reduced contrast).

## 4. Interaction & motion details

- Drag from palette → free drop anywhere on the page; field appears selected with toolbar open.
- **Repositioning**: drag the field body; the toolbar follows the field (stays anchored above-left).
- Clicking the field (as owner) opens the ceremony modal rather than a properties panel; the sliders icon in the toolbar is what opens field properties instead.
- Draw tab supports mouse/touch freehand strokes; "Clear" wipes the canvas; validation requires ≥2 alphanumeric-equivalent strokes before enabling Accept.
- Completing the ceremony: renders content into the field, re-colors it to the recipient color, swaps toolbar "Assign" → recipient chip, and registers the owner as a recipient (header avatar + Manage appears).

## 5. Visual design notes

- Unassigned/new fields: **green** border + green label; assigned/completed: **orange** (recipient color).
- Font-size chip `15` sits in its own segment at the toolbar's left end, only for text-bearing fields.
- Disabled primary button = desaturated green, still legible.
- Warning banner: soft yellow (#FBF3DB-ish), dark gray text, rounded corners, full modal width.
- Drawn ink is pure black by default; blue/red selectable via the dots.

## 6. Data-model implications

- **Initials field**: `{ type: initials, assignee, status, image (drawn|typed), inkColor, font (typed mode), position, size, page }`.
- Capture modes differ per field type: initials = Draw/Type; signature = Draw/Type/Upload. Model capture-mode availability per field type.
- Typed initials are derived from the recipient's display name ("Jane Doe" → "J.D.").
- Draw validation is a client-side gate on the ceremony (min stroke/character requirement) — keep Accept disabled until satisfied.
- Completing any signing ceremony must be able to lazily create the signer's recipient record (owner self-sign case).

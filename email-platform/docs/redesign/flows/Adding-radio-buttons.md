# PandaDoc Web — Flow: Adding radio buttons (6 frames)

Source frames: `pandadoc-flows/Adding-radio-buttons/PandaDoc Web Adding radio buttons 0..5.png`
("curated by Mobbin" footer = capture watermark, not UI.)

## 1. Purpose

The user drags a **Radio buttons** group onto the page (default two options), opens its **properties panel** (the panel that replaces "Content" on the right), and renames the options from "Option 1"/"Option 2" to **"Yes"/"No"** by inline-editing the option labels in the panel. This flow is the best reference for the full field-properties panel anatomy.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline
- Page: "Value 1" text field, signed JD initials, signed "Jane Doe" signature, two checkboxes (first empty, second checked) — all orange-bordered; nothing selected.
- Panel: Content; recipient = `● Jane Doe (you) ▾`; orange palette icons. Header has JD+Manage.

### Frame 1 — Mid-drag ghost of the radio group
- In the palette the **Radio buttons tile is grayed** (drag in progress).
- Page shows the drag-time block outlines (title/subtitle/columns) and a **drop ghost** to the right of "Value 1": a light-green tinted rounded group (~155×115 px) containing two rows — radio circle in a small box + label **"Option 1"**, below it radio circle + **"Option 2"**.
- Status "Updated 1 minute ago".

### Frame 2 — Dropped & selected
- The group lands mid-right, rendered selected:
  - **Dashed orange marquee** around the whole group; **pale-orange fill** behind the options.
  - Row 1: radio ring (empty) in a small orange-outlined rounded box + label **"Option 1"**.
  - Row 2: radio with **solid black inner dot** (selected) + label **"Option 2"** — i.e., the second option is currently the default selection.
  - Tiny white circular handles at the right edge of each option row (per-option drag/reposition affordances).
  - A blue **+** button below the last option (add another option inline on canvas).
- Floating toolbar above the group: **`15`** | **`● Jane D.`** | **⚡** | **⧉ duplicate** | **☰ properties** | **🗑 delete**. (Radio toolbar has a font-size chip but **no** chain/link icon.)

### Frame 3 — Properties panel opened ("Radio buttons")
- The right panel swapped from "Content" to the **field properties panel**. Header row: small **orange radio-button icon** + title **"Radio buttons"**, X close at right.
- Panel content top→bottom (all labels verbatim):
  - **RECIPIENT** — row: orange `JD` avatar, **"Jane Doe"** (bold) followed by **"Signer"** in orange, second line **"jdoe2@content-mobbin.com"**, caret ▾ (change recipient dropdown).
  - **SHOW VALUES** — green toggle, ON (controls showing option labels next to the buttons on the page).
  - Option list: **"Option 1"**, **"Option 2"** — each row a text item with a **red/orange ⊖ (remove)** icon at the far right.
  - **`+ Add option`** — full-width bordered button, green plus + green text.
  - **CONDITIONAL LOGIC** — section label with orange **"NEW"** badge; beneath it **`+ Add a rule`** full-width bordered green button.
  - **SETTINGS** — checked green checkbox + **"Required"**.
  - **VALUES TYPOGRAPHY** — row **"Color"** with a **black circular swatch** at right.
  - **FILLED FIELD** — row **"Button color"** with a **black circular swatch** at right.
  - **FIELD ID** — underlined text input containing **"RadioButtons1"**.
  - **MERGE FIELD** — label with ⓘ info icon; underlined input, placeholder **"Enter name of merge field"**.
  - (Cut off at the bottom: **ACTIONS** — see Editing-radio-buttons flow for its contents: Duplicate / Delete.)
- Cause: user clicked the **☰ sliders** icon in the field toolbar (or double-clicked the field).

### Frame 4 — Renaming option 1 (inline edit in panel)
- In the panel's option list, **"Option 1" is selected for editing** — the text shows a blue text-selection highlight with an underline (focused inline text input). Everything else unchanged.
- Cause: user clicked the option label in the panel to edit it.

### Frame 5 — Options renamed to Yes / No
- Panel option list now reads **"Yes"** and **"No"** (each still with a ⊖ remove icon).
- On the canvas the group now shows **"Yes"** (radio with black dot = default selected) and **"No"** (empty ring). The group shrank to fit the shorter labels and now displays an **orange folded-corner triangle badge at its top-right** (required-field corner marker on the compact rendering); the dashed orange selection border and pale fill remain; the on-canvas `+` add-option button is no longer visible in this compact state.
- Cause: user typed the new labels; canvas re-renders live as panel values change.

## 3. Exhaustive UI inventory

Standard chrome per Adding-a-signature.md §3. Flow-specific:

- **Radio group on canvas (selected)**: dashed 1.5px orange border; pale-orange (#F9EFE4-ish) fill; option rows = [rounded-square outline containing radio ring] + label (15px, dark); per-row white round handles on the right edge; blue `+` add-option button bottom-left of group; orange corner triangle when compact/required.
- **Radio toolbar**: `15 | ● Jane D. | ⚡ | ⧉ | ☰ | 🗑` (no 🔗).
- **Properties panel ("Radio buttons")** — full inventory in frame 3 narrative above; section labels are uppercase, letterspaced, gray ~11px; inputs are underline-style (material-like), buttons are white with 1px gray border and green content.

## 4. Interaction & motion details

- Drag/drop identical to other fields; the radio group drops as a **single group field with two default options**.
- The group is selected via a dashed marquee (distinct from single-rect fields' solid border) because it is a composite of option rows.
- Option management lives in two places: **inline on canvas** (blue `+` under the options; per-row handles) and **in the properties panel** (editable labels, ⊖ remove, `+ Add option`).
- Clicking an option's radio circle on canvas sets the **default selected option** (black dot).
- Panel edits update the canvas live (rename → labels re-render; group auto-resizes to content).
- The properties panel replaces the Content panel in place (same width/position); closing it (X) returns to Content.

## 5. Visual design notes

- Selected-group treatment: dashed border + tinted fill in recipient orange; unselected group loses marquee/fill and shows just the option boxes + labels.
- Radio metrics: outer ring ~22px in a ~30px rounded box; selected dot fills ~60% of the ring; default dot color is black (customizable — see Editing flow).
- Panel header repeats the field-type icon in the recipient's color (orange radio glyph).
- "NEW" badge: small orange rounded tag with white/uppercase text next to CONDITIONAL LOGIC.
- Required checkbox uses the brand green check style.

## 6. Data-model implications

- **Radio group field**: `{ type: radioGroup, assignee (one recipient per group), options: [{id, label}], defaultSelectedOptionId?, showValues: bool, required: bool (default true here), valuesTypographyColor, buttonColor, fieldId ("RadioButtons1" auto-generated, editable), mergeField?, conditionalRules[], position, page }`.
- Options are ordered, addable (panel + canvas), removable (⊖), renamable inline; minimum sensible count enforced by UX (starts at 2).
- `fieldId` doubles as the handle used by conditional logic (rules reference "RadioButtons1") and by merge/link autofill.
- `SHOW VALUES` implies the stored option labels can be hidden on the rendered page while still captured in data.
- Exactly-one-selection semantics per group (radio), unlike independent checkboxes.

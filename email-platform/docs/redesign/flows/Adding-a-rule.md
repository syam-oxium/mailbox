# Flow: Adding a rule (conditional logic on a fillable field)

Source frames: `pandadoc-flows/Adding-a-rule/PandaDoc Web Adding a rule 0..9.png` (10 frames)

## 1. Purpose

The user attaches a **conditional-logic rule** to a Radio buttons field: *When RadioButtons1's value is selected → If value is equal to "Yes" → Then show these fields: Checkbox2.* The flow shows the field settings panel entry point, the dedicated full-screen "rule mode" (When / If / Then builder), picking the trigger value from the field's options, selecting target fields directly on the canvas via plus-badges, saving, and the resulting "1 condition is now active" summary back in the field settings.

## 2. Frame-by-frame narrative

### Frame 0 — Radio buttons field settings panel (entry point)
The radio group ("Yes"/"No") on the canvas is selected — dashed orange border with a solid orange triangle in the top-right corner. Above it floats the dark **field toolbar**: font size **"15"** ▪ assignee chip **"● Jane D."** (orange dot) ▪ **⚡ lightning** (conditional logic) ▪ duplicate icon ▪ sliders icon ▪ trash icon.

The right side panel is the **field settings panel**, header: orange radio-button icon + **"Radio buttons"** + "×". Contents top→bottom:
- **"RECIPIENT"** (caps): avatar "JD" (orange) + **"Jane Doe"** bold with red-orange suffix **"Signer"**, second line **"jdoe2@content-mobbin.com"**, dropdown caret.
- **"SHOW VALUES"** (caps) + green toggle (ON) at right.
- Options list (because SHOW VALUES is on): rows **"Yes"** and **"No"**, each with a red **"–"** (remove option) icon at the far right.
- **"+ Add option"** (green text button with plus).
- **"CONDITIONAL LOGIC"** (caps) + orange pill badge **"NEW"**; below it a full-width button **"+ Add a rule"** (green text).
- **"SETTINGS"** (caps): checked green checkbox + **"Required"**.
- **"VALUES TYPOGRAPHY"** (caps): row **"Color"** + black circular swatch.
- **"FILLED FIELD"** (caps): row **"Button color"** + black circular swatch.
- **"FIELD ID"** (caps): underlined input containing **"RadioButtons1"**.
- **"MERGE FIELD"** (caps) + ⓘ info icon: underlined input placeholder **"Enter name of merge field"** (partially covered by chat bubble).
- (Panel truncates at "ACTIONS" — a further section exists below the fold.)

Canvas around it: "Document Title" / "Document subtitle" text blocks, "Value 1" text field (green border), initials "JD", signature "Jane Doe", two orange checkboxes (both unchecked here), and the "Created by:"/"Prepared for:" token blocks (all six `[Sender.*]`/`[Client.*]` tokens unresolved yellow chips).

### Frame 1 — Rule mode opened ("Create a conditional rule")
**User action:** clicked **"+ Add a rule"** (or the toolbar ⚡).

The whole editor chrome swaps into a focused **rule-building mode**:
- Top bar is replaced by a white bar: blue rounded-square icon with white ⚡; title **"Create a conditional rule"** (bold) with subtitle **"Set up a rule based on fillable fields."**; right side: **"Discard"** (gray filled), **"Save rule"** (blue primary), a **trash** icon, a **"?"** help icon.
- The document canvas remains visible; the app's left rail/panel chrome is hidden.
- Right column shows the rule builder as stacked cards:
  - **"When" card** (light gray): green rounded-square icon with a white radio-button glyph; bold **"When"**; beneath: gray chip **"Radio...ons1"** (truncated field ID "RadioButtons1") + text **"value is selected"**.
  - **Condition card** (white): orange rounded-square icon with shuffle/branch glyph; bold **"If"**, line **"Value is equal to"**, and a **trash** icon top-right; below: a boxed select **"Create or select value ▾"** (combobox, placeholder gray).
  - Inside the same card, the **"Then"** section: blue rounded-square ⚡ icon (grayed while incomplete); bold **"Then"** with line **"Show these fields"**; below, a disabled blue text button **"Select fields"**.
  - Below the card: blue link **"+ Add another condition"**.

### Frame 2 — Value dropdown open
**User action:** clicked the **"Create or select value"** combobox.

- The If card's combobox gains focus (green border) and a dropdown opens beneath with the field's existing option values as rows: **"Yes"**, **"No"** (plain white menu, hover-highlight row style).

### Frame 3 — Typing filters/creates values
**User action:** typed `yes` into the combobox.

- Input shows **"yes"** with caret; the dropdown now lists **"Yes"** (match, top row, light-gray highlighted) and a create row **"Add yes"** (bold green text) — i.e., the combobox is a searchable select that can also create a brand-new value string.

### Frame 4 — Value chosen; Then section unlocked
**User action:** selected the **"Yes"** suggestion.

- The combobox now displays **"Yes"**.
- The **"Select fields"** button in the Then section is now enabled (blue, prominent).

### Frame 5 — Field-picking mode (plus-badges on canvas)
**User action:** clicked **"Select fields"**.

- The whole If/Then card gains a **blue border** (active edit state).
- The Then section now shows a solid-blue **"Done"** button and, beneath it, a help row: **"? Select a field in the editor"** (circled-? icon + gray text).
- On the canvas, every eligible target field sprouts a **blue circular "+" badge** attached to its top edge: the "Value 1" text field, the initials box, the signature box, and both checkboxes (badges overlap the small checkboxes almost entirely).
- A dark **toast** appears bottom-center: ⓘ **"Select any fields with a plus-sign icon."** + "×".
- "+ Add another condition" moves below the card.
- Note: the trigger radio field itself gets no "+" badge (a field can't target itself).

### Frame 6 — Target field selected
**User action:** clicked the **"+"** badge on the second checkbox.

- In the Then section, a selected-fields list appears under "Done": row with a checkbox-glyph icon + label **"Checkbox2"** (the target field's ID).
- On canvas, the chosen checkbox now shows the dark field toolbar ("● Jane D." ▪ ⚡ ▪ duplicate ▪ link ▪ sliders ▪ trash) marking it selected; the remaining eligible fields' badges render as small **blue dots** (still selectable).
- The toast text changed to: ⓘ **"Once you've finished adding fields, select Save rule or Add another condition."** + "×".
- The help row "? Select a field in the editor" is still listed under the Checkbox2 row.

### Frame 7 — Done picking fields
**User action:** clicked **"Done"**.

- The card's blue active border disappears; the Then section reverts to showing the **"Select fields"** button (to re-open picking) with the persisted list row **"☑ Checkbox2"** beneath it.
- Canvas plus-badges/dots are gone; toast dismissed. The dark toolbar still floats near the previously selected checkbox.
- "+ Add another condition" sits below the card.

### Frame 8 — Rule saved; back to the editor
**User action:** clicked **"Save rule"** in the top bar.

- Rule mode exits; normal editor chrome returns (top bar, Content panel on the right with BLOCKS + FILLABLE FIELDS FOR "● Jane Doe (you)", all field cards).
- A dark toast bottom-center: **"✓ Conditional rule has been saved."**
- The radio field is still selected on canvas (dashed orange border) and now shows a blue **"+"** control under the "No" option (quick add-option affordance) and small connector dots on the option rows.
- The floating field toolbar above it has changed: **"15"** ▪ **"● Jane D."** ▪ **"⚡ Edit rule"** (the lightning icon now carries a text label because a rule exists) ▪ duplicate ▪ sliders ▪ trash.
- Header shows "Updated 24 minutes ago" (time skip between captures).

### Frame 9 — Field settings reflect the active rule
**User action:** reopened the field's settings panel (via the sliders icon / field selection).

- Right panel is the **"Radio buttons"** settings again. Everything as in frame 0, except the **CONDITIONAL LOGIC [NEW]** section now contains a **rule summary card** instead of "+ Add a rule":
  - Row: green-outlined radio icon + bold **"RadioButtons1"** + **pencil** (edit) and **trash** (delete) icons on the right.
  - Below: **"1 condition is now active"** (gray text).
- Field toolbar above the canvas radio group still reads "15 | ● Jane D. | ⚡ Edit rule | …".
- Header "Updated less than a minute ago".

## 3. Exhaustive UI inventory

### Field settings panel — Radio buttons (frames 0, 9)
| Section (caps label) | Controls / exact copy |
|---|---|
| header | orange radio icon + "Radio buttons" + × |
| RECIPIENT | avatar "JD"; "Jane Doe" + red "Signer"; "jdoe2@content-mobbin.com"; caret ▾ |
| SHOW VALUES | green toggle, ON |
| (options) | "Yes" —, "No" — (red minus per row); "+ Add option" |
| CONDITIONAL LOGIC | orange "NEW" badge; state A: "+ Add a rule"; state B (frame 9): card "◉ RadioButtons1" + ✎ + 🗑 + "1 condition is now active" |
| SETTINGS | ☑ "Required" |
| VALUES TYPOGRAPHY | "Color" + black swatch circle |
| FILLED FIELD | "Button color" + black swatch circle |
| FIELD ID | input value "RadioButtons1" |
| MERGE FIELD ⓘ | input placeholder "Enter name of merge field" |

### Rule-mode top bar (frames 1–7)
- Left: blue square ⚡ icon; "Create a conditional rule" (bold ~16px); "Set up a rule based on fillable fields." (gray ~13px).
- Right: "Discard" (light-gray filled, dark text) · "Save rule" (solid blue #2F6FED-ish, white) · trash icon · "?" circle icon.

### Rule builder cards (frames 1–7)
- **When card**: green icon tile (radio glyph); "When" bold; gray rounded chip "Radio...ons1"; text "value is selected".
- **If block**: orange icon tile (crossing-arrows/branch glyph); "If" bold; "Value is equal to" (the operator — displayed as fixed text, no operator picker visible); trash icon; combobox states: placeholder "Create or select value ▾" → open menu ["Yes", "No"] → typed "yes" menu ["Yes", "Add yes"(green)] → closed showing "Yes".
- **Then block**: blue icon tile (⚡); "Then" bold; "Show these fields"; button states: "Select fields" disabled → enabled → replaced by solid-blue "Done" while picking; selected-field rows like "☑ Checkbox2"; helper "? Select a field in the editor".
- Below card: "+ Add another condition" (blue link with plus).

### Canvas overlays in picking mode (frames 5–6)
- Blue circular "+" badges (~20px, white plus) hover-attached to each eligible field's top edge; after first pick the unpicked ones display as smaller blue dots.
- Toast 1: "ⓘ Select any fields with a plus-sign icon. ×"
- Toast 2: "ⓘ Once you've finished adding fields, select **Save rule** or **Add another condition**. ×" (bold command names)
- Saved toast (frame 8): "✓ Conditional rule has been saved."

### Field toolbar (dark, floating)
- Without rule: `15 | ● Jane D. | ⚡ | ⧉ | ⚙(sliders) | 🗑`
- With rule: `15 | ● Jane D. | ⚡ Edit rule | ⧉ | ⚙ | 🗑`
- (For the checkbox in frame 6: `● Jane D. | ⚡ | ⧉ | 🔗 | ⚙ | 🗑`.)

## 4. Interaction & motion details

- **Entry points** to the rule builder: the field settings' "+ Add a rule" button and the ⚡ icon on the field toolbar; both open a dedicated modal-like mode that repurposes the entire window (top bar swap + dimmed chrome) rather than a small dialog.
- **Trigger is implicit**: the "When" card is pre-bound to the field that launched the mode ("<FieldID> value is selected") and is not editable in this flow.
- **Condition**: operator fixed to "Value is equal to"; the value combobox both selects existing option values (Yes/No, sourced live from the field's options) and creates arbitrary new match values via an "Add <typed text>" row.
- **Action**: "Show these fields" — target selection happens **on the canvas**, not in a list: entering picking mode overlays plus-badges on every eligible field; clicking a badge adds that field to the rule's target list; "Done" exits picking while keeping the list; guidance toasts sequence the user ("Select any fields…" → "Once you've finished… Save rule or Add another condition").
- **Multiple conditions** are supported via "+ Add another condition" (each condition card would carry its own If + Then).
- **Save/Discard**: "Save rule" commits and returns to the editor with a confirmation toast; "Discard" (and the trash icon) abandon/delete the draft rule.
- **Post-save affordances**: the field toolbar's ⚡ gains an "Edit rule" label; the settings panel shows a per-rule summary card with edit (pencil) and delete (trash) plus the count line "1 condition is now active". Rule targets (e.g. Checkbox2) presumably become hidden at fill time until the condition is met.

## 5. Visual design notes

- The rule builder uses **icon-tile + label** anatomy for each clause: 40px rounded-square tiles — green = trigger (When), orange = condition (If), blue = action (Then) — with white glyphs; clause keyword in bold dark ~15px, description in gray ~13px.
- Cards: white, 1px light border, ~8px radius; active/picking state = 2px blue border around the whole condition card.
- Field-ID chips render as light-gray rounded rects with truncation ("Radio...ons1").
- Primary action color in rule mode is **blue** (Save rule, Done, Select fields, links) — deliberately distinct from the editor's green primary; destructive = gray trash icons; "Add yes" create-row uses green.
- Plus-badges: saturated blue circles with white plus, floating half-outside the field bounds; unpicked-but-available fields shrink to plain blue dots after the first selection.
- Toasts: same dark charcoal bar styling as elsewhere, with ⓘ info icon (blue circle) or ✓ check, and bold inline command names.
- The trigger field on canvas keeps its dashed orange selection border with an orange corner wedge throughout the flow.

## 6. Data-model implications

- **Rule shape**: `{ id, trigger: { fieldId: "RadioButtons1", event: "value is selected" }, conditions: [ { operator: "equals", value: "Yes", actions: [ { type: "showFields", targetFieldIds: ["Checkbox2"] } ] } ] }` — the UI groups If+Then into one "condition" card and allows N condition cards per rule via "Add another condition".
- Rules are **owned by a field** (created from, listed in, and counted on that field's settings: "1 condition is now active"), not a global rules list — at least in this surface.
- Condition values are strings matched against the field's option values, but free-text values can be created ("Add yes"), implying the match set is not restricted to the option enum.
- Target eligibility: any fillable field in the document except the trigger itself; targets are referenced by **field ID** (auto-generated sequential IDs: RadioButtons1, Checkbox2 — also editable via the FIELD ID input).
- Field IDs double as merge keys (separate optional "MERGE FIELD" name exists too), so IDs must stay unique and stable.
- The action vocabulary shown is visibility-only ("Show these fields") — a hidden-by-default model where rule satisfaction reveals target fields.
- Field settings model (radio): recipient assignment, showValues flag, options[] (label + removable), required flag, values typography color, filled-button color, fieldId, mergeField, conditional rules[].

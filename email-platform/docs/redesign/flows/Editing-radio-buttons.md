# PandaDoc Web — Flow: Editing radio buttons (5 frames)

Source frames: `pandadoc-flows/Editing-radio-buttons/PandaDoc Web Editing radio buttons 0..4.png`
("curated by Mobbin" footer = capture watermark, not UI.)

## 1. Purpose

With the Yes/No radio group already on the page and a conditional rule already created, the user scrolls the properties panel (revealing the ACTIONS section), opens the **color picker** for the FILLED FIELD "Button color", and changes it from black to **green (#00B050)** — the canvas radio buttons restyle live. Frame 4 shows the deselected end state and the beginning of the next drag (Dropdown).

## 2. Frame-by-frame narrative

### Frame 0 — Selected group with an active rule
- Radio group (Yes selected w/ black dot, No empty) selected: dashed orange marquee, pale-orange fill, orange corner triangle, blue `+` under options.
- Floating toolbar: **`15`** | **`● Jane D.`** | **`⚡ Edit rule`** (the lightning icon now carries a text label because a rule exists) | ⧉ | ☰ | 🗑.
- Properties panel ("Radio buttons") open. Differences vs the Adding flow:
  - **CONDITIONAL LOGIC** now contains a **rule card**: white bordered box with **◉ RadioButtons1** (green-ringed radio glyph + bold field id), a **✎ pencil** (edit rule) and **🗑 trash** (delete rule) at right, and beneath it the line **"1 condition is now active"**.
  - SETTINGS Required (checked), then VALUES TYPOGRAPHY / Color (black swatch), FILLED FIELD / Button color (black swatch), FIELD ID "RadioButtons1", MERGE FIELD input.
- Canvas note: the first checkbox is now checked and the second unchecked (user toggled them between flows).

### Frame 1 — Panel scrolled down
- Panel scrolled to reveal the bottom: Yes / No options + `+ Add option`, the CONDITIONAL LOGIC rule card, SETTINGS Required, VALUES TYPOGRAPHY Color, FILLED FIELD Button color, FIELD ID "RadioButtons1", MERGE FIELD ("Enter name of merge field"), and the previously hidden **ACTIONS** section: **`⧉ Duplicate`** and **`🗑 Delete`** rows (icon + label, plain list items).

### Frame 2 — Color picker opened (Button color, black)
- Clicking the **Button color** swatch opened a **color-picker popover** overlapping the panel:
  - Preset dot row: **black (✓ selected)**, red, orange/amber, green, blue, gray, white.
  - Hex input: **"#000000"**.
  - Horizontal **hue slider** (rainbow) with a knob at the far left.
  - Large **saturation/value square** (currently red-to-black ramp; reflects hue-slider position).
- Rest of the panel dimmed/overlapped but unchanged.

### Frame 3 — Green picked (#00B050)
- In the picker: **green preset now carries the ✓**; hex reads **"#00B050"**; hue-slider knob moved to green; SV square re-ramped to green; picker's selection knob sits in the square's upper-right.
- **Live canvas update**: both radio rings on the page are now **green**, and the selected "Yes" dot renders green-filled; the panel's Button color swatch (peeking right of the popover) is green.
- VALUES TYPOGRAPHY "Color" swatch remains black (only the button color changed).

### Frame 4 — Deselected end state (+ next drag begins)
- Panel back to **Content** (field deselected / panel closed). Canvas: radio group deselected — no marquee/fill — showing **Yes** (green ring, green-filled dot) and **No** (green empty ring) with plain labels.
- The palette's **Dropdown tile is grayed** and the page shows the drag-time block outlines — the user has already started dragging the Dropdown tile (lead-in to the next flow).
- Recipient selector still `● Jane Doe (you) ▾`; header unchanged.

## 3. Exhaustive UI inventory

Standard chrome + the "Radio buttons" properties panel as inventoried in Adding-radio-buttons.md. New in this flow:

- **Toolbar rule state**: `⚡ Edit rule` — icon + label replaces bare ⚡ once ≥1 rule exists.
- **Conditional-logic rule card**: `◉ RadioButtons1` (bold) + pencil + trash; caption "1 condition is now active".
- **ACTIONS section**: `⧉ Duplicate`, `🗑 Delete` (destructive action at the very bottom of the panel).
- **Color picker popover**: 7 preset dots (black/red/amber/green/blue/gray/white; current = ✓), hex text input, hue slider, SV gradient square with drag knob. Anchored to the swatch it edits, floating over the panel.

## 4. Interaction & motion details

- The properties panel is scrollable; sections are stacked with hairline dividers.
- Swatch click → picker popover; choosing a preset or dragging hue/SV updates the hex, the swatch, and the **canvas field styling in real time**.
- "Button color" (FILLED FIELD) styles the radio control itself (ring + selected dot); "Color" (VALUES TYPOGRAPHY) styles the option label text.
- Rule editing: pencil reopens the rule builder; trash deletes the rule; toolbar ⚡/"Edit rule" is a shortcut to the same builder.
- Deselecting the field (click empty canvas or X) restores the Content panel.

## 5. Visual design notes

- Picker geometry: ~340px wide; preset dots ~22px; hex field plain underline style; SV square ~300×140 with circular knob.
- Green #00B050 applied to both ring stroke and selected-dot fill; label text stays black — three independent color channels (border/recipient, control, label).
- "Edit rule" label in the dark toolbar is white 13px next to the ⚡ icon.
- Rule card uses the standard white card + 1px gray border + 8px radius.

## 6. Data-model implications

- Radio group styling properties are per-field: `buttonColor` (control), `valuesColor` (labels) — persisted as hex.
- Conditional rules are first-class objects referencing the field by `fieldId`; the field surfaces rule count/status ("1 condition is now active") and quick edit/delete.
- Duplicate/Delete exist both in the floating toolbar and at the panel bottom (ACTIONS) — same operations, two entry points.
- Styling changes are design-time and recipient-independent (assignee color still owns the selection chrome, not the control color).

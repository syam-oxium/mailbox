# PandaDoc Web — Flow: Adding checkboxes (4 frames)

Source frames: `pandadoc-flows/Adding-checkboxes/PandaDoc Web Adding checkboxes 0..3.png`
("curated by Mobbin" footer = capture watermark, not UI.)

## 1. Purpose

With Jane Doe now the active palette recipient, the user drags two **Checkbox** fields onto the page and toggles one checked (setting a pre-checked default). Demonstrates auto-assignment of dropped fields to the currently selected recipient and the checkbox's minimal on-page footprint.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline after the signature flow
- Page state: "Value 1" text field (green border); signed **initials** field ("JD", orange, mostly hidden behind the toolbar); signed **signature** field ("Jane Doe" script, orange, selected) with toolbar **`● Jane D. | ⧉ | ☰ | 🗑`**.
- Panel: recipient selector = **`● Jane Doe (you) ▾`**; **all palette icons orange**.
- Header includes JD avatar + Manage pill.

### Frame 1 — First checkbox dropped
- A **checkbox** has just been dropped at the left margin below the signature field: a small square (~22×22 px) with **orange border**, white fill, slight drop shadow (fresh-drop elevation); a faint gray oval shadow beneath it.
- Its floating toolbar (anchored left of/above the checkbox) reads: **`● Jane D.`** | **⚡ (lightning / conditional-rule)** | **⧉ duplicate** | **🔗 link** | **☰ properties** | **🗑 delete**. Note: **auto-assigned to Jane** on drop (because she's the palette's active recipient) — no "Assign" CTA stage, and no font-size chip for checkboxes.
- The signature field is deselected but keeps its orange border.

### Frame 2 — Second checkbox dropped
- A second identical **empty checkbox** sits directly below the first (both plain orange-outlined empty squares). Nothing is selected (no toolbar visible).
- Cause: user duplicated or dragged a second Checkbox tile and dropped it under the first, then clicked away.

### Frame 3 — Second checkbox checked
- The lower checkbox now contains a dark **✓ checkmark**; the upper one remains empty.
- Cause: user clicked the checkbox body — at design time this toggles its **default (pre-checked) state**.

## 3. Exhaustive UI inventory

Standard chrome per Adding-a-signature.md §3 (with Manage pill present and palette in "Jane" orange mode). Flow-specific:

- **Checkbox (on page)**: ~22px square, 2px orange border, white fill; checked state adds a dark checkmark glyph filling most of the box. When freshly dropped/selected it shows a soft outer shadow; unselected it is just the outlined square (no label — a bare mark box to overlay on document text).
- **Checkbox toolbar**: `● Jane D. | ⚡ | ⧉ | 🔗 | ☰ | 🗑` — the ⚡ icon creates/edits a conditional rule for choice fields; chain = copy and link.

## 4. Interaction & motion details

- Drop behavior identical to other fields (drag tile → ghost → drop → selected + toolbar).
- **Auto-assignment**: because "FILLABLE FIELDS FOR" is set to Jane Doe, the new field is born assigned to her (orange, toolbar shows her chip immediately).
- Clicking a checkbox at design time toggles checked/unchecked — this becomes the field's default value for the signer.
- Checkboxes are independent fields (each its own record); grouping/exclusivity is what Radio buttons are for.
- No resize handle is prominent on the tiny checkbox; position by dragging the box.

## 5. Visual design notes

- Checkbox is deliberately minimal: no pill, no label, no background tint — just the orange-outlined box so it can sit atop contract copy.
- Checked glyph is near-black regardless of recipient color (recipient color lives on the border).
- Fresh-drop elevation: small blurred shadow that disappears once deselected.

## 6. Data-model implications

- **Checkbox field**: `{ type: checkbox, assignee, defaultChecked: bool, required?, fieldId, mergeField?, conditionalRules[], position, page }`.
- Design-time click sets `defaultChecked`; fill-time click by the signer sets the submitted value.
- Checkbox participates in conditional logic (⚡ in toolbar) — its checked state can drive show/hide rules for other fields.
- Copy-and-link (🔗) creates same-fieldId siblings that mirror each other's values.

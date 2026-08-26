# PandaDoc fields system — batch summary (7 flows)

Covers: Adding-a-text-field → Adding-initials → Adding-a-signature → Adding-checkboxes → Adding-radio-buttons → Editing-radio-buttons → Adding-a-dropdown (that is also the chronological order of the session; the canvas state carries over from one flow to the next).

## 1. The two-panel content model

The right panel ("Content", ~420px, toggled by the blue ⊕ in the icon rail) has two sections:

- **BLOCKS** — flow-layout content inserted into the document body: `Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break` (2-column tile grid, gray icons).
- **FILLABLE FIELDS FOR** — signer-input fields, gated by a **recipient selector** directly under the label, then a 2-column tile grid in this exact order:
  `Text field (A|), Signature (pen), Initials (IN), Date (calendar), Checkbox (☑), Radio buttons (◉), Dropdown (▼-box), Card details (card), Collect files (upload), Stamp (stamp)`.

Selecting a field tile is done by **dragging** it (tiles show a 6-dot grip on hover and gray out while dragged).

## 2. Placement model — free-position drag & drop

- Fields are **absolutely positioned overlays** on the page, not inline content. Drag a tile → the page shows a light-gray "x-ray" of its content blocks + a **light-green ghost preview** of the field at the cursor → drop creates the field there, selected, with its floating toolbar open.
- Fields can be freely **dragged to reposition** afterwards and resized via a single round handle at the bottom-right corner (small fields like checkbox omit a visible handle).
- Approx default sizes: text field ~210×34; signature ~255×85; initials ~130×90; checkbox ~22×22; radio group ~155×115 (auto-fits labels); dropdown ~205×32.

## 3. Recipient-assignment model (color coding)

- The **"FILLABLE FIELDS FOR"** selector picks the active recipient. Empty state: search combo "Start typing name or email ▾"; once set: `● Jane Doe (you) ▾` with the recipient's color dot.
- **Every recipient has a color** (Jane = orange). That color paints: her dot, the palette tile icons while she's active, assigned-field borders, the selected-field marquee/fill, and the panel header icon.
- **Unassigned/new fields are green** (product green) and their toolbar shows a `👤+ Assign` CTA; fields dropped **while a recipient is active are auto-assigned** and are born with the recipient chip (`● Jane D.`) and orange styling.
- Owner self-completion: signing your own field lazily creates *you* as a recipient ("Jane Doe (you)", role **Signer**) — the header then gains the `JD` avatar + **Manage** pill.
- Properties panels start with a **RECIPIENT** section (avatar, name, role "Signer" in the recipient color, email, ▾ to reassign) — one assignee per field (radio groups assign the whole group).

## 4. The floating field toolbar (dark pill above the selected field)

Segments vary by type (left→right):

| Field | Font-size chip | Assignee chip | ⚡ rule | ⧉ dup | 🔗 link | ☰ props | 🗑 |
|---|---|---|---|---|---|---|---|
| Text field | `15` | ✓ | – | ✓ | ✓ | ✓ | ✓ |
| Signature / Initials | – | ✓ | – | ✓ | – | ✓ | ✓ |
| Checkbox | – | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Radio buttons | `15` | ✓ | ✓ (becomes `⚡ Edit rule` once a rule exists) | ✓ | – | ✓ | ✓ |
| Dropdown | `15` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

Assignee chip = `👤+ Assign` when unassigned, else `● Jane D.` (color dot + truncated name). ☰ (sliders) opens the properties panel; 🗑 deletes.

## 5. Properties panel (replaces "Content" in place; X returns to Content)

Common anatomy, top→bottom (labels verbatim, uppercase section headers):
1. Header: field-type icon (recipient color) + type name ("Radio buttons", "Dropdown") + X.
2. **RECIPIENT** (avatar / name / "Signer" / email / ▾).
3. Type-specific value config:
   - Radio: **SHOW VALUES** toggle; option rows (inline-editable labels, red ⊖ remove); **+ Add option**.
   - Dropdown: **PLACEHOLDER** input ("Please select..."); **DROPDOWN ITEMS** inline add-row ("Item value" + green ＋; committed rows get ⊖).
4. **CONDITIONAL LOGIC** (orange "NEW" badge): `+ Add a rule`; once a rule exists → rule card `◉ <FieldId>` + ✎ + 🗑 + "1 condition is now active".
5. **SETTINGS**: ☑ **Required** (checked by default in these flows); dropdown adds ⬜ **Mask field value**.
6. Styling: radio → **VALUES TYPOGRAPHY / Color** + **FILLED FIELD / Button color**; dropdown → **FILLED FIELD / Text color**. Each is a row with a circular swatch that opens a **color picker popover** (7 presets black✓/red/amber/green/blue/gray/white, hex input, hue slider, SV square) with **live canvas preview** (e.g. #000000 → #00B050 restyled the radio rings/dot green instantly).
7. **FIELD ID**: auto-generated editable id (`RadioButtons1`, `Dropdown1`) + (dropdown) info card "Fields sharing the same field ID will be linked and autofilled. Learn more" with **Copy and link field** button.
8. **MERGE FIELD ⓘ**: input "Enter name of merge field" (binds field to external/merge data for prefill).
9. **ACTIONS**: `⧉ Duplicate`, `🗑 Delete`.

## 6. Signing ceremonies (signature & initials)

- Clicking your own unsigned signature/initials field opens a modal: title = field type; tabs **Draw | Type | Upload** for signature, **Draw | Type** for initials (active tab: dark + green underline).
- Type tab: "Choose font ▾" (4 script fonts rendered as the actual name, ✓ on current), ink dots **black✓/blue/red**, name auto-filled from profile ("Jane Doe" / "J.D."), baseline rule.
- Draw tab: "Clear" action, same ink dots, freehand canvas; empty canvas shows the yellow banner "To make your signature valid, please use at least two alphanumeric characters or continue signing." and disables the primary button.
- Consent paragraph (with Privacy Policy link) always shown; buttons `Cancel` / green `Accept and sign`.
- Completion renders the artwork into the field, flips it to the recipient color, and (first time) registers the signer as a recipient.

## 7. Required/validation model

- **Required** is a per-field boolean (SETTINGS checkbox), on by default for choice fields in these captures; compact field renderings carry an **orange folded-corner triangle badge** at top-right as the required marker.
- Ceremony-level validation: draw-tab minimum-content rule with inline banner + disabled CTA.
- Design-time defaults: checkbox click toggles `defaultChecked`; clicking a radio option's circle sets the group's default selection; text fields accept pre-filled values ("Value 1").

## 8. Data-model sketch

```
Recipient { id, name, email, role: Signer|…, color, isOwner }
Field {
  id, fieldId (human id, e.g. "RadioButtons1", used by rules/linking),
  type: text|signature|initials|date|checkbox|radioGroup|dropdown|cardDetails|collectFiles|stamp,
  assigneeRecipientId | null,        // null → "Assign" state, green styling
  required: bool, mergeField?: string,
  position {page, x, y}, size {w, h}, fontSize? (text-bearing types),
  // per type:
  text:      { value?, placeholder: "Enter value" }
  signature: { modes: [draw,type,upload], image?, inkColor, font? }
  initials:  { modes: [draw,type], image?, inkColor, font? }
  checkbox:  { defaultChecked }
  radioGroup:{ options[{id,label}], defaultOptionId?, showValues, valuesColor, buttonColor }
  dropdown:  { placeholder: "Please select...", items[string], maskValue, textColor }
  conditionalRules[], linkedFieldGroup?  // same-fieldId autofill linking
}
```

## 9. Key structural insights for a rebuild

1. One shared selection/toolbar/panel framework serves every field type; only the toolbar segment set and panel middle-sections vary per type.
2. Recipient color is the single visual thread — dot, palette icons, field borders, panel accents — and green is reserved for "unassigned/new".
3. The properties panel *replaces* the palette panel in the same slot rather than opening a separate drawer/modal.
4. Choice fields (checkbox/radio/dropdown) are the conditional-logic sources (⚡); the rule badge lives both in the toolbar (`Edit rule`) and as a panel card with active-count text.
5. Field ids are user-visible, editable, and overloaded: identity + rule reference + cross-field autofill linking.
6. Canvas and panel are bidirectionally live: panel edits (labels, colors) re-render the field instantly; canvas interactions (default selection, add option `+`) reflect back into the panel.

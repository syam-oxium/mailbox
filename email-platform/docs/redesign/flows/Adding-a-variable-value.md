# Flow: Adding a variable value

Source frames: `pandadoc-flows/Adding-a-variable-value/PandaDoc Web Adding a variable value 0..3.png` (4 frames)

## 1. Purpose

The user assigns a **value** to a variable directly from the document canvas: clicking a variable token inside document text opens a small inline popover with a value input. Once a value is entered, every occurrence of that token in the document swaps from showing the bracketed token to showing the resolved value. This is the canvas-side counterpart to editing values in the Variables panel.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline: a page full of demo fields and variable tokens
The editor is scrolled to a different page of "JDMobbin Contract" that acts as a form/demo page. Content panel open on the right.

Canvas contents (top→bottom, left column then right column):
- Text block outline containing heading **"Document Title"** (large bold; the block's bounding box is visible as a thin gray outline).
- Second text block outline with **"Document subtitle"** (bold, smaller).
- **Text field** (fillable): rectangular input with green border containing the value **"Value 1"**.
- Right of it: **Radio buttons** group: two green-bordered radios labeled **"Yes"** (selected — filled green dot) and **"No"** (unselected).
- **Initials field**: small orange-bordered box containing script initials **"JD"**.
- **Signature field**: larger orange-bordered box containing a script signature **"Jane Doe"**.
- **Checkboxes**: two small orange-bordered checkboxes — first checked (✓), second unchecked.
- Bottom area, two side-by-side text blocks (outlined):
  - Left — **"Created by:"** (bold label) followed by variable tokens rendered as yellow-highlighted chips: **"[Sender.FirstName] [Sender.LastName]"** on one line and **"[Sender.Company]"** on the next.
  - Right — **"Prepared for:"** followed by **"[Client.FirstName] [Client.LastName]"** and **"[Client.Company]"** (same yellow chip styling).
- Below the page: centered **"+"** add-page/section control.

Right panel = **Content** with the standard BLOCKS grid (Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break). Under **"FILLABLE FIELDS FOR"** the recipient selector shows **"● Jane Doe (you)"** (orange identity dot; "(you)" suffix marks the current user). Field cards: Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp. In this frame the **"Dropdown"** card's label renders gray/disabled-looking (mid-interaction state; it is normal again in later frames).

Top bar shows the single "JD" avatar + "Manage" (collaborator cluster collapsed), "Updated 1 minute ago".

### Frame 1 — Token clicked; value popover opens
**User action:** (a) two more fillable fields now exist on the canvas — an orange-bordered **"Please select... ▾"** dropdown field and an orange-bordered **"⬆ Click to upload a file"** collect-files button — added between captures; (b) the user clicked the **"[Sender.FirstName]"** token inside the "Created by:" text block.

Changes vs frame 0:
- The "Created by:" text block is **selected**: blue outline with square corner handles, and the dark floating block toolbar appears above it with seven icons (left→right): layers/stack, add-text-row, duplicate, comment-plus, settings sliders, lock, trash.
- The app toolbar row is in **text-formatting mode** (Normal text ▾ / Arial ▾ / 15 ▾ / B I U A … / alignment active-left / lists / indent controls / "✎ Editing ▾").
- A white **popover** anchors below the clicked token with a drop shadow:
  - Row 1: bold token name **"Sender.FirstName"** and a **trash-can icon** on the right (delete this variable occurrence/variable).
  - Row 2: small caps label **"VALUE"**.
  - Row 3: an underlined text input with placeholder **"Enter variable value"**.
- Canvas top-right of block: tokens still unresolved yellow chips.
- Header: "Updated less than a minute ago".

### Frame 2 — Value entered; token resolves to the value
**User action:** typed `Jane` into the popover's VALUE input and committed (Enter / clicked outside).

Changes vs frame 1:
- Popover is closed.
- In the "Created by:" block the first token now displays **"Jane"** (still on a yellow highlight chip) instead of `[Sender.FirstName]`; the following tokens remain unresolved: **"[Sender.LastName] [Sender.Company]"**.
- Block still selected (blue outline + floating toolbar).

### Frame 3 — All sender values resolved; block deselected
**User action:** filled the remaining sender variables the same way (Doe, JDMobbin) and clicked away.

Changes vs frame 2:
- "Created by:" now reads **"Jane Doe JDMobbin"** — each value rendered inside a **thin yellow-outlined box on white** (the "resolved value" treatment; distinct from the solid-yellow unresolved token chips).
- "Prepared for:" still shows unresolved solid-yellow tokens **"[Client.FirstName] [Client.LastName] [Client.Company]"** — an intentional contrast between filled and unfilled variables.
- Selection outline and floating toolbar are gone; app toolbar back in document mode... (still text toolbar hidden; second row shows pages chip/+ Document/undo/redo).

## 3. Exhaustive UI inventory

### Canvas fillable-field styling (all frames)
| Field | Visual | State |
|---|---|---|
| Text field | rectangle, 1.5px **green** border, white fill, value "Value 1" | filled (assigned to sender/green?) |
| Radio group | green ring radios; labels "Yes", "No" | "Yes" selected (solid green inner dot) |
| Initials | orange 1.5px border box, script "JD" | filled |
| Signature | orange border box, script "Jane Doe" | filled |
| Checkboxes | orange border squares; first has dark check | one checked |
| Dropdown | orange border rect, gray text "Please select..." + caret | empty (appears frame 1+) |
| Collect files | orange border rect, orange text "⬆ Click to upload a file" | empty (appears frame 1+) |

(Border color encodes the assigned recipient's identity color — orange = Jane Doe (you), matching the orange dot in the panel's recipient selector; the green-bordered controls belong to a different recipient.)

### Variable tokens in text
- Unresolved: `[Sender.FirstName]`, `[Sender.LastName]`, `[Sender.Company]`, `[Client.FirstName]`, `[Client.LastName]`, `[Client.Company]` — dark text on solid warm-yellow highlight, brackets visible.
- Resolved: value text ("Jane", "Doe", "JDMobbin") in a white box with a thin yellow border (chip outline), no brackets.

### Variable value popover (frame 1)
- Anchored under the token; white card, rounded ~6px, shadow.
- Contents: **"Sender.FirstName"** (bold, ~15px) + trash icon (right-aligned); **"VALUE"** (10–11px gray caps); input with placeholder **"Enter variable value"** (underline style, full popover width ~340px).

### Floating block toolbar (frames 1–2)
Dark bar, 7 icons: stack/layers ▪ add-row ▪ duplicate ▪ comment+ ▪ sliders ▪ lock ▪ trash.

### Content panel (all frames)
- "Content" header + ×; "BLOCKS" grid (Text, Image / Video, Table / Pricing table, Quote builder / Table of contents, Page break).
- "FILLABLE FIELDS FOR" → recipient select **"● Jane Doe (you)"** (orange dot).
- Field cards: Text field, Signature / Initials, Date / Checkbox, Radio buttons / Dropdown, Card details / Collect files, Stamp. ("Dropdown" label appears gray in frame 0 only.)

### Top bar / toolbar
Same chrome as other flows: "JDMobbin Contract" + DOCUMENTS badge; "● Draft · SGD 0.00 · 📁 All documents · Updated …"; avatar "JD" + "Manage"; "+ Invite"; green "Send ▾"; eye / bubble / ⓘ / ⋮; "? Need help"; "JD" avatar. Second row: pages "1", "+ Document", undo/redo, "✎ Editing ▾" — replaced by the text toolbar while a text block is focused.

## 4. Interaction & motion details

- **Click a token to edit its value**: variable tokens inside text are interactive; a single click selects the containing block AND opens the per-variable popover (name, delete icon, VALUE input).
- **Commit** (Enter/blur) closes the popover and immediately re-renders every occurrence of that variable document-wide with the value. Value state also syncs to the Variables panel (the same value would appear in the panel's inline input, as seen in other flows where Sender.FirstName shows "Jane").
- **Rendering rule**: no value → solid yellow chip with bracketed name; has value → the value text in a yellow-outlined box (subtle enough to read as normal text while still flagging "this is a variable" during editing).
- **Trash icon in the popover** deletes the variable (or its occurrence) straight from the canvas context.
- **Field borders** are color-coded by assignee; the panel's recipient dropdown ("FILLABLE FIELDS FOR") both filters new fields' assignment and explains the color legend ("Jane Doe (you)" = orange).
- Filled vs unfilled contrast is used deliberately: sender values resolved, client tokens left bracketed until the client's data arrives (e.g., filled by recipient or CRM merge).

## 5. Visual design notes

- Popover typography: token name bold dark (~15px); "VALUE" label tiny gray caps with letterspacing; input underline light gray, text ~14px.
- Resolved-value boxes have ~2px padding and 1px goldenrod border; unresolved chips use a solid #F6E58D-ish fill; both keep the document's body font (Arial 15 per toolbar).
- Fillable fields use 1.5–2px borders in the recipient color (orange #E8853D-ish, green for the other recipient) with slightly rounded corners; interior placeholders are gray ("Please select...") or recipient-colored calls to action ("Click to upload a file").
- Selected text block: 1px blue outline + small solid-blue square handles at corners/midpoints (top corners visible), floating toolbar overlapping above-left.
- The page sheet is white on a light-gray workspace; block outlines only appear on hover/selection or in this template-style page where empty text blocks show faint boxes.

## 6. Data-model implications

- A variable occurrence in text is a live inline node referencing the variable registry by name — not static text — enabling: click-to-edit popover, document-wide re-render on value change, and occurrence deletion.
- `value` is a single document-scoped string per variable (no per-occurrence overrides shown); empty value ⇒ token display, non-empty ⇒ value display.
- Editing surfaces are dual: Variables panel inputs and canvas popovers write to the same store (bidirectional sync).
- Fillable fields (text/date/signature/etc.) are a separate model from variables: they carry an assignee (recipient) with identity color, completion state, and their own canvas rendering; variables merge data into text, fields collect data from signers.
- The popover's delete affordance implies occurrence-level deletion API distinct from the panel's "⋯" row menu.
- Recipient selector options include the document owner as "(you)" — recipients have display name + color + role.

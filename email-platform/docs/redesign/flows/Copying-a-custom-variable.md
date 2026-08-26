# Flow: Copying a custom variable

Source frames: `pandadoc-flows/Copying-a-custom-variable/PandaDoc Web Copying a custom variable 0..5.png` (6 frames)

## 1. Purpose

The user copies an existing custom variable's token (`[Client Address]`) to the clipboard from the Variables panel, then adds a Text block to the document and pastes the token into it. This demonstrates the intended insertion mechanism: variables live in the panel registry, are copied as bracketed tokens, and are placed into document text where they render as highlighted chips.

This flow continues directly from "Adding a custom variable" — frame 0 here is the final state of that flow.

## 2. Frame-by-frame narrative

### Frame 0 — Baseline: Variables panel with the new variable, toast still visible
Same screen as the end of the previous flow:
- Right panel = **Variables**, scrolled so the visible content is: value input "JDMobbin" (bottom of CUSTOM group), rows **"Sender.FirstName" [1] → "Jane"**, **"Sender.LastName" [1] → "Doe"**, then group **"NOT USED"** ("These variables haven't been added to the document.") with rows: **Document.CreatedDate → 2024-04-22**, **Document.ExpirationDate → None**, **Document.RefNumber → None**, **Document.SentDate → None**, **Document.SeqNumber → None**, **Document.Value → $ 0.00**, **Client Address → None**.
- The dark toast at the bottom of the canvas still reads: ✅ "**Client Address** has been added." with **"Copy variable"** button and **"×"**.
- Header status: "Updated less than a minute ago".

### Frame 1 — Hovering the variable row reveals "Copy"
**User action:** dismissed/ignored the toast (it is gone in this frame) and moved the mouse over the **"Client Address"** row inside the NOT USED group.

Changes vs frame 0:
- The toast is gone.
- A dark tooltip labeled **"Client Address"** (white text on near-black rounded rectangle) appears directly above the row — this tooltip shows the variable's full name on hover (useful because the row label truncates when the hover action appears).
- The row label itself is now truncated to **"Clie…"** because an inline hover-action appeared to its right: a small button reading **"Copy"** (green text on a pale rounded rectangle).
- Everything else in the panel unchanged; header now "Updated 1 minute ago".

### Frame 2 — Clicked Copy; button becomes a checkmark
**User action:** clicked the inline **"Copy"** button.

Changes vs frame 1:
- The "Copy" button swaps to a **green checkmark (✓)** in the same pill — transient "copied!" success state.
- The dark tooltip "Client Address" remains visible above the row.
- The bracketed token `[Client Address]` is now in the clipboard.

### Frame 3 — Switched to the Content panel
**User action:** clicked the blue **"+"** (Content) icon at the top of the right icon rail.

Changes vs frame 2:
- Panel header now **"Content"**; blue "+" rail icon active.
- Panel shows the standard **BLOCKS** 2-column grid: **Text, Image / Video, Table / Pricing table, Quote builder / Table of contents, Page break** (each with its gray glyph).
- Below: **"FILLABLE FIELDS FOR"** — the assignee selector is no longer the empty search state; it shows the selected recipient **"● Jon Smith"** (purple recipient color-dot + name, with dropdown caret).
- Field cards grid: **Text field, Signature / Initials, Date / Checkbox, Radio buttons / Dropdown, Card details / Collect files, Stamp**.
- Canvas unchanged; header back to "Updated less than a minute ago".

### Frame 4 — Dragging a Text block into the page
**User action:** pressed and dragged the **"Text"** block card from the panel toward the document (drag in progress / just dropped).

Changes vs frame 3:
- In the panel, the **"Text"** card shows its drag state: a 6-dot drag handle strip appears on the card's left edge and the card renders slightly elevated/selected.
- On the canvas, below the heading "JDMobbin Web Design Agreement", a new **empty text block** appears: a full-width rectangle outlined with a thin blue/gray border and a blinking caret inside.
- A **dark floating block toolbar** hovers over the top-right of the new block with six white icons (left→right): add-text-row (lines with +), duplicate/merge-block (squares with +), comment (speech bubble with +), block settings (sliders), lock (padlock), delete (trash can).
- The app's second toolbar row has switched from the document toolbar to the **text formatting toolbar**: "Normal text ▾" · "Arial ▾" · "15 ▾" · **B** · *I* · U̲ · A (text color, with underline swatch) · "⋯" · alignment group (left [active], center, right, justify) · bulleted list · numbered list · outdent · indent · "⋯", with the green "✎ Editing ▾" pill remaining at the far right.

### Frame 5 — Token pasted into the text block
**User action:** pasted the clipboard content (Cmd/Ctrl+V) into the text block, then clicked away (block deselected).

Changes vs frame 4:
- The text block below the heading now contains the token **"[Client Address]"** rendered as dark text on a **yellow highlight** — exactly the panel's token chip styling, now inside the document body.
- The floating block toolbar and the blue block outline are gone (block no longer focused); the second toolbar row reverted to the document toolbar (pages chip, "+ Document", undo/redo).
- Content panel unchanged (normal card grid, "FILLABLE FIELDS FOR / ● Jon Smith").
- Implication (seen in the Variables panel in later flows): "Client Address" would now move out of NOT USED and gain a usage-count badge "1".

## 3. Exhaustive UI inventory

(Global chrome — top bar, editor toolbar, canvas content, icon rail — identical to the "Adding a custom variable" doc; only flow-specific elements listed here.)

### Variables panel — hover state of a variable row (frames 1–2)
- Tooltip: dark rounded rect, white ~12px text with the full variable name ("Client Address"), positioned above the row, small offset.
- Row in hover state: name truncates with ellipsis ("Clie…") to make room for the action cluster on the right: **"Copy"** text-button (green text) → becomes **✓** checkmark after click; then the ever-present **"⋯"** overflow to its right.
- Below the name row: the value input ("None" gray placeholder) is unaffected by hover.

### Content panel (frames 3–5)
- Header "Content" + "×".
- "BLOCKS" caps label; cards (label + right-aligned gray glyph, 1px borders, ~8px radius):
  - "Text" (text-lines glyph) — in frame 4 shows left-edge 2×3 dot drag handle
  - "Image" (picture glyph)
  - "Video" (play-in-rect glyph)
  - "Table" (grid glyph)
  - "Pricing table" ($ + lines glyph)
  - "Quote builder" (briefcase/clipboard glyph)
  - "Table of contents" (list glyph)
  - "Page break" (scissors glyph)
- "FILLABLE FIELDS FOR" caps label; recipient select: purple dot + "Jon Smith" + caret (a filled state of the "Start typing name or email" search select).
- Field cards: "Text field" (A| glyph), "Signature" (pen), "Initials" (IN), "Date" (calendar), "Checkbox" (checked box), "Radio buttons" (radio), "Dropdown" (box w/ caret), "Card details" (credit card), "Collect files" (up-arrow tray), "Stamp" (stamp glyph).

### Canvas additions
- Frame 4: empty text block = full-width input area with light border and caret; floating dark toolbar icons (add row, duplicate, comment, settings-sliders, lock, trash).
- Frame 5: paragraph containing only the chip **[Client Address]** (yellow highlight, dark text, bracketed), left-aligned, body text size (~15px per the toolbar).

### Text formatting toolbar (frame 4 only, appears while a text block is focused)
"Normal text ▾" | "Arial ▾" | "15 ▾" | B | I | U | A(color) | ⋯ | align-left(active) | align-center | align-right | justify | bullets | numbers | outdent | indent | ⋯

## 4. Interaction & motion details

- **Hover-to-reveal actions**: variable rows expose their "Copy" action only on hover; the row label truncates to accommodate it, and a tooltip compensates by showing the full name.
- **Copy feedback**: click "Copy" → the same pill morphs into a green ✓ (no toast); state reverts after a moment.
- **What is copied**: the full token including brackets — `[Client Address]` — ready to paste into any text context.
- **Block insertion by drag**: block cards in the Content panel are drag sources; dragging "Text" onto the page inserts an empty text block at the drop position (here: directly under the title heading). Focusing the block switches the app's toolbar row into text-formatting mode and summons the floating per-block toolbar (add/duplicate/comment/settings/lock/delete).
- **Paste-to-insert variable**: pasting the token as plain text is sufficient — the editor recognizes the bracket syntax and renders it as a highlighted variable chip inline. No special "insert variable" popover is required (though copying from the panel is the assisted path).
- **State propagation**: once the token exists in the body, the variable is counted as "used" (drives usage badges and CUSTOM vs NOT USED grouping in the panel).

## 5. Visual design notes

- Token chip in the body: same warm-yellow highlight as panel tokens; the highlight hugs the text (no pill radius visible, looks like a text-highlight rather than a boxed chip); brackets remain part of the visible text.
- Hover "Copy" affordance: small pale pill with green ~12–13px label; checkmark state uses the same pill with a green ✓ glyph.
- Tooltip: near-black (#1F2A2A-ish), white text, ~4px radius, no arrow visible.
- Floating block toolbar: near-black rounded bar, 6 evenly spaced white line-icons, ~32px tall, casts a small shadow, positioned overlapping the block's top edge.
- Empty text block outline: 1px light blue-gray border on white.
- Recipient dot in "FILLABLE FIELDS FOR": saturated purple filled circle ~10px, matches recipient color-coding used for fields elsewhere.

## 6. Data-model implications

- The clipboard payload is the plain-text token `[<Variable Name>]`; the doc editor parses bracketed tokens in text runs and decorates any that match a registered variable name (custom names may contain spaces).
- Variable "usage" is derived from occurrences of the token in the document content tree; inserting the first occurrence moves the variable from the NOT USED group into the active/custom listing and sets its usage badge to 1.
- Fillable fields are assigned per recipient (the "FILLABLE FIELDS FOR" selector holds a recipient context — "Jon Smith" with a purple identity color); this selector filters/binds the field cards below it, and is unrelated to variables (variables are document-scoped, fields are recipient-scoped).
- Text blocks are first-class content-tree nodes with per-block controls (comment, lock, delete, settings), so variables ultimately live inside rich-text runs of block nodes.
- The block toolbar's presence implies block-level metadata: lock state, comments anchored to blocks, and block settings independent of text formatting.

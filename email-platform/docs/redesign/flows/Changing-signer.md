# PandaDoc Web — Flow: Changing signer (8 frames)

Source: `pandadoc-flows/Changing-signer/PandaDoc Web Changing signer 0..7.png`
Continues directly from the "Adding a recipient" flow: document "JDMobbin Contract", recipients = Jane Doe (Signer), Jon Smith (CC).

---

## 1. Purpose

Replace the document's signer (Jane Doe) with a different person (Jessica Smith) via the per-recipient **Recipient settings** drill-in and its **Change signer** modal, optionally keeping the replaced person on the document as a CC. Demonstrates:

- The Recipient settings sub-panel (per-recipient actions + per-recipient security toggles).
- The Change signer modal: choose-a-new-signer combobox, "keep as CC" checkbox, enable/disable logic of the confirm button.
- Post-change reconciliation: signer role moves to the new person, old signer demoted to CC, toast confirmation, avatar stack update.

---

## 2. Frame-by-frame narrative

### Frame 0 — Recipients panel (starting point)
Identical to the final state of the previous flow. Right panel = **Recipients** with rows **Jane Doe Signer** (`jdoe2@content-mobbin....`) and **Jon Smith CC** (`jonsmith@content-mobb…`), the **Set signing order** toggle (OFF, with ⓘ), **Approval required** (OFF), and the **RECIPIENT PERMISSIONS** toggles (Document forwarding ON, Signature forwarding ON, Suggest edits OFF, Resolve suggested edits OFF/disabled, Download ON). Header: JD+JS avatar stack + "Manage", Invite, Send. "Updated 3 minutes ago".

### Frame 1 — Recipient settings drill-in for Jane Doe
What changed: the panel content is replaced by a second-level panel.

Panel contents (verbatim):
- Header row: back chevron **‹** (left), centered title **"Recipient settings"**, close **X** (right).
- Identity block: avatar **JD**, bold **"Jane Doe"** + red tag **"Signer"**, full email **"jdoe2@content-mobbin.com"** (not truncated here).
- Action list (icon + label, one per row):
  - pencil icon — **"Edit personal details"**
  - swap-arrows icon — **"Change signer"**
  - trash icon — **"Remove from document"**
- Divider.
- **"Recipient verification"** + toggle (OFF). Caption: *"Protect your document by requiring recipient verification."*
- **"Qualified electronic signature"** + toggle (OFF). Caption: *"Make every signature legally binding and uniquely linked to the signer. Subsequent changes will be detectable."*
- Status: "Updated 8 minutes ago".

User action: clicked the Jane Doe row in the Recipients list (row click drills into settings).

### Frame 2 — "Change signer" modal opens
What changed: a centered modal (~640px wide, white, rounded, drop shadow) appears over a dimmed canvas; the right panel stays visible and undimmed.

Modal contents (verbatim):
- Title **"Change signer"** (bold, left) + **X** (right).
- Body line: *"Select another signer to replace **Jane Doe**."* (name bold)
- Gray caps label: **"CHOOSE A NEW SIGNER"**
- Search combobox: magnifier icon + placeholder **"Start typing name or email"** + right caret; underline style.
- Checkbox (unchecked): *"Keep **Jane Doe** as CC recipient."* (name bold)
- Footer: **"Cancel"** (light-gray filled button, left) and **"Change"** (right, pale desaturated green = disabled while no signer chosen).

User action: clicked **"Change signer"** in the action list.

### Frame 3 — Choosing a new signer (dropdown open)
What changed: focusing the combobox opened a suggestion dropdown below it (white card with shadow, overlapping the checkbox/footer):
1. Contact row: avatar **JS** (pink/magenta tint), bold **"Jane Smith"**, gray email **"jsmith2@content-mobbin.com"** (top row shown hovered/highlighted).
2. Contact row: avatar **JS** (yellow-green tint), bold **"Jessica Smith"**, gray email **"jsmith.mobbin5@gmail.com"**.
3. Green action row: person-plus icon + **"Add new signer"**.
4. Green action row: group-plus icon + **"Add recipient group"**.

User action: clicked into the "Start typing name or email" field.

### Frame 4 — Jessica Smith selected
What changed:
- The combobox is replaced by a **selected-signer card row**: avatar **JS** (yellow-green), bold **"Jessica Smith"**, email **"jsmith.mobbin5@gmail.com"**, and a **trash icon** on the row's right edge (clears the selection back to the search state).
- The modal title/body/label are unchanged; the caps label still reads "CHOOSE A NEW SIGNER".
- Checkbox *"Keep **Jane Doe** as CC recipient."* still unchecked.
- **"Change"** button is now enabled (solid PandaDoc green).
- Status behind the modal: "Updated 9 minutes ago".

User action: clicked the "Jessica Smith" suggestion row.

### Frame 5 — "Keep Jane Doe as CC recipient" checked
What changed: the checkbox is now checked (green fill, white checkmark). Everything else identical to frame 4.

User action: clicked the checkbox.

### Frame 6 — Change applied
What changed:
- Modal closed; canvas back to full brightness.
- The right panel (still **Recipient settings**) now shows the *new* signer's identity: avatar **JS** (yellow-green), bold **"Jessica Smith"** + red tag **"Signer"**, email **"jsmith.mobbin5@gmail.com"**. Action list and the two toggles (Recipient verification OFF, Qualified electronic signature OFF with their captions) are unchanged.
- Bottom-docked toast on the canvas (dark bar): green check icon + **"Jane Doe has been replaced as a signer by Jessica Smith."** (both names bold) + **X**.
- Header avatar stack now shows three avatars: **JD**, **JS** (pink), **JS** (yellow-green) + "Manage". *(Note: the middle JS is Jon Smith — purple/pink tints are close in the capture.)*
- Status: "Updated less than a minute ago".

User action: clicked the enabled **Change** button.

### Frame 7 — Recipients list after the change
What changed: user navigated back (back chevron) to the top-level **Recipients** panel. The list now reads:
- **Jane Doe** — tag **"CC"** (gray) — `jdoe2@content-mobbin....` (kept as CC because the checkbox was checked)
- **Jon Smith** — tag **"CC"** — `jonsmith@content-mobb…`
- **Jessica Smith** — tag **"Signer"** (red) — `jsmith.mobbin5@gmail.c…`
Below the list, unchanged: **Set signing order** (OFF, ⓘ, caption *"Customize the order in which your recipients will sign this document."*), **Approval required** (OFF, caption *"Require document to be approved before it can be sent to recipients."*), **RECIPIENT PERMISSIONS**: Document forwarding ON, Signature forwarding ON (captions as in the Adding-a-recipient doc), Suggest edits OFF, Resolve suggested edits OFF/disabled.

---

## 3. Exhaustive UI inventory

(Global header, editor toolbar, canvas header, icon rail: identical to the inventory in `Adding-a-recipient.md`; only deltas below.)

### 3.1 Recipient settings sub-panel
- Two-level navigation inside the fixed right panel: back chevron ‹ + centered panel title + X.
- Identity block: 40px avatar, bold name + inline colored role tag, full email under the name in gray.
- Action rows: 24px gray glyph + 15px dark label; full-row hover; order = Edit personal details / Change signer / Remove from document (destructive action is *not* styled red here — plain gray/dark).
- Security toggles, each with title + gray caption:
  - "Recipient verification" — *"Protect your document by requiring recipient verification."*
  - "Qualified electronic signature" — *"Make every signature legally binding and uniquely linked to the signer. Subsequent changes will be detectable."*

### 3.2 Change signer modal
- Overlay: ~40% black scrim over canvas only (right panel & header remain interactive-looking but the modal is the focus).
- Card: white, radius ~8px, generous padding; title row; explanatory sentence with bolded subject name; caps micro-label; combobox; checkbox row; footer with left-aligned Cancel and right-aligned primary Change.
- Button states: Change disabled = pale washed green; enabled = solid green with white label.
- Selected-signer row inside the modal: avatar + bold name + gray email + trailing trash icon.

### 3.3 Suggestion dropdown (frame 3)
Rows in order: known contacts (avatar/name/email), then green "Add new signer" and "Add recipient group" creation actions with person-plus / group-plus glyphs.

### 3.4 Toast (frame 6)
Same component as recipient-added toast: dark bar, green check circle, message with bold names, trailing X, docked bottom of canvas.

---

## 4. Interaction & motion details

- Row click in Recipients list → slide/replace to Recipient settings (level-2 panel with back chevron). X closes the whole panel; ‹ returns to the list.
- "Change signer" is only meaningful for a recipient whose role is Signer; the modal's replacement target is the recipient the settings panel was opened for.
- Combobox behavior mirrors the recipient search: type-ahead over the contact directory + "Add new signer" (free-form entry form) + "Add recipient group".
- Selecting a candidate converts the input into a summary row with a trash affordance to undo the choice; the primary button enables only when a candidate is set.
- The "Keep X as CC recipient." checkbox controls whether the replaced signer is demoted to CC (checked → stays on the document as CC; unchecked → removed).
- On confirm: modal closes, settings panel re-binds to the new signer, toast announces "<old> has been replaced as a signer by <new>.", avatar stack grows/updates, and any fields previously assigned to the old signer transfer to the new signer (implied by "replace as signer").

---

## 5. Visual design notes

- Participant tints continue: Jane Doe orange, Jon Smith purple, Jane Smith pink/magenta, Jessica Smith yellow-green. Tints are assigned per participant and reused in avatars everywhere.
- Role tag colors: "Signer" red-orange text, "CC" muted gray text; tags sit inline right after the bold name.
- Modal caps label ("CHOOSE A NEW SIGNER") is 11px letter-spaced gray — same style as panel section headers.
- Disabled primary button communicates state purely via saturation (no spinner/lock icons).
- The dropdown overlays modal content (checkbox/footer get covered) rather than pushing layout.

---

## 6. Data-model implications

- **Replace-signer operation** is a first-class mutation: `replaceSigner(documentId, oldRecipientId, newContactOrEmail, { keepOldAsCC: bool })`. Effects: new recipient inserted with role Signer; field assignments re-pointed from old→new; old recipient either removed or demoted to `role: CC`.
- **Per-recipient security flags**: `recipientVerification: bool` and `qualifiedElectronicSignature: bool` live on the recipient (panel is per-recipient), distinct from the document-level permission toggles.
- **Audit/event log**: the toast text implies an event `signer_replaced { old, new }` that other surfaces (activity feed) could consume.
- **Contacts vs recipients**: candidates come from the same directory as recipient search; "Add new signer" implies inline contact creation.
- **Recipient groups** appear again as an alternative assignee type for the signer slot.
- The header avatar stack is ordered: document participants (recipients) grouped right; see the collaborator flow for the "/" separator semantics when non-recipient collaborators exist.

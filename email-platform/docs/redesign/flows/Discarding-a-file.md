# Flow: Discarding a file (3 frames)

Source folder: `pandadoc-flows/Discarding-a-file/` — files `PandaDoc Web Discarding a file 0.png` … `2.png`

## 1. Purpose

Shows how a user abandons the create/import wizard after already uploading a file: closing the wizard triggers a destructive-action confirmation ("Discard dialog?"), and confirming discards the uploaded document/data and returns the user to wherever they were before (the previously open document editor).

## 2. Frame-by-frame narrative

### Frame 0 — Recipients step with an imported file pending
- Identical screen to *Importing-a-file* frame 4: full-screen wizard on step 2. Stepper "✓ Get started → ● **Add recipients** → ● Review content", "← Back" top-left, "✕" top-right.
- H1 "**Add document recipients**"; subtitle "Who'll be receiving this document?".
- "**Document name** *" input contains "**Green Business Proposal Presentation**" (from the uploaded .pptx).
- Orange-accented "Add recipient" card with empty underline input ("Start typing name, email or group"); "👤+ Add recipient" button; "Skip" and green "Continue" bottom-right of the card area.
- The wizard sheet floats over the darkened previous editor (bottom edge of a dark photo page visible below the sheet).

### Frame 1 — "Discard dialog?" confirmation popover
- The user clicked the **✕** close button. A white confirmation **popover** (~430px wide, rounded ~8px, medium drop shadow) appears anchored below/left of the ✕ in the top-right corner:
  - Title: "**Discard dialog?**" (bold ~17px, dark).
  - Body: "If you do, you'll lose the documents and data you've added." (grey 14–15px, two lines).
  - Button row: "**Cancel**" (left-aligned in the row, light-grey fill, dark text) and "**Discard**" (right-aligned, solid **red/salmon** fill `#e05d47`-ish, white text) — destructive action colored red, not green.
- The wizard behind remains fully rendered (name field, recipient card, Skip/Continue). No scrim between popover and wizard beyond the shadow.

### Frame 2 — Back in the previous editor (upload discarded)
- The user clicked **Discard**. The wizard is gone entirely. The screen shows the previously open document editor exactly as before the wizard was opened: "**Website Development Proposal & Agreement**" `DOCUMENTS`, "◦ Draft • $0.00 • 📁 All documents • Updated 5 minutes ago", recipient chips JS JD + Manage, + Invite, green Send ▾, eye/comment/ⓘ/⋮, "? Need help", JD avatar; toolbar (pages "1", + Document, undo/redo, "✏ Editing ▾"); canvas with "Website Development Proposal & Agreement", "8 pages", dark aerospace cover with [Client.Company]/Jane/Doe/JDMobbin/Jessica/Smith tokens; right Content panel (BLOCKS + FILLABLE FIELDS FOR 🟢 Jessica Smith ▾ + field tiles); chat FAB.
- The uploaded "Green Business Proposal Presentation" document was NOT created (no trace).

## 3. Exhaustive UI inventory

### Confirmation popover (the only new component in this flow)
- Container: white, ~430×170px, radius 8px, shadow (0 8px 24px rgba(0,0,0,.16)-ish), positioned top-right, anchored to the ✕ control.
- Title text: "Discard dialog?" — sentence with question mark, bold.
- Body text: "If you do, you'll lose the documents and data you've added."
- Buttons (~40px tall, radius 6px): "Cancel" grey `#ececea` fill/dark text (safe action, left), "Discard" red fill/white text (destructive, right). No ✕ inside the popover; dismiss = Cancel or click-away.

### Other elements
- All wizard elements as inventoried in *Importing-a-file*; all editor elements as inventoried in *Creating-a-document* frame 0.

## 4. Interaction & motion details
- ✕ on the wizard does not close immediately once state exists (an uploaded file / entered data): it first raises the anchored confirmation popover — an inline popover, not a modal-over-modal; the wizard stays visible.
- "Cancel" returns to the wizard unchanged; "Discard" tears down the wizard AND deletes the pending upload/draft, restoring the prior context (the open editor) with zero navigation breadcrumbs.
- Destructive color language: red is reserved for data-loss confirmation; everywhere else primary = green.

## 5. Visual design notes
- The popover's copy style is conversational ("Discard dialog?" … "If you do, you'll…").
- Popover paddings ~20px; title→body gap ~8px; body→buttons ~16px.
- Buttons in the popover are equal height; the destructive one carries the fill color; the safe one is neutral grey (not outlined).

## 6. Data-model implications
- A wizard session holds transient state: uploaded file(s), converted document draft, document name, recipient entries — all disposable as a unit ("you'll lose the documents and data you've added").
- Implies uploads create provisional documents that are only persisted on Continue/Skip completion; Discard performs cleanup server-side.
- Close-with-dirty-state requires confirmation; close-with-clean-state (frame 2 of other flows) closes silently — the dialog is conditional on dirty state.

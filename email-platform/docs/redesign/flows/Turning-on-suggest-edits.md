# PandaDoc Web — Flow: Turning on suggest edits (4 frames)

Source: `pandadoc-flows/Turning-on-suggest-edits/PandaDoc Web Turning on suggest edits 0..3.png`
Document: "JDMobbin Contract" (2 pages; heading already styled blue-italic from earlier flows; `[Client Address]` token present).

---

## 1. Purpose

Enable the **Suggest edits** capability for recipients from the document's **Workflow** panel. Demonstrates:

- The Workflow panel: a vertical document-lifecycle timeline (Draft → Approved → Sent → Viewed → Suggest edits → Completed → Waiting for payment → Paid) with optional steps as toggle cards.
- The Suggest edits configuration modal (PandaDoc-native suggestions vs Microsoft Word round-trip).
- The post-enable card state (ON + "Set up" button).

---

## 2. Frame-by-frame narrative

### Frame 0 — Baseline editor
Default state: Content panel open (BLOCKS + FILLABLE FIELDS FOR with empty assignee search), no header avatar stack, "Draft • SGD 0.00", "2 pages". Canvas: logo block, plain black H1 "JDMobbin Web Design Agreement", YouTube embed.

### Frame 1 — Workflow panel open
What changed: the right panel now shows **Workflow** (the workflow rail icon is active with the blue edge bar). Header shows JD JS JS + Manage; "Updated 2 minutes ago". The H1 renders blue italic and `[Client Address]` is visible (doc evolved).

Panel contents top-to-bottom (verbatim):
- Title **"Workflow"** + X.
- Intro: *"Customize the lifecycle of your document by adding steps below."*
- Lifecycle timeline (each step = colored dot + label; caption below with a thin left vertical rule):
  1. **"Draft"** (gray dot) — caption *"Document has been created"*
  2. Bordered card: **"● Approved"** (orange dot + orange label) + **"OFF"** + toggle (off) — caption *"Require document's approval before it can be sent to recipients"*
  3. **"Sent"** (blue dot, blue label) — *"The document has been sent to recipients"*
  4. **"Viewed"** (purple dot, purple label) — *"Recipient has viewed the document"*
  5. Bordered card: **"● Suggest edits"** (teal/cyan dot + teal label) + **"OFF"** + toggle (off) — caption *"Allows recipients to suggest edits to document."*
  6. **"Completed"** (green dot, green label) — *"The document has been accepted or signed by all recipients"*
  7. **"Waiting for payment"** (green ring/outline dot) — *"Recipient has been billed"*
  8. **"Paid"** (green dot) — *"All payments have been received"*

User action: clicked the workflow icon in the right rail.

### Frame 2 — "Suggest edits" configuration modal
What changed: toggling the Suggest edits card opened a centered modal over the dimmed canvas (the Workflow panel stays visible on the right).

Modal contents (verbatim):
- Title **"Suggest edits"** + X.
- Body: *"Select how your recipients can suggest edits to this document. You can change this anytime before the document is completed. Learn more"* — "Learn more" is a green link.
- Radio option 1 (selected, green radio): bold **"Use PandaDoc"** — caption *"Recipients can suggest edits directly in the sent document. You will see new suggestions immediately, resolve them and resend the final version."*
- Radio option 2 (unselected): bold **"Use Microsoft Word"** — caption *"Recipients can download the document and suggest edits in Microsoft Word. You'll receive an updated version once it's been uploaded by a recipient."*
- Footer: **"Cancel"** (light-gray, left), **"Apply"** (solid green, right).
- Status behind the modal: "Updated 4 minutes ago".

User action: switched the Suggest edits toggle ON (which opens configuration before committing).

### Frame 3 — Suggest edits enabled
What changed:
- Modal closed. The Suggest edits card in the timeline now shows: **"● Suggest edits"** + **"ON"** + green toggle; caption updated to *"Allows recipients to suggest edits to document **using PandaDoc**."*; and a new full-width outlined button inside the card: **"Set up"**.
- The rest of the timeline is unchanged (Completed / Waiting for payment / Paid captions all visible: "The document has been accepted or signed by all recipients", "Recipient has been billed", "All payments have been received").

User action: clicked **Apply** in the modal.

---

## 3. Exhaustive UI inventory

### 3.1 Workflow panel anatomy
- Fixed right panel, title + X, intro paragraph.
- **Timeline steps** come in two visual forms:
  - *Status milestones* (non-interactive): colored dot + colored label, caption in gray beneath, connected visually by the caption's left rule. Colors: Draft gray, Sent blue, Viewed purple, Completed/Waiting/Paid green (Waiting = outlined ring).
  - *Optional step cards* (interactive): light-bordered rounded card containing dot+label (Approved orange, Suggest edits teal), an explicit **"OFF"/"ON"** state word next to the toggle, the caption, and (when ON) an outlined **"Set up"** secondary button.
- Step order encodes when the optional step applies: Approved sits between Draft and Sent; Suggest edits sits between Viewed and Completed.

### 3.2 Suggest edits modal
- White centered card; title row with X; body paragraph with trailing green "Learn more" link.
- Radio list, each option = radio control + bold label + gray multi-line caption.
- Footer buttons: Cancel (gray, left), Apply (green, right).

### 3.3 Rail icon
The workflow rail icon (document-with-flow glyph, 6th position) shows the standard active treatment: blue tint + blue right-edge active bar while the panel is open.

### 3.4 Unchanged chrome
Header (JD JS JS Manage / Invite / Send ▾ / eye / chat / ⓘ / ⋮ / Need help / avatar), toolbar row, canvas header ("JDMobbin Contract", "2 pages", +, …), other rail icons, floating support bubble — see `Adding-a-recipient.md`.

---

## 4. Interaction & motion details

- The optional-step toggle does **not** flip immediately: switching it on first opens the configuration modal; the state commits (OFF → ON) only on **Apply**; Cancel/X leaves it OFF.
- Mode choice is mutually exclusive (radio): PandaDoc-native inline suggestions vs Word download/upload round-trip; copy promises it "can change anytime before the document is completed".
- After enabling, a **"Set up"** button appears in-card for deeper configuration (e.g., who may suggest/resolve — pairs with the "Suggest edits" and "Resolve suggested edits" toggles in the Recipients panel's RECIPIENT PERMISSIONS section, which mirror this capability per-document).
- The Workflow panel is reachable at any time via the rail; milestone steps are informational (no hover/click affordances shown).

---

## 5. Visual design notes

- The timeline uses **status colors that match PandaDoc's document-state chips**: gray draft, orange approval, blue sent, purple viewed, teal suggestions, green completed/payment family — a consistent state-color system worth replicating.
- Optional steps get card chrome + explicit "OFF/ON" words next to the toggles — states are readable without relying on toggle color alone.
- Captions use the thin left vertical rule, giving the panel a connected "timeline" feel without literal connector lines between dots.
- The ON-state caption is rewritten to include the chosen mode ("… using PandaDoc."), confirming configuration at a glance.

---

## 6. Data-model implications

- **Document workflow settings**: `{ approvalRequired: bool, suggestEdits: { enabled: bool, mode: 'pandadoc' | 'msword' } }` — mode is required when enabled, hence the modal-before-commit pattern.
- The lifecycle itself is a fixed **state machine**: `draft → (approved) → sent → viewed → (suggesting) → completed → waiting_for_payment → paid`; optional states participate only when their toggles are on.
- `suggestEdits` interacts with recipient permissions: the Recipients panel's "Suggest edits" / "Resolve suggested edits" toggles (see Adding-a-recipient) are the per-recipient-facing projection of this capability; "Resolve suggested edits" stays disabled unless suggesting is enabled.
- Word mode implies an **import/version pipeline** (recipient uploads an edited file that becomes a new version), whereas PandaDoc mode implies inline **Suggestion** records reviewable in the "Resolved comments/suggestions" panel (shared with comments).
- Changing the mode is allowed until the document reaches `completed` — enforce with a state guard.

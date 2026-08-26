# PandaDoc Web — Flow: Inviting a collaborator (8 frames)

Source: `pandadoc-flows/Inviting-a-collaborator/PandaDoc Web Inviting a collaborator 0..7.png`
Document: "JDMobbin Contract" (3 pages by frame 1; currency shown as `$0.00` in this flow).

---

## 1. Purpose

Invite a **collaborator** — a workspace-side participant who can edit/view/comment but is *not* a recipient — via the header **Invite** button and the **Collaborate on** modal. Demonstrates:

- The Invite button's two-way split: invite as **Recipient** vs **Collaborator** (with capability captions).
- The Collaborate modal: email entry, owner row, per-collaborator permission dropdown (Can edit / Can view and comment / Remove), free-collaborator quota messaging, and the license-upgrade gate for edit access.
- How collaborators appear in the header avatar stack (left of a "/" separator, apart from recipients).

---

## 2. Frame-by-frame narrative

### Frame 0 — Baseline editor
Default editor with the **Content** panel open (BLOCKS + FILLABLE FIELDS FOR with empty "Start typing name or email" selector). Header has **no** avatar stack/Manage pill — just Invite, Send, eye, chat, ⓘ, ⋮, Need help, JD avatar. Status: "Draft • SGD 0.00 • All documents • Updated less than a minute ago". Canvas: 2 pages.

### Frame 1 — Invite dropdown
What changed:
- Clicking **Invite** opened a white dropdown card anchored under the button with two options:
  1. Pen/signature icon + bold **"Recipient"** + caption *"Can sign document and receive a copy"*
  2. Person-plus icon + bold **"Collaborator"** + caption *"Can edit, view, and comment on document"*
- Header now shows the avatar stack **JD JS JS + Manage** (recipients exist in this capture timeline) and the doc reads **"3 pages"**, price **"$0.00"**, "Updated 1 minute ago".

User action: clicked the **Invite** button.

### Frame 2 — "Collaborate on" modal
What changed: a wide centered modal opened over a dimmed canvas.

Modal contents (verbatim):
- Title row: **"Collaborate on"** + document glyph + **"JDMobbin Contract"** ... close **X** at right.
- Input row: underlined text field, placeholder **"Add name or email"**; to its right a solid green button **"Send invitation"**.
- Member list, row 1: avatar **JD** (orange), bold **"Jane Doe"**, gray email **"jdoe2@content-mobbin.com"**, right-aligned gray label **"Owner"**.
- Promo card (light gray rounded rectangle filling the modal body):
  - Illustration: document sheet with a green eye, two small user chips, and a padlock with motion strokes.
  - Bold headline: **"Collaborate with 20 other users — free!"**
  - Body: *"Invite anyone within or even outside your organization — partners, contractors, consultants — to view and comment on your documents at no extra cost."*
  - Green text link: **"Find out how"**
- Note: the right rail in this capture also shows a palette icon with a blue notification dot and a green **$** (payments) rail icon; the "FILLABLE FIELDS FOR" selector shows **"● Jane Doe (you)"**.

User action: chose **Collaborator** from the Invite dropdown.

### Frame 3 — Suggestions while focusing the input
What changed: clicking into "Add name or email" opened a suggestions dropdown below the field (overlapping the owner row):
1. Avatar **JS** (pink) — bold **"Jane Smith"** — gray **"jsmith2@content-mobbin.com"** (hover highlight)
2. Avatar **JS** (purple) — bold **"Jon Smith"** — gray **"jonsmith@content-mobbin.com"**
The "Owner" label from Jane Doe's row remains visible to the right of the dropdown.

User action: focused the input (empty; suggestions are directory contacts).

### Frame 4 — External email typed
What changed: the input now contains the free-typed external address **"t57987149@gmail.com"**; the suggestion dropdown is gone. "Send invitation" remains enabled/green. Status behind the modal: "Updated 2 minutes ago".

User action: typed the email address.

### Frame 5 — Collaborator added
What changed:
- The input reset to placeholder **"Add name or email"**.
- New member row 2: avatar **T5** (neutral/tan circle with "T5"), bold **"t57987149@gmail.com"**, gray sub-line **"t57987149@gmail.com"** (name falls back to the email), right-aligned dropdown control **"Can view and comment ▾"**.
- The gray promo card is replaced by a slim quota bar: *"Collaborate with **19** other users outside your organization — **free!**"* with a circled **?** icon at the right end. (Count decremented 20 → 19.)
- Bottom-docked toast on the canvas: green check + **"Collaborator added."** + X.
- Header avatar stack now reads: **T5** avatar, then a **"/"** separator, then **JD JS JS**, then people-icon **"Manage"** — collaborators render *left* of the slash, recipients right.

User action: clicked **"Send invitation"**.

### Frame 6 — Permission dropdown open
What changed: clicking **"Can view and comment ▾"** on the collaborator row opened a white menu below it:
- **"Can edit"** (plain row)
- **"✓ Can view and comment"** (leading checkmark = current value)
- **"Remove"** (red text, destructive)
The quota bar text is partially covered by the menu ("Collaborate with 19 other users outside your or…").

User action: clicked the permission dropdown on the collaborator row.

### Frame 7 — License upgrade gate
What changed: choosing **"Can edit"** opened a second dialog card layered over the modal (anchored below the permission control, with its own shadow):
- Title: **"Please upgrade license"** (bold)
- Body: *"Granting edit access to this user requires a **Standard** license. Would you like to upgrade?"*
- Checkbox (unchecked): **"Invite as workspace member."** with sub-caption *"Allow this person to use templates and create their own documents."*
- Amber/yellow notice box: *"You have no more free licenses available. Please select **Upgrade** to purchase a **Standard** license."*
- Footer: **"No thanks"** (light-gray button, left) and **"Upgrade"** (green, right).
The collaborator row behind still shows "Can view and comment ▾" (value unchanged until upgrade).

User action: clicked **"Can edit"** in the permission menu.

---

## 3. Exhaustive UI inventory

### 3.1 Invite dropdown (frame 1)
White card, ~300px, anchored under the Invite button; two stacked options, each: 20px gray glyph in a left column + bold 15px label + 13px gray caption on two lines. Hover = light gray. Labels/captions exactly:
- "Recipient" / "Can sign document and receive a copy"
- "Collaborator" / "Can edit, view, and comment on document"

### 3.2 Collaborate modal
- Width ~800px; title bar with document icon between the words "Collaborate on" and the doc name; X top-right.
- Add row: underlined input (placeholder "Add name or email") + solid green "Send invitation" button aligned right of the input.
- Member rows: 44px avatar, bold display name, gray email beneath; right side is either the static gray "Owner" label or a permission dropdown button ("Can view and comment ▾" — borderless gray control with caret).
- Quota messaging: initial state = large gray promo card (illustration + headline + body + "Find out how" link); after first invite = one-line gray bar with bold count and trailing circled-?.
- Toast: dark bar, green check, "Collaborator added.", X — docked at canvas bottom.

### 3.3 Permission menu (frame 6)
White menu, rows: "Can edit"; "Can view and comment" with leading green/dark checkmark; divider-less; final row "Remove" in red. Row height ~44px, left padding aligns labels (checkmark occupies a leading glyph column).

### 3.4 Upgrade dialog (frame 7)
- Bold title "Please upgrade license"; body sentence with bold "Standard".
- Checkbox + two-line label ("Invite as workspace member." bold-ish dark; caption gray).
- Amber notice: pale yellow fill, no icon, dark text with bold "Upgrade" and "Standard".
- Buttons: "No thanks" gray filled left; "Upgrade" green right.

### 3.5 Header avatar stack semantics (frame 5+)
`[collaborator avatars] / [recipient avatars] [people-icon Manage]` — the literal slash glyph separates the two participant classes. Every avatar is a 28px circle with 2-letter initials on a tinted background (T5 tan, JD orange, JS purple, JS pink).

### 3.6 Unchanged chrome
Global header, editor toolbar ("1", + Document, undo/redo, "Editing ▾"), canvas header ("JDMobbin Contract", "3 pages", +, …), icon rail (with the extra green **$** payments icon and a blue dot on the palette icon in this doc's state), Content panel inventory — see `Adding-a-recipient.md`.

---

## 4. Interaction & motion details

- **Invite** is a menu button, not a direct action: the Recipient option deep-links into the Recipients flow; Collaborator opens this modal.
- Add input supports directory type-ahead *and* raw external emails; submission is via the explicit "Send invitation" button (no chips/multi-entry visible).
- New collaborators default to **"Can view and comment"**.
- Permission dropdown per row: Can edit / Can view and comment / Remove (Remove doubles as the deletion affordance — no separate trash icon).
- Upgrading permission to edit is gated by licensing: free external collaborators are view/comment-only; "Can edit" requires a paid seat, prompting the upgrade dialog with an optional "Invite as workspace member." escalation.
- Quota is surfaced contextually: 20 free external collaborators, count decremented live ("19 other users") after each add.
- Toast + avatar-stack update happen immediately on invitation send (optimistic add of the T5 row).

---

## 5. Visual design notes

- The collaborator avatar (T5) uses a neutral tan/beige tint — visually distinct from the vivid recipient tints; combined with the "/" separator, the header makes the recipient/collaborator distinction legible at a glance.
- The promo card is deliberately celebratory (illustration + em-dash headline "— free!"); it collapses to a one-line factual quota bar as soon as the feature is in use.
- The permission control is a quiet, borderless dropdown to keep member rows scannable.
- Destructive "Remove" is red only inside the menu; the row itself carries no destructive styling.
- The upgrade dialog stacks *on top of* the modal (double-layered elevation) rather than replacing it, preserving context.

---

## 6. Data-model implications

- **Collaborator** is a distinct entity from Recipient: `{ id, nameOrEmail, email, avatarColor, access ∈ { owner, edit, viewAndComment } }`, attached to the document but never part of the signing workflow.
- **Owner** is a fixed, non-editable access level rendered as a static label.
- **Access changes** are validated against licensing: `edit` requires the target to hold (or be granted) a Standard seat; the model needs `workspace.freeExternalCollaboratorQuota` (20) and remaining-count, plus `licenses.available` to drive the "no more free licenses" branch.
- Optional escalation flag on the grant call: `inviteAsWorkspaceMember: bool` (gives template/document-creation rights — i.e., converts the external into an internal member).
- The header stack projection needs participant class ordering: collaborators (incl. pending/external) → separator → recipients.
- The invite creates a pending collaborator immediately (email-first identity; display name falls back to the email until the user registers a profile name — see the comment/message flows where `t57987149@gmail.com` later resolves to "TomLee"/TL).

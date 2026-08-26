# PandaDoc Web — Flow: Adding a recipient (6 frames)

Source: `pandadoc-flows/Adding-a-recipient/PandaDoc Web Adding a recipient 0..5.png`
Document under edit: "JDMobbin Contract" (a 2-page draft containing a black logo block, an H1 "JDMobbin Web Design Agreement", and an embedded YouTube video "Going down on a curved hill").

---

## 1. Purpose

The user opens the **Recipients** panel from the editor's right icon rail, searches for a person by typing a name, and adds them as a recipient of the document. The flow demonstrates:

- The Recipients panel (list of recipients with role tags, signing-order toggle, approval toggle, and a per-document "recipient permissions" set).
- The type-ahead search + "Add … as recipient" quick actions.
- The confirmation toast and how the header avatar stack updates.
- That a recipient added without any fields assigned defaults to the **CC** role, while a recipient who owns fields is a **Signer**.

---

## 2. Frame-by-frame narrative

### Frame 0 — Baseline editor with the Content panel open
The document editor in its default state. The right-hand contextual panel shows **Content** (block/field library). In the "FILLABLE FIELDS FOR" section the assignee selector is an empty search combobox reading "Start typing name or email" — i.e., no assignee is selected in the field-assignment selector. The header shows no recipient avatar stack — only **Invite** and **Send**. Status line reads "Draft • SGD 0.00 • All documents • Updated less than a minute ago".

### Frame 1 — Hover over the People icon in the right rail
What changed:
- A dark tooltip appears attached to the second icon of the right icon rail (people icon): **"Manage recipients and recipient groups"** (two lines, white text on near-black rounded rectangle, pointing at the icon).
- The header now shows an avatar pill left of Invite: a small orange **JD** avatar + people icon + label **"Manage"** (a single rounded outline pill). This indicates the document now has at least one participant (Jane Doe).
- The "FILLABLE FIELDS FOR" selector now reads **"● Jane Doe (you)"** — an orange bullet dot followed by the name and "(you)" suffix, with a dropdown caret. Jane Doe is the currently selected field assignee, and orange is her participant color.
- Status line: "Updated 21 minutes ago".

User action that caused it: the user moved the pointer over the people icon in the right rail (tooltip = hover state) in preparation to click it. (Between frames 0 and 1 the owner Jane Doe has also become a recipient — visible via the Manage pill and the assignee selector.)

### Frame 2 — Recipients panel open
What changed: the right panel content is replaced by the **Recipients** panel; the people icon in the rail is now active (blue tint + thin blue active bar on its right edge).

Panel contents top-to-bottom (all copy verbatim):
- Title row: **"Recipients"** + close **X** at far right.
- Helper text: *"Add at least one recipient to view and/or sign your document."*
- Search combobox: magnifier icon + placeholder **"Start typing name or email"** + dropdown caret; underlined input style.
- Recipient row 1: circular avatar **JD** (salmon/orange tint), name **"Jane Doe"** (bold) followed by role tag **"Signer"** in red-orange, second line truncated email **"jdoe2@content-mobbin...."** in gray.
- **"Set signing order"** with a small circled **?** info icon and a toggle (OFF, gray). Caption: *"Customize the order in which your recipients will sign this document."*
- Divider.
- **"Approval required"** with toggle (OFF). Caption: *"Require document to be approved before it can be sent to recipients."*
- Section label in gray caps: **"RECIPIENT PERMISSIONS"**
- **"Document forwarding"** — toggle ON (green). Caption: *"Allows you to forward this document to another recipient. They will be added as a CC."*
- **"Signature forwarding"** — toggle ON (green). Caption: *"Allows your recipients to forward this document to others for signing."*
- **"Suggest edits"** — toggle OFF. Caption: *"Allows recipients to suggest edits to document."*
- **"Resolve suggested edits"** — toggle OFF and rendered disabled/grayed (dependent on "Suggest edits" being on). Caption: *"Allows recipients to resolve suggested edits in the document."*
- **"Download"** — toggle ON (green). Caption: *"Allows recipients to download this document."* (partially occluded by the floating support-chat bubble in the screenshot)
- **"Attach a PDF to email"** — toggle OFF (list continues below the fold).

User action: clicked the people icon in the right rail.

### Frame 3 — Typing a name into the recipient search
What changed:
- The search field now contains the typed text **"jonsmith"**.
- A white dropdown opens directly beneath the field with three rows:
  1. A matched directory contact: circular avatar **JS** (purple tint), bold **"Jon Smith"**, gray truncated email **"jonsmith@content-mobbin.c…"** (row shown with light gray hover background).
  2. Green action row: person-plus icon + **"Add jonsmith as recipient"** (green text).
  3. Green action row: person-group-plus icon + **"Add jonsmith as recipient …"** (second variant, label truncated in capture — the group/recipient-group variant of the action).
- The dropdown overlaps the "Set signing order" area; "Approval required" and everything below remain visible.
- Status line: "Updated less than a minute ago".

User action: clicked into the search combobox and typed `jonsmith`.

### Frame 4 — Jon Smith added (confirmation toast visible)
What changed:
- The search field is reset to the placeholder.
- The recipients list now has two rows:
  - **Jane Doe** — tag **"Signer"** (red-orange) — `jdoe2@content-mobbin....`
  - **Jon Smith** — tag **"CC"** (gray) — avatar **JS** (purple tint) — truncated email **"jonsmith@content-mobb…"**
- A toast appears docked to the bottom edge of the document canvas (dark charcoal bar, rounded corners): green check-in-circle icon + text **"Jon Smith has been added as a recipient."** (name bold) + dismiss **X** at right.
- Header avatar pill now stacks two avatars: **JD** (orange) and **JS** (purple) + people icon + "Manage".
- Both "Set signing order" and "Approval required" moved down and are fully visible again; permissions unchanged (Document forwarding ON, Signature forwarding ON, Suggest edits OFF, Resolve suggested edits OFF/disabled, Download ON below).
- Status: "Updated 3 minutes ago".

User action: clicked the matched contact (or the "Add jonsmith as recipient" action) in the dropdown.

### Frame 5 — Final state, toast dismissed
Identical to frame 4 except the toast is gone (auto-dismissed or closed with its X). This is the resting state: two recipients — Jane Doe (Signer) and Jon Smith (CC) — visible both in the panel and in the header avatar stack.

---

## 3. Exhaustive UI inventory

### 3.1 Global header (top bar, white, full width)
- Left: hamburger icon (3 bars); document title **"JDMobbin Contract"** (bold, ~18px) followed by a small uppercase pill badge **"DOCUMENTS"** (light-gray background, gray text).
- Sub-line beneath the title (small gray text with bullet separators): gray status dot + **"Draft"** • **"SGD 0.00"** • folder icon + **"All documents"** • **"Updated less than a minute ago"** (timestamp varies per frame).
- Right group, left→right:
  - (frames 1+) avatar stack + **"Manage"** pill: overlapping circular initial-avatars (JD orange, later JS purple), a people glyph, and the word "Manage"; single bordered pill, hover target for the recipients modal.
  - **"Invite"** button: person-plus glyph + label, white button with border.
  - **"Send ▾"**: solid green button with dropdown caret.
  - Eye icon (document preview).
  - Speech-bubble icon (in-document Chat).
  - ⓘ info icon.
  - ⋮ vertical kebab.
  - **"? Need help"**: circled question mark + text.
  - Session user avatar **JD** (orange circle, initials).

### 3.2 Editor toolbar (second row)
- Copies icon (stacked pages) with counter **"1"**.
- **"+ Document"** button.
- Undo ↶ and redo ↷ icons (gray).
- Far right: **"Editing ▾"** mode selector — pencil icon + green text on pale-green pill with caret.

### 3.3 Canvas header
- **"JDMobbin Contract"** (bold, dark) with **"2 pages"** in gray beneath.
- Centered **"+"** ghost button (adds content/pages between documents).
- Right **"…"** overflow button.

### 3.4 Right icon rail (vertical, between canvas and panel)
Top-to-bottom: blue filled **+** circle (Content); **people** icon (Recipients — active state: blue icon + blue edge bar; tooltip "Manage recipients and recipient groups"); variables/tokens icon; fields icon (bracketed square); palette icon (Design); workflow icon (document+flow glyph); link/chain icon; grid-with-plus icon (integrations/add-ons).

### 3.5 Content panel (frames 0–1)
- Title **"Content"** + X.
- Gray caps label **"BLOCKS"**; 2-column grid of white bordered tiles, each label-left icon-right: **Text, Image, Video, Table, Pricing table, Quote builder, Table of contents, Page break**.
- Gray caps label **"FILLABLE FIELDS FOR"**; assignee combobox (frame 0: magnifier + "Start typing name or email" + caret; frame 1: orange dot + **"Jane Doe (you)"** + caret).
- Field tiles grid: **Text field, Signature, Initials, Date, Checkbox, Radio buttons, Dropdown, Card details, Collect files, Stamp**.

### 3.6 Recipients panel (frames 2–5) — full inventory listed in frame 2 narrative above
Component types: helper paragraph; search combobox with caret; recipient rows (40px avatar, bold name + colored role tag inline, gray truncated email); labeled toggles with gray caption paragraphs; caps section header; disabled-toggle state (Resolve suggested edits).

### 3.7 Type-ahead dropdown (frame 3)
White card, subtle shadow, full width of the panel: contact rows (avatar, bold name, gray email) + green "quick action" rows with person-plus glyphs. Hover = light gray row background.

### 3.8 Toast (frame 4)
Dark charcoal (#2b2f33-ish) horizontal bar docked at the bottom center of the canvas area, rounded corners: green circular check icon, white text ("Jon Smith" bold), white X on the right.

### 3.9 Misc
- Floating support-chat launcher: green circular button with white chat glyph, bottom-right, with a small dismiss "x" above it.
- Black footer band with "PandaDoc" logo and "curated by Mobbin" is part of the screenshot frame from the capture source, **not** part of the product UI — exclude from rebuilds.

---

## 4. Interaction & motion details

- **Opening the panel**: clicking a rail icon swaps the right panel content in place (no overlay). The active rail icon gets a blue tint and a thin vertical active-bar.
- **Adding**: single combobox handles both directory lookup and free-text entry. Matches appear immediately under the input; the quick actions ("Add <query> as recipient" / recipient-group variant) let the user add the raw string even without a directory match.
- **Role on add**: adding via search assigns **CC** by default (Jon Smith lands as CC). The document owner who is assigned fields is **Signer**. Roles change implicitly by assigning fields, or explicitly via recipient settings (see the Changing-signer flow).
- **Feedback**: success toast bottom-docked; avatar joins the header Manage pill; the field-assignment selector in Content gains the person.
- **Set signing order** is a document-level toggle above the permission set; enabling it (not shown in these frames) numbers the recipient rows and enables drag re-ordering.
- **Dependent toggles**: "Resolve suggested edits" is disabled until "Suggest edits" is ON.
- **Tooltip**: rail icons have hover tooltips (dark, white text, arrow pointing at the icon).

---

## 5. Visual design notes

- **Participant colors**: every participant gets a stable tint used across the app — Jane Doe = orange/salmon (JD), Jon Smith = purple (JS). The tint fills the avatar circle background; initials are darker of the same hue. The same orange dot precedes "Jane Doe (you)" in the fields-for selector.
- **Role tags**: plain colored text (not pills) directly after the name — "Signer" in red-orange (#d44 range), "CC" in muted gray.
- **Toggles**: iOS-style pills — ON is PandaDoc green (#2ea36f range), OFF gray; disabled toggles are lighter with grayed labels.
- **Panel typography**: setting names semibold dark; captions ~13px gray; section headers 11–12px letter-spaced uppercase gray.
- **Search inputs**: underline style (bottom border only) with left magnifier and right caret.
- **Toast**: dark bar with green check — high-contrast confirmation over the light canvas.

---

## 6. Data-model implications

- **Recipient** entity: `{ id, name, email, avatarColor, role }` where `role ∈ { Signer, CC, Approver }` (Signer/CC observed here; approvals exist via the "Approval required" step). Role defaults to CC on add; becomes Signer when signature-type fields are assigned.
- **Participant color** must be persisted per participant per document (used by avatars, field assignment, mentions).
- **Document-level recipient settings** (not per-recipient): `setSigningOrder: bool`, `approvalRequired: bool`, and a permissions object `{ documentForwarding, signatureForwarding, suggestEdits, resolveSuggestedEdits (requires suggestEdits), download, attachPdfToEmail }`.
- **Directory/contact service**: the type-ahead searches an org contact directory; unknown strings can still be added (invite by email), implying `Recipient.contactId` is optional.
- **Recipient groups** exist as a separate concept (tooltip "recipients and recipient groups"; second quick action).
- **Derived UI state**: the header Manage pill and the fields-for selector both project the recipients collection; adding/removing a recipient must update all three surfaces (panel list, header stack, assignee dropdowns).

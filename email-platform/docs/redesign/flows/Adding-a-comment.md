# PandaDoc Web — Flow: Adding a comment (8 frames)

Source: `pandadoc-flows/Adding-a-comment/PandaDoc Web Adding a comment 0..7.png`
Document: "JDMobbin Contract". By frame 2 it has 3 pages and a T5 collaborator (continuation of the collaborator flow); frame 7 is a later capture titled "Agreement 1 JDMobbin Contract".

---

## 1. Purpose

Attach an inline, block-anchored **comment** to a piece of document content ("[Client Address]"), @-mention a collaborator inside it, post it as a **private** comment, and (frame 7) review resolved comments in the **Resolved comments/suggestions** panel. Demonstrates:

- The floating block toolbar and its comment affordance.
- The anchored comment composer (privacy selector, @mention popover, enable/disable of the post button).
- The rendered comment thread card (author, timestamp, Resolve link, kebab, reply composer).
- The resolved-comments review surface with Re-open.

---

## 2. Frame-by-frame narrative

### Frame 0 — Baseline editor
Standard editor: Content panel open (BLOCKS grid + FILLABLE FIELDS FOR with empty assignee search), no header avatar stack, "Draft • SGD 0.00", "2 pages", canvas with logo block / H1 "JDMobbin Web Design Agreement" / YouTube embed.

### Frame 1 — Selecting a text block (block toolbar appears)
What changed:
- The user clicked the title text block. The block is framed with a light selection border, and the heading renders in its styled state: blue italic **"JDMobbin Web Design Agreement"**. Below it, a `[Client Address]` token with yellow highlight is visible.
- A floating **dark block toolbar** hovers above the block: six white glyphs on charcoal, divided by thin separators — (1) insert-text-row icon, (2) insert-block icon, (3) **comment icon** (speech bubble with +), (4) sliders/properties icon, (5) open padlock (lock block), (6) trash.
- The editor toolbar (row 2) expanded into text-formatting mode: style **"Heading 2"**, font **"Poppins"**, size **"24"**, **B I U**, **A** with blue color underline, "…", alignment group (left active), justify, bullet list, numbered list, outdent, indent, "…".
- The right panel switched to **"Headings"** (style inspector): back chevron + title + X, then
  - **GENERAL**: "Font" → "Poppins ▾"; "Color" → blue circular swatch; "Text style" → B/I/U toggles (B active); "Capitalization" → "None ▾"; "Line spacing" → "1.25 ▾"; "Text alignment" → 4 alignment buttons (left active).
  - Collapsible **"HEADING 1"** (collapsed, chevron down).
  - Expanded **"HEADING 2"**: "Color" blue swatch; "Font size" "24 ▾"; "Text style" B I U (B and I active); "Capitalization" "None ▾"; "Line spacing" "1 ▾"; "Text alignment" (left active); "Auto-numbe…" "None ▾"; "Tiered numbers" toggle OFF; "Space before" `0` `px`; "Space after" `0` `px`; **"BORDER"** section header (cut off at fold).
- Header now shows JD JS JS + Manage. Still "2 pages".

User action: clicked into the heading text block (selection triggers block toolbar + style panel).

### Frame 2 — Comment composer opens on the [Client Address] block
What changed:
- Selection moved to the **[Client Address]** paragraph block (toolbar row now reads "Normal text / Roboto / 16"). The block shows a strong **amber/orange selection outline** with a pale yellow fill behind the `[Client Address]` token.
- The dark block toolbar is still floating above (same six icons).
- An **anchored comment composer** appears in the right margin gutter beside the block (cream/soft-yellow card): avatar **JD** + gray placeholder text **"Comment privately or add @mention"**; card footer: left **"Private ▾"** dropdown button, right **"Cancel"** (plain) and **"Comment"** (pale/disabled blue button).
- The canvas is now "3 pages" and the page is displaced left; the right panel is back to **Content** (with the palette rail icon showing a blue dot and the green **$** rail icon present). Header: **T5 / JD JS JS Manage**.

User action: selected the [Client Address] block and clicked the **comment** icon in the block toolbar.

### Frame 3 — Typing "@" opens the mention popover
What changed:
- The composer input shows the character **"@"** after the JD avatar.
- A white mention popover opens above/beside the composer listing all document participants, each as avatar + bold name + gray email:
  1. **T5** — **"t57987149@gmail.com"** — `t57987149@gmail.com`
  2. **JS** — **"Jane Smith"** — `jsmith2@content-mobbin.com`
  3. **JD** — **"Jane Doe"** — `jdoe2@content-mobbin.com` (hover highlight)
  4. **JS** — **"Jon Smith"** — `jonsmith@content-mobbin.com`
- The **"Comment"** button is now enabled (solid blue) since the input is non-empty.
- Status: "Updated 1 minute ago".

User action: typed `@` in the composer.

### Frame 4 — Mention inserted
What changed: the popover closed; the composer text now reads **"@t57987149@gmail.com"** (the selected participant inserted as a mention token). "Private ▾", "Cancel", enabled blue "Comment" unchanged.

User action: clicked the `t57987149@gmail.com` row in the mention popover.

### Frame 5 — Comment text completed
What changed: the composer now reads **"@t57987149@gmail.com need to be filled"** (mention + free text, wrapping to two lines). Everything else unchanged.

User action: typed " need to be filled".

### Frame 6 — Comment posted (thread card)
What changed:
- The composer became a **thread card** anchored at the same gutter position (cream card, rounded):
  - Header row: avatar **JD**, bold **"Jane Doe"**, gray timestamp **"less than a minute ago"**, right-aligned green link **"Resolve"**, and a **⋮** kebab.
  - Body: **"@t57987149@gmail.com need to be filled"** with the mention bold/dark.
  - Reply row: avatar **JD** + gray placeholder **"Reply to private comment..."**.
- The `[Client Address]` block retains its amber outline (comment anchor highlight); the dark block toolbar is still shown above it.
- The canvas is scrolled: below the video now visible are a 2-column table (blue header cells **"Header Column 1"**, **"Header Column 2"**; light-blue body cells **"Row 1"**, **"Row 1"**) and a blue centered heading **"Our advantages"**.
- Status: "Updated less than a minute ago".

User action: clicked the blue **Comment** button.

### Frame 7 — Resolved comments/suggestions panel (later capture)
What changed (this is a later session state of the same document):
- Canvas/breadcrumb title now **"Agreement 1  JDMobbin Contract"** ("Agreement 1" gray, doc name bold); status "Updated about 1 hour ago"; header stack **TL / JD JS JS Manage** (the gmail collaborator now has the name "TomLee" → TL avatar).
- The right panel shows **"Resolved comments/suggestions"** + X:
  - Filter dropdown: **"All ▾"** (small gray pill).
  - One resolved thread rendered as a cream card:
    - Row 1: avatar **JD**, bold **"Jane Doe"**, **"about 4 hours ago"**, right-aligned link **"Re-open"**, kebab **⋮**.
    - Body: **"@TomLee need to be filled"** (mention bold — note the mention re-rendered with the user's resolved display name).
    - Row 2 (system entry): avatar **JD**, bold **"Jane Doe"**, "about 4 hours ago", body **"Marked as resolved"**.
- The document canvas shows the clean (unhighlighted) page; `[Client Address]` has only its normal yellow token highlight.

User action (implied between 6 and 7): the thread was resolved via its "Resolve" link, and the user opened the resolved-comments view (via the comments surface) to review it.

---

## 3. Exhaustive UI inventory

### 3.1 Floating block toolbar (frames 1–2, 4–6)
Charcoal rounded bar hovering ~8px above the selected block, centered-left; six icons with separators: insert-text-row, insert-block, comment (bubble+), properties (sliders), unlock padlock, trash. Icons are light gray; the comment icon is the third slot.

### 3.2 Anchored comment composer (frames 2–5)
- Cream (#fdf8ec-ish) card in the right page gutter, top-aligned to the anchored block.
- Row 1: 28px author avatar (JD) + input area (placeholder **"Comment privately or add @mention"**).
- Footer: **"Private ▾"** (small gray dropdown button — audience selector), **"Cancel"** (borderless), **"Comment"** (primary blue; disabled = pale, enabled = solid #3b82f6-range blue).
- Mention popover: white card listing participants (avatar, bold name, gray email); opens on `@`; filters as you type; click inserts a mention token.

### 3.3 Comment thread card (frame 6)
- Same cream card style; header = avatar + bold author + relative timestamp + green **"Resolve"** text link + ⋮ kebab.
- Body text with bold mention tokens.
- Reply composer row: avatar + placeholder **"Reply to private comment..."**.
- Anchor highlight: the commented block keeps an amber outline while the thread is open.

### 3.4 Resolved comments/suggestions panel (frame 7)
- Panel title **"Resolved comments/suggestions"** + X (replaces the right panel content).
- Filter: **"All ▾"**.
- Resolved thread card: cream background, same header anatomy but with **"Re-open"** link (gray) instead of "Resolve"; chronological entries inside one card, including the system line **"Marked as resolved"** attributed to the resolver with timestamp.

### 3.5 Headings style panel (frame 1) — full inventory in the frame narrative
(GENERAL / HEADING 1 / HEADING 2 sections with Font, Color swatch, Text style toggles, Capitalization, Line spacing, Text alignment, Auto-numbering, Tiered numbers toggle, Space before/after px steppers, BORDER.)

### 3.6 Text formatting toolbar (frames 1–6)
`[style ▾] [font ▾] [size ▾] | B I U A̲ … | align-left align-center align-right justify | • list  1. list  outdent indent | …` — appears in the second toolbar row only while a text block is selected; otherwise that row shows just copies/+ Document/undo/redo.

### 3.7 Unchanged chrome
Header, canvas header (+ page count), icon rail (with $ icon and palette blue-dot in this doc state), Content panel — see `Adding-a-recipient.md`.

---

## 4. Interaction & motion details

- **Anchoring**: comments are anchored to a *block* (paragraph), initiated from the block toolbar's comment icon. The anchored block gets an amber outline; the composer/thread renders in the right gutter at block height (margin-note pattern, not a global sidebar).
- **Privacy**: the composer defaults to **Private** (visible to workspace/collaborators, not recipients); the "Private ▾" dropdown implies a public/recipient-visible alternative. Thread reply placeholder re-states privacy ("Reply to private comment...").
- **@mentions**: typing `@` opens a participant picker (recipients + collaborators). Insertion produces a durable mention reference: rendered as the email while the user has no profile name, later re-rendered as "@TomLee" once the account has a display name — i.e., mentions are stored as user references, not raw text.
- **Post gating**: "Comment" is disabled until the input has content.
- **Lifecycle**: thread → "Resolve" link → moves to the Resolved comments/suggestions list, gaining a "Marked as resolved" system entry and a "Re-open" affordance; kebab menus exist on both active and resolved threads for secondary actions.
- **Page count side effect**: opening the gutter composer coexists with a 3-page layout; the canvas shifts left to make room for gutter cards.

---

## 5. Visual design notes

- **Comment surfaces are cream/soft-yellow** — a distinct temperature from the white document and gray panels, and it matches the amber anchor outline, visually pairing thread ↔ anchored block.
- Mentions render bold dark (no pill/chip background) inside body text.
- "Resolve" is a green text link (action), "Re-open" gray (undo), destructive/secondary actions hide behind ⋮.
- Relative timestamps everywhere ("less than a minute ago", "about 4 hours ago").
- The block toolbar is dark for contrast against page content; the comment glyph carries a plus to signal creation.

---

## 6. Data-model implications

- **CommentThread**: `{ id, documentId, anchorBlockId, visibility ∈ { private, public }, status ∈ { open, resolved }, comments: [Comment], events: [system entries like resolved/reopened] }`.
- **Comment**: `{ id, authorId, createdAt, body: rich text with mention nodes }` — mention nodes store `{ userRef }` and resolve display names at render time (email → later display name).
- **Anchor**: block-level references (`anchorBlockId`), so anchors survive text edits; the anchored block drives the amber outline and gutter positioning.
- **Resolution metadata**: resolver + timestamp recorded as a thread event ("Marked as resolved"); re-open reverses status.
- **Mentionable set** = union of recipients and collaborators on the document.
- **Notification hook**: mentioning a user (especially a collaborator like the gmail user) implies a notification/email pipeline keyed on mention nodes.
- The resolved list supports a type filter ("All ▾") covering both comments and *suggestions* — the two share the review surface (see the suggest-edits flow).

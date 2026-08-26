# PandaDoc Web — Flow: Sending a message (5 frames)

Source: `pandadoc-flows/Sending-a-message/PandaDoc Web Sending a message 0..4.png`
Document: "JDMobbin Contract" (frames 1–3: 3 pages, T5 collaborator present; frame 4: later capture titled "Agreement 1 JDMobbin Contract" with the TL collaborator).

---

## 1. Purpose

Send a **private in-document chat message** (document-scoped conversation, separate from block-anchored comments) from the **Chat** panel opened via the header's speech-bubble icon. Demonstrates:

- The Chat panel with empty state.
- The message composer (privacy selector, @mention of a collaborator, Send).
- Rendered conversation bubbles, message grouping, and replies from the mentioned collaborator.

---

## 2. Frame-by-frame narrative

### Frame 0 — Baseline editor
Default editor with the **Content** panel (BLOCKS + FILLABLE FIELDS FOR, empty assignee search). No header avatar stack; "Draft • SGD 0.00 • All documents • Updated less than a minute ago"; "2 pages".

### Frame 1 — Chat panel, empty state
What changed:
- The right side now shows the **Chat** panel: title **"Chat"** + X. The right icon rail is *not* visible alongside it (Chat replaces the whole right region; it is opened from the header, not the rail). The header's speech-bubble icon renders active (blue).
- Empty state, vertically centered: large light-gray filled chat-bubble glyph, bold **"No conversations yet"**, gray caption **"Start one by adding a new message"** (two lines).
- Bottom of panel: single-line composer field with placeholder **"Post private message..."** (cream/outlined input).
- Document canvas: "3 pages", `[Client Address]` token visible under the plain H1; header stack **T5 / JD JS JS Manage**.

User action: clicked the speech-bubble (chat) icon in the global header.

### Frame 2 — Composing a message
What changed:
- The composer expanded into a card (cream background, amber border): typed text **"when is the deadline for this document? @t57987149@gmail.com"** (mention typed via `@`; the mention picker itself is not captured in this sequence).
- Composer footer: **"Private ▾"** dropdown (left), **"Cancel"**, and a solid **blue "Send"** button (right).
- Status: "Updated 1 minute ago".

User action: clicked into the composer and typed the message with an @mention.

### Frame 3 — Message posted
What changed:
- The message renders at the **top** of the conversation area as a cream bubble card: avatar **JD** + text **"when is the deadline for this document? @t57987149@gmail.com"** — the mention bold.
- The composer reset to its idle state at the bottom: placeholder **"Post private message..."**, with the footer row still visible: **"Private ▾"**, **"Cancel"**, and **"Send"** (muted/disabled while empty).

User action: clicked **Send**.

### Frame 4 — Conversation with replies (later capture)
What changed (later session):
- Breadcrumb/canvas title now **"Agreement 1  JDMobbin Contract"**; status "Updated 26 minutes ago"; header stack **TL / JD JS JS Manage** — the gmail collaborator now has a profile ("TomLee" → TL avatar); the header chat icon is active blue.
- Conversation content (top of panel):
  - Cream card 1 (grouped exchange, internal divider):
    - **JD** — **"when is the deadline for this document? @TomLee"** (the stored mention now renders with the display name, bold).
    - **TL** — **"two weeks from now!"**
  - Cream card 2: **TL** — **"will work on this right away"**
- Bottom composer idle: **"Post private message..."**.

User action: none by the owner — the collaborator (Tom Lee) replied twice; the capture shows the owner's later view.

---

## 3. Exhaustive UI inventory

### 3.1 Chat panel
- Title row: **"Chat"** (left, bold) + **X** (right). No back chevron; fills the right region full-height (canvas narrows).
- Empty state (centered): gray chat glyph (~48px), bold **"No conversations yet"**, gray caption **"Start one by adding a new message"**.
- Message list: newest exchanges as rounded cream cards (soft yellow fill, thin amber border), full panel width, top-aligned; consecutive related messages grouped into one card with hairline separators; unrelated follow-ups get their own card.
- Message row anatomy: 28px avatar (participant tint) + message text; mentions bold; no explicit timestamps shown in-bubble.

### 3.2 Composer
- Idle: single-line input, placeholder **"Post private message..."** (cream field with amber border).
- Active: grows into a multi-line card; footer: **"Private ▾"** small dropdown (audience selector), **"Cancel"** text button, **"Send"** primary button (solid blue when enabled, muted when empty).
- Mentions typed with `@` (participant picker as in the comments flow).

### 3.3 Header chat toggle
Speech-bubble icon in the global header (between the eye and ⓘ icons); active state = blue fill/tint while the Chat panel is open.

### 3.4 Unchanged chrome
Global header (T5|TL / JD JS JS Manage, Invite, Send ▾, eye, ⓘ, ⋮, Need help, avatar), toolbar, canvas header ("JDMobbin Contract" / "Agreement 1 JDMobbin Contract", "3 pages", +, …), document content (logo, H1, `[Client Address]`, video) — see `Adding-a-recipient.md`.

---

## 4. Interaction & motion details

- Chat is **document-scoped messaging** — one conversation per document (empty state says "conversations", suggesting multiple threads are possible, but the UI shows a single stream started by the first message).
- Opened from the **global header**, unlike panel tools which open from the right rail; it replaces the entire right region including the rail.
- **Privacy**: default audience "Private" (team/collaborators — not recipients); the "Private ▾" dropdown implies switching audience (e.g., message visible to recipients) per message.
- **@mentions** notify the mentioned collaborator and are stored as user references: rendered as the raw email before the user has a name ("@t57987149@gmail.com"), later as "@TomLee" — same mention model as comments.
- Send button enable/disable follows content presence; Cancel clears/collapses the composer.
- Replies from other participants appear grouped with the message they answer; new topics start a new card.

---

## 5. Visual design notes

- Chat bubbles reuse the **cream/amber comment palette**, making all human-conversation surfaces (comments, chat) visually distinct from document content (white) and configuration panels (gray/white).
- One-sided layout: all messages left-aligned with avatars (no sender-side right alignment); authorship is carried by avatar tint + position.
- The composer keeps its privacy control visible at all times when expanded — privacy is a first-class, per-message property.
- The empty state uses the standard icon + bold headline + caption pattern.

---

## 6. Data-model implications

- **DocumentConversation / Message**: `{ id, documentId, authorId, body (rich text with mention nodes), visibility ∈ { private, … }, createdAt, replyGroupId? }` — grouping in the UI suggests either threading metadata or time/author-based clustering.
- **Mention nodes** identical to comments: stored as user references resolved to current display names at render time; drive notifications to collaborators (the mentioned external collaborator saw and answered the question).
- Chat is separate from comment threads (no anchor, no resolve lifecycle) but shares the composer/mention/privacy machinery — factor those as shared components.
- The header chat icon needs unread/badge state (not captured, but the icon's active/inactive treatment exists).
- Collaborator identity is email-first: the same underlying user shows as `t57987149@gmail.com` → "TomLee"/TL after profile completion — store user id, render display name lazily.

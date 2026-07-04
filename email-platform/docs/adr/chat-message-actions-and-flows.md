# Chat Message Actions & Flows — Behavior Spec (Slack-parity, our design language)

**Status:** Proposed
**Date:** 2026-07-04
**Scope:** 10 chat flows for the Threadmail chat module — 4 already shipped, 6 new/planned.
**Extends:**
- [`chat-slack-parity-and-huddles-architecture.md`](./chat-slack-parity-and-huddles-architecture.md) — the base ADR (domain model, `ChatService`, realtime, phases 0–12).
- [`chat-composer-rich-content-plan.md`](./chat-composer-rich-content-plan.md) — the composer/rich-content plan (owns Formatting + Link as phases **4a/4b**).

---

## 1. Intro

This doc catalogs **ten message/channel-level flows** derived from Slack reference recordings and maps each onto our hexagonal chat slice (`services/chat` + `apps/webmail/app/mail/chats`). We **clone the behavior, never the branding** — every flow is re-expressed in **our design language** (beige-white canvas, Instrument Serif headings, `@email-platform/ui` primitives, our tokens — no Slack purple/green).

It is a **behavior + implementation spec**, not a rewrite of the ADRs above. The four already-shipped flows (DM, thread reply, edit, delete) are **confirmed** against the frames with any gaps noted; the six new/planned flows get implementation-ready subsections. Formatting and Link are owned by the composer plan and are cross-referenced, not re-specified in full.

**Invariants inherited from the base ADR (never re-litigated here):**
- Every read/write/delivery path gates on `canSee(conversation, userEmail)` — one authorization model, no new surface.
- Domain stays pure (no IO/clock/randomness); `ChatService` owns clock/ids/authz; adapters do IO.
- Every mutation is an **immutable update** (`{...old, field}`); new optional fields default via `normalize*` on read → **no migration**.
- Server actions always send as `platform.owner` (never a client-supplied sender), gate on `getActor()`, and `revalidateChats()`.

---

## 2. Status table

| # | Flow | Status | Note | Owning doc / phase |
|---|---|---|---|---|
| 1 | Sending a direct message | **Implemented** | `ensureDm` + `sendMessage` + DM sidebar rows; nothing new required | Base ADR Phase 1 |
| 2 | Replying a message in thread | **Implemented** | `replyInThread` + right-docked thread panel + "N replies" affordance | Base ADR Phase 3 |
| 3 | Editing a message | **Implemented** | `editMessage` + inline editor + `(edited)` marker | Base ADR Phase 1 |
| 4 | Deleting a message | **Implemented** (UI gap) | Soft-delete + tombstone shipped; Slack's **modal confirm** is the only gap | Base ADR Phase 1 → §5 (this doc) |
| 5 | Formatting text | **Planned-elsewhere** | Composer toolbar + markdown/HTML render — owned by composer plan | Composer plan **Phase 4a** |
| 6 | Adding a link | **Planned-elsewhere** | Labelled links in body + link dialog — owned by composer plan | Composer plan **Phase 4a/4b** |
| 7 | Pinning a message | **New** | Shared per-message flag; message/channel-actions phase | §4.1 → this doc's Phase A |
| 8 | Forwarding a message | **New** | Reshare with snapshot + optional note; same phase as Pin | §4.2 → this doc's Phase A |
| 9 | Adding a bookmark | **New** | Conversation-scoped link chips under the header | §4.3 → sidebar/bookmarks work, this doc's Phase B |
| 10 | Creating a folder | **New** | Bookmark-bar folder container; folds into **sidebar sections (#25)** as its template | §4.4 → this doc's Phase B, mirrors #25 (in active dev) |

> **Formatting (5) and Adding a link (6)** are deliberately **not re-specified in full** here — they are the composer plan's Feature 1 (`format` discriminant, `RichTextEditor`, `sanitizeEmailHtml`) and its link handling. See §4.5 for the pointer and the delta the frames reveal.

---

## 3. Already-implemented flows — confirmation vs the reference

For flows 1–4 the recording maps **1:1 onto shipped code**; these subsections confirm parity and flag only the gaps the frames expose. Data model and method mapping live in the base ADR (§3.1–§3.2) — not repeated.

### 3.1 Sending a direct message (Implemented)

**Confirmed.** The everyday "type into an existing DM and send" path is fully covered:
- **Domain:** `ConversationKind 'dm'`, order-independent `dmId(a,b)`, `sanitizeBody`, `canSee` (DM visible to its two members only).
- **Application:** `ensureDm(a,b)` (find-or-create, rejects self-DM/empty email) + kind-agnostic `sendMessage` (validates non-empty body, re-authorizes sender via `canSee` **before persist** — the key invariant, since dm ids are guessable — persists, publishes `message.created`).
- **Server actions:** `startDm(otherEmail)`, `sendChatMessage(conversationId, body)` (`parseMentions(roster)` + owner-as-sender).
- **UI:** `sidebar/conversation-row.tsx`, `sidebar/people-picker.tsx` (`+` new-DM), `header/channel-header.tsx` DM branch, `thread/channel-intro.tsx` DM intro card, `thread/composer.tsx`, `thread/message-list.tsx` → `thread/message-row.tsx` (same-sender + date grouping).

**Gaps the frames reveal (all optional polish, non-blocking):**
1. **"View Profile" button** on the DM intro card — Slack shows it; our `channel-intro.tsx` DM branch omits it.
2. **Compose-pencil "New message"** entry at the top of the pane — we only have the sidebar `+` picker.
3. **"Drafts & sent"** sidebar entry (Slack Frame 3) — we have no drafts feature.

None are required for the core send-a-DM path.

### 3.2 Replying a message in thread (Implemented)

**Confirmed.** Both triggers exist — the hover bar's "Reply in thread" (`thread/message-actions.tsx`) and the under-message "N replies · Last reply …" affordance (`thread/message-row.tsx`) — both route through `chats-view.tsx onOpenThread` → `thread/thread-panel.tsx`. `replyInThread` writes the reply with `threadParentId` and immutably bumps the parent's `replyCount`/`lastReplyAt`; realtime routes matching `message.created` events into the open panel; optimistic row + rollback + SSE reconciliation by body match.

**Gaps the frames reveal (optional parity follow-ups):**
1. **@mentions in replies are not resolved/notified** — `replyInThread` takes no `mentions` list (unlike `sendMessage`), so a mention inside a reply won't notify.
2. **Replies can't carry attachments** — no `replyInThread` equivalent of `SendMessageOptions.attachments`.
3. **"Also send to #channel"** checkbox on the reply composer is not implemented.
4. **Reactions/edit/delete inside the panel** are wired via optional props only if the shell passes `onReact/onEdit/onDelete` to `ThreadPanel`.

### 3.3 Editing a message (Implemented)

**Confirmed.** `ChatMessage.editedAt` + mutable `body` already exist; `editMessage(messageId, senderEmail, body)` validates non-empty, enforces **author-only** (`PermissionDeniedError`), stamps `editedAt`, saves immutably, publishes `message.updated`. UI: author-only Pencil button in `message-actions.tsx`; inline `<Textarea>` pre-filled with body, Save/Cancel, Enter-to-save/Escape-to-cancel, trimmed-and-changed guard; `(edited)` marker keyed off `editedAt`.

**Gaps the frames reveal (all optional polish):**
1. Slack surfaces Edit inside a **`…` overflow menu** with an **`E` shortcut**; we use a direct Pencil button, no overflow/shortcut.
2. Slack's editor carries a **rich-text formatting toolbar** + `Aa` toggle; ours is a plain Textarea (soft link/mention render only). — This gap is closed by composer plan **Phase 4a** (Formatting), whose edit-mode variant reuses the same toolbar.
3. Slack **highlights** the editor row; ours does not.

### 3.4 Deleting a message (Implemented, with a UX-layer gap)

**Confirmed (backend + lighter UI).** `ChatMessage.deletedAt` soft-delete (body blanked on read, row kept for audit); `deleteMessage(messageId, actorEmail)` is author-only (`TODO(admin)` for role-gated deletes), re-reads through the repo so the published copy is blanked, publishes `message.deleted`. UI renders a persistent italic **"This message was deleted"** tombstone and `message-list.tsx` breaks same-sender grouping around it. Today's delete UI is an inline hover-bar Trash with a two-step "Confirm".

**The gap the frames reveal (the one genuinely-new UI piece):** Slack launches Delete from a **`…` overflow menu** item (destructive, trailing ellipsis) and gates it behind a **centered modal confirmation** ("Are you sure you want to delete this message? This cannot be undone.") that **previews the target message**, rather than an inline confirm. To match:
- **NEW** `DeleteMessageDialog` (modal) — title "Delete message", embedded **read-only preview** of the target, Cancel / Delete (destructive) footer — built on the existing `@email-platform/ui` dialog primitives already used by `ChannelSettingsModal`/`AddCoworkersModal`.
- Optionally surface Delete inside a `…` overflow menu (see Pin §4.1 — the same overflow decision).
- **Reuse as-is:** the entire domain type, `deleteMessage`, the `deleteMessage` server action, the tombstone rendering, the grouping-break, and the `onDelete` wiring chain.

**Divergence to keep honest:** we **soft-delete + tombstone** (audit-friendly), unlike Slack's apparent hard delete. The modal copy should therefore **not** claim "cannot be undone" in the same way — acknowledge that a tombstone remains. This is a **deliberate product difference**, tracked so the copy stays accurate.

---

## 4. New / planned-but-not-built flows — implementation-ready specs

Each subsection: **Entry point · Step-by-step · UI components · End state · Data model · ChatService method(s) · Server action(s) · UI file(s) · Edge cases · Reuse**. All fields are additive/optional and default via `normalize*` (no migration), per the base ADR §3.1 compatibility rules.

### 4.1 Pinning a message (New)

**Entry point.** Hover a message row → hover action bar → **Pin/Unpin** control. Slack nests this under a `…` overflow menu labelled "Pin to this conversation" (DM) / "Pin to #channel" (channel); our hover bar is a **flat** row of icon buttons, so v1 adds a **flat Pin button** (smaller change) rather than introducing an overflow menu. Available to **any** viewer who `canSee` the conversation — **not** author-gated (unlike Edit/Delete).

**Step-by-step.**
1. Hover a message → the floating action bar appears (top-right of the row).
2. Click Pin → the message immediately gains a **"Pinned by <name>"** meta line with a pin glyph **above** its header; body/timestamp/position unchanged. Single-click toggle — no modal, no destination picker.
3. On an already-pinned message the control flips to **Unpin**, which removes the label.

**UI components.** Hover action bar (`thread/message-actions.tsx`); Pin/Unpin `ActionButton` (lucide `Pin`/`PinOff`), **not** gated by `mine`; a "Pinned by <name>" meta label above the message header. **Optional (not in the captured frames):** a channel-header **"Pinned"** entry opening a right-side Pinned-items panel.

**End state.** The message is marked pinned for everyone who can see the conversation; a persistent "Pinned by <actor>" label renders above its header; the action is an idempotent toggle. Fans out live via SSE so a second client's timeline updates without reload.

**Data model.** Pinning is **conversation-shared**, so it lives on the **message**, not per-user `UserConversationState`. Mirror the existing optional-flag pattern (`editedAt`/`deletedAt`) on `ChatMessage` in `services/chat/src/domain/conversation.ts`:
```ts
pinnedAt?: string | null;   // absence/undefined = not pinned
pinnedBy?: string;          // normalized pinner email
```
`normalizeMessage()` defaults `pinnedAt` to `null`. Persistence reuses `ChatRepo.saveMessage`/`getMessage` — no new store, no migration. For an efficient Pinned panel, add `listPinned(conversationId)` (or filter `listMessages`) rather than scanning.

**ChatService method(s).** `pinMessage(messageId, actorEmail)` / `unpinMessage(messageId, actorEmail)` — structurally cloned from `editMessage`, **but** authorize via `requireConversation(message.conversationId)` + `canSee` (any member) **instead of** the `sender === actor` author check. Build an immutable copy (`pinnedAt = clock.now()` / `pinnedBy = normalizeEmail(actor)`, or nulled for unpin), `saveMessage`, then `realtime.publish(messageUpdatedEvent(...))`. Optional `listPinned(conversationId, actorEmail)`.

**Events.** **Reuse `message.updated`** (as `editMessage` does) so live clients re-render the row with the new pin flag — **no new event type**, SSE route/reducer unchanged. (A dedicated `pin.updated` is a cleaner-but-heavier alternative; not recommended for v1.)

**Server action(s).** `pinMessage(messageId)` / `unpinMessage(messageId)` in a new "── Pins ──" section of `actions.ts`, copied verbatim from the `editMessage`/`deleteMessage` wrappers (`getActor` → `platform.chat.pinMessage(messageId, platform.owner)` → `revalidateChats()` → `{ ok }`/`{ ok:false, message }`). Extend `toMessageVM` to map `pinnedAt`/`pinnedBy`. Optional `listPinnedAction(conversationId)` mirroring `listThreadAction` (with its `canSee` gate).

**UI file(s).**
- `thread/message-actions.tsx` — add the Pin/Unpin `ActionButton`, ungated by `mine`.
- `thread/message-row.tsx` — render the "Pinned by <name>" meta line above the header when `pinnedAt` is set (~line 128); thread `onPin`/`onUnpin` down.
- `thread/message-list.tsx` + `MessageListProps` — forward the new callbacks (like `onReact`/`onEdit`/`onDelete`).
- `thread/types.ts` (`MessageVM`) — add `pinnedAt?: string | null` and `pinnedByName?: string` (display name resolved server-side via `displayName()`).
- **Optional** `header/channel-header.tsx` — a "Pinned" button opening a right-side panel (follow-on).

**Edge cases.**
- **Already pinned:** re-pin is a no-op/refresh; unpin clears the label. Idempotent.
- **Authorization:** `canSee(conversation, actor)` (any member) — **not** author-only; non-members get `{ ok:false }`.
- **Actor spoofing:** pinner is always `platform.owner` — never client-supplied.
- **Deleted message:** refuse pin when `deletedAt` is set (like `replyInThread` refuses a deleted parent); treat an existing pin as cleared on delete.
- **"Pinned by you" vs "Pinned by <name>":** show "you" when `pinnedBy === signed-in user`, else the pinner's display name.
- **Missing id → `NotFoundError`** surfaced as `{ ok:false, message }`.
- **Do not conflate with bookmarks** (§4.3): pins are per-message shared state; bookmarks are conversation-level link shortcuts.

**Reuse.** `ChatRepo.saveMessage`/`getMessage`; `messageUpdatedEvent` + SSE plumbing; the `editMessage`/`deleteMessage` service+action template; `revalidateChats`; `toMessageVM`; the `onReact`/`onEdit`/`onDelete` callback-threading pattern. **No new persistence store, no migration.**

---

### 4.2 Forwarding a message (New)

**Entry point.** Per-message hover bar → **Forward** (Slack keeps it in the `…` overflow, shortcut `F`). Our hover bar is a flat row with **no overflow menu**, so the entry is genuinely new: add a **Forward `ActionButton`** to `message-actions.tsx` (or introduce an overflow menu and put Forward there — same decision as Pin/Delete). No header entry point exists (forwarding is per-message).

**Step-by-step.**
1. Hover the source message → Forward.
2. A **"Forward this message"** modal opens: a **destination typeahead** (people/channels/DMs), a read-only **quoted preview** of the original, and a disabled **Forward** button.
3. Pick a destination → it becomes a removable chip; an optional **note field** appears above the quote; Forward enables.
4. (Optional) type a note.
5. On Forward → the app navigates to the destination; a **new message** from the forwarder is posted there — the note as the body, plus an embedded **quote card** of the original (original sender + body + a "View conversation" backlink).

**UI components.** Forward affordance on the hover bar (NEW); **NEW** `ForwardMessageModal` (destination typeahead with removable chip(s) + optional note textarea + read-only quoted preview + Forward button); **NEW** render branch in `message-row.tsx` for the embedded `forwardedFrom` quote card + "View conversation" link. (Slack's "Copy Link"/"Save Draft" footer actions and the note's rich-text toolbar are **out of MVP scope** — ship a plain textarea note first.)

**End state.** A new message exists in the destination authored by the forwarder — body = the optional note (may be empty), carrying a snapshot reference to the original. The forwarder is navigated to the destination and sees the card at the bottom. A `message.created` envelope fans out to the destination's members; the source message is unchanged.

**Data model.** Extend `ChatMessage` (`services/chat/src/domain/conversation.ts`) with an **optional snapshot**:
```ts
forwardedFrom?: {
  messageId: string; conversationId: string;
  senderEmail: string; body: string; createdAt: string;
} | null;
```
Default in `normalizeMessage` (`forwardedFrom: raw.forwardedFrom ?? null`); include in `toMessageVM` + `MessageVM`. **Snapshotting** the original sender/body/createdAt (not just an id) (a) preserves the quote if the source is later edited/deleted and (b) avoids leaking a source the **destination viewer** may not `canSee` — the card renders from the snapshot; the backlink is only actionable when the viewer can see the source. No new store; rides existing message persistence. No forward count tracked.

**ChatService method(s).** `forwardMessage(sourceMessageId, destinationConversationId, forwarderEmail, note?)` — mirrors `sendMessage` but: load the source via `repo.getMessage`, assert the forwarder `canSee` the **source** conversation (can't reshare out of a DM/private channel they aren't in — same guessable-id risk as `sendMessage`), authorize the **destination** with `canSee` + reject archived, then build a `ChatMessage` with `body = sanitizeBody(note ?? '')`, `forwardedFrom` = source snapshot, id/createdAt from `deps.ids`/`deps.clock`, `saveMessage`, `realtime.publish(messageCreatedEvent(...))`. **Note:** unlike `sendMessage`, an **empty body is valid** when `forwardedFrom` is present (the card is the payload) — `forwardMessage` needs its own body validation. Reuses `requireConversation`, `normalizeEmail`, `eventMeta`.

**Server action(s).** `forwardMessageAction(sourceMessageId, sourceConversationId, destinationConversationId, note?)` — `getActor()` guard, actor always `platform.owner`, call `platform.chat.forwardMessage(...)`, `revalidateChats()`, return `{ ok, id?, message? }`. For a **DM destination**, the client first resolves the id via the existing `startDm(otherEmail)` (`ensureDm`) before forwarding. Destination typeahead is fed by the existing roster (`loadRoster` / `platform.identity.listUsers`) + `listConversations`.

**UI file(s).**
- `thread/message-actions.tsx` / `thread/message-row.tsx` — add the Forward affordance; pass `onForward(messageId)` up through `MessageListProps` (types.ts) and `MessageList`, matching the `onReact`/`onEdit`/`onDelete`/`onOpenThread` threading.
- **NEW** `thread/forward-message-modal.tsx` — destination picker can reuse the org-user selection pattern from `header/add-coworkers-modal.tsx`.
- `thread/message-row.tsx` — NEW render branch for the `forwardedFrom` quote card + backlink.

**Edge cases.**
- **Empty note:** must be allowed (Slack forwards with just the quote) — `forwardMessage`'s own validation permits an empty body when `forwardedFrom` is set.
- **Forwarder cannot see the SOURCE:** reject via `canSee` on the source.
- **Forwarder not a member of the DESTINATION:** reject via `canSee` (like `sendMessage`).
- **Archived destination:** reject with the same "this channel is archived" `ValidationError`.
- **Destination viewer cannot see the source:** render the snapshot but make "View conversation" non-actionable/hidden — never link into a conversation they can't `canSee`.
- **Source later edited/deleted:** the card shows the snapshot at forward time (does not retroactively change/blank).
- **DM → public channel** widens a private message's audience — flag as a product decision; the backlink must respect destination viewers' `canSee`.
- **Self/same-conversation forward:** allowed.
- **Forwarding an already-forwarded message:** snapshot the immediate message; render **one level**, do not deep-chain.
- **Not signed in:** `{ ok:false, 'Please sign in.' }`.

**Reuse.** `sendMessage`'s persistence + publish shape, `canSee` guards, `requireConversation`/`normalizeEmail`/`eventMeta`, `startDm`/`ensureDm` for DM destinations, `add-coworkers-modal.tsx` as the picker template, the callback-threading pattern. **New:** the `forwardedFrom` field, `forwardMessage`, `forwardMessageAction`, the modal, and the quote-card render branch.

---

### 4.3 Adding a bookmark (New)

**Entry point.** A **bookmarks bar** rendered directly **beneath the conversation header** (above the message list) — a header-level strip, **not** a per-message action. In the empty state it shows a **"+ Add a bookmark"** trigger. (The frames show it on a DM, but the menu/modal are labelled "…to this channel"; see the DM edge case below.)

**Step-by-step.**
1. Click **"+ Add a bookmark"** → a small dropdown opens: **"Add a bookmark to this channel"**, **"Create a folder"** (§4.4), and an **"Add recent"** section of recently-shared links (out of scope for v1).
2. Choose "Add a bookmark to this channel" → a modal opens with a pre-focused **Link** field (required).
3. Type a URL → an optional **Name** field appears plus Cancel / **Add**.
4. (Optional) type a display name.
5. On Add → the modal closes and a **bookmark chip** (icon + name) renders in the bar; the "+ add" affordance moves beside it.

**UI components.** Bookmarks bar; "+ Add a bookmark" trigger; the add dropdown (bookmark / create-folder / add-recent); modal "Add a bookmark to this channel" (required Link input, optional Name input revealed after a link is entered, Cancel/Add); rendered clickable bookmark chip.

**End state.** A persistent, **channel-scoped (shared)** bookmark chip renders in the bar for all members who `canSee` the conversation; clicking opens the URL (`rel="noopener noreferrer" target="_blank"`). An "add another" affordance remains. Fans out via `conversationUpdatedEvent` so other members' bars update live.

**Data model.** A bookmark is **channel-scoped shared state** (like topic/description), so it lives on the **`Conversation`** in `services/chat/src/domain/conversation.ts`:
```ts
interface Bookmark {
  id: string; url: string; label?: string; icon?: string;
  createdBy: string; createdAt: string; order?: number;
  folderId?: string | null;   // null/absent = loose in the bar (see §4.4)
}
// Conversation:
bookmarks?: Bookmark[];        // default [] in normalizeConversation
```
`url` is **required** and validated/normalized (http/https allowlist) at the domain boundary via a pure `sanitizeBookmarkUrl(url)`; `label` falls back to the URL/host for display. Persistence rides the existing `Conversation` record (`saveConversation`/`getConversation`, both adapters) — **no new store, no migration** (`normalizeConversation` defaults `bookmarks` to `[]`, same pattern as `reactions`/`attachments`). Immutable array updates only.

**ChatService method(s).** `addBookmark(conversationId, url, label, actorEmail)` and `removeBookmark(conversationId, bookmarkId, actorEmail)` (optionally `updateBookmark`/`reorderBookmarks`). These reuse the private `updateChannel(conversationId, actorEmail, patch)` helper (`assertCanManage` → immutable patch → save → publish `conversationUpdatedEvent`). **Caveat:** `updateChannel` currently throws for non-channels ("only channels can be managed"), but the bar also appears on DMs — either **(a) scope bookmarks to channels only for v1** (uses `updateChannel` as-is), or **(b) generalize the patch helper to allow DMs** for bookmark ops. Id via `deps.ids.next('bookmark')`, timestamp via `deps.clock` (domain stays pure).

**Events.** **Reuse `conversationUpdatedEvent`** (already published by `updateChannel`) — other members' bars update live via the existing SSE hub, no new event type.

**Server action(s).** `addBookmark(conversationId, url, label?)` / `removeBookmark(conversationId, bookmarkId)` in the shape of `setChannelTopic`/`renameChannel` (`getActor` → `platform.chat.addBookmark(..., platform.owner)` → `revalidateChats()` → `{ ok, message? }`). Add `bookmarks: BookmarkVM[]` to `ConversationVM` (`view-models.ts`), where `BookmarkVM { id; url; label; icon? }` (label resolved to URL/host fallback server-side); serialize it in the server page's conversation mapper.

**UI file(s).**
- **NEW** `header/bookmarks-bar.tsx` — a client component rendered by the chats shell **between** `header/channel-header.tsx` and `thread/message-list.tsx` (a **sibling below** the header's single flex row, not inside it). Renders chips + the "+ Add a bookmark" trigger.
- **NEW** `header/add-bookmark-modal.tsx` — mirrors `channel-settings-modal.tsx`/`add-coworkers-modal.tsx` (same `@email-platform/ui` Dialog/Input/Button), required Link input, optional Name input revealed once a link is present, Cancel/Add.
- `message-list.tsx` / `message-row.tsx` are **not** touched (bookmarks are header-scoped).

**Edge cases.**
- **Empty state:** the bar shows only "+ Add a bookmark"; decide whether it renders at all when empty for non-managers.
- **Required-field validation:** "Add" disabled/rejected until a non-empty valid http(s) URL; reject `javascript:`/`data:` at the domain boundary.
- **Optional name blank:** display the URL/host as the chip label (server-side fallback so the VM always has a label).
- **URL normalization:** trim; consider prefixing `https://` when the scheme is omitted.
- **Cancel / X:** dismiss with no mutation.
- **Permissions:** `addBookmark`/`removeBookmark` go through `assertCanManage`; block non-members of a private channel; for DMs, relax `updateChannel`'s channel-only guard if enabling there.
- **Removing/editing:** needs a remove affordance (hover X or context menu) → `removeBookmark`; idempotent no-op on an already-removed id.
- **Realtime:** must fan out via `conversationUpdatedEvent`; `revalidateChats` keeps SSR fresh.
- **Archived channel:** block adds, consistent with `sendMessage`'s archived guard.
- **Duplicate URL:** allow duplicates (Slack does) unless product decides otherwise.
- **Long bar overflow:** many bookmarks → horizontal scroll or collapse into a "more" menu (layout concern for the new bar).

**Reuse.** `updateChannel` patch/permission/publish pipeline; `conversationUpdatedEvent` + SSE fan-out; `saveConversation`/`getConversation` on both adapters; the `getActor` + `revalidateChats` + `{ ok, message }` action shape; UI Dialog/Input/Button primitives + the two existing modals as templates; the `normalizeConversation` defaulting pattern. **New:** `Bookmark` type + `Conversation.bookmarks`; `addBookmark`/`removeBookmark`; the actions; `BookmarkVM` + `ConversationVM.bookmarks`; `bookmarks-bar.tsx` + `add-bookmark-modal.tsx`; the `bookmark` id prefix. **Deferred:** folders (§4.4), the "Add recent" list, reorder/drag, per-bookmark icon picker.

---

### 4.4 Creating a folder (New)

A **bookmark folder** is a named container in the per-conversation bookmarks bar (§4.3) — **not** the left-sidebar "sections" feature. **However, the in-progress sidebar-sections work (#25) is the closest architectural template to copy** — its whole vertical slice (validator+normalizer, `ChatService` CRUD with injected id/order + immutable save, `JsonKeyedStore` adapter, server-action wrappers, create-modal UI) is the pattern to clone. #25 is **already in active development**, so this flow **folds into that stream** (see §6, Phase B).

**Entry point.** In the bookmarks-bar Add dropdown (§4.3), click **"Create a folder"**.

**Step-by-step.**
1. Add dropdown → "Create a folder".
2. A modal "Create a folder" opens: an X close, a single **Name** input (placeholder "Ex. Project tracker"), Cancel + a primary **Create** (inactive until a name is typed).
3. Type a name → Create enables.
4. Create → the modal closes and a **folder pill** (folder icon + label + chevron) appears in the bar next to "+ Add a bookmark". **No message is posted** — this is chrome.
5. Clicking the pill opens a dropdown of contents: empty → **"No bookmarks in folder"** + an "Add a bookmark" item that scopes the next bookmark into this folder; populated → the bookmark rows followed by "Add a bookmark".

**UI components.** Bookmarks bar (from §4.3); the Add dropdown; **NEW** "Create a folder" modal (Name input, Cancel/Create); folder pill (folder/chevron icon + name); folder-contents dropdown (empty state vs bookmark list, each followed by "Add a bookmark").

**End state.** A named folder pill persists in the bar beneath the header (across reloads); initially empty; once bookmarks are added they render in its dropdown. No chat message is created.

**Data model.** Two conversation-scoped, member-shared concepts:
```ts
// services/chat/src/domain/bookmark.ts  (NEW file)
interface BookmarkFolder {
  id: string; conversationId: string; name: string;
  order: number; createdBy: string; createdAt: string;
}
// Bookmark (from §4.3) already carries folderId?: string | null  (null = loose in the bar)
```
Add `MAX_FOLDER_NAME_LEN`, a pure `validateFolderName(raw): string | null`, and `normalizeBookmarkFolder(raw)` read-time upgrader — **directly patterned on `domain/sidebar-section.ts`** (`validateSectionName`/`normalizeSidebarSection`). Persistence: a `JsonKeyedStore` keyed by `conversationId` (analogous to file-store's `sidebarSections` store keyed by email), normalized on read. Keep the domain pure (no IO/clock/ids). This flow **only creates the folder**; contained bookmarks (§4.3) reference it via `folderId`.

**Port / adapter (extend existing).**
- `services/chat/src/ports/outbound/repositories.ts` — add `listBookmarkFolders(conversationId)` / `saveBookmarkFolders(conversationId, folders)` alongside the existing `listSidebarSections`/`saveSidebarSections`.
- `services/chat/src/adapters/outbound/file-store.ts` — add a `JsonKeyedStore<BookmarkFoldersRow>` keyed by `conversationId`, mirroring the `sidebarSections` store + normalize-on-read.

**ChatService method(s).** `createBookmarkFolder(conversationId, actorEmail, name)` — near-verbatim clone of `createSidebarSection`: `validateFolderName` → `ValidationError` on empty; `order = max + 1`; id via `deps.ids.next('bookmarkFolder')`; `createdAt` via clock; immutable save. Plus `listBookmarkFolders`, and later `renameBookmarkFolder`/`deleteBookmarkFolder`/`addBookmark` (following `renameSidebarSection`/`deleteSidebarSection`/`patchSidebarSection`). Because folders are conversation-shared, gate writes with `assertCanManage`/`requireConversation` (not per-user state).

**Server action(s).** `createBookmarkFolder(conversationId, name)` (`'use server'`) wrapping `platform.chat.createBookmarkFolder(platform.owner, ...)`, mirroring the sidebar-section actions (`getActor` → call → `revalidateChats()` → `{ ok, message? }`).

**View model.** Add `BookmarkFolderVM` (and `BookmarkVM` from §4.3) to `view-models.ts`; surface folders/bookmarks on `ConversationVM` so the header can render the bar.

**UI file(s).** NEW dir `apps/webmail/app/mail/chats/bookmarks/`:
- `bookmarks-bar.tsx` (may supersede/host §4.3's bar) — chips, folder pills, Add menu.
- `add-bookmark-menu.tsx` — the Add dropdown.
- `create-folder-modal.tsx` — Radix Dialog + Input + primary/Cancel, cloned from `sidebar/create-channel-modal.tsx` and the section-create UI.
- `folder-pill.tsx` — dropdown showing contents / empty state.
Reuse `@email-platform/ui` Dialog/Input/Button/DropdownMenu + lucide (`Folder`). **Our tokens, not Slack purple/green.**

**Edge cases.**
- **Empty name:** Create inactive/rejected — `ValidationError('a folder needs a name')` (mirror `validateSectionName`).
- **Cancel / X:** no folder created; no transcript message.
- **Name length cap + trim** (`MAX_FOLDER_NAME_LEN`, matching the section 50-char cap).
- **Duplicate names:** allowed (id-keyed), unless product decides otherwise.
- **Empty vs populated folder:** dropdown shows "No bookmarks in folder" + "Add a bookmark" vs the bookmark list.
- **Deleting a folder:** contained bookmarks should fall back to `folderId = null` (loose in the bar), **not** vanish — mirror `deleteSidebarSection`'s sweep that clears `sectionId`.
- **Scope/permissions:** conversation-shared — a non-member of a private channel must not create/see; gate with `canSee`/`assertCanManage`.
- **DMs:** the bar appears on DMs, so folders must work for `kind === 'dm'`, not just channels (unlike channel-only header controls) — same DM caveat as §4.3.
- **Ordering:** `order = max + 1`; persist for stable left-to-right rendering.
- **Realtime:** other members should see a new folder without reload — consider a `bookmarksChanged` (or reuse `conversationUpdatedEvent`) envelope so the bar refreshes.
- **Legacy/absent data:** a conversation with no folders row renders an empty bar with just "+ Add a bookmark" (`normalizeBookmarkFolder` / empty-list default).

**Reuse (as templates).** The entire **sidebar-section slice (#25)**: `domain/sidebar-section.ts` validator+normalizer, `ChatService` CRUD with injected id/order + immutable save, the `JsonKeyedStore` adapter, the server-action wrappers, and the create-modal UI. **New:** the whole bookmarks/folders concept (no `bookmark`/`folder` string exists in `services/chat` or `app/mail/chats` today), the bar UI, the create-folder modal, the folder-contents dropdown, and conversation-scoped shared persistence.

---

### 4.5 Formatting text (5) & Adding a link (6) — owned by the composer plan

These two flows are **already fully specified** in [`chat-composer-rich-content-plan.md`](./chat-composer-rich-content-plan.md) and are **not re-specified here** to avoid divergence:

- **Formatting text** = the composer plan's **Feature 1 (Rich-text messages + hide-formatting toggle)**, slotted **Phase 4a**. It adds the optional `ChatMessage.format` discriminant (`'text' | 'html'`, defaulted in `normalizeMessage`), swaps the bare Textarea for the shared `RichTextEditor` (props `toolbarHidden`/`onSubmit`), sanitizes at the boundary (`sanitizeEmailHtml`, D2) and re-sanitizes on render, and splits `message-row.tsx`'s render path on `format`. Covers the frames' Bold/Italic/Strikethrough/Blockquote/Inline-code/Code-block plus lists.
- **Adding a link** = labelled hyperlinks in the message body, slotted **Phase 4a/4b** (composer toolbar + link handling). Encode as body markup (markdown `[label](url)` or the plan's HTML `data-*` chip) — **no domain schema change required**; add a domain URL sanitizer (http/https allowlist, reject `javascript:`/`data:`) and extend the render pass to emit XSS-safe `<a>` nodes (never `dangerouslySetInnerHTML` in the soft-render path). An optional structured `links?[]` field on `ChatMessage` is available if we later prefer validated structure over inline markup.

**Delta the frames reveal beyond the composer plan (small, non-blocking):**
- The frames exercise a **whole-message code block flattening inner styles** (mentions/URLs must **not** be tokenised inside code spans/blocks) — the renderer must skip tokenisation inside fenced/inline code.
- The link flow shows an **"Add link/Edit link" dialog** (Text + Link fields, title flips Add→Edit) and an in-draft **hovercard with Edit/Remove** — UI details the composer plan should absorb.
- **Snippet/notification projections:** `listUserThreadsAction` builds a 140-char snippet from raw body — snippets will now contain markup; strip markdown/HTML for snippets + desktop notifications so users don't see raw `*`/backticks/tags.

The base ADR's `parseMentions` runs on the raw body server-side; confirm markup adjacent to `@email`/URLs doesn't break the existing regexes (composer plan D3 already routes mentions through a plaintext projection).

---

## 5. Delete-confirmation modal (the one shipped-flow follow-up)

Flow 4 is shipped end-to-end **except** the Slack-style modal confirm. This is small and self-contained; it is grouped with the message-actions phase (§6, Phase A) because it shares the same `@email-platform/ui` dialog primitives as the new modals and the same "surface an action, maybe via an overflow menu" decision as Pin/Forward.

- **NEW** `thread/delete-message-dialog.tsx` — title "Delete message", embedded read-only preview of the target, Cancel / Delete (destructive) footer, gating the existing `onDelete` call.
- **Keep the copy honest:** because we soft-delete + tombstone (not hard delete), the modal must **not** imply the message is unrecoverable in the way Slack's copy does — acknowledge the tombstone remains.
- **Reuse:** `deleteMessage` service + action, tombstone render, grouping-break, `onDelete` wiring — all unchanged; the dialog only gates the call.

---

## 6. Proposed implementation phases

New work groups into two coherent phases plus two already-owned pointers. Dependencies are minimal; each phase is independently shippable and follows the base ADR's additive-fields / `canSee` / immutable-update rules.

### Phase A — Message & channel actions (Pin, Forward, + Delete-confirm modal)

**Flows:** Pinning (§4.1), Forwarding (§4.2), and the Delete-confirmation modal (§5).

**Why grouped:** all three are **per-message hover-bar actions** that share (a) the `editMessage`/`deleteMessage` service+action template, (b) `messageUpdatedEvent`/`messageCreatedEvent` + the SSE fan-out, (c) the `@email-platform/ui` dialog primitives, and (d) the single open design decision — **flat hover-bar button vs a `…` overflow menu** (decide once for Pin, Forward, and Delete-confirm together). Pin and Forward each add one optional field to `ChatMessage` (`pinnedAt`/`pinnedBy`, `forwardedFrom`) and one/two new service methods + server actions; Delete-confirm adds only a modal.

**Dependencies:** none beyond the shipped Phase-1/Phase-3 chat base. Independent of Formatting.

**Deploy:** none (no new container; rides existing persistence + SSE).

**Effort:** M (three small, template-driven additions).

### Phase B — Bookmarks & folders (Add a bookmark, Create a folder) — folds into sidebar sections (#25)

**Flows:** Adding a bookmark (§4.3), Creating a folder (§4.4).

**Why grouped:** both introduce the **conversation-scoped bookmarks bar** under the header; the folder is a container for bookmarks, so they share the bar UI, the shared-state persistence, and the same DM-vs-channel scope decision. Critically, folders are a **near-verbatim clone of the sidebar-sections (#25) vertical slice** — domain validator+normalizer, `ChatService` CRUD with injected id/order + immutable save, `JsonKeyedStore` adapter, server-action wrappers, create-modal UI. **#25 is already in active development**, so this phase should **land on top of / alongside #25**, reusing its patterns rather than inventing parallel ones. Do bookmarks first (they can use `updateChannel` on the `Conversation` record); add folders + `folderId` immediately after.

**Dependencies:** best sequenced **after / with sidebar sections (#25)** so its slice exists as the template. Resolve the **`updateChannel` channel-only guard** (scope to channels for v1, or generalize for DMs) as a prerequisite decision.

**Deploy:** none (new keyed store on `/data/chat`, additive optional `Conversation.bookmarks`; no migration).

**Effort:** M–L (new bar + two modals + folder store; heavily templated by #25).

### Owned elsewhere (pointers, not phases here)

- **Formatting text (5)** → composer plan **Phase 4a** (Feature 1). Also closes the Edit-mode formatting gap (§3.3).
- **Adding a link (6)** → composer plan **Phase 4a/4b**. Absorb the Add/Edit-link dialog + Edit/Remove hovercard + code-block tokenisation delta from §4.5.

**Recommended order:** composer plan 4a/4b (Formatting + Link) → **Phase A** (Pin/Forward/Delete-confirm) → **Phase B** (Bookmarks/Folders, on top of #25). Phase A and the composer-plan phases are mutually independent and can proceed in parallel.

---

## 7. Relevant files (absolute)

- `services/chat/src/domain/conversation.ts` — add `pinnedAt`/`pinnedBy`, `forwardedFrom`, `Bookmark` + `Conversation.bookmarks`; `sanitizeBookmarkUrl`; extend `normalize*`.
- **NEW** `services/chat/src/domain/bookmark.ts` — `BookmarkFolder`, `validateFolderName`, `normalizeBookmarkFolder` (mirror `domain/sidebar-section.ts`).
- `services/chat/src/application/chat-service.ts` — `pinMessage`/`unpinMessage`, `forwardMessage`, `addBookmark`/`removeBookmark`, `createBookmarkFolder`/`listBookmarkFolders`.
- `services/chat/src/ports/outbound/repositories.ts` — `listPinned`, `listBookmarkFolders`/`saveBookmarkFolders`.
- `services/chat/src/adapters/outbound/{file-store.ts,in-memory.ts}` — bookmark-folders `JsonKeyedStore`; `listPinned`.
- `apps/webmail/app/mail/chats/actions.ts` — Pins, Forward, Bookmark, Bookmark-folder server actions; extend `toMessageVM`.
- `apps/webmail/app/mail/chats/view-models.ts` — `pinnedAt`/`pinnedByName` on `MessageVM`; `BookmarkVM`/`BookmarkFolderVM`; `ConversationVM.bookmarks`.
- `apps/webmail/app/mail/chats/thread/{message-actions.tsx,message-row.tsx,message-list.tsx,types.ts}` — Pin control + label, Forward affordance + quote card, callback threading.
- **NEW** `apps/webmail/app/mail/chats/thread/{forward-message-modal.tsx,delete-message-dialog.tsx}`.
- **NEW** `apps/webmail/app/mail/chats/header/{bookmarks-bar.tsx,add-bookmark-modal.tsx}` (or under a new `bookmarks/` dir alongside `create-folder-modal.tsx`, `folder-pill.tsx`, `add-bookmark-menu.tsx`).
- Formatting/Link files are owned by the composer plan — see [`chat-composer-rich-content-plan.md`](./chat-composer-rich-content-plan.md) §3 Features 1–3.

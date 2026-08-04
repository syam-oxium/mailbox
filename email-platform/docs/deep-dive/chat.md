# chat — Deep Dive

> Real-time workspace chat (Slack-class channels + 1:1 DMs) for the email platform: conversations, messages, reactions, threads, pins, bookmarks, forwarding, per-user read/mute/star state, custom sidebar sections, ephemeral typing/presence, and a typed realtime event envelope. Capability **CAP-CHT**, acceptance criteria **SYS-CHT-001** (`services/chat/README.md:1-13`). Hexagonal per SYS-ARCH-003; no cross-service imports, no shared DB (SYS-ARCH-002).

All paths below are relative to `email-platform/services/chat/` unless prefixed with `apps/` or `deploy/`.

---

## 1. Source map

Eight source files + one test file, ~3.5k lines total.

### `src/domain/conversation.ts` (338 lines) — the pure core

No IO, no clock, no randomness; ids/timestamps injected by the application (L2-7).

| Lines | Item | Account |
|---|---|---|
| 9 | `ConversationKind` | `'channel' \| 'dm'`. |
| 12 | `ChannelVisibility` | `'public' \| 'private'`; public = visible to whole workspace. |
| 14-21 | `MessageFormat` | `'text' \| 'html'` — the body **discriminant flag** (rich-content plan D1). `undefined` ⇒ `'text'` (every legacy row). `'html'` ⇒ the body is *already-sanitized* HTML (sanitized at the server-action trust boundary) and re-sanitized on render. The flag, **never a `<`-sniff**, decides the render path. |
| 23-33 | `Bookmark` | Conversation-scoped link chip `{id, url, label?}` (§4.3). Shared state — every member sees the same chips. |
| 35-62 | `Conversation` | See §2 field table. All post-Phase-0 fields optional so legacy JSON rows deserialize unchanged. |
| 64-70 | `AttachmentKind` | `'file'\|'image'\|'audio'\|'voice'\|'snippet'\|'canvas'\|'event'` — a presentational render hint; unknown ⇒ `'file'`. |
| 72-94 | `Attachment` | `storageKey` is the **server-minted** `att_...` blob key into the shared AttachmentBlobStore (same store mail uses) — minted at upload, *never client-supplied* (a client-named key was the confused-deputy hole, L74-77). `id` (used in serve URLs) is distinct from the blob key so the key is never exposed. `durationMs`/`waveform` ride on voice notes. |
| 96-132 | `ChatMessage` | See §2 field table. |
| 134-139 | `ForwardedFrom` | Snapshot `{messageId, conversationId, senderEmail}` of a forward's source (§4.2). |
| 141-142 | `NotificationPref` | `'all' \| 'mentions' \| 'none'`. |
| 144-171 | `UserConversationState` | Per-user, per-conversation row (starred/muted/pref/read cursor/sectionId/hidden). Stored in a **separate keyed file** (key `${email}\|${conversationId}`) so it never bloats the hot conversations file; unread/mention counts are **derived from it, never stored** (L144-148). |
| 173-176 | `normalizeEmail` | lowercase + trim — the single comparison canonicalizer. |
| 178-186 | `dmId(a,b)` | `dm:${x}\|${y}` with both emails normalized **and sorted** ⇒ stable, order-independent, *idempotent* `ensureDm` key. Consequence: DM ids are **guessable**, so every write path must be `canSee`-gated (see `sendMessage`, chat-service.ts:204-210). |
| 188-191 | `sanitizeBody` | trim; whitespace-only collapses to `''`. |
| 193-208 | `sanitizeBookmarkUrl` | trims, prefixes `https://` onto a bare host, rejects empty. The dangerous-scheme guard (`javascript:`/`data:`…) deliberately lives in the UI package's `isSafeLinkUrl` and is applied by the action layer (L195-199) — the domain stays free of that dependency. |
| 210-217 | `isPublic` | channel && `(visibility ?? 'public') === 'public'`. The `?? 'public'` default preserves legacy "empty members = whole workspace" (#general has no visibility key). DMs are **never** public. |
| 219-226 | `isMember` | explicit membership, case-insensitive; public channels also track joiners here (sidebar/notification fan-out) without changing `canSee`. |
| 228-236 | `canSee` | **The single authorization invariant**: `isPublic(c) \|\| isMember(c, user)`. Reused for reads, writes, and SSE delivery filtering. |
| 238-252 | `normalizeConversation` | Pure read-time upgrader: fills `visibility` (channel⇒public, dm⇒private), `archivedAt: null`, `pinnedMessageIds: []`, `bookmarks: []`. Returns a NEW object. |
| 254-278 | `normalizeMessage` | Fills all collection/flag defaults; **blanks the body on soft-deleted rows** (L262-263 — the original is kept on disk for audit but never surfaced); defaults each attachment's `kind` to `'file'` via a new array of new objects (immutability, L272-276). |
| 280-297 | `stripAttachmentKeys` | Wire projection: deletes each attachment's server-only `storageKey` before an envelope hits the realtime (SSE) path — the HTTP/server-rendered paths already omit it via view-model mappers; this closes the realtime path to match. Preserves the per-attachment `id`. Pure + immutable. |
| 299-303 | `RosterEntry` | `{email, handle?}` for mention resolution. |
| 305, 307-338 | `MENTION_TOKEN`, `parseMentions` | Pure mention parser: extracts `@channel`/`@here` sentinels + resolves `@email`/`@handle` against an *injected* roster (domain stays IO-free). De-duplicated, first-seen order; unresolved tokens dropped ("never emit a mention for a stranger"). |

### `src/domain/events.ts` (186 lines) — the realtime envelope

| Lines | Item | Account |
|---|---|---|
| 14-22 | `ChatEventType` | `message.created/updated/deleted`, `reaction.updated`, `conversation.updated/deleted` (durable) + `typing`, `presence` (Phase-3 **ephemeral**, published but never persisted). |
| 24-35 | `ChatEventEnvelope<T>` | `{v:1, type, id, ts, conversationId?, payload}` — versioned so the delivery channel (SSE today, WS/NATS later) is payload-agnostic and clients can dedupe by `id`. `conversationId` is the per-connection authorization/fan-out scope; absent for global events (presence). |
| 37-63 | Payload interfaces | Message payloads carry the full message. `ConversationDeletedPayload` (L53-63) **snapshots recipients** (`wasPublic`, `memberEmails`) at publish time because a hard-deleted channel can no longer be looked up to authorize delivery. |
| 65-76 | `TypingPayload`, `PresencePayload` | Ephemeral; documented "Never persisted". |
| 78-98 | `EnvelopeMeta`, `envelope()` | id/ts injected by the app — same purity rule as message ids. |
| 100-137 | `messageCreated/Updated/Deleted`, `reactionUpdated` factories | Every message-bearing factory runs `stripAttachmentKeys` (L100-102) so the blob key never reaches a client. |
| 139-161 | `conversationUpdatedEvent`, `conversationDeletedEvent` | The delete event is built from the conversation **before** repo deletion (see chat-service.ts:452-454). |
| 163-186 | `typingEvent`, `presenceEvent` | Typing is conversation-scoped (filtered by `canSee` like a message); presence is workspace-global (no scope; delivery layer decides fan-out). |

### `src/domain/sidebar-section.ts` (44 lines)

`MAX_SECTION_NAME_LEN = 50` (L11); `SidebarSection {id, userEmail, name, order, collapsed?}` (L13-23) — strictly per-user, Slack "Create section"; built-in groups (Starred/Channels/DMs) are *not* sections. `normalizeSidebarSection` (L30-32) defaults `collapsed:false`; `validateSectionName` (L40-44) trims, rejects empty (returns `null`; caller converts to its own ValidationError), caps at 50.

### `src/ports/outbound/repositories.ts` (76 lines)

- `Clock` (L5-7), `IdGenerator` (L9-11) — the injected impurity seams.
- `ChatRepo` (L18-51): conversations (save/get/`deleteConversation` — hard-deletes messages + every user's state, idempotent, L21-26; `listConversations(userEmail)` is *already visibility-scoped*, L27-28), messages (save/get/`listMessages(conversationId, limit?, {topLevelOnly?})` oldest-first/most-recent-N, `listThread`), per-user state (get/save/list), sidebar sections (whole per-user list get/save, L48-50).
- `ChatRealtime` (L53-61): `publish(envelope)` / `subscribe(listener) → unsubscribe`. In-process EventEmitter today; "a NATS/Redis adapter is a drop-in swap" (L56).
- `PresenceStore` (L63-76): `heartbeat`/`isOnline`/`onlineEmails` — TTL-windowed, clock-injected, never persisted.

### `src/application/chat-service.ts` (1121 lines) — `ChatService`

Full method-by-method account in §3. Structure: deps/types L43-93; constructor + private helpers L95-122; conversations L124-183; sendMessage L191-228; **sendSystemMessage L230-257**; reads L259-290; reactions L292-346; channel management L348-455; membership L457-517; per-user state L519-589; sidebar sections L591-698; read state/unread L700-790; presence/typing L792-831; threads L833-882; edit/delete L884-935 (**TODO(admin) at L923**); pins L937-1010; forwarding L1012-1057; bookmarks L1059-1106; `ensureDefaultChannels` L1108-1120.

### `src/adapters/outbound/file-store.ts` (225 lines) — durable repo

- `SidebarSectionsRow` (L16-19): one on-disk row = a user's *whole* section list keyed by email.
- `CHAT_STORE_VERSION = 2` (L21-22).
- `JsonKeyedStore<T>` (L27-102): the platform's standard durable keyed store — in-memory `Map` hydrated from a JSON array file; **mtime-aware reload** (`load` L44-66: re-hydrates when `stat.mtimeMs` changed, so a separate reader process observes another process's writes without restart); **atomic serialized writes** (`persist` L68-77: a `writeChain` promise serializes writers, temp-file + `rename`, mode `0600`); **ENOENT ⇒ empty store, any other stat/read/parse failure fails loud** (L49-58 — EACCES/EIO/corrupt JSON must never masquerade as "empty"). `deleteWhere` (L91-101) removes matching entries with a single persist.
- `FileChatRepo` (L104-225): four stores + a version sentinel (see §5). `ensureVersion` (L136-153) writes `{version: 2}` once per process, idempotent, atomic. `getConversation`/`getMessage` normalize on read (L159-162, 180-183) so legacy JSON keeps loading. `deleteConversation` (L163-170) cascades: conversation row, all its messages, every `*\|${id}` user-state key. `listConversations` filters by `canSee` in memory (L171-175); `listMessages`/`listThread` filter + sort (`createdAt` then `id` tiebreak, L24-25) in memory, `limit` keeps the most recent N via `slice(-limit)` (L184-202).

### `src/adapters/outbound/in-memory.ts` (193 lines)

- `SystemClock` (L31-35), `SequentialIds` (L37-44) — deterministic test ids.
- `RandomIds` (L46-57): `${prefix}-${randomUUID()}` — **the production id generator**. The doc comment records the live regression: a sequential counter over a *persisted* repo resets to 1 on every restart, so post-redeploy ids collide with stored ones — proven when two sidebar sections both minted `section-1` and every custom section rendered identical channels (L46-52). Same hazard for message/channel ids. `SequentialIds` is kept for deterministic tests only. Test-enforced (chat.test.ts:1159-1186).
- `InMemoryChatRepo` (L59-130): Map-backed mirror of FileChatRepo semantics, incl. cascade delete (L68-73) and defensive copies for sections (L122-129).
- `PRESENCE_TTL_MS = 45_000` (L132-133); `InMemoryPresenceStore` (L135-166): `Map<email, lastSeenMs>` + injected clock; online = seen within TTL.
- `InProcessChatRealtime` (L168-193): one shared Node `EventEmitter` (`chat:event`), `setMaxListeners(0)` because many SSE connections subscribe (L178-181). Fan-out is **per-process** — this is how the SSE route and send actions share one hub inside a single Next.js standalone node.

### `src/index.ts` (51 lines)

Barrel exports (L1-22) + `createChat(overrides)` (L33-51): wires `ChatService` with in-memory defaults (`InMemoryChatRepo`, `InProcessChatRealtime`, `SystemClock`, **`SequentialIds` default** — production composition must pass `RandomIds`, which webmail does at `apps/webmail/lib/platform.ts:401`), returns `{service, repo, realtime, presence}`.

### `tests/unit/chat.test.ts` (1265 lines)

See §7 for the invariants each block enforces. Block index: domain L44-69; service basics L71-137; **sendSystemMessage bypass L139-189**; realtime L191-214; back-compat/normalizers/mentions L216-402; reactions L404-422; channel management L424-482; edit/soft-delete L484-500; threads L502-520; read-state/unread L522-623; typing L625-647; presence L649-688; FileChatRepo round-trips L703-818; sidebar sections L820-931; pins L933-995; forwarding L997-1074; bookmarks L1076-1157; **RandomIds restart-collision regression L1159-1186**; deleteChannel/setHidden L1188-1265.

---

## 2. Domain model

### Conversation (`conversation.ts:35-62`)

| Field | Type | Notes / invariants |
|---|---|---|
| `id` | string | `channel-<uuid>` / fixed `channel:general` seed / `dm:<a>\|<b>` |
| `kind` | `'channel' \| 'dm'` | discriminant |
| `name?` | string | channels only; DMs derive their title from members |
| `memberEmails` | string[] | **Channel: `[]` = the whole workspace** (legacy-public semantics); DM: exactly the two participants, sorted |
| `createdAt` | ISO string | |
| `visibility?` | `'public'\|'private'` | `undefined` ⇒ `'public'` (matches legacy). DMs effectively always private (`isPublic` returns false for DMs regardless) |
| `topic?` / `description?` / `purpose?` | string | channel metadata |
| `createdBy?` | string | normalized creator; `undefined` for the legacy #general seed ⇒ **no admin ⇒ not deletable** |
| `archivedAt?` | string \| null | set ⇒ sends/forwards/bookmarks rejected (`this channel is archived`) |
| `pinnedMessageIds?` | string[] | channel-**shared** pins (§4.1), defaulted `[]` on read |
| `bookmarks?` | Bookmark[] | channel-**shared** chips (§4.3), defaulted `[]` on read |

**Invariants**: `canSee = isPublic ∨ isMember` is the *only* authz predicate (conversation.ts:228-236); `dmId` normalization+sorting makes `ensureDm(a,b) ≡ ensureDm(b,a)`; guessable DM ids ⇒ every mutating path re-checks `canSee` on the sender/actor.

### ChatMessage (`conversation.ts:96-132`)

| Field | Type | Notes / invariants |
|---|---|---|
| `id` | string | `msg-<uuid>` |
| `conversationId` | string | |
| `senderEmail` | string | normalized; the reserved `'system'` sender is only ever written via `sendSystemMessage` |
| `body` | string | plain text **or** already-sanitized HTML, per `format` |
| `createdAt` | ISO string | |
| `format?` | `'text'\|'html'` | **the discriminant** — `undefined` ⇒ text (all legacy rows, zero migration); render path branches on the flag, never sniffs the body |
| `reactions?` | `Record<emoji, string[]>` | emoji → normalized reactor emails; empty sets pruned on write |
| `editedAt?` | string \| null | |
| `deletedAt?` | string \| null | **soft delete**: row kept for audit; `normalizeMessage` blanks the body on every read |
| `threadParentId?` | string \| null | set ⇒ thread reply (excluded from `topLevelOnly` timelines) |
| `replyCount?` / `lastReplyAt?` | number / string | **denormalized on the parent**, bumped transactionally by `replyInThread` |
| `mentions?` | string[] | normalized emails + `'channel'`/`'here'` sentinels |
| `attachments?` | Attachment[] | `storageKey` stripped from every realtime envelope (`stripAttachmentKeys`) |
| `forwardedFrom?` | ForwardedFrom | snapshot of the immediate source so attribution survives source edits/deletes and never leaks a source the destination viewer can't `canSee` (conversation.ts:125-131) |

### UserConversationState (`conversation.ts:149-171`)

| Field | Notes |
|---|---|
| `userEmail`, `conversationId` | composite key `${normalizedEmail}\|${conversationId}` |
| `starred?`, `muted?`, `notificationPref?` | sidebar/notification knobs; muted conversations still *count* unread — the UI decides the badge (chat-service.ts:52-57) |
| `lastReadAt?`, `lastReadMessageId?` | the read cursor + same-timestamp tiebreaker |
| `sectionId?` | custom sidebar section membership (null/absent = default group); a sectioned conversation shows *only* under its section |
| `hidden?` | "delete chat for me" — per-user sidebar removal; resurfaces on unread activity so nothing is silently lost |

**Invariant**: unread/mention counts are **derived** (`getUnreadSummary`) from this cursor + message history — never stored anywhere.

### Realtime envelope

`{v:1, type, id, ts, conversationId?, payload}` (events.ts:24-35). Versioned (`v:1` bumped only on breaking wire change); ids injected; message payloads storageKey-stripped; `conversation.deleted` snapshots recipients.

---

## 3. Application logic (`chat-service.ts`)

### Private helpers

- `eventMeta()` (L98-101): fresh `evt-` id + clock timestamp per envelope.
- `requireConversation` (L103-108): get-or-`NotFoundError` — the single lookup every mutating op uses.
- `assertCanManage` (L110-122): MVP channel-management authz — creator **or** any current member; a legacy channel with no `createdBy` and empty members (#general) is open to any signed-in user. "Tightened to createdBy/org-admin later."
- `assertCanDelete` (L429-438): **stricter** — only `createdBy` may hard-delete; a legacy channel with no recorded creator has no admin and *cannot be deleted*, so the workspace default is never nuked.

### Conversations

- `listConversations` (L124-130): repo-scoped list, sorted newest-created first (id tiebreak).
- `createChannel` (L132-161): validates name+creator; private channels seed the creator as sole member so `canSee` gates immediately; public start `[]` (= workspace); records `createdBy`, optional trimmed topic, `archivedAt: null`.
- `ensureDm` (L163-183): validates two distinct participants (self-DM rejected); id from `dmId` ⇒ **idempotent find-or-create**; members stored sorted.
- `ensureDefaultChannels` (L1108-1120): lazily seeds `channel:general` ("general", empty members) once — fixed id ⇒ idempotent.

### sendMessage (L185-228)

1. `sanitizeBody`; a message needs a body **or ≥1 attachment** (WhatsApp-style empty-caption photo/voice send, L197-203).
2. **Authorize the SENDER** via `canSee` (L204-210): the client supplies `conversationId` and DM ids are guessable (`dm:<a>|<b>`), so without this any signed-in user could inject into a private DM. Reads were already gated; writes are gated the same way.
3. Reject archived channels.
4. Build the message with spread-guarded optionals — a plain-text send stores **no** `format` key (stays legacy-shaped, L218-223); mentions computed by the *caller* via pure `parseMentions` (keeps roster IO out of the domain).
5. Persist → publish `message.created` (persist-then-publish ordering, L225-226).

### sendSystemMessage (L230-257) — the deliberate canSee bypass

Posts a lifecycle line as the reserved `'system'` sender ("🎧 Huddle started" / "Huddle ended …"). **Unlike `sendMessage` it does NOT gate on `canSee`** — and the rationale is load-bearing (doc L230-242):

- `system` is never a conversation member, yet these messages are the side effect of an *already-authorized* action: the huddle whose `conversationId` was `canSee`-checked for the real user when the ticket was minted.
- Without the bypass, a huddle in a **DM or private channel** could never post lifecycle messages, and because `HuddleService.startOrJoin` *awaits* the "started" post, the whole huddle failed to start there — only public channels (visible to everyone) worked. This was a shipped bug (see memory: huddle system-message canSee).
- The **sole caller** is webmail's internal huddle→chat bridge route, itself authenticated by `HUDDLE_CHAT_BRIDGE_SECRET` — so the bypass never widens a client-reachable surface.
- Still validates a non-empty body + that the conversation exists; the **archived check is intentionally skipped** so a channel archived mid-call can still record "Huddle ended" (L240-242).

### Reads

- `listMessages` (L259-266), `getConversation` (L268-270), `listThread` (L879-882) — repo passthroughs.
- `getMessageForViewer` (L272-285): message → its conversation → `canSee(viewer)`; returns `null` on missing message **or** unauthorized viewer — *never leaking existence*. This is the authorization seam the attachment serve route uses: a blob key is resolved **only** from a message the viewer may read, so a member can never name a blob outside their conversations.
- `subscribe` (L287-290): realtime port passthrough.

### Reactions (L292-346)

`addReaction`/`removeReaction` → `toggleReaction`: validates emoji, `canSee` gate, message-in-conversation check, then an **immutable rebuild** of the reactions map (drops an emoji key entirely when its set empties, L336-341); idempotent add; persists + publishes `reaction.updated`.

### Channel management (L348-455)

`updateChannel` (L350-364) centralizes: channel-only + `assertCanManage` + immutable patch + persist + `conversation.updated`. Built on it: `setTopic`, `setDescription`, `renameChannel` (non-empty), `archiveChannel`/`unarchiveChannel`.

- **`setVisibility` (L394-416)**: public→private **snapshots the current viewers into `memberEmails`** so nobody who could see the channel silently loses access — for a public channel every workspace user is a viewer, so it unions the caller-supplied roster with existing members + the actor (sorted set). No roster ⇒ existing members + actor. Private→public leaves members as join-tracking.
- **`deleteChannel` (L440-455)**: channel-only, `assertCanDelete` (creator = admin). Builds the `conversation.deleted` envelope **before** `repo.deleteConversation` (recipients snapshotted — the conversation can't be looked up afterward), then deletes, then publishes. DMs are not admin-deletable (no admin); use `setHidden`.

### Membership (L457-517)

`joinChannel` (public-only, idempotent), `addMembers` (Slack default: any member may add; normalized set-union), `removeMember`, `leaveChannel` (self-removal, no manage check, idempotent).

### Per-user state (L519-589)

`patchUserState` (L521-536) upserts immutably. `setStarred`/`setMuted`/`setNotificationPref` are ungated (own-state only); **`setHidden` (L562-578) is `canSee`-gated** so you can't poke state onto a conversation you can't access.

### Sidebar sections (L591-698)

`listSidebarSections` (normalized, order-sorted); `createSidebarSection` (validated name, `order = max+1`, id via injected `ids`); `renameSidebarSection`/`setSidebarSectionCollapsed` via `patchSidebarSection` (NotFound on unknown); `deleteSidebarSection` (L635-653) also **sweeps every UserConversationState pointing at the deleted section back to `sectionId: null`** — a dangling reference can never orphan a conversation out of the sidebar; `moveConversationToSection` (L655-673) validates a non-null target section belongs to *this* user (never a dangling membership).

### Read state & derived unread (L700-790)

- `markRead` (L702-721): `canSee` gate, cursor → now (+ optional `lastReadMessageId` tiebreaker). Idempotent.
- `markUnread` (L723-747): `canSee` + message-in-conversation check; sets the cursor to **1 ms before** the target message so `createdAt > lastReadAt` holds for it and everything after.
- `getUnreadSummary` (L749-784): for every visible conversation — `unread` = non-deleted messages from other senders after `lastReadAt`; `mentions` = the subset where `isMentioned` (direct @, or `channel`/`here` sentinels, L786-790); also derives `lastMessageAt`. Muted conversations still counted (UI decides). **Nothing persisted.** Note the cost: `listMessages` per conversation per call (see §8).

### Presence / typing (L792-831) — ephemeral

- `setTyping` (L794-806): `canSee`-gated (a stranger cannot leak typing into a private conversation), publishes a conversation-scoped `typing` envelope. Nothing persisted.
- `heartbeat` (L808-821): records the heartbeat; publishes `presence{online:true}` **only on the offline→online edge**. Offline is inferred client-side from heartbeat absence (a sweep publishing `online:false` is a documented later option).
- `isOnline`/`onlineEmails` (L823-831).

### Threads (L833-882)

`replyInThread` (L835-877): non-empty body; parent must exist and **not be soft-deleted** — bumping a deleted parent would re-persist the read-blanked body and clobber the retained-for-audit original (L850-852); `canSee` + not-archived; writes the reply (`threadParentId` set), then a new parent copy with `replyCount+1`/`lastReplyAt` (read→write immutable copy); publishes `message.created` for the reply.

### Edit / delete (L884-935)

- `editMessage` (L886-911): author-only; spread-guarded format — a text edit *clears* a prior `'html'` flag back to legacy shape (L903-905); sets `editedAt`; publishes `message.updated`.
- `deleteMessage` (L913-935): author-only soft delete. **`TODO(admin)` at L923**: "allow channel/org admins to delete others' messages once roles exist" — currently a non-author delete throws unconditionally. After persisting `deletedAt`, the published copy is **read back through the repo** so `normalizeMessage` blanks the body before it hits the wire (L931-933).

### Pins / Forward / Bookmarks (shared state)

- `updateSharedConversation` (L939-958): unlike `updateChannel` this authorizes with **`canSee` (any member)** and allows DMs — pins/bookmarks appear on DMs, whose two members are exactly who may mutate them.
- `pinMessage` (L960-980): message must exist in the conversation and not be deleted; append-dedupe (idempotent); publishes `conversation.updated` so a second client's header count updates. `unpinMessage` idempotent (L982-993). `listPinnedMessages` (L995-1010) skips unresolvable ids and deleted messages, oldest first.
- `forwardMessage` (L1012-1057): refuses deleted sources; the forwarder must `canSee` the **source** (can't reshare out of a private conversation — the same guessable-id risk) *and* the **destination** (not archived); an **empty note body is valid** (the forwarded card is the payload); snapshots the *immediate* source only (one attribution level; no deep re-forward chains); publishes to the destination.
- `addBookmark` (L1061-1088): non-empty label + `sanitizeBookmarkUrl`; archived rejected; scheme guard is the caller's job (UI `isSafeLinkUrl`). `removeBookmark` idempotent; `listBookmarks` in insertion order.

---

## 4. Ports & adapters

```
                    ┌────────────────────────────┐
   webmail actions ─►      ChatService           │  domain: conversation.ts / events.ts /
   SSE route ──────►  (application, pure logic)  │          sidebar-section.ts (pure)
                    └──────┬──────┬──────┬───────┘
             ChatRepo ◄────┘      │      └────► PresenceStore
                                  ▼
                            ChatRealtime
```

| Port | Production adapter | Test adapter |
|---|---|---|
| `ChatRepo` | `FileChatRepo` (file-store.ts:114) under `CHAT_STORE_DIR` | `InMemoryChatRepo` (in-memory.ts:59) |
| `ChatRealtime` | `InProcessChatRealtime` (in-memory.ts:174) — EventEmitter, per-process fan-out to every SSE subscriber of one Next.js node | same |
| `PresenceStore` | `InMemoryPresenceStore` (in-memory.ts:140), TTL 45 s | same, with `FakeClock` |
| `Clock` | `SystemClock` | `FakeClock` (chat.test.ts:31-42) |
| `IdGenerator` | **`RandomIds`** (webmail passes it: `apps/webmail/lib/platform.ts:401`) | `SequentialIds` |

Composition root: `createChat` (index.ts:33-51) with in-memory defaults; webmail overrides repo (`FileChatRepo(chatStoreDir)`), constructs presence explicitly as the single instance shared by SSE + actions (`apps/webmail/lib/platform.ts:376-403`). `chatStoreDir` = `CHAT_STORE_DIR` env, else `<IDENTITY_STORE_DIR>/chat`, else in-memory demo (platform.ts:376-384).

Cross-service seams: the huddle service reuses `canSee` through its own injected `Authz` port (never a chat import); `sendSystemMessage` is chat's single deliberate secret-gated entry for the huddle bridge.

---

## 5. Persistence ("DB") schema

`FileChatRepo` (file-store.ts:104-225) owns **four JSON array files + one sentinel** under `<CHAT_STORE_DIR>` (compose: shared `/data` volume; local: `<IDENTITY_STORE_DIR>/chat`). All writes are atomic temp+rename, mode 0600, serialized per file; readers re-hydrate on mtime change. `chat-store-version.json` (`{ "version": 2 }`, `CHAT_STORE_VERSION` file-store.ts:22) is written once on the first mutation (`ensureVersion` L136-153) so a real backfill can be gated later.

### `chat-conversations.json` — keyed by `id`

```json
{
  "id": "channel-3f6f2b1c-…",
  "kind": "channel",
  "name": "design",
  "memberEmails": ["ana@acme.com", "raj@acme.com"],
  "createdAt": "2026-07-01T09:00:00.000Z",
  "visibility": "private",
  "topic": "Q3 launch",
  "createdBy": "ana@acme.com",
  "archivedAt": null,
  "pinnedMessageIds": ["msg-77aa…"],
  "bookmarks": [{ "id": "bookmark-1c…", "url": "https://acme.com/docs", "label": "Docs" }]
}
```

A legacy row is just `{id, kind, name, memberEmails, createdAt}` — `normalizeConversation` fills the rest on read. The #general seed is `{"id":"channel:general","kind":"channel","name":"general","memberEmails":[],"createdAt":…}` (public by default, no `createdBy` ⇒ undeletable). A DM row: `{"id":"dm:a@acme.com|b@acme.com","kind":"dm","memberEmails":["a@acme.com","b@acme.com"],"createdAt":…}`.

### `chat-messages.json` — keyed by `id`

```json
{
  "id": "msg-9d31…",
  "conversationId": "channel:general",
  "senderEmail": "raj@acme.com",
  "body": "<p>ship it <strong>today</strong></p>",
  "createdAt": "2026-07-01T09:05:00.000Z",
  "format": "html",
  "reactions": { "👍": ["ana@acme.com"] },
  "editedAt": null,
  "deletedAt": null,
  "threadParentId": null,
  "replyCount": 2,
  "lastReplyAt": "2026-07-01T09:20:00.000Z",
  "mentions": ["ana@acme.com", "channel"],
  "attachments": [{
    "id": "att_a1b2…", "filename": "spec.pdf", "contentType": "application/pdf",
    "size": 48211, "storageKey": "att_blobkey…", "kind": "file"
  }],
  "forwardedFrom": { "messageId": "msg-11…", "conversationId": "dm:a@…|b@…", "senderEmail": "a@acme.com" }
}
```

Notes: a plain-text send stores **no** `format` key (spread-guarded, chat-service.ts:218-219); a soft-deleted row keeps its original `body` on disk (audit) but every read blanks it; `storageKey` lives only on disk/server — never in SSE envelopes or view models.

### `chat-user-state.json` — keyed by `` `${normalizeEmail(email)}|${conversationId}` `` (file-store.ts:125-128)

```json
{
  "userEmail": "raj@acme.com",
  "conversationId": "channel:general",
  "starred": true,
  "muted": false,
  "notificationPref": "mentions",
  "lastReadAt": "2026-07-01T09:21:14.312Z",
  "lastReadMessageId": "msg-9d31…",
  "sectionId": "section-4711…",
  "hidden": false
}
```

Unread/mention counts are **not here** — always derived.

### `chat-sidebar-sections.json` — keyed by normalized email; one row = the user's whole list

```json
{
  "userEmail": "raj@acme.com",
  "sections": [
    { "id": "section-4711…", "userEmail": "raj@acme.com", "name": "Team", "order": 0, "collapsed": false },
    { "id": "section-9x…",  "userEmail": "raj@acme.com", "name": "Projects", "order": 1, "collapsed": true }
  ]
}
```

### `chat-store-version.json`

```json
{ "version": 2 }
```

---

## 6. UI flow (`apps/webmail/`)

### Load

`app/mail/chats/page.tsx` (277 lines, `force-dynamic`) is the server loader (L149-277): `ensureSeeded` + `ensureDefaultChannels` → `listConversations(me)` → per-user state map → resolves the active id (`?c=` param, else first channel, else first conversation, L170-178) → **marks the active conversation read *before* deriving unread** so opening a channel clears its badge in the very first render (L180-188) → `getUnreadSummary` (L190-199) → sidebar sections → `ConversationVM`s (`toConversationVM` L37-81 — incl. `canDelete` = creator check L58-62, bookmark label fallback, sectionId) → active thread's last 100 top-level messages as `MessageVM` (`toMessageVM` L104-138 — carries `format` so HTML renders rich after refresh; deleted messages drop attachments) → org roster → presence seed (`onlineEmails`) → live-huddle badge via `getActiveHuddle` → renders `<ChatsView …/>` (L263-276) with `autoJoinHuddle={searchParams?.huddle === '1'}`.

### Client shell

`app/mail/chats/chats-view.tsx` (960 lines) owns the single SSE subscription (`realtime/use-chat-socket.ts` → `EventSource('/api/chats/stream')`, event union mirrored locally L10-18 of use-chat-socket) and routes envelopes to: `use-unread` (badges), `use-notifications` (desktop notifications), `use-typing` (typing lines + 25 s presence heartbeats), `use-presence` (online dots). It composes: `sidebar/workspace-sidebar.tsx` (+ section modals, people picker), `header/channel-header.tsx` (+ pinned panel, bookmarks bar, settings/notification/add-coworker modals), `thread/message-list.tsx` → `message-row.tsx` (reactions, actions, forward modal, image grid/lightbox, voice player), `thread/thread-panel.tsx` / `threads-view.tsx`, and `thread/composer.tsx`.

### Composer → send

`thread/composer.tsx` with `formatting-toolbar.tsx`/`composer-format.ts` (inline-mark markdown), `slash-menu.tsx` + `slash-commands.ts` ("/" commands incl. `/calendar` date mentions → `calendar-mention.tsx`), `mention-menu.tsx` + `mentions.ts` ("@" people mentions), `attach-menu.tsx` + `use-attachment-uploads.ts` + `use-voice-recorder.ts` (attachment drafts).

**Attachment upload-token flow** (the confused-deputy fix, end to end):
1. Client POSTs `multipart/form-data` to `/api/chats/attachments` (`app/api/chats/attachments/route.ts`): actor gate, pre-buffer Content-Length cap (26 MB, L21+36-39), **uploader must `canSee` the target conversation — 404, never 403, so existence is not probeable** (L53-56), per-category type/size caps, blob store mints the `att_…` key.
2. The route returns **only an opaque HMAC-signed token** binding `{storageKey, conversationId, uploader, filename, contentType, size, exp}` (`signUploadToken`, route L74-84; `lib/chat-upload-token.ts` — secret **must** be `CHAT_ATTACHMENT_TOKEN_SECRET` because Next bundles the route handler and the server action *separately*, so a module-random key differs between bundles and sends silently fail, chat-upload-token.ts:11-18; TTL 30 min).
3. `sendChatMessage` redeems the tokens via `buildAttachments` and rebuilds attachments from the **verified claims** — a client physically cannot name a blob it didn't upload for that conversation.
4. Serving: `/api/chats/attachments/[messageId]/[attachmentId]` resolves through **`getMessageForViewer`** (canSee-gated), reads the blob key only from the stored message, applies the mail-route hardening (derived Content-Type, dangerous types forced to download, sandboxing CSP, 404-on-every-miss).

**Send** (`app/mail/chats/actions.ts:162-193` `sendChatMessage`): actor gate → `buildAttachments` → `prepareBody` (L53-61: a `'markdown'` composer body is converted (`chatMarkdownToHtml`) then **sanitized at this trust boundary** (`sanitizeEmailHtml`) and stored `format:'html'`; mentions are parsed from the *plain-text source* so `@email` tokens survive) → `parseMentions` against the identity roster (L37-40) → `platform.chat.sendMessage` (publishes `message.created` to the hub) → `revalidatePath('/mail/chats')` → optional `/calendar` mention creates a calendar event + email reminder, whose failure **never fails the already-sent message** (L182-188). ~38 further actions cover reactions, edit/delete, pins, forward, bookmarks, thread replies, `listUserThreadsAction` (L528-575), channel management, membership, star/mute/pref/hidden, sections, `markReadAction`, `setTypingAction`, `heartbeatAction`.

### SSE delivery — per-recipient authorization

`app/api/chats/stream/route.ts` (178 lines): 401 without an actor; subscribes the connection to `platform.chat` and filters **per recipient** (L94-140):

- Conversation-scoped events: look up the conversation, deliver only if `canSee(conversation, me)` (guessable DM ids stay private); `typing` additionally never echoes to the typer (L130-134). A conversation-less non-presence event is dropped, not leaked (L119-125).
- `presence` (global): delivered only when the recipient **shares at least one visible conversation** with the subject (L52-62, 97-107) — online state never leaks to strangers; you always receive your own.
- `conversation.deleted`: delivered from the envelope's **snapshot** (`wasPublic` ⇒ everyone; else former members, L109-117) since the row is gone.
- Extras: initial presence snapshot on connect (L142-157), `: ping` heartbeat every 25 s (L17, 159), cleanup on abort/cancel (L80-90, 161-168).

### Client counters

`realtime/use-unread.ts` (235 lines): seeds from the server rollup, folds `message.created` incrementally (`onInbound` L198-223 — own/active/muted rules; mentions tracked silently even when muted), re-syncs to server truth whenever the seed changes (L121-128). Two loop guards are load-bearing: `markRead` rides a **ref** (L149-156) and `markActiveRead` has an **idempotence gate** (only calls the revalidating action when something is actually unread, L178-192) — without them the revalidate→re-render→effect cycle was the shipped "Maximum update depth exceeded" POST flood on `/mail/chats`. `use-typing.ts`: first-keystroke `setTyping(true)`, 3 s idle stop, 4 s remote auto-clear, 25 s presence heartbeat. `use-presence.ts`: online set from presence events, self always online.

### Deploy topology

Webmail (Next standalone) runs as the `webmail` compose service behind Caddy (`deploy/docker/caddy/Caddyfile`: `{$WEBMAIL_DOMAIN} → reverse_proxy webmail:3000`). Chat needs no extra ports: SSE rides 443. The realtime hub is in-process, so **all chat traffic must land on the single webmail node** (the documented NATS swap lifts this, §8). `CHAT_ATTACHMENT_TOKEN_SECRET`, `CHAT_STORE_DIR` (shared `/data` volume) are set in `deploy/compose/docker-compose*.yml`.

---

## 7. Tests & enforced invariants (`tests/unit/chat.test.ts`, 1265 lines)

| Block (lines) | Invariants pinned |
|---|---|
| domain L44-69 | `dmId` stable/order-independent/case-insensitive; `canSee` matrix (public channel = everyone, DM = members only). |
| service L71-137 | body trim; empty body/name rejected; `ensureDm` idempotent both orders; **a non-member cannot post into a guessable DM id** (L101-109); self-DM rejected; DM list scoping; idempotent #general seed. |
| **sendSystemMessage L139-189** | plain `sendMessage` as `'system'` is rejected in a DM/private channel (the exact pre-fix failure), while `sendSystemMessage` posts anyway; body trimmed; empty body/missing conversation rejected; publishes `message.created` so the lifecycle line appears live. |
| realtime L191-214 | envelope shape `{v:1, type, id, ts, conversationId}`; unsubscribe stops delivery. |
| back-compat L216-402 | legacy conversation/message rows normalize to correct defaults; soft-deleted body blanked; explicit `format:'html'` preserved; text sends store **no** format key; attachment kind defaulting is immutable (input untouched); empty-body-with-attachment allowed; `getMessageForViewer` member/non-member/missing; **realtime envelopes never contain `storageKey`** (JSON.stringify scan, L344-368); `isPublic/isMember/canSee` matrix; `parseMentions` emails/handles/sentinels de-duped, strangers dropped. |
| reactions L404-422 | toggle on/off, idempotent add, empty-set key pruning, `reaction.updated` published. |
| channel mgmt L424-482 | rename/topic/archive publish `conversation.updated`; **`setVisibility` public→private snapshots roster+actor into members and gates immediately** (L445-457); join idempotent/public-only; add/remove/leave. |
| edit+delete L484-500 | author-only edit/delete; soft delete blanks body. |
| threads L502-520 | reply bumps `replyCount`/`lastReplyAt`; `topLevelOnly` excludes replies. |
| read state L522-623 | unread counts only others' messages after the cursor; markRead zeroes; mentions ⊆ unread incl. sentinels; `markUnread` re-counts from a message; muted still counts; markRead canSee-gated; deleted messages excluded. |
| typing L625-647 | scoped envelope; non-member rejected. |
| presence L649-688 | heartbeat publishes once on the offline→online edge only; TTL boundary at exactly 45 000 ms (44 999 online, +2 offline). |
| FileChatRepo L703-818 | restart survival; `limit` = most recent N; absent files = empty; **hand-written legacy JSON loads with normalized defaults** (L751-791); user-state round-trip + `{version: 2}` sentinel content asserted (L807-809). |
| sections L820-931 | name validation/cap; per-user isolation (case-insensitive owner); rename/collapse NotFound; move + null-move; foreign/ghost section rejected; **delete sweeps sectionId on every affected state row** (L901-911); delete idempotent; disk round-trip. |
| pins L933-995 | any-member (not author-only) pin; idempotent pin/unpin; canSee gate; deleted/unknown refused; publishes `conversation.updated`. |
| forwarding L997-1074 | snapshot attribution; empty note ok; **source** and **destination** canSee gates; deleted refused; `message.created` scoped to the destination. |
| bookmarks L1076-1157 | URL sanitizing (https-prefix bare hosts); label/url validation; idempotent remove; canSee gate; publishes; **pins+bookmarks survive a restart on the conversation record** (L1144-1156). |
| **RandomIds L1159-1186** | the section-1 restart-collision regression: fresh service over the SAME repo must mint distinct section ids and distinct channel ids. |
| delete/hide L1188-1265 | creator hard-delete removes messages + user-state and publishes a member-snapshot `conversation.deleted`; non-creator refused; DM refused; legacy no-admin channel refused; `setHidden` per-user + canSee-gated; on-disk cascade verified via a fresh repo. |

---

## 8. Risks / gaps

1. **`TODO(admin)` — non-author delete** (`chat-service.ts:923`): only the author can delete a message; channel/org-admin moderation is pending an identity roles model. Same MVP looseness in `assertCanManage` (any member may rename/archive/re-visibility a channel, L110-115) — flagged in-code for tightening to createdBy/org-admin.
2. **`getUnreadSummary` / `listUserThreadsAction` scale linearly.** The rollup loads *every message of every visible conversation* per call (chat-service.ts:755-784) and runs on every page render; `listUserThreadsAction` (`apps/webmail/app/mail/chats/actions.ts:528-575`) scans 200 top-level messages per conversation and fetches each thread to test participation ("deliberately simple", L522-526). Fine for file-store scale; a Postgres repo needs indexed counts.
3. **Revalidate-loop protection is discipline-only.** The `use-unread` fix (ref + idempotence gate, use-unread.ts:149-192) prevents the mark-read→refresh loop, but nothing structurally stops the next hook from putting a revalidating action into effect deps — it's a convention enforced by comments and one regression memory, not a lint rule.
4. **Single-process realtime.** `InProcessChatRealtime` + in-memory presence fan out only within one Next node; horizontal scale (or SSE on a second process) silently partitions delivery. The NATS/Redis swap is designed into the ports (`repositories.ts:53-76`) but is the deferred Phase-11 work.
5. **Derived-unread freshness across tabs** relies on live increments + server re-seed on revalidation (use-unread.ts:121-128); a read performed in another tab only reconciles on the next server render.
6. **`FileChatRepo` single-writer assumption** (file-store.ts:31-33): mtime reload gives cross-process *reads*, but two writer processes would clobber each other's write chains — safe today only because webmail is the sole chat writer (huddle-sfu writes chat exclusively through the webmail bridge route).
7. **Default `SequentialIds` in `createChat`** (index.ts:47): safe defaults for tests, but any new composition that persists without overriding ids re-opens the restart-collision bug; only the webmail composition and the regression test guard it.

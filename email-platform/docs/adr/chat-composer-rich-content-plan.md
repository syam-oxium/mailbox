# Chat Composer, Rich Content & Canvases — Implementation Plan

**Status:** Proposed
**Scope:** 8 features extending the shipped Threadmail chat (Phases 1–3)
**Extends:** [`chat-slack-parity-and-huddles-architecture.md`](./chat-slack-parity-and-huddles-architecture.md) — this plan concretizes and reslots that ADR's **Phase 4 (attachments)** and threads new work up to (and one stage past) its **Phase 5 (WebSocket hub + huddles)**.
**Constraint (project-wide):** No paid third-party services. Free / self-hostable OSS only.

---

## 1. Executive summary

Threadmail chat is live through **Phases 1–3**: Slack-parity channels/DMs, reactions, channel management, threads, unread/mentions, typing/presence — all over **SSE + server actions**, with WebSocket deferred to **Phase 5 (huddles)**. This plan adds **eight composer / rich-content / collaboration features** on top of that shipped base:

1. **Rich-text messages + hide-formatting toggle**
2. **@mention autocomplete**
3. **#channel tagging**
4. **Document / file attachments**
5. **Text snippets** (code blocks with syntax highlighting)
6. **Scheduled messages** (send later)
7. **Canvases** (collaborative block documents)
8. **Attaching a canvas** to a channel / message

**Strategy: reuse first.** Almost every feature decorates infrastructure that already exists rather than building anew:

- `ChatMessage` **already** carries `attachments?: Attachment[]` and `mentions?: string[]`; `parseMentions(body, roster)` already drives the Phase-2 notification path. We add **at most one optional discriminant field** (`format`) and **extend `Attachment` additively** (a `kind` union) — every legacy JSON row keeps loading with zero migration.
- The full-featured **`RichTextEditor`** (`packages/ui`, already used by webmail mail-compose + signatures) becomes the chat composer with three additive props. Its `sanitizeEmailHtml` sanitizer becomes the single trust boundary for all HTML.
- The **`AttachmentBlobStore`** (`platform.blobs`) + the `/api/images` upload and mail's `/api/attachments/[messageId]/[attachmentId]` serve route are cloned for chat — no new blob abstraction.
- The **calendar reminder pattern** (`scheduleReminders`/`dueReminders`/`fireDueReminders`) is mirrored for scheduled messages.

**Free OSS picks:** `lowlight` + `highlight.js` (syntax highlighting, MIT); **Yjs** (CRDT, MIT) + **TipTap/ProseMirror** (editor, MIT) + `y-prosemirror` + `@tiptap/extension-collaboration(-cursor)` + `TaskList` for canvases; **`y-websocket`** (MIT) held in reserve as a fallback transport container.

**Deploy posture:** no new container is required for any feature except the optional canvas live-collab fallback. The scheduled-message sweeper rides the Phase-1 custom `server.mjs`; blobs/NATS/Redis are already in compose; canvas live-collab (v1) rides the Phase-5 chat WS hub.

**The one back-compat item that needs care** is the message body → HTML migration (§7). It is handled by an additive `format` discriminant so legacy plain-text messages keep rendering unchanged.

---

## 2. Cross-cutting decisions (read first)

These bind every feature below; each feature references them instead of re-litigating.

### D1 — Body storage: add `format`, reuse `body` (do NOT add `bodyHtml`)
`ChatMessage.body` stays the single body column. Add one optional discriminant:

```ts
// services/chat/src/domain/conversation.ts — additive, back-compat
export type MessageFormat = 'text' | 'html';
export interface ChatMessage {
  // ...existing...
  body: string;            // text OR sanitized HTML depending on `format`
  format?: MessageFormat;  // undefined => 'text' (every legacy row)
}
```

Rationale for reusing `body` over a parallel `bodyHtml?`:
- **Legacy rows already deserialize correctly** — `format === undefined` means "this string is plain text", which is exactly what every existing row is. `normalizeMessage` fills the default (`format: raw.format ?? 'text'`), matching the existing `reactions ?? {}` pattern. No dual-field ambiguity.
- **A single body column** keeps `sanitizeBody`, soft-delete blanking, edit, thread-reply snippet slicing, and search all operating on one field.
- The only cost — "is this string text or HTML?" — is answered by one explicit flag, never inferred by sniffing for `<`.

### D2 — HTML is sanitized at the trust boundary (server action), stored already-safe
`sendChatMessage` / `editMessage` / `replyInThread` run `sanitizeEmailHtml` (`packages/ui/src/lib/sanitize-html.ts`) on any `format:'html'` body **before** `platform.chat.sendMessage`. The domain never sees raw HTML; storage is always render-safe. Never trust the client's `format` flag alone — sanitize whenever it claims html. We **re-sanitize on render** as defense-in-depth (cheap, deterministic, same function).

### D3 — Mentions / channel refs parse from a plaintext projection, not raw HTML
`parseMentions` is regex-over-text and must keep working. HTML bodies carry mentions/channels as chips (`<span data-mention>` / `<a data-channel>`); a helper `htmlToMentionText(html)` derives a canonical text projection (`@email`, `@channel`, `@here`) in the action layer and feeds **that** to the unchanged `parseMentions`. The domain parser is untouched.

### D4 — Blob reuse: one upload route; `Attachment.storageKey` already exists
Chat's `Attachment` already has `storageKey`, `contentType`, `size`, `filename`, `width/height`. We reuse `platform.blobs` (`AttachmentBlobStore`, wired in `apps/webmail/lib/platform.ts`) and clone the `/api/images` upload + the mail serve-route pattern. **Field-name caveat:** mail's `Attachment` uses `blobId`; chat's uses `storageKey` — both point at the same store. Keep the chat serve route reading `storageKey`.

### D5 — Sanitizer allowlist extension is shared and additive
Features 2/3/5 need `data-mention`, `data-channel`, snippet attributes, and a relative `?c=` internal href to survive `sanitizeEmailHtml`. Extend the allowlist **once**, with tests, in `packages/ui/src/lib/sanitize-html.ts`. The same sanitizer serves webmail mail — the additions are inert for mail (no chat writes those attrs into email). Each new attribute gets a value-validation rule (email regex, `^(channel|dm):...$`, etc.); no blanket `data-*`.

### D6 — Scheduler reuses the calendar reminder pattern
The dispatcher mirrors `CalendarService.scheduleReminders` / `fireDueReminders` / `dueReminders` / `markReminderFired` and the calendar file-store's `putReminder` / `dueReminders`. **The calendar sweeper currently has no interval caller** — we introduce the single-node in-process sweeper here, and it can later host the calendar one too (a bonus, not a dependency).

### D7 — Authz is always `canSee` — one invariant, no new security model
Every read/write/serve/relay path gates on `canSee(userEmail, conversationId)` (the same invariant chat delivery and huddles use). Canvas standalone documents gate on owner + explicit share list. Attachment/canvas serve routes return **404 (not 403)** on authz failure so existence is never leaked.

---

## 3. Feature designs

### Feature 1 — Rich-text messages + hide-formatting toggle

**Data-model delta.** `ChatMessage.format?: MessageFormat` (D1). `normalizeMessage` defaults it to `'text'`. No other field. Legacy plain-text rows render via the existing soft-renderer.

**Service / action surface.**
- `SendMessageOptions` gains `format?: MessageFormat`; `sendMessage` threads it onto the stored message, spread-guarded like `mentions`: `...(opts?.format === 'html' ? { format: 'html' } : {})`.
- `editMessage` / `replyInThread` accept the same optional `format`.
- **`sanitizeBody` caveat:** it does `body.trim()` and rejects empty; for HTML, `<p><br></p>` is "empty" but not whitespace. Add a domain helper `isBlankHtml(html)` (strip tags → trim → empty?) used by the action layer before calling the service; the service keeps its simple `sanitizeBody` for the text path.
- **Action layer (`actions.ts`):**
  ```ts
  export async function sendChatMessage(conversationId, body, opts?: { format?: MessageFormat }) {
    // ...getActor()...
    let stored = body, mentionSource = body;
    if (opts?.format === 'html') {
      stored = sanitizeEmailHtml(body);                 // D2 — sanitize at boundary
      if (isBlankHtml(stored)) return { ok:false, message:'a message needs a body' };
      mentionSource = htmlToMentionText(stored);        // D3 — plaintext projection
    }
    const mentions = parseMentions(mentionSource, await loadRoster());
    await platform.chat.sendMessage(conversationId, platform.owner, stored,
      { mentions, ...(opts?.format ? { format: opts.format } : {}) });
  }
  ```

**UI (co-located under `app/mail/chats/thread/`).**
- **`composer.tsx`** — swap the bare `Textarea` for `@email-platform/ui`'s `RichTextEditor` in rich mode. The editor already mirrors HTML into a hidden input, supports the sanitizer-safe toolbar (bold/italic/underline/strike, headings, lists, quote, code, link), and supports `imageUploadUrl` (reused for Feature 4 inline images). Three **additive** props on the shared component:
  - `toolbarHidden?: boolean` — wrap the `role="toolbar"` render in `{!toolbarHidden && (...)}`. Chat defaults `true` (an "Aa" `Button` toggles local `showToolbar`); mail passes `false` (no behavior change). The bubble toolbar (selection-only) may stay or be gated by the same flag.
  - `onSubmit?: () => void` — when set, the contentEditable `onKeyDown` calls it on `Enter && !shiftKey` (preventDefault); Shift+Enter falls through to a newline. Chat passes `onSubmit={submit}`; mail leaves it unset.
  - `mode: 'text' | 'rich'` local composer state (default `'rich'`) — `'text'` uses the current `Textarea` verbatim and omits `format`, giving a trivial fallback if contentEditable misbehaves.
- **`message-row.tsx`** — split the render path on `message.format`:
  - `format !== 'html'` → **unchanged** `renderBody()` soft-renderer (XSS-safe React nodes) — legacy + text messages untouched.
  - `format === 'html'` → `dangerouslySetInnerHTML={{ __html: sanitizeEmailHtml(message.body) }}` in a `.prose-email` container (re-sanitize on render, D2). Chips styled via CSS on `[data-mention]` / `[data-channel]`.
  - Inline-edit for html messages reuses `RichTextEditor` with `initialHtml={message.body}`.

**Free OSS:** none new (reuses `RichTextEditor` + `sanitizeEmailHtml`).

**Roadmap slot:** **Phase 4a** — the substrate the others decorate. No deploy change.

---

### Feature 2 — @mention autocomplete

**Data-model delta.** None. `ChatMessage.mentions?: string[]` already exists and drives `getUnreadSummary → isMentioned`. We only change how the composer produces the tokens `parseMentions` reads.

**Token format (survives editor + sanitizer).**
```html
<span data-mention="ada@corp.com" class="tm-mention">@Ada Lovelace</span>
```
- **Plaintext projection (D3):** `htmlToMentionText` replaces each `[data-mention="X"]` subtree with `@X` (the email) and `data-mention="channel"|"here"` with `@channel`/`@here`, then feeds the unchanged `parseMentions` (its `MENTION_TOKEN` regex already matches `@email` and the `channel`/`here` sentinels). Zero domain change.
- **Sanitizer (D5):** `span` is already allowed; add `data-mention` to `ALLOWED_ATTRS` with a validation rule — value must be `channel`, `here`, or a valid email, else the attribute is dropped. `class` stays un-allowlisted (style via the `[data-mention]` attribute selector).

**Service / action surface.** No new service method — `@channel`/`@here` already resolve in `parseMentions` and are honored by `isMentioned`. Add read-only `listMentionCandidatesAction(conversationId)` returning `{ email, displayName }[]` + the two specials, filtered to users who `canSee` the conversation (so a private channel doesn't leak the org). Roster comes from `platform.identity.service.listUsers()` via the existing `loadRoster`.

**UI.**
- **`thread/mention-menu.tsx`** — controlled typeahead popover.
- **`thread/use-token-autocomplete.ts`** — shared hook watching the contentEditable for a trigger char at a word boundary, capturing the query, positioning the popover at the caret rect (`getBoundingClientRect` of the range — the technique the editor's bubble toolbar already uses). Selection inserts the chip span and collapses after it. Keyboard: ↑/↓ move, Enter/Tab accept, Esc dismiss; `@channel`/`@here` pinned on top. **The same hook is reused by Feature 3**, parameterized by trigger char + candidate source.

**Free OSS:** none new.

**Roadmap slot:** **Phase 4b** — depends on 4a; reuses the Phase-2 notification path entirely.

---

### Feature 3 — #channel tagging

**Data-model delta.** None required for MVP — the reference lives inline in the HTML body.

**Token format.**
```html
<a data-channel="channel:eng" href="?c=channel:eng" class="tm-channel">#engineering</a>
```
- Clicking routes to `?c=<id>` (the chats view already keys the open conversation off `?c=`). A delegated click handler in `message-row.tsx` on `[data-channel]` calls `router.push('?c='+id)` for a soft nav.
- **Sanitizer (D5):** `a` is already allowed; add `data-channel` to `ALLOWED_ATTRS` (validate `^(channel|dm):[\w:@|.-]+$`). `href="?c=..."` is **relative**, which `isSafeUrl` already permits (it only blocks `javascript:`/`vbscript:`/non-image `data:`); the existing `a`-tag rule appends `rel="noopener noreferrer nofollow"` (harmless).

**Service / action surface.** Read-only `listChannelCandidatesAction(query)` → channels the signed-in user `canSee` (reuse `platform.chat.listConversations(platform.owner)`, which already filters by `canSee`), kind `channel`, non-archived, name-prefix match. **No write path** — a `#ref` is presentational + a nav link; it does **not** notify the channel (that's `@channel`, Feature 2).

**UI.** Reuse **`use-token-autocomplete.ts`** with trigger `#` and the channel candidate source; render via `channel-menu.tsx` (or a shared `token-menu.tsx` with an icon slot). `message-row.tsx` styles `[data-channel]` and wires the delegated soft-nav click.

**Free OSS:** none new.

**Roadmap slot:** **Phase 4b**, alongside @mention — same hook, reasonable to ship in one PR.

---

### Feature 4 — Document / file attachments

This concretizes the ADR's existing **Phase 4 ("Attachments in chat")**, reslotted as **4c**.

**Data-model delta.** `ChatMessage.attachments?: Attachment[]` **already exists** (`id, filename, contentType, size, storageKey, width?, height?`). `sendMessage` already accepts `opts.attachments`. No delta.

**Service / action surface.**
- **New upload route `app/api/chats/attachments/route.ts`** — clone of `app/api/images/route.ts` with:
  - Wider explicit `ALLOWED_UPLOAD_TYPES` allowlist (pdf, common office types, text, zip, images) — never a blanket accept.
  - Higher cap aligned with mail's `MAX_ATTACHMENT_BYTES = 25 MB`.
  - `getActor()` gate + `ensureSeeded()`.
  - Stores via `platform.blobs.put(bytes, { contentType, filename })`; returns `{ id, storageKey, filename, contentType, size }` (the returned `stored.id` is the `storageKey`).
- **New serve route `app/api/chats/attachments/[messageId]/[attachmentId]/route.ts`** — clone of mail's serve route, which already implements every control we need, **plus** a `canSee` check (chat has channel/DM visibility mail lacks): look up `message.conversationId → getConversation → canSee`, return **404** on failure (D7). Retains `decideServing` inline/attachment logic, `DANGEROUS_INLINE → octet-stream`, PDF-top-level → download, `X-Content-Type-Options: nosniff`, restrictive CSP, `Cross-Origin-Resource-Policy: same-origin`, `Referrer-Policy: no-referrer`. Reads bytes via `platform.blobs.get(meta.storageKey)` (**`storageKey`**, not mail's `blobId`).
- `sendChatMessage` gains `attachments?: Attachment[]`, validated (max count, each with a known `storageKey`) and passed through.

**UI.**
- **`composer.tsx`** — paperclip / "+" `Button` opening the OS file picker + **drag-drop** onto the composer surface. Each file POSTs to `/api/chats/attachments`; returned `Attachment`s collect into local state with progress (reuse the editor's `uploading`/`uploadError` status-bar pattern). Attachments ride alongside the body on submit; composer clears both. **Inline images** flow through the editor's existing `imageUploadUrl` → `/api/images` (they land as `<img>` in the HTML body); **documents** go through the new attachments route + `attachments[]`. Two distinct paths, both reusing existing infra.
- **`thread/attachment-card.tsx`** — type icon (by `contentType`), `filename`, human size, download link `.../[attachmentId]?download=1`. Image attachments render an inline thumbnail (using `width/height`) linking to the full serve URL. Rendered by `message-row.tsx` below the body when `attachments.length > 0`.

**Free OSS:** none new (blob store already wired for mail).

**Roadmap slot:** **Phase 4c** — replaces the ADR's monolithic "Phase 4 Attachments." Independently shippable; no deploy change.

---

### Feature 5 — Text snippets

**Data-model delta — model a snippet as a content attachment, not a new message column.** Extend `Attachment` with an optional discriminated shape so the existing `attachments?: Attachment[]` array carries snippets with **zero new message field**:

```ts
// services/chat/src/domain/conversation.ts
export type AttachmentKind = 'file' | 'snippet' | 'canvas';
export interface Attachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  storageKey?: string;        // now optional: absent for small inline snippets / canvas refs
  width?: number; height?: number;
  // NEW — all optional; a legacy/file attachment leaves these undefined.
  kind?: AttachmentKind;      // undefined => 'file'
  title?: string;
  language?: string;          // 'auto' | 'typescript' | 'python' | ...
  content?: string;           // INLINE snippet body when small
  wrap?: boolean;
}
```
> **Note:** this is the same `Attachment` union that Feature 8 extends with `kind:'canvas'`. Define the `kind` union once; Features 5 and 8 add their variants. Back-compat: `kind === undefined → 'file'` (set in `normalizeMessage`'s attachment mapping); `storageKey` becoming optional is safe because every existing row has it.

**Storage policy (small vs large).** Snippet `content` is stored **inline** in `Attachment.content` when `size ≤ SNIPPET_INLINE_MAX` (~16 KB, keeping the messages JSON lean for the single-writer file store). Above that, write bytes to `platform.blobs`, set `storageKey`, leave `content` undefined; the Feature-4 serve route streams it (snippets are `text/*` → `decideServing` forces `attachment`, safe). The renderer fetches large-snippet content lazily on expand.

**Service / action surface.** No new service method — snippets flow through `sendMessage`'s existing `attachments`. `createSnippetAction(conversationId, { title, language, content, wrap, accompanyingMessage })`:
- Validates `content` non-empty, `language` in an allowlist (or `'auto'`), size cap.
- Builds one `Attachment{ kind:'snippet', ... }` (inline or blob per policy), `contentType:'text/plain'`, `filename: title || 'snippet.<ext>'`, `size: bytelength`.
- Calls `sendChatMessage(conversationId, accompanyingMessage ?? '', { attachments:[snippet], format })`. Empty body must be allowed **iff** attachments exist — a small `sendMessage` tweak: `if (!clean && (opts?.attachments?.length ?? 0) === 0) throw ...`.

**UI.**
- **`thread/create-snippet-modal.tsx`** — Title (optional), Language `<select>` (auto default), monospaced textarea with line-number gutter, Wrap toggle, optional accompanying message. Opened from the composer "+" menu; structural template = `create-channel-modal.tsx`.
- **`thread/snippet-card.tsx`** — header (title/language/copy/expand/download), highlighted code block, collapsed to N lines with expand, honoring `wrap`. Rendered by `message-row.tsx`.

**Free OSS — recommend `lowlight` + `highlight.js` common subset (MIT).**
- **highlight.js / lowlight:** MIT, pure-JS, **runtime** highlighting; register only ~15 common languages (`highlight.js/lib/core` + per-language imports, ~30–60 KB gzipped). Fits "render arbitrary user-pasted code in the browser" with no build step. Use **`lowlight`** (hast output) so we highlight to safe React nodes / a sanitizer-friendly tree — consistent with the codebase's XSS-safe posture. Auto-detect via `highlightAuto` bounded to the registered subset.
- **Shiki:** best-looking (TextMate grammars) but ships heavy WASM/grammar JSON and is build-time-oriented — overkill for a chat card. **Reject for MVP.**
- Highlighting runs **client-side only**; the stored `content` is plain source, never highlighted HTML.

**Roadmap slot:** **Phase 4d** — depends on 4c (shares the attachment model + serve route for large snippets). `lowlight` is the only new package.

---

### Feature 6 — Scheduled messages (send later)

**Data-model delta — a new durable store, NOT a `ChatMessage`.** A scheduled message is a *pending intent*, not a posted message — keep it out of `chat-messages.json` so `listMessages`/unread/threads never see it. New domain type + a new keyed JSON file mirroring `FileChatRepo`'s `JsonKeyedStore`:

```ts
// services/chat/src/domain/scheduled.ts
export interface ScheduledMessage {
  id: string;
  conversationId: string;
  senderEmail: string;         // normalized
  body: string;                // ALREADY sanitized if html (D2) — stored render-safe
  format?: MessageFormat;
  mentions?: string[];         // precomputed at schedule time
  attachments?: Attachment[];  // blobs already uploaded; refs held
  scheduledFor: string;        // ISO
  createdAt: string;
  sentAt?: string | null;      // set when dispatched — idempotency marker
  canceledAt?: string | null;
  lastError?: string;          // set on a failed dispatch attempt (retryable)
}
```

New file `chat-scheduled.json` keyed by `id`; new `ChatRepo` methods (cohesive with the existing repo, mirroring the calendar reminder store):
```ts
saveScheduled(m): Promise<void>;
getScheduled(id): Promise<ScheduledMessage | null>;
listScheduledFor(userEmail): Promise<ScheduledMessage[]>;  // UI list
dueScheduled(now: Date): Promise<ScheduledMessage[]>;      // sentAt==null && canceledAt==null && scheduledFor<=now
```
Implement in `FileChatRepo` (new `JsonKeyedStore<ScheduledMessage>`) and `InMemoryChatRepo` — direct analogs of calendar's `putReminder`/`dueReminders`.

**Service surface (mirrors calendar reminder methods, D6).**
```ts
scheduleMessage(conversationId, senderEmail, body, scheduledFor, opts?): Promise<ScheduledMessage>
  // validate canSee + not archived (same guards as sendMessage); scheduledFor must be future; persist. NO realtime publish.
listScheduled(userEmail): Promise<ScheduledMessage[]>
rescheduleMessage(id, senderEmail, scheduledFor): Promise<ScheduledMessage>  // author-only
cancelScheduledMessage(id, senderEmail): Promise<void>                        // author-only; set canceledAt
dispatchDue(now?): Promise<number>                                           // sweeper entrypoint
```

**`dispatchDue` (idempotent, claim-then-act).**
```ts
async dispatchDue(): Promise<number> {
  const due = await repo.dueScheduled(clock.now());
  let sent = 0;
  for (const s of due) {
    const conv = await repo.getConversation(s.conversationId);
    if (!conv || !canSee(conv, s.senderEmail) || conv.archivedAt) {         // re-check at fire time
      await repo.saveScheduled({ ...s, canceledAt: clock.now().toISOString(),
        lastError: 'conversation unavailable at fire time' });
      continue;
    }
    const claimed = { ...s, sentAt: clock.now().toISOString() };
    await repo.saveScheduled(claimed);                                       // CLAIM before send (at-most-once)
    try {
      await this.sendMessage(s.conversationId, s.senderEmail, s.body,
        { mentions: s.mentions, format: s.format, attachments: s.attachments });
      sent += 1;
    } catch (err) {
      await repo.saveScheduled({ ...s, sentAt: null, lastError: String(err) }); // un-claim for retry
    }
  }
  return sent;
}
```
- **Idempotency / no double-send:** `sentAt` is the guard — `dueScheduled` excludes anything with `sentAt != null`. We set `sentAt` **before** `sendMessage`, so a crash mid-send leaves it claimed (at-most-once, favoring "don't double-post"); a failed send explicitly un-claims. Standard claim-then-act on a durable store; survives restart because the store is durable JSON. *(Optional hardening: give the emitted `ChatMessage` a deterministic id derived from the scheduled id, or record `sentMessageId`, to be idempotent even across a crash between "message written" and "row marked sent.")*
- **Authorization:** schedule/reschedule/cancel are author-only (sender == `platform.owner`); dispatch re-validates `canSee` at fire time.

**The dispatcher (single-node in-process sweeper).**
- **New `apps/webmail/lib/chat-scheduler.ts`** — a module-singleton `setInterval` (every 15–30 s) calling `platform.chat.dispatchDue()`, started once from the Phase-1 custom `server.mjs` (guarded by a `globalThis.__tmChatSweeper` flag so Next's dev double-mount / multiple route evals don't start two timers).
- **Survives restart:** the store is durable; on boot the first sweep picks up any `scheduledFor <= now` missed while down. Always a scan of the durable store — never in-memory per-message timers. This **also fixes the currently-uncalled calendar `fireDueReminders`** (same sweeper can invoke it — a bonus).
- **Multi-node caveat (documented, deferred):** with >1 webmail replica, two sweepers race. MVP is single-node on the Hostinger VPS → one sweeper, fine. When scaling (ADR Phase 11): a **Redis `SET NX PX` leader lease** (smallest change, Redis already in compose) or **NATS JetStream** delayed/scheduled consumer (heavier, the "proper" distributed answer, NATS already in compose). Mirrors the ADR's "`InProcessChatRealtime` now, `NatsChatRealtime` later" seam. Note it; don't build it now.

**UI.**
- **`composer.tsx`** — split Send into primary Send + a caret `DropdownMenu` with "Schedule for later" → **`thread/schedule-message-modal.tsx`**: Date + Time + timezone (default browser tz), quick presets ("Tomorrow 9am", "Monday morning"). Confirm → `scheduleMessageAction(...)` (sanitizes html + parses mentions exactly like `sendChatMessage`).
- **`thread/scheduled-drawer.tsx`** — lists the user's pending scheduled messages via `listScheduledAction()`, each with reschedule / cancel / "send now"; per-conversation grouping; `scheduledFor` in local tz.
- **Actions:** `scheduleMessageAction`, `listScheduledAction`, `rescheduleMessageAction`, `cancelScheduledMessageAction`, `sendScheduledNowAction` — all `getActor()`-gated, actor = `platform.owner`.

**Free OSS:** none new (durable JSON store + in-process interval).

**Roadmap slot:** **Phase 4e** — depends on 4a (rich/sanitized body); benefits from 4c/4d (to schedule attachment/snippet-bearing messages — blobs uploaded at schedule time, refs held). The sweeper is new infra but small and reuses the calendar pattern.

---

### Feature 7 — Canvases (collaborative documents)

**What a Canvas is.** A durable, channel-scoped (or standalone) **collaborative block document**: a tree of blocks — headings, paragraphs, bullet/ordered lists, **to-do checklists**, quotes, code, dividers, links, images, and **embeds** (canvas-in-canvas or a message permalink). Editable by multiple channel members simultaneously, with **autosave** and (from v1) **live presence cursors**. It is **not** a message — it is a first-class document referenced *from* a message or pinned *to* a channel.

**Two representations (critical).** Every canvas has:
- **CRDT state** — the authoritative editable document (a Yjs binary update log). Editors mutate this.
- **Rendered snapshot** — a sanitized HTML + plaintext projection regenerated on every save. Powers the embed-card preview, read-only viewing without loading the CRDT runtime, full-text search, and notification excerpts. Never edited directly; always derived from the CRDT.

**Permission model = channel membership.** Reuse `canSee` verbatim (D7). Standalone canvas = owner + explicit share list. No new security model.

**Collaborative-editing engine.**
- **CRDT: Yjs (MIT)** — pure JS/TS, zero native deps, runs identically in browser and Node. Chosen over OT because: (1) offline / flaky-mobile edits merge cleanly with no conflict UI; (2) the sync server can be **"dumb"** — it relays and persists opaque binary updates and never understands document semantics, which lets **v0 ship with no realtime server at all** (autosave over server actions) and upgrade transport later without touching the model; (3) it matches our incremental infra — the document model can be correct *before* the WS transport exists. OT's only real edge (smaller deltas, server single-source-of-truth) doesn't outweigh those given our single-VPS staged rollout.
- **Editor: TipTap (ProseMirror, MIT)** with `@tiptap/extension-collaboration` + `@tiptap/extension-collaboration-cursor` + `y-prosemirror`. React-friendly, extension-based; first-party official Yjs binding; `TaskList`/`TaskItem` for **checklists**, `Heading`/`BulletList`/`CodeBlockLowlight` for the rest; full serialization control so the **HTML snapshot reuses `sanitizeEmailHtml`**. BlockNote (MIT) is a viable fallback for free block-drag UX, but TipTap keeps us on one editor philosophy and one sanitizer. **Do NOT reuse the existing `RichTextEditor` for the canvas surface** — it is a `contentEditable` with an imperative `execCommand` toolbar; binding Yjs to it would mean reimplementing a document model. `RichTextEditor` stays for mail-compose/signatures **and** the chat composer (Feature 1); TipTap is a distinct editor used **only** for the canvas surface.

**Document model → blocks mapping.** `Y.Doc` is the canvas; `y-prosemirror` binds a shared `Y.XmlFragment` (`doc.getXmlFragment('prosemirror')`) to the TipTap tree. Each block is an `XmlElement`; text runs are `Y.Text` with marks. Concurrent edits to different blocks never conflict; concurrent edits to the same paragraph merge char-by-char. Checklist `checked` is a node attribute → stored as a Yjs attribute → toggling is itself a collaborative op. Title = a short `Y.Text` (`doc.getText('title')`); cover = a `Y.Map` (`doc.getMap('meta')`). **Awareness** (`y-protocols/awareness`) carries ephemeral cursor/selection/`{name,color,email}` — **out-of-band, never persisted** — which is exactly why v0 can skip it and v1 can add it with no data migration.

**Real-time transport — staged.**
- **v0 — interim autosave, no live co-edit (ships BEFORE the WS).** The TipTap+Yjs editor runs entirely client-side. On mutation, debounce + `Y.encodeStateAsUpdate(doc)` → POST via server action `saveCanvas(canvasId, update, snapshotHtml)`; server merges (load stored state → `Y.applyUpdate` → persist) and stores the sanitized HTML/plaintext snapshot. On open, the action returns the stored binary; the client `Y.applyUpdate`s and hydrates. **Soft single-editor guard:** an optimistic **advisory lease** (short-TTL `{userEmail, expiresAt}` per `canvasId`, refreshed on save) — a second user opens **read-only** with an honest banner ("Alice is editing — live editing coming with the update"). Even with the lease, **saves merge (CRDT) rather than overwrite**, so a stale save never loses data; the lease just prevents thrash. Canvases are fully usable / autosaved / shareable / embeddable with **no new container**, multi-user serialized to one live editor.
- **v1 — live multi-cursor via the WS (depends on Phase 5).** **Recommendation: ride the Phase-5 chat WS hub** (`/api/chats/ws`) with a thin custom Yjs provider: subscribe to a `canvas:{id}` room, send updates as `canvas.update` frames and awareness as `canvas.awareness` frames; the hub relays to authorized room members and over NATS to other nodes, and periodically triggers server-side persistence. This reuses the exact ticket auth + `canSee` invariant the ADR already commits to, avoids a second public WSS endpoint + duplicate auth handshake, and reuses the NATS fan-out seam. Multi-cursor presence via Yjs Awareness + `@tiptap/extension-collaboration-cursor`; the single-editor lease is removed. **The only thing v1 changes is the transport provider** — document model, persistence, snapshot, and embed card are unchanged from v0.
  - **Fallback if Phase 5 slips:** stand up the dedicated **`y-websocket` container** (MIT, its own Caddy `wss://<host>/canvas/ws` route, no chat-WS dependency) as a stopgap, then migrate to the hub later. Kept in reserve; not built by default. **Keep media (huddle SFU/mediasoup) and document/chat WS separate** — canvas sync has no in-process transport coupling, so it belongs on the chat hub, not the SFU.

**Persistence — new `services/canvas` (hexagonal, mirrors `services/chat`).** New free-standing `@email-platform/canvas` under `services/canvas/src/{domain,ports,adapters,application}`:
- **Domain:** `Canvas { id, conversationId?, ownerEmail, title, createdAt, updatedAt, lastEditedBy, coverMeta }`. Yjs state + HTML snapshot are opaque blobs alongside the metadata, not domain-modeled fields.
- **Ports:** `CanvasRepo` (metadata CRUD + list-by-conversation); `CanvasStateStore` (`loadState`/`saveState` [merge] / `loadSnapshot`/`saveSnapshot`); `CanvasAuthz` (thin port delegating to `ChatService.canSee`).
- **Adapters (v0, all on `/data`, free, no DB):** `FileCanvasRepo` (durable JSON on `/data/canvas/meta`, the `FileChatRepo` pattern); `FileCanvasStateStore` (encoded Yjs binary at `/data/canvas/state/{id}.ydoc` + `{id}.html` + `{id}.txt`). **Alternative considered:** `y-leveldb` (MIT) for incremental append/compaction — **defer to v1/v2** when high-frequency WS updates make full-state rewrites wasteful; structure `CanvasStateStore` so the swap is one adapter.
- **Snapshot generation:** on save, project `Y.Doc → ProseMirror JSON → HTML`, run through the **existing `sanitizeEmailHtml`**, store HTML + derived plaintext.
- **Images inside a canvas:** reuse the existing `/api/images` → `AttachmentBlobStore` → `/api/images/[id]` path; canvas image blocks store the returned id/URL. **No new blob store.**

**Free OSS:** Yjs, y-prosemirror, TipTap + collaboration/collaboration-cursor/TaskList, ProseMirror, y-protocols Awareness (all MIT); `y-websocket` (MIT, fallback only); `y-leveldb` (MIT, v2 optional). `lowlight` (from Feature 5) powers `CodeBlockLowlight`.

**Roadmap slot:** **canvas-v0** (after Phase 4, no Phase-5 dependency) → **canvas-v1** (depends on Phase 5 WS) → **canvas-v2** (polish).

---

### Feature 8 — Attaching a canvas

**Data-model delta — `Attachment` becomes a discriminated union (additive).** Same union introduced in Feature 5; add the `canvas` variant:

```ts
// services/chat/src/domain/conversation.ts
export type Attachment = FileAttachment | SnippetAttachment | CanvasAttachment;
// FileAttachment   { kind:'file',   id, filename, contentType, size, storageKey, width?, height? }  // today's shape + kind
// SnippetAttachment{ kind:'snippet', ... }                                                           // Feature 5
// CanvasAttachment { kind:'canvas', canvasId, title }
```
The normalizer sets `kind:'file'` when absent → **zero migration** (matches the ADR's "optional fields only / old JSON rows keep loading" rule).

**Rendering & interaction.**
- A `kind:'canvas'` attachment renders a **canvas card** in `message-row.tsx` (`@email-platform/ui`): cover swatch/emoji, title, "Edited <relative time> by <name>", a snapshot excerpt. Clicking opens the **canvas panel** — a right-side slide-over reusing the existing `thread-panel.tsx` pattern (expandable to full width). Renders the TipTap editor if the user `canSee` and holds/acquires the edit lease (v0) or joins the live room (v1); otherwise the read-only HTML snapshot.
- **Channel "Canvas" tab** (the ADR already flags a Canvas affordance on the channel header) — lists canvases attached/pinned to that channel via `CanvasRepo.listByConversation`. "Pin to channel" = a canvas whose `conversationId` is set and that appears here; distinct from a per-message reference.
- **Permissions (D7):** creating, editing, and even *seeing* a canvas card gate on `canSee`; a canvas card in an unseen channel is never delivered (same delivery filter as messages). Standalone canvases gate on owner + share list.

**Attach flows.**
- **Attach existing** → "+"/canvas menu in the composer → pick from this channel's canvases (or search) → inserts a `CanvasAttachment` on the sent message.
- **Attach new** → "Create canvas" → creates an empty `Canvas` bound to `conversationId`, opens the panel to edit, drops a `CanvasAttachment` card into the composer/message.

**Free OSS:** none beyond Feature 7's set.

**Roadmap slot:** ships with **canvas-v0** (the card + attach flow are transport-agnostic).

---

## 4. Merged phased roadmap

Slotted into the existing chat/huddle roadmap. **Ship order: 4a → 4b → 4c → 4d → 4e → (Phase 5 huddle WS) → canvas-v1.** canvas-v0 lands after 4c and before Phase 5. Every 4x phase is independently shippable; none needs a new container.

| Phase | Feature(s) | Scope (new/changed services · routes · UI) | Deploy | Effort | Depends on |
|---|---|---|---|---|---|
| **4a** | 1 — Rich composer + hide toggle | `ChatMessage.format` + `normalizeMessage` default; `RichTextEditor` in chat (props `toolbarHidden`/`onSubmit`); html render path in `message-row`; `sendChatMessage` sanitize-at-boundary. **UI:** `composer`, `message-row`. | none | S–M | Phase 3 |
| **4b** | 2 + 3 — @mention & #channel autocomplete | `data-mention`/`data-channel` sanitizer allowlist + validation; `htmlToMentionText`; `listMention/ChannelCandidatesAction`. **UI:** `use-token-autocomplete`, `mention-menu`, `channel-menu`. Reuses Phase-2 notification path. | none | S | 4a |
| **4c** | 4 — Document attachments (*replaces ADR Phase 4*) | New `api/chats/attachments` upload + `[messageId]/[attachmentId]` serve route (`canSee`-gated, `storageKey`); `sendChatMessage` `attachments`. **UI:** `attachment-card`, composer drag-drop. | none | S–M | 4a |
| **4d** | 5 — Text snippets | `Attachment` `kind` union (`snippet`); inline-vs-blob storage policy; `createSnippetAction`; empty-body-with-attachment tweak. **UI:** `create-snippet-modal`, `snippet-card`. | +`lowlight` dep | M | 4c |
| **4e** | 6 — Scheduled messages | New `scheduled.ts` domain + `chat-scheduled.json` store + `ChatRepo` methods; `scheduleMessage`/`dispatchDue` service; in-process sweeper in `server.mjs` (also fixes calendar reminders). **UI:** `schedule-message-modal`, `scheduled-drawer`. | sweeper in existing custom server | M | 4a (+4c/4d optional) |
| **canvas-v0** | 7 + 8 — Canvases (autosave) | New `services/canvas` (hexagonal) + `FileCanvasRepo`/`FileCanvasStateStore` on `/data`; TipTap+Yjs editor (headings/lists/**checklists**/code/quote/links/images via `/api/images`); autosave server action + `sanitizeEmailHtml` snapshot; soft single-editor lease + CRDT-merge-on-save; `Attachment` `kind:'canvas'`; canvas card + panel (reuse `thread-panel`); channel Canvas tab; `canSee` authz. | **No new container.** | L | 4c (attachment union); **no Phase-5 dependency** |
| **Phase 5** | *(existing ADR)* WebSocket hub + huddles | ADR-owned. Introduces `/api/chats/ws`, ticket auth, NATS fan-out. | WS hub (ADR) | — | ADR Phase 4/prior |
| **canvas-v1** | 7 — Live collab | Swap autosave transport for a live Yjs provider over the Phase-5 chat WS hub (`canvas.update`/`canvas.awareness`, `canvas:{id}` rooms, ticket + per-frame `canSee`, NATS fan-out); multi-cursor via Awareness + `collaboration-cursor`; remove the lease. **Only the transport provider changes.** | Rides existing chat WS + NATS (fallback: one `y-websocket` container). | M–L | **Phase 5 WS** |
| **canvas-v2** | 7 — Polish | Embeds (canvas-in-canvas, message permalink), richer covers, inline preview expansion, full-text search over plaintext snapshots, optional `y-leveldb` state store. | Optional `y-leveldb`. | M | canvas-v1 |

**Net new third-party code across the whole plan:** `lowlight`/`highlight.js` (MIT) + the Yjs/TipTap family (all MIT) — satisfies the no-paid-services constraint. The only optional new container is the `y-websocket` fallback, used only if Phase 5 slips.

---

## 5. Reuse map, risks & open decisions

### Reuse ledger (what we do NOT rebuild)
| Feature | Existing asset leveraged |
|---|---|
| 1 Rich formatting | `RichTextEditor` (toolbar/bubble/image-upload/hidden-input mirroring) + `sanitizeEmailHtml` — 3 additive props |
| 2 @mention | `parseMentions` (unchanged, fed a plaintext projection) + Phase-2 `isMentioned`/`getUnreadSummary` + `listUsers()` roster |
| 3 #channel | `?c=` routing already in the chats view; `listConversations` already `canSee`-filtered; `isSafeUrl` already permits relative hrefs |
| 4 Attachments | `platform.blobs` (`AttachmentBlobStore`) + `/api/images` upload + mail's serve route (cloned, `canSee`-gated) |
| 5 Snippets | Existing `attachments[]` array + Feature-4 serve route; `lowlight` for client-side highlighting |
| 6 Scheduling | `CalendarService` reminder methods + calendar file-store `putReminder`/`dueReminders`; the new sweeper is the interval caller calendar also lacks |
| 7 Canvas | `sanitizeEmailHtml` (snapshot), `/api/images` (canvas images), `canSee` (authz), `FileChatRepo` pattern (`services/canvas` adapters), Phase-5 WS + NATS (v1 transport) |
| 8 Attach canvas | `message-row.tsx` render + `thread-panel.tsx` slide-over + channel header Canvas affordance; `Attachment` union (shared with Feature 5) |
| All | `getActor()` + `platform.owner` sender + `revalidateChats()` + `loadRoster()` action conventions |

### Risks
- **HTML-in-body XSS** — mitigated by sanitize-at-boundary (D2) **and** re-sanitize-on-render, one shared sanitizer with tests (D5). *(Medium → Low with tests.)*
- **Sanitizer allowlist drift affecting mail** — the same `sanitizeEmailHtml` serves webmail; additions are inert for mail, but require a test asserting mail output is unchanged. *(Low.)*
- **Scheduled-message double-send / lost-on-restart** — claim-then-act on a durable store (`sentAt` before send); single-node sweeper on boot resumes. Multi-node race is documented and deferred to a Redis lease / JetStream. *(Low single-node; Medium if scaled before mitigation.)*
- **Canvas full-state autosave clobber (v0)** — CRDT-merge-on-save means no data loss even under a stale save; the advisory lease only prevents thrash. *(Low.)*
- **canvas-v1 blocks on Phase 5** — mitigated by making v0 fully useful standalone and confining v1's change to the transport provider; `y-websocket` container is the stopgap if Phase 5 slips. *(Medium schedule risk, low technical risk.)*
- **Bundle size** (TipTap + Yjs + lowlight) — canvas editor is code-split / lazily loaded on panel open; lowlight registers only a curated language subset. *(Low.)*

### Open decisions to confirm with the user
1. **Body-as-HTML migration (§7):** confirm the additive `format` discriminant on `body` (vs a parallel `bodyHtml`). *(Recommended: `format`.)*
2. **Syntax highlighter:** `lowlight` + `highlight.js` common subset (recommended) vs Shiki (rejected for MVP bundle cost).
3. **Canvas editor:** TipTap/ProseMirror (recommended, one sanitizer, official Yjs binding) vs BlockNote (free block-drag UX).
4. **Canvas v1 transport:** ride the Phase-5 chat WS hub (recommended) vs a dedicated `y-websocket` container. Confirm we do **not** stand up a second WS endpoint by default.
5. **Scheduled-message multi-node path (future):** Redis leader lease (recommended first step) vs NATS JetStream — no action now, just confirm the intended escalation.
6. **Canvas state store:** `FileCanvasStateStore` full-blob for v0/v1 (recommended) with `y-leveldb` deferred to v2 — confirm.

---

## 6. Deployment summary (single Hostinger VPS, Docker + Caddy)

- **4a–4d:** no deploy change — blob store, sanitizer, and editor already in the webmail image.
- **4e:** the scheduled-message sweeper is an in-process `setInterval` started from the **existing Phase-1 custom `server.mjs`** — no new container. Reuses the durable `/data` volume.
- **canvas-v0:** no new container — server actions + `/data/canvas`.
- **canvas-v1:** no new container under the recommended path (rides the Phase-5 chat WS hub already fronted by Caddy; NATS fan-out reuses the huddle subject seam). Fallback only: one small `y-websocket` container behind a Caddy `reverse_proxy` WS route — coexists cleanly with the huddle SFU because it is a separate concern on a separate route. Media (SFU) and document/chat WS stay separate.
- **Sync-socket security (v1):** short-lived signed ticket minted by a webmail server action, verified by the hub; on room join and **on every frame** the hub enforces `canSee` (or the standalone share check); update payloads are opaque bytes but authz is per-frame, not join-only; per-connection rate limiting on update frames.

---

## 7. Back-compat note — message body → HTML migration (the one item needing care)

This is the single migration-sensitive change. It is handled by an **additive optional discriminant**, not a schema rewrite:

- `ChatMessage.format?: MessageFormat` is optional. Every **legacy row has `format === undefined`**, which `normalizeMessage` interprets as `'text'` — so legacy plain-text messages keep rendering through the existing XSS-safe `renderBody()` soft-renderer **with no migration and no behavior change**.
- New rich messages set `format: 'html'` and store already-sanitized HTML (D2); only those take the `dangerouslySetInnerHTML` + re-sanitize render path.
- `body` remains the single body column (D1), so soft-delete blanking, edit, thread-reply slicing, and search are unaffected.
- The `Attachment` `kind` union (Features 5/8) follows the same rule: absent `kind` → `'file'`, so every existing attachment row loads unchanged.

**Net:** no data migration is required; the discriminant defaults make every pre-existing row correct on read. This is the one place to keep tests explicit — a legacy plain-text row and a legacy file attachment must both round-trip and render exactly as before.

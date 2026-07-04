# ADR: Threadmail Chat (Slack-Parity) + Self-Hosted Free Huddles/Video Architecture

**Status:** Proposed
**Date:** 2026-07-03
**Owners:** Lead architect (Threadmail platform)
**Scope:** Evolve the shipped `services/chat` (`@email-platform/chat`) into Slack-parity messaging, and add self-hosted, 100%-free real-time huddles (audio/video/screen-share). Every change here is **additive** and builds on what already ships — nothing working is replaced.

---

## 1. Executive Summary

We are evolving Threadmail's already-functional Chats into full **Slack-parity messaging** (reactions, threads, channel management, public/private channels, membership, read state, mentions, notifications, typing/presence, attachments) and adding **self-hosted, completely free real-time huddles** (1:1 and group audio/video, screen share, noise suppression, virtual backgrounds, captions).

**The hard constraint:** all audio/video is **free and self-hosted** — no Twilio/Agora/Daily/LiveKit-cloud/Zoom/Vonage. Every media component is open-source and self-hostable: **mediasoup** (SFU, ISC), **coturn** (STUN/TURN, BSD), and browser-native WASM/WebGL for the flashy client features (RNNoise noise suppression, MediaPipe backgrounds, Web Speech captions). The overwhelming majority of "huddle" features run entirely in the browser at **zero server cost**; the server does only signaling, RTP forwarding, and authorization.

**How it builds on today.** The current stack — Next.js 14 App Router webmail, hexagonal `services/chat`, durable `FileChatRepo` (JSON on `/data/chat`), `InProcessChatRealtime` (globalThis EventEmitter), and the one-way SSE route `/api/chats/stream` — stays intact. We extend the domain with **optional fields only** (old JSON rows keep loading via lazy normalizers), add ~20 `ChatService` methods through existing ports, and upgrade realtime from one-way SSE to a **bidirectional authenticated WebSocket hub** (`/api/chats/ws`) carrying typed events. SSE remains as a read-only fallback. The same WS hub becomes the **signaling channel** for huddles. Fan-out scales out later by swapping `InProcessChatRealtime` for a `NatsChatRealtime` adapter — **NATS and Redis already exist** in `deploy/compose/docker-compose.yml`. Authorization for both chat delivery and huddle room entry reuses the existing `canSee(conversation, userEmail)` invariant, so no new security model is introduced. Media (mediasoup + coturn) deploys as two new containers on the single Hostinger VPS behind Caddy, with media flowing directly to published UDP ports (Caddy fronts only the WSS signaling + UI).

---

## 2. Target UX

### 2.1 Slack-parity chat

The existing two-pane shell (`apps/webmail/app/mail/chats/`) evolves into a full workspace:

- **Sidebar** (beige-white canvas, Instrument Serif headings), sections in order: **Starred → Channels → Direct messages → Threads**. Each row shows unread/mention state: mention = filled accent count pill, unread = bold name + dot, muted = greyed with no pill.
- **Create channel** flow: 2-step modal — name (prefixed `#`, live slug validation) → visibility (Public / Private) → Create.
- **Channel header:** `# name` + click-to-edit topic + member count + **Huddle** button + Canvas (flagged later).
- **Message rows:** consecutive-by-sender grouping, hover action bar (react / reply-in-thread / edit / delete / copy-link), reaction chips (`emoji count`, click toggles own reaction), `@mention` autocomplete in composer, attachments with image thumbs.
- **Threads:** right-docked panel showing parent + replies with its own composer; parent row shows "N replies".
- **Notifications:** in-app toasts always; Web Notifications (desktop) when window hidden and message is a DM / mention / `pref === 'all'`, respecting mute + per-channel prefs.
- **Membership:** "Add coworkers" (existing org users), join/leave public channels, invite Member/Guest (later, via identity provisioning).

### 2.2 Huddles

- **Start a huddle** from the channel/DM header → mini dock panel (bottom-left) or full-screen tile grid.
- **Controls:** mic mute, camera on/off, audio-only mode, hide self-view, present a screen, ephemeral emoji reactions, background blur/virtual background, "Enhance voice" (noise suppression), captions (overlay or side-by-side), themes.
- **Every huddle has a thread:** starting a huddle posts a system message ("🎧 Huddle started") that becomes the thread root; all in-huddle chat is normal `ChatMessage`s threaded under it, and the thread persists forever after the huddle ends.

---

## 3. Chat Architecture

> Extends `services/chat`. Domain stays pure (no IO/clock/randomness); the service owns clock/ids/authorization; adapters do IO. Every mutation is an **immutable update** (`{...old, field}`) — never mutate in place.

### 3.1 Data model evolution (additive, backward-compatible)

**Compatibility rules:**
- **Only add optional fields** to `Conversation`/`ChatMessage`. Missing keys deserialize as `undefined` → treated as defaults. No migration script is *required*; a lazy pure normalizer fills defaults on read.
- **New cross-cutting concerns get new stores**, not new columns on the hot `chat-conversations.json`. Per-user state is a separate keyed file.
- **Reactions/threads live on the message** (naturally message-scoped, already loaded with history).
- A `chat-store-version.json` sentinel (`{ version: 2 }`) enables a real backfill later if ever needed.

**Conversation (extended):**

```ts
export type ConversationKind = 'channel' | 'dm';
export type ChannelVisibility = 'public' | 'private';

export interface Conversation {
  id: string;
  kind: ConversationKind;
  name?: string;
  memberEmails: string[];   // UNCHANGED: channel members (empty = whole workspace) or the 2 DM peers
  createdAt: string;

  // NEW — all optional; absence = legacy defaults
  visibility?: ChannelVisibility;   // undefined => 'public' (matches "empty members = everyone")
  topic?: string;
  description?: string;
  purpose?: string;
  createdBy?: string;               // normalized creator email; undefined for legacy #general
  archivedAt?: string | null;
}
```

**Visibility ↔ `memberEmails` rule (keeps `canSee` correct):**

| Case | `visibility` | `memberEmails` | `canSee` |
|---|---|---|---|
| Legacy public (#general) | `undefined` | `[]` | everyone |
| Explicit public | `'public'` | `[]` or listed (join tracking) | everyone |
| Private | `'private'` | explicit list | members only |

We split "can see" from "is a member" so public channels can still track who *joined* (drives sidebar + notification fan-out) without breaking the existing empty-member-public behavior:

```ts
// domain/conversation.ts — extend, do NOT rewrite the working canSee semantics
export function isPublic(c: Conversation): boolean {
  return c.kind === 'channel' && (c.visibility ?? 'public') === 'public';
}
export function canSee(c: Conversation, userEmail: string): boolean {
  const me = normalizeEmail(userEmail);
  if (isPublic(c)) return true;                                 // public channels visible to all
  return c.memberEmails.some((m) => normalizeEmail(m) === me);  // private/DM = membership gate
}
export function isMember(c: Conversation, userEmail: string): boolean {
  const me = normalizeEmail(userEmail);
  return c.memberEmails.some((m) => normalizeEmail(m) === me);
}
```

**ChatMessage (extended):**

```ts
export interface Attachment {
  id: string; filename: string; contentType: string; size: number;
  storageKey: string;               // reuse AttachmentBlobStore (S3 prod / file local) — same as mail
  width?: number; height?: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderEmail: string;
  body: string;
  createdAt: string;

  // NEW — all optional
  reactions?: Record<string, string[]>;  // emoji -> normalized emails
  editedAt?: string | null;
  deletedAt?: string | null;             // soft delete; body blanked on read, kept for audit
  threadParentId?: string | null;        // set = reply; null/undefined = top-level
  replyCount?: number;                   // denormalized on the PARENT
  lastReplyAt?: string;                  // denormalized on the parent
  mentions?: string[];                   // normalized emails + 'channel'/'here' sentinels
  attachments?: Attachment[];
}
```

- Threads stored **in the same `chat-messages.json`** — a reply is a normal message with `threadParentId` set. `listMessages` gains `opts.topLevelOnly` to exclude replies from the channel timeline; add `listThread(parentId)`.
- `replyCount`/`lastReplyAt` on the parent are updated transactionally in `replyInThread` (read parent → write new copy — immutable).
- Pure `normalizeMessage()`/`normalizeConversation()` fill defaults on read.

**Per-user state (NEW store `chat-user-state.json`, key `${email}|${conversationId}`):**

```ts
export type NotificationPref = 'all' | 'mentions' | 'none';

export interface UserConversationState {
  userEmail: string;            // normalized
  conversationId: string;
  starred?: boolean;
  muted?: boolean;
  notificationPref?: NotificationPref;
  lastReadAt?: string;
  lastReadMessageId?: string;   // tiebreaker for same timestamp
}
```

Unread/mention counts are **derived, not stored**: `unread = count(messages in conv where createdAt > lastReadAt && sender != me)`, `mentions = subset where me ∈ mentions`. Computed at load, maintained incrementally client-side from realtime events.

**Store layout on `/data/chat`:**

```
/data/chat/
  chat-conversations.json   # existing — now carries optional visibility/topic/etc.
  chat-messages.json        # existing — now carries optional reactions/threadParentId/etc.
  chat-user-state.json      # NEW — keyed by `${email}|${conversationId}`
  chat-store-version.json   # NEW — { version: 2 } sentinel
```

Presence/typing are **ephemeral** — never persisted (in-memory `PresenceStore`, Redis TTL adapter later).

### 3.2 ChatService API additions

New ports (widened):

```ts
export interface ChatRepo {
  // ...existing 6 methods unchanged...
  listMessages(conversationId: string, limit?: number, opts?: { topLevelOnly?: boolean }): Promise<ChatMessage[]>;
  listThread(parentId: string, limit?: number): Promise<ChatMessage[]>;
  getMessage(id: string): Promise<ChatMessage | null>;
  getUserState(email: string, conversationId: string): Promise<UserConversationState | null>;
  saveUserState(state: UserConversationState): Promise<void>;
  listUserStates(email: string): Promise<UserConversationState[]>;
}

// Widened from carrying ChatMessage to carrying a typed EVENT (see §3.3)
export interface ChatRealtime {
  publish(event: ChatEventEnvelope): void;
  subscribe(listener: (event: ChatEventEnvelope) => void): () => void;
}

// NEW ephemeral port — presence/typing (never persisted)
export interface PresenceStore {
  setOnline(email: string, connId: string): void;
  setOffline(email: string, connId: string): void;
  status(email: string): 'online' | 'away' | 'offline';
  onlineEmails(): string[];
}
```

> The `ChatRealtime` signature change is an internal breaking change to the package. Today `sendMessage` calls `realtime.publish(message)`; we wrap to `realtime.publish({ type: 'message.created', payload: { message }, ... })`. Both in-process and NATS adapters implement the widened port. The SSE route maps typed events back to `data:` frames.

Method signatures (grouped):

```ts
class ChatService {
  // Reactions
  addReaction(conversationId, messageId, emoji, userEmail): Promise<ChatMessage>;
  removeReaction(conversationId, messageId, emoji, userEmail): Promise<ChatMessage>;

  // Channel management
  createChannel(name, creatorEmail, opts?: { visibility?; topic? }): Promise<Conversation>; // back-compat: opts optional
  setTopic(conversationId, topic, actorEmail): Promise<Conversation>;
  setDescription(conversationId, description, actorEmail): Promise<Conversation>;
  renameChannel(conversationId, name, actorEmail): Promise<Conversation>;
  setVisibility(conversationId, visibility, actorEmail): Promise<Conversation>; // public→private snapshots viewers into memberEmails
  archiveChannel(conversationId, actorEmail): Promise<Conversation>;
  unarchiveChannel(conversationId, actorEmail): Promise<Conversation>;

  // Membership
  joinChannel(conversationId, userEmail): Promise<Conversation>;    // public only, idempotent
  addMembers(conversationId, emails, actorEmail): Promise<Conversation>;
  removeMember(conversationId, email, actorEmail): Promise<Conversation>;
  leaveChannel(conversationId, userEmail): Promise<Conversation>;

  // Starring / mute / prefs
  setStarred(conversationId, userEmail, starred): Promise<UserConversationState>;
  setMuted(conversationId, userEmail, muted): Promise<UserConversationState>;
  setNotificationPref(conversationId, userEmail, pref): Promise<UserConversationState>;

  // Read state / mentions
  markRead(conversationId, userEmail, upToMessageId?): Promise<UserConversationState>;
  markUnread(conversationId, userEmail, fromMessageId): Promise<UserConversationState>;
  getUnreadSummary(userEmail): Promise<UnreadSummary[]>;

  // Threads
  replyInThread(parentId, senderEmail, body): Promise<ChatMessage>;
  listThread(parentId, limit?): Promise<ChatMessage[]>;

  // Edit / delete
  editMessage(messageId, senderEmail, body): Promise<ChatMessage>;   // author only
  deleteMessage(messageId, actorEmail): Promise<ChatMessage>;        // author or admin; soft delete

  // sendMessage (extended, back-compat): parses mentions → message.mentions; publishes 'message.created'
  sendMessage(conversationId, senderEmail, body, opts?: { attachments?: Attachment[] }): Promise<ChatMessage>;
}
```

**Authorization matrix:**

| Operation | Who may act |
|---|---|
| send / react / reply / mark read | any `canSee` member |
| rename / topic / visibility / archive / removeMember | `createdBy` or org admin (MVP: `createdBy` or any member; tighten later) |
| addMembers | any member (Slack default) |
| join | anyone, public channels only |
| edit / delete own message | author |
| delete others' message | channel/org admin |

**Mention detection** — pure `parseMentions(body, roster)` extracts `@email`/`@handle` (roster from `identity.listUsers()`, injected so domain stays pure) + `@channel`/`@here` sentinels; stored on `message.mentions` at send time.

### 3.3 Realtime layer decision: SSE → WebSocket hub

**Decision: upgrade to a single authenticated WebSocket hub per user (`/api/chats/ws`) carrying typed events both directions; keep SSE as read-only fallback.**

Rationale: chat needs client→server signals (typing, presence heartbeat, mark-read) and huddles need bidirectional SDP/ICE exchange — both impossible over one-way SSE without chatty POST-per-event. One WS connection subsumes messages, reactions, typing, presence, read receipts, notifications, and **huddle signaling**.

> **Next.js App Router note:** route handlers don't own the WS upgrade. Mount a small `ws` server on the same Node HTTP server (custom `server.mjs` wrapping `next()`) at path `/api/chats/ws`, authenticating with the `ep_webmail_session` cookie via `SessionStore.verify` (same check as `getActor`). Reuse the shared `platform.chat` hub — no second source of truth. **Key invariant preserved:** the realtime hub is one shared instance so the WS route and the send server action publish/subscribe to the same emitter.

**Event envelope:**

```ts
export interface ChatEventEnvelope<T = unknown> {
  v: 1;
  type: ChatEventType;
  id: string;              // dedupe / ack
  ts: string;              // ISO server time
  conversationId?: string; // scope for authorization/fan-out
  payload: T;
}
```

**Server→client events:** `hello` (bootstraps presence + unreadSummary), `message.created|updated|deleted`, `reaction.updated`, `thread.reply`, `typing`, `presence`, `read`, `conversation.updated`, `unread`, `error`.

**Client→server events:** `subscribe`, `typing.start|stop`, `presence.heartbeat`, `read`, `ping`.

**Write path stays transactional:** durable mutations (send, react, edit, membership) go through **server actions** (existing pattern) which persist then `publish`; the WS is the delivery + ephemeral-signal channel. Optimistic UI + id-dedupe retained. We never trust the socket for authorization-sensitive writes.

**Delivery authorization:** every outbound event is filtered per-connection exactly like SSE today — resolve `event.conversationId` → `getConversation` → `canSee(conv, connEmail)`. Presence/typing additionally require a shared conversation. This preserves the property that guessable DM ids can't leak messages.

**Coexistence & scale-out:**

```
                 ┌──────────── webmail Node process ────────────┐
 Browser ─wss──▶ │  WS hub (/api/chats/ws) ─┐                    │
 Browser ─sse──▶ │  SSE route (/stream)     ├─▶ platform.chat.subscribe(hub)
 server action ─▶│  ChatService.publish ────┘        ▲           │
                 └───────────────────────────────────┼───────────┘
                          ChatRealtime adapter: InProcessChatRealtime (today)
                                                 NatsChatRealtime      (scale-out)
```

Config-only swap in `lib/platform.ts buildShared()`, mirroring how blob storage picks S3 vs file:

```ts
const realtime =
  process.env.CHAT_REALTIME === 'nats'
    ? new NatsChatRealtime(process.env.NATS_URL!)
    : new InProcessChatRealtime();
const cht = createChat({ realtime, ...(chatRepo ? { repo: chatRepo } : {}) });
```

Multi-replica: `NatsChatRealtime.publish → nats.publish('chat.events', envelope)`; presence uses **Redis** (`presence:{email}` set of connIds, EXPIRE on heartbeat). NATS + Redis are already in compose.

### 3.4 Notifications

- **Unread/mention model** (§3.1): derived from `UserConversationState` + message counts, delivered in `hello` and as server props, maintained incrementally from `message.created` events (auto-read for the active conversation). Muted convs never raise a badge/desktop notification; mentions tracked silently (subtle dot).
- **Web Notifications API:** prompt only on explicit gesture (settings toggle / first send), never on load. Fire `new Notification(title, { body, tag: conversationId, icon })` when window hidden **and** (DM, or mention, or `pref === 'all'`), respecting mute + per-channel pref. `tag` collapses repeats; click focuses tab → `?c=<id>`. In-app toast (`@email-platform/ui`) always shows for the active tab.

### 3.5 UI / component structure

Decompose the current 21KB `chats-view.tsx` into small co-located files (<400 lines each) under `apps/webmail/app/mail/chats/`:

```
page.tsx                      # server: convs + unread summary + roster
actions.ts                    # server actions (react/edit/delete/thread/star/prefs/membership)
chats-view.tsx                # client shell: layout + WS client + optimistic state (slimmed)
realtime/  use-chat-socket.ts use-unread.ts use-typing.ts use-notifications.ts
sidebar/   workspace-sidebar.tsx sidebar-section.tsx conversation-row.tsx
           create-channel-modal.tsx people-picker.tsx
header/    channel-header.tsx channel-settings-modal.tsx add-coworkers-modal.tsx invite-people-modal.tsx
thread/    message-list.tsx message-row.tsx message-actions.tsx reaction-chips.tsx
           emoji-picker.tsx composer.tsx thread-panel.tsx typing-indicator.tsx
```

All modals/toasts/inputs use existing `@email-platform/ui` primitives (`Button`, `Input`, `Textarea`, `Avatar`, `cn`). No new design system.

### 3.6 Invites (three flows)

| Flow | Mechanism | Phase |
|---|---|---|
| **Add existing coworker to a channel** | `ChatService.addMembers` → `memberEmails`; no identity change | early |
| **Invite to workspace (Member/Guest)** | identity-directory provisioning via admin-console path; `guest` role restricts to invited channels; optionally auto-add to current channel | mid (needs identity role support) |
| **Slack-Connect (cross-org federation)** | cross-org identity trust + federated id namespace + per-org routing (likely SMTP/ActivityPub bridge) | **deferred — separate workstream, not in MVP** |

**Guest role:** adds `role: 'member' | 'guest'` on the identity user; `canSee`/`isMember` unaffected (a guest is a normal member of the specific channels), but create/browse affordances are hidden and `joinChannel` is denied for guests.

---

## 4. Real-Time Media Architecture (Huddles)

> **Guiding principles:** (1) **Forward, don't transcode** — group calls use an **SFU**, never an MCU. (2) **1:1 is P2P** (bypass the server). (3) **All heavy media work stays client-side** (noise suppression, backgrounds, captions) → zero server cost. (4) **A huddle is a facet of a `Conversation`** — authz reuses `canSee`; "every huddle has a thread" reuses `ChatMessage`.

### 4.1 Topology & SFU choice

- **1:1 → P2P mesh (size 2):** direct `RTCPeerConnection`; signaling over WSS, media browser-to-browser (or TURN when NAT forbids). Zero server media cost.
- **Group (3+) → SFU:** each participant opens **one** `RTCPeerConnection` to the SFU, publishing their tracks up and subscribing to others down. Avoids the N×(N−1) full-mesh collapse past ~4 people.
- **v1 strategy:** ship **SFU-always** first (single uniform code path, slight server cost even for 1:1), then add the P2P fast-path for 1:1 as an optimization once the SFU path is solid.

**SFU pick: mediasoup (ISC, TypeScript/Node library).** It embeds as another `@email-platform/*` Node service driven from TS — no foreign runtime, no second signaling protocol, and we keep full control of the room/authz model tied to `Conversation` + `canSee`. C++ workers do packet forwarding; TS drives routers/transports/producers/consumers with fine-grained simulcast/SVC control. **LiveKit (Apache-2, self-hostable free)** is the runner-up if we later want turnkey SDKs/egress — the design keeps a LiveKit swap possible, but mediasoup wins on stack-fit today. Janus (GPL/C), ion-sfu (Go), and jitsi-videobridge (JVM + XMPP) were rejected on runtime/license/parallel-stack grounds.

**Why SFU not MCU:** an MCU decodes every stream, composites, and re-encodes per output — huge CPU, encode latency, no per-viewer adaptivity. An SFU only rewrites RTP headers and forwards the layer each subscriber needs. On a single small VPS, only forwarding is viable.

### 4.2 Signaling

**Channel:** a dedicated WebSocket signaling gateway **co-located with mediasoup** in the same Node container (signaling manipulates in-process mediasoup transport/producer/consumer objects). Chat's own realtime is a separate transport; both share **NATS** for cross-process events. To reduce moving parts, the huddle WS can be mounted at `wss://<host>/huddle/ws` on the SFU container, fronted by Caddy.

**Auth handshake:** browser opens `wss://<host>/huddle/ws?token=…` where the token is a **short-lived signed ticket** minted by a webmail server action (it has the session). The gateway verifies the ticket (JWT signed by webmail / shared secret), extracts `{ userEmail }`, and on `join` calls `ChatService.canSee(userEmail, conversationId)` (via a thin authz port) to authorize room entry. Identity stays in webmail; the SFU is stateless about auth beyond ticket validation.

**Message protocol (JSON, versioned):**
- Client→server: `join { huddleId, conversationId }`, `createTransport { direction }`, `connectTransport { transportId, dtlsParameters }`, `produce { transportId, kind, rtpParameters, appData:{ source:'mic'|'cam'|'screen' } }`, `consume { producerId, rtpCapabilities }`, `pauseProducer|resumeProducer`, `leave`, `reaction { emoji }`.
- Server→client (mostly NATS-fanned): `roster`, `peerJoined|peerLeft`, `newProducer { producerId, userEmail, source }`, `producerClosed`, `producerPaused|Resumed`, `reaction`, `activeSpeaker` (from mediasoup audioLevelObserver), `error`.

Track metadata rides in mediasoup `appData` (`source: mic|cam|screen`); screen share is just another producer with `source:'screen'`.

**Huddle ↔ Conversation lifecycle (new `services/huddle`):**

```ts
interface Huddle {
  id: string; conversationId: string; kind: 'channel'|'dm';
  startedBy: string; startedAt: string; endedAt?: string;
  threadRootMessageId: string;
}
```

- Persist in `FileHuddleRepo` (JSON on `/data/huddle`) mirroring the chat repo pattern; Postgres later.
- **Start:** first `join` with no active huddle creates the `Huddle` and posts a system `ChatMessage` ("🎧 Huddle started") as the **thread root**. In-huddle chat = `ChatMessage`s with `threadParentId = threadRootMessageId` → reuses `sendMessage`/`listThread` verbatim.
- **Presence:** roster in-memory in the SFU process, mirrored to **Redis** (`huddle:{id}:members` set + TTL heartbeats) so the chat UI shows "N in huddle" and a future node can read it.
- **End:** last `leave` closes the mediasoup room, sets `endedAt`, posts "Huddle ended (duration…)". Thread persists forever.
- **NATS subjects:** `huddle.<conversationId>.events` (roster/reactions), `huddle.<id>.lifecycle` (started/ended → webmail shows the sidebar mini-dock banner). This is the seam that lets signaling/SFU move to another node later.

### 4.3 NAT traversal — coturn (self-hosted STUN + TURN)

**coturn** (C, BSD) as a new container.
- **STUN** (`3478/udp+tcp`) discovers host candidates → direct P2P/SFU media succeeds ~70–85% of the time (zero VPS media cost).
- **TURN** relay is the fallback for symmetric NAT / restrictive firewalls, and is often required to reach the SFU from corporate networks. **TURNS (`5349/tcp`, TLS)** is the "always works" path (looks like HTTPS). Relay port range e.g. `49160–49200/udp` opened in the VPS firewall.
- **TLS:** terminate at coturn using Caddy's Let's Encrypt cert (mount / copy-hook). `turns:<host>:5349?transport=tcp` traverses TLS-only-outbound firewalls.
- **Credentials — short-lived HMAC** (`use-auth-secret` + `static-auth-secret`): webmail mints `username = <unixExpiry>:<userEmail>`, `password = base64(HMAC-SHA1(secret, username))`, TTL a few minutes, delivered in the signed ticket alongside ICE config. No long-lived TURN passwords in the client; secret in env, validated at startup.
- **Bandwidth:** a relayed stream is counted twice (in+out) on the VPS — the real cost ceiling (§6). Prefer direct/SFU paths; for group calls, TURN between clients is rarely needed since the SFU is itself a public endpoint (clients TURN-relay only to reach the SFU when UDP is blocked).

### 4.4 Low latency

- **Transport:** UDP first, DTLS-SRTP mandatory; TCP/TURNS only as fallback.
- **Audio:** **Opus** 48 kHz + in-band FEC + **DTX** (drops silence, saves SFU bandwidth/CPU), ~40 kbps/voice.
- **Video:** **VP8 with 3-layer simulcast** (180p/360p/720p) for v1 — broadest support, mature in mediasoup. The SFU picks the highest layer that fits **each subscriber's** estimated downlink — no transcode. **VP9/AV1 SVC** as opt-in for capable Chromium clients later.
- **BWE:** transport-cc/REMB feedback drives per-consumer layer selection; client sets `maxBitrate` per encoding. Jitter buffer + NACK/RTX handled by the browser stack; nothing server-side.
- **SFU latency:** header inspect/rewrite + forward → sub-frame added latency.
- **Scale-out:** mediasoup **PipeTransport** relays producers across routers/workers/hosts → multiple SFU nodes federated, with NATS for cross-node signaling and Redis for shared presence.

### 4.5 Screen share

`getDisplayMedia({ video:{ frameRate }, audio:true })` → published as a **separate producer** (`appData.source:'screen'`, plus optional screen-audio producer), coexisting with the camera. Other clients render a large "presenting" tile. Honor the browser's native "Stop sharing" bar via the track's `ended` event → close producer. Use `contentHint:'detail'` + higher `maxBitrate` at low framerate (5–15 fps) to keep text legible — **do not** downscale text to 180p; 2-layer simulcast (full + half res) acceptable for big rooms.

### 4.6 Noise suppression (free, client-side)

- **Baseline:** `getUserMedia({ audio:{ noiseSuppression, echoCancellation, autoGainControl } })` — browser built-in, zero dependency.
- **Stronger:** **RNNoise** WASM via a WebAudio `AudioWorklet` on the mic track *before* publish. Lib: `@sapphi-red/web-noise-suppressor` (MIT) or Jitsi `rnnoise-wasm`. Pipeline: `MediaStreamSource → RNNoise AudioWorklet → MediaStreamDestination → published track`. Runs on the audio thread → **zero server cost**; the SFU only ever sees denoised Opus.

### 4.7 Virtual backgrounds + blur (free, client-side)

`@mediapipe/tasks-vision` ImageSegmenter (Selfie Segmentation, Apache-2, WASM/WebGL). Pipeline: camera → per-frame mask → WebGL composite on `<canvas>` (None / Blur / preset image) → `canvas.captureStream(fps)` produces the **published** track (raw camera never sent). Presets are bundled static assets. Cap composite at 15–24 fps, segment at lower res + upscale mask, auto-disable "None" on frame drops. **Zero server cost.**

### 4.8 Captions (free)

- **Phase A (zero infra):** **Web Speech API** `SpeechRecognition` on the local mic → each participant transcribes their own audio and broadcasts finalized lines over signaling (`caption { userEmail, text, final }`, NATS-fanned). Chromium/Safari support; Firefox lacks it. Overlay or side-by-side toggle (pure client).
- **Phase B (optional, self-hosted):** **whisper.cpp** / **faster-whisper** container fed by an SFU audio consumer, emitting timed captions over signaling — the only captioning path that costs server CPU. Gate per-huddle opt-in, tiny/base models on CPU; enable only when the VPS has headroom.

### 4.9 Security

- **DTLS-SRTP** mandatory — all WebRTC media encrypted by construction (DTLS uses its own self-signed cert internally; no CA needed).
- **Room authz:** signed join ticket + `ChatService.canSee` — only conversation members join; the SFU refuses `consume`/`produce` for unauthorized sockets.
- **TURN auth:** short-lived HMAC only, never static.
- Secrets (TURN secret, signaling JWT secret) via env/secret manager, validated at startup; only short-lived minted creds ever reach the browser.
- Rate-limit `join`/`produce` on the gateway.

### 4.10 Deployment on the single Hostinger VPS

**New containers in `deploy/compose/docker-compose.yml`:**
- **`huddle-sfu`** — Node service embedding **mediasoup + the WS signaling gateway** (co-located because signaling manipulates in-process mediasoup objects). Needs `network_mode: host` or explicit UDP port mapping.
- **`coturn`** — STUN/TURN/TURNS relay.

**Ports / firewall (open on the VPS):**
- mediasoup RTC UDP (+TCP fallback) range, e.g. **`40000–40100/udp+tcp`** (`rtcMinPort`/`rtcMaxPort`), published to host + opened in Hostinger firewall.
- coturn: `3478/udp+tcp`, `5349/tcp` (TURNS), relay range `49160–49200/udp`.
- Signaling WSS: **443 via Caddy** (`wss://<host>/huddle/ws`).

**Announced/public IP (the #1 self-hosting bug):** mediasoup (`announcedIp` in `webRtcTransport` listenIps) and coturn (`external-ip`) must advertise the **VPS public IP `187.127.189.84`**, not the container's private IP, or remote peers can't connect.

**Caddy's role & limits:** Caddy **cannot proxy UDP/RTP media** — media goes **directly** to the mediasoup/coturn host UDP ports (hence published ranges + `announcedIp`). Caddy still fronts the **signaling WSS** (`reverse_proxy` with WS upgrade to `huddle-sfu`), serves the huddle UI, and provides the Let's Encrypt cert coturn reuses for `turns:`.

**Bandwidth budget:** plan for **one lively group huddle (~6–8 video) or several small/audio huddles** concurrently. Set mediasoup workers = CPU cores (each worker pins a core).

**Scale-out path:** (1) move `coturn`/`huddle-sfu` to their own VPS to isolate media bandwidth from webmail; (2) multiple mediasoup nodes federated via **PipeTransport**, NATS for cross-node signaling/roster, Redis for shared presence/room registry; (3) a router assigns each participant to the least-loaded node. Nothing in the phase-1 design blocks this — the NATS/Redis seams exist precisely for it.

---

## 5. Phased Roadmap

Both sides merge around **one keystone: the realtime WS upgrade (Phase 1)**. Everything richer than one-way delivery — and all huddle signaling — depends on it. Each phase is independently shippable. Effort is rough (S/M/L).

> **START HERE = Phase 1**, below. (Phase 0 is a tiny, no-UI data-foundation prep that can land in the same PR series.)

### Phase 0 — Data foundation (prep, S)
- **Scope:** extend `Conversation`/`ChatMessage` with optional fields + `normalize*` upgraders; add `chat-user-state.json` store + `UserConversationState`; `chat-store-version` sentinel. No UI change.
- **Services/routes/UI:** `services/chat` domain + `FileChatRepo`/`InMemoryChatRepo`; no routes, no UI.
- **Deploy:** none.
- **Risk/effort:** very low / S. Unit tests for back-compat deserialization of legacy JSON.

### Phase 1 — Slack-style chat restructure + reactions + channel management (START HERE, L) — NO MEDIA
The keystone deliverable that gives immediate Slack feel with no media:
- **Realtime upgrade:** widen `ChatRealtime` to typed `ChatEventEnvelope`; add WS hub `/api/chats/ws` (cookie-auth, per-recipient `canSee` filter, `hello` bootstrap); keep SSE fallback emitting `message.created`. `InProcessChatRealtime` still backs it; optimistic send + id-dedupe preserved.
- **Reactions + edit/delete:** `addReaction`/`removeReaction`/`editMessage`/`deleteMessage` + events + `reaction-chips`/`emoji-picker`/hover `message-actions` UI.
- **Channel mgmt + membership + starring:** `renameChannel`/`setTopic`/`setVisibility`/`archive`; `joinChannel`/`addMembers`/`removeMember`/`leaveChannel`; `setStarred`; 2-step create-channel modal; channel-settings + add-coworkers modals; Starred sidebar section. Public/private split + `isMember` land here.
- **Services/routes/UI:** `ChatService` (~15 methods), `services/chat` domain/ports/adapters; NEW `apps/webmail/app/api/chats/ws/` + custom `server.mjs` WS mount; extend `stream/route.ts`; decompose `chats-view.tsx` per §3.5; extend `actions.ts`, `lib/platform.ts` (realtime by env).
- **Deploy:** webmail container now runs custom `server.mjs`; Caddy already proxies WS transparently (no config change). No new containers.
- **Risk/effort:** L. Main risk = WS mount inside the Next custom server + cookie auth; mitigated by keeping SSE fallback and durable server-action writes.

### Phase 2 — Read state, unread/mention badges, notifications (M)
- **Scope:** `markRead`/`markUnread`/`getUnreadSummary`; mention parsing on send; sidebar ordering (unread/mention/muted); `setNotificationPref`/`setMuted`; Web Notifications permission + firing; toasts.
- **Services/routes/UI:** `ChatService` read-state methods; `use-unread.ts`/`use-notifications.ts`; sidebar rows.
- **Deploy:** none.
- **Risk/effort:** M. Delivers the "unread bold + mention pill" feel.

### Phase 3 — Threads + typing/presence (M)
- **Scope:** `replyInThread`/`listThread`; timeline exclusion + parent `replyCount`/`lastReplyAt`; `thread-panel` + "N replies"; Threads sidebar view. Plus `typing.*`/`presence.*` events + `PresenceStore` (in-proc) + `typing-indicator`/online dots.
- **Services/routes/UI:** `ChatService` thread methods; `use-typing.ts`; thread UI. Threads also underpin "every huddle has a thread".
- **Deploy:** none.
- **Risk/effort:** M.

### Phase 4 — Attachments in chat (S–M)
- **Scope:** `Attachment` on message; reuse `AttachmentBlobStore` (S3/file) already wired in `platform.ts`; composer attach + image thumbs.
- **Deploy:** none (blob store exists for mail).
- **Risk/effort:** S–M.

### Phase 5 — Huddles M0: 1:1 P2P audio + signaling + huddle record (L)
- **Scope:** WS signaling gateway + ticket auth; `services/huddle` + `FileHuddleRepo`; huddle thread root; **1:1 P2P audio**; coturn STUN.
- **Services/routes/UI:** NEW `services/huddle`; NEW `huddle-sfu` container (signaling only at first); webmail ticket-mint action; huddle dock/controls UI.
- **Deploy:** add `coturn` container (`3478`), publish; huddle WS via Caddy; `announcedIp = 187.127.189.84`.
- **Risk/effort:** L. Demo: two members talk 1:1 in a DM huddle; thread root posted.

### Phase 6 — Huddles M1: 1:1 P2P video + screen share + TURN (M)
- **Scope:** camera + `getDisplayMedia` screen producer; TURNS + HMAC creds for restrictive NAT.
- **Deploy:** coturn `5349` TURNS + relay UDP range; Caddy cert reuse.
- **Risk/effort:** M. Demo: 1:1 video + screen present across restrictive NAT.

### Phase 7 — Huddles M2: group via mediasoup SFU (L)
- **Scope:** embed **mediasoup** in `huddle-sfu`; VP8 3-layer simulcast, per-subscriber layer selection, active speaker; tile grid, roster, mute/cam toggles (`pause/resumeProducer`).
- **Deploy:** mediasoup UDP range `40000–40100/udp+tcp` published + firewalled; `announcedIp`; workers = cores.
- **Risk/effort:** L. Demo: 4–6 person channel huddle. This is the media keystone.

### Phase 8 — Huddles M3–M5: client-side polish (M, staged, zero server cost)
- **M3 Noise suppression + audio-only mode** (RNNoise WASM AudioWorklet).
- **M4 Virtual backgrounds + blur** (MediaPipe) + hide self-view + source picker.
- **M5 Captions Phase A** (Web Speech, broadcast lines) + overlay/side-by-side toggle.
- **Deploy:** none (all client). **Risk/effort:** M total, each sub-item S.

### Phase 9 — Huddles M6: themes + ephemeral reactions + dock/full-screen polish (S–M)
- **Scope:** emoji reaction fan-out (NATS), theme picker, mini-dock ↔ full-screen transitions.
- **Deploy:** none new. **Risk/effort:** S–M.

### Phase 10 — Workspace invites (Member/Guest) (M)
- **Scope:** invite-people modal → identity provisioning server action; `guest` role.
- **Depends on:** admin identity role support. **Deploy:** none. **Risk/effort:** M.

### Phase 11 — Multi-process / multi-node scale-out (M, load-triggered only)
- **Scope:** `NatsChatRealtime` + Redis presence (`CHAT_REALTIME=nats`); huddle federation via mediasoup **PipeTransport** + NATS/Redis; optionally move `coturn`/`huddle-sfu` to a dedicated VPS.
- **Deploy:** config swap in `buildShared()`; NATS/Redis already in compose. **Risk/effort:** M. Trigger only when >1 replica / VPS saturates.

### Phase 12 (optional) — Whisper self-hosted captions (M)
- **Scope:** `whisper.cpp`/`faster-whisper` container fed by an SFU audio consumer; per-huddle opt-in; tiny/base CPU models.
- **Deploy:** new container; enable only with VPS headroom. **Risk/effort:** M.

### Deferred — Slack-Connect cross-org federation
Distinct workstream; explicitly **out of MVP** (§3.6).

**Recommended ship order for fastest visible value:** Phase 0 → 1 → 2 → 3 → 4 (chat parity complete), then 5 → 6 → 7 (huddles core), then 8 → 9 (polish), with 10/12 as capacity allows and 11 triggered only by load.

---

## 6. Risks, Single-VPS Limits, and Open Decisions

### Risks & realistic limits
- **CPU:** SFU forwarding scales with **number of consumer streams** (header rewrite + pacing per stream). A ~4 vCPU Hostinger VPS realistically handles **~1 group huddle of 6–8 with video, or ~15–20 audio-only participants**. Audio-only (Opus + DTX) is dramatically cheaper.
- **Bandwidth is the real ceiling.** A 720p simulcast stream ~1.5–2.5 Mbps in, forwarded to (N−1) subscribers out → 6 all-video can mean tens of Mbps sustained egress. **TURN-relayed** sessions double-count. Check the VPS bandwidth cap before enabling group video widely.
- **Whisper (Phase 12)** on CPU is heavy — off by default.
- **Single point of failure:** one VPS = no redundancy; a restart drops all huddles. Acceptable early; mitigated by Phase 11.
- **WS in Next custom server:** the Phase 1 keystone risk. Mitigated by keeping SSE fallback and routing durable writes through server actions.
- **Caddy cannot proxy media** — media must hit host UDP ports directly with correct `announcedIp`.

### Open decisions to confirm with the user
1. **SFU-always vs P2P fast-path for 1:1** — recommend SFU-always first for a single code path, add P2P later. Confirm acceptable slight server cost on 1:1.
2. **Group-video cap** — confirm a hard participant/room cap (e.g. 8 video) and whether audio-only is the default for larger channels on the single VPS.
3. **Media isolation timing** — keep `huddle-sfu`/`coturn` on the shared VPS initially, or provision a dedicated media VPS from the start (bandwidth isolation)?
4. **Admin/authorization tightening** — MVP allows any member to rename/archive/addMembers; confirm when to gate on `createdBy`/org-admin roles.
5. **Guest role in identity** — is `role: 'member' | 'guest'` support planned in the identity-directory service (blocks Phase 10)?
6. **Captions accuracy bar** — is Web Speech (no Firefox) sufficient, or is Whisper (Phase 12) required for launch?
7. **VPS bandwidth allowance** — confirm the Hostinger plan's egress cap to size the group-video ceiling.

---

## 7. End-State Component Diagram

```mermaid
graph TD
  subgraph Browser["Browser (webmail client)"]
    UI["Chats UI + Huddle UI"]
    WSc["WS chat client (/api/chats/ws)"]
    SSEc["SSE fallback (/api/chats/stream)"]
    RTC["RTCPeerConnection(s)"]
    FX["Client media FX (RNNoise WASM,\nMediaPipe bg, Web Speech captions)"]
    UI --> WSc
    UI --> SSEc
    UI --> RTC
    RTC --> FX
  end

  subgraph VPS["Hostinger VPS 187.127.189.84 (Docker + Caddy)"]
    Caddy["Caddy (auto-HTTPS, WS upgrade)\nfronts WSS + UI, NOT media"]

    subgraph Webmail["webmail (Next.js custom server.mjs)"]
      WSHub["Chat WS hub /api/chats/ws"]
      SSE["SSE route /api/chats/stream"]
      Actions["Server actions (durable writes)\n+ mint huddle ticket + TURN HMAC creds"]
      ChatSvc["ChatService (canSee authz)"]
      Repo["FileChatRepo (/data/chat)\n+ chat-user-state.json"]
      RT["ChatRealtime: InProcess | Nats"]
      WSHub --> ChatSvc
      SSE --> ChatSvc
      Actions --> ChatSvc
      ChatSvc --> Repo
      ChatSvc --> RT
    end

    subgraph SFU["huddle-sfu container"]
      Sig["WS signaling gateway /huddle/ws\n(verify ticket -> canSee)"]
      MS["mediasoup SFU (forward RTP only,\nVP8 simulcast, announcedIp)"]
      HSvc["services/huddle + FileHuddleRepo (/data/huddle)"]
      Sig --> MS
      Sig --> HSvc
    end

    Coturn["coturn (STUN 3478 / TURN / TURNS 5349,\nHMAC creds, external-ip=187.127.189.84)"]
    NATS["NATS (chat.events, huddle.*)"]
    Redis["Redis (presence TTL, huddle rosters)"]

    RT -. scale-out .-> NATS
    Sig --> NATS
    HSvc --> Redis
    HSvc --> ChatSvc
  end

  WSc -- wss --> Caddy --> WSHub
  SSEc -- https --> Caddy --> SSE
  UI -- wss ticket --> Caddy --> Sig
  Actions -. thread root / in-huddle msgs .-> ChatSvc

  RTC == "media UDP 40000-40100 (direct, bypass Caddy)" ==> MS
  RTC == "STUN/TURN relay" ==> Coturn
  Coturn == "relayed media" ==> MS
  RTC == "1:1 P2P media (direct or via TURN)" ==> RTC
```

**Media path summary:** signaling and UI traverse Caddy (WSS/HTTPS on 443); **media never does** — it flows directly browser⇄mediasoup over published UDP `40000–40100` (or browser⇄browser for 1:1), with coturn relaying only when NAT/firewall blocks a direct path. Authorization for both chat delivery and huddle entry funnels through the single `canSee` invariant. NATS/Redis are the pre-wired seams for multi-node scale-out.

---

## 8. Relevant Files (absolute)

- `services/chat/src/domain/conversation.ts` — extend interfaces; add `isPublic`/`isMember`/`parseMentions`/`normalize*`.
- `services/chat/src/application/chat-service.ts` — add ~20 methods (§3.2).
- `services/chat/src/ports/outbound/repositories.ts` — widen `ChatRepo`, `ChatRealtime`; add `PresenceStore`.
- `services/chat/src/adapters/outbound/file-store.ts` — user-state store; `listMessages(topLevelOnly)` + `listThread`.
- `services/chat/src/adapters/outbound/in-memory.ts` — mirror; add `NatsChatRealtime` sibling.
- `services/chat/src/index.ts` — export new types/adapters.
- `apps/webmail/app/api/chats/stream/route.ts` — map typed events → SSE fallback.
- **NEW** `apps/webmail/app/api/chats/ws/` (+ custom `server.mjs` WS mount) — the chat hub.
- `apps/webmail/app/mail/chats/{page.tsx,actions.ts,chats-view.tsx}` — extend + decompose (§3.5).
- `apps/webmail/lib/platform.ts` — realtime adapter selection by `CHAT_REALTIME`; presence wiring.
- **NEW** `services/huddle/` — `Huddle` domain + `FileHuddleRepo` (`/data/huddle`).
- **NEW** `huddle-sfu` container — mediasoup + signaling gateway.
- `deploy/compose/docker-compose.yml` — add `huddle-sfu` + `coturn`; NATS/Redis already present.

# Huddles — Self-Hosted, Free Voice/Video Implementation Plan

**Status:** Ready to build (M0 first)
**Date:** 2026-07-05
**Type:** Implementation plan (extends the master ADR)
**Extends:** [chat-slack-parity-and-huddles-architecture.md](./chat-slack-parity-and-huddles-architecture.md) — the master ADR. That ADR decides the *architecture* (§4 media, §5 phases). This doc is the *build plan*: exact files, ports/adapters, infra deltas, tests, and manual verification per milestone. Where the two overlap, the master ADR is the source of truth for rationale; this doc is the source of truth for **what to type next**.

> **Cross-reference map.** Master §4.1 topology → M0/M1 here. Master §4.2 signaling → §2 here. Master §4.3 coturn → M0 §Infra + §6. Master §4.5 screen share → M3. Master §4.6 noise → M4. Master §4.8 captions → M5. Master §5 Phases 5–9 = M0–M6 here (this doc renumbers to milestones for the media workstream only).

---

## 1. Executive Summary + Stack Decision

Huddles are Slack-style in-channel/in-DM audio/video calls. Every media component is **open-source and self-hostable** — no Twilio/Agora/Daily/LiveKit-cloud/Zoom. The server does only **signaling, RTP forwarding, and authorization**; everything expensive (noise suppression, backgrounds, captions) runs in the browser at **zero server cost**.

| Concern | Choice | License | Cost | Why |
|---|---|---|---|---|
| **1:1 transport** | Native `RTCPeerConnection` (P2P mesh, size 2) | browser | free | No server media path; media goes browser↔browser. Smallest thing that connects two people. |
| **Multi-party SFU** | **mediasoup** | ISC | free (self-host) | TS/Node library — embeds as another `@email-platform/*` service, no foreign runtime, room/authz model tied to `Conversation` + `canSee`. Forwards RTP only (no transcode). LiveKit (Apache-2) is the documented swap. |
| **NAT traversal** | **coturn** (STUN + TURN + TURNS) | BSD | free (self-host) | STUN gets direct paths ~70–85%; TURNS (`5349/tcp`, TLS) is the always-works fallback. Short-lived HMAC creds, no static passwords. |
| **Noise suppression** | **RNNoise WASM** via `@sapphi-red/web-noise-suppressor` in an AudioWorklet | MIT / ISC | free | Runs on the audio thread before publish; SFU only ever sees denoised Opus. |
| **Virtual background / blur** | **MediaPipe** `@mediapipe/tasks-vision` ImageSegmenter | Apache-2 | free | Per-frame mask → WebGL composite → `canvas.captureStream()`; raw camera never leaves the device. |
| **Screen share** | `navigator.mediaDevices.getDisplayMedia()` | browser | free | A separate producer with `appData.source:'screen'`. No library. |
| **Captions** | **Web Speech API** `SpeechRecognition` (Phase A); **whisper.cpp** container (Phase B, opt-in) | browser / MIT | free | Each participant transcribes their own mic and broadcasts finalized lines over signaling. Whisper only when the VPS has headroom. |

**The one hard constraint holds end-to-end:** nothing in this stack requires a paid third party, and the overwhelming majority of features never touch the server.

---

## 2. Signaling Transport Decision

Huddle signaling needs **bidirectional** exchange: SDP offer/answer, ICE candidates, `join`/`leave`, mute/video toggles, and (M1+) mediasoup transport/producer/consumer negotiation. The existing realtime is **one-way SSE** (`apps/webmail/app/api/chats/stream/route.ts`, GET `EventSource`) — a client can *receive* but cannot *send* over it. It is unfit for signaling as-is.

**Options considered:**

| Option | What | Deploy risk | Verdict |
|---|---|---|---|
| **(a)** WS on a Next custom server | Replace Next standalone `server.js` with a custom `server.mjs` wrapping `next()`, mount `ws` at `/api/chats/ws`. | **High** — the master ADR (§6) flags this as *the* keystone risk. Today the container runs `node apps/webmail/server.js` (the framework's standalone entry); swapping to a hand-rolled server means owning the HTTP bootstrap, breaking the standalone output contract, and re-testing every route. This is exactly **why WS was deferred**. | Rejected for M0. |
| **(b)** Standalone tiny WS signaling service (Node `ws`) in its own container | A new `huddle-sfu` container (signaling only in M0, +mediasoup in M1). Auth via a short-lived signed ticket minted by a webmail server action. | **Low** — isolated container, mirrors the existing `inbound` daemon pattern (`Dockerfile.daemon` runs `pnpm exec tsx …/daemon.ts`). Independent build/restart; a signaling crash never takes down webmail. It is *also where mediasoup must live in M1* (signaling manipulates in-process mediasoup transport objects), so there is no throwaway work. | **CHOSEN.** |
| **(c)** Ride NATS | Publish signaling over the existing NATS (`--profile infra`). | Medium — NATS is a server↔server bus, not a browser transport; browsers still need a WS edge. It becomes the cross-node fan-out *inside* option (b), not a replacement for it. | Rejected as the browser edge; **adopted as the M1+ cross-process bus** (master §4.2). |

**Decision: (b) — a standalone WS signaling service co-located with mediasoup in the `huddle-sfu` container.** It sidesteps the deferred Next-custom-server risk entirely, isolates media from webmail, and is the same place mediasoup lands in M1 (no rework). Chat's own realtime (SSE today, WS hub later per master §3.3) stays a **separate** transport; the two share NATS only when scaled out.

### 2.1 Auth handshake

The SFU has no session cookie. Webmail (which does) mints a **short-lived signed ticket** in a server action:

```
POST (server action) mintHuddleTicket(conversationId)
  → getActor()                                   // same check as every chat action
  → assert canSee(conversation, actor.email)     // reuse the single authz invariant
  → sign { userEmail, conversationId, exp } with HUDDLE_TICKET_SECRET (HMAC-SHA256, TTL ~120s)
  → also return ICE config: STUN url + short-lived TURN HMAC creds (M0: STUN only)
```

Client opens `wss://<host>/huddle/ws?token=<ticket>`. The gateway verifies the HMAC + expiry, extracts `{ userEmail, conversationId }`, and re-checks room membership on `join` via a thin authz call back into chat (see §5.6). Identity stays in webmail; the SFU is stateless about auth beyond ticket validation.

### 2.2 Message protocol — typed envelopes (reuse the `ChatEventEnvelope` style)

Mirror `services/chat/src/domain/events.ts`: a versioned envelope, injected id/ts, discriminated `type`. New package `@email-platform/huddle` owns these so both the browser client and the SFU import one definition.

```ts
// services/huddle/src/domain/signal.ts
export interface HuddleSignalEnvelope<T = unknown> {
  v: 1;
  type: HuddleSignalType;
  id: string;                 // dedupe / ack, injected by the app (never Math.random in domain)
  ts: string;                 // ISO server time
  huddleId?: string;          // scope
  payload: T;
}

// M0 (P2P) client→server:
//   'join' { conversationId }
//   'signal.offer'  { sdp }         // relayed verbatim to the peer
//   'signal.answer' { sdp }
//   'signal.ice'    { candidate }
//   'mute' { muted }  |  'leave'
// M0 server→client:
//   'welcome' { huddleId, peers: [{ userEmail }] }
//   'peer.joined' { userEmail }  |  'peer.left' { userEmail }
//   'signal.offer' | 'signal.answer' | 'signal.ice'  (forwarded from the other peer)
//   'peer.muted' { userEmail, muted }  |  'error' { code, message }

// M1 (SFU) adds: 'createTransport','connectTransport','produce','consume',
//   'pauseProducer','resumeProducer'  ↔  'newProducer','producerClosed','activeSpeaker'
export type HuddleSignalType =
  | 'join' | 'welcome' | 'leave'
  | 'peer.joined' | 'peer.left' | 'peer.muted' | 'mute'
  | 'signal.offer' | 'signal.answer' | 'signal.ice'
  | 'error';
```

In M0 the gateway is a **dumb relay**: it forwards `signal.*` verbatim between the (exactly two) peers of a huddle and maintains the roster. No SDP inspection. This is the smallest correct signaling server.

---

## 3. Data Model — the Huddle session

A huddle is **a facet of a `Conversation`** (master §4). New package `@email-platform/huddle`, mirroring the chat service's hexagonal shape (pure domain, service owns clock/ids/authz, adapters do IO). **Additive and back-compatible** — no change to `Conversation`/`ChatMessage` on disk; the huddle record lives in its own store.

```ts
// services/huddle/src/domain/huddle.ts  (PURE — no IO/clock/randomness)
export interface HuddleParticipant {
  email: string;            // normalized
  joinedAt: string;
  leftAt?: string;          // set on leave; a re-join appends a fresh participant row or clears this
  muted: boolean;
  video: boolean;           // M2
  screensharing: boolean;   // M3
}

export interface Huddle {
  id: string;
  conversationId: string;
  kind: 'channel' | 'dm';
  startedBy: string;              // normalized email
  startedAt: string;
  participants: HuddleParticipant[];
  endedAt?: string;               // set when the last participant leaves
  threadRootMessageId?: string;   // the "🎧 Huddle started" system ChatMessage id (master §4.2)
}

// Pure helpers (no IO):
export function activeParticipants(h: Huddle): HuddleParticipant[];   // leftAt == null
export function isActive(h: Huddle): boolean;                         // endedAt == null && has active
export function withParticipantJoined(h, email, at): Huddle;          // immutable {...h}
export function withParticipantLeft(h, email, at): Huddle;
export function withMute(h, email, muted): Huddle;
export function normalizeHuddle(raw: Huddle): Huddle;                 // read-time defaults, like normalizeMessage
```

**Store** (mirrors `FileChatRepo`): `FileHuddleRepo` writes `/data/huddle/huddles.json`, keyed by `id`, with an `activeByConversation` lookup so "is there a live huddle here?" is O(1). Postgres later; the port makes it a swap.

```ts
// services/huddle/src/ports/outbound/repositories.ts
export interface HuddleRepo {
  save(h: Huddle): Promise<void>;
  get(id: string): Promise<Huddle | null>;
  activeForConversation(conversationId: string): Promise<Huddle | null>;
}
export interface HuddleRealtime {   // fan-out roster/lifecycle to the chat UI
  publish(event: HuddleSignalEnvelope): void;
  subscribe(listener: (e: HuddleSignalEnvelope) => void): () => void;
}
```

**Surfacing presence-of-huddle in the UI:**
- **Header** (`channel-header.tsx`): the Huddle button reads a `huddleActive?: boolean` + `huddleParticipantCount?: number` prop. Active → button becomes a green "Join huddle · N" affordance instead of the disabled stub.
- **Sidebar** (`sidebar/conversation-row.tsx`): a small headphones badge + participant count when a conversation has a live huddle.
- **Source of truth for the badge:** the huddle lifecycle events published to chat's realtime (M0 uses `platform.chat`'s existing hub as the fan-out path — see §5.7 — so no second realtime transport is needed webmail-side). The webmail server component reads `activeForConversation` on load; live updates ride the existing SSE stream via a new `huddle.lifecycle` envelope type.

---

## 4. Milestone Overview

| Milestone | Deliverable | Server media? | Master phase |
|---|---|---|---|
| **M0** | 1:1 audio, P2P `RTCPeerConnection`, WS signaling, coturn STUN | none (P2P) | Phase 5 |
| **M1** | Multi-party via mediasoup SFU | RTP forward | Phase 7 |
| **M2** | Video tracks + participant grid | RTP forward | — |
| **M3** | Screen share (`getDisplayMedia`) | RTP forward | Phase 8/M3 |
| **M4** | Noise suppression (RNNoise WASM) | none (client) | Phase 8/M3 |
| **M5** | Live captions (Web Speech) | none (client) | Phase 8/M5 |

Each milestone ships something usable and independently demoable.

---

## 5. M0 — 1:1 audio (P2P + WS signaling + coturn STUN)

**Goal:** two browsers in a DM/channel huddle hear each other's audio, over a direct P2P `RTCPeerConnection`, with signaling through the new `huddle-sfu` container and STUN from coturn. **No SFU yet.** This is the smallest thing that actually connects two browsers and passes audio.

### 5.1 Files to CREATE — `services/huddle` (new package)

Mirror `services/chat` layout and `package.json` (`@email-platform/huddle`, `"type":"module"`, vitest scripts).

```
services/huddle/
  package.json                                   # deps: @email-platform/domain-core, contracts, testkit
  tsconfig.json
  src/index.ts                                   # barrel: createHuddle(), types, adapters
  src/domain/huddle.ts                           # PURE — Huddle, HuddleParticipant, pure helpers (§3)
  src/domain/signal.ts                           # HuddleSignalEnvelope + type union + pure factories
  src/domain/ticket.ts                           # PURE — ticket claims shape + verify(claims, now) guard
  src/application/huddle-service.ts              # startOrJoin / leave / setMute / activeForConversation
  src/ports/outbound/repositories.ts             # HuddleRepo, HuddleRealtime, Clock, IdGenerator
  src/adapters/outbound/in-memory.ts             # InMemoryHuddleRepo, InProcessHuddleRealtime, SequentialIds
  src/adapters/outbound/file-store.ts            # FileHuddleRepo (/data/huddle/huddles.json)
```

`HuddleService` (application, owns clock/ids/authz seam):
- `startOrJoin(conversationId, userEmail, kind, authz)` — `authz.canSee` gate; `activeForConversation` → if none, create huddle + (via injected chat port) post the "🎧 Huddle started" thread root and set `threadRootMessageId`; append participant; publish `peer.joined` + `huddle.lifecycle{active:true}`.
- `leave(huddleId, userEmail)` — mark `leftAt`; if no active participants remain, set `endedAt`, post "Huddle ended (duration…)", publish `huddle.lifecycle{active:false}`.
- `setMute(huddleId, userEmail, muted)` — immutable `withMute`, publish `peer.muted`.
- `activeForConversation(conversationId)` — for the webmail badge.

> **Domain purity:** the "post a system message" side-effect is an **injected port** (`ChatBridge { postSystemMessage(conversationId, body): Promise<string /*msgId*/> }`), implemented in the SFU process by calling back into webmail (M0: a signed internal HTTP call; the master ADR's longer-term seam is NATS). This keeps `services/huddle` pure and testable with an in-memory bridge.

### 5.2 Files to CREATE — `huddle-sfu` container (signaling gateway only in M0)

```
services/huddle-sfu/                             # the deployable process (like inbound daemon)
  src/gateway.ts                                 # ws server on HUDDLE_WS_PORT, path /huddle/ws
  src/ticket-verify.ts                           # HMAC verify of the webmail-minted ticket
  src/room.ts                                    # in-memory roster: huddleId -> Set<conn>; relay signal.*
  src/chat-bridge.ts                             # ChatBridge impl → signed POST to webmail internal route
deploy/docker/Dockerfile.huddle                  # mirrors Dockerfile.daemon (pnpm exec tsx src/gateway.ts)
```

**Gateway responsibilities (M0):**
1. On connection: read `?token=`, `ticketVerify` (HMAC + exp) → `{ userEmail, conversationId }`, else close 4401.
2. On `join`: call `HuddleService.startOrJoin`; add conn to the room; send `welcome{ peers }`; broadcast `peer.joined`.
3. On `signal.offer|answer|ice`: **relay verbatim** to the other conn in the room (1:1 = exactly one other).
4. On `mute`: `HuddleService.setMute`; broadcast `peer.muted`.
5. On close/`leave`: `HuddleService.leave`; broadcast `peer.left`.
6. Rate-limit `join` per token; cap room size at 2 in M0 (reject a 3rd with `error{code:'FULL'}`).

### 5.3 Files to CREATE/MODIFY — webmail server actions

```
apps/webmail/app/mail/chats/huddle/actions.ts    # NEW server actions
```
- `mintHuddleTicket(conversationId)` — `getActor()` → `canSee` → sign ticket with `HUDDLE_TICKET_SECRET` + return `{ token, wsUrl, iceServers }` (M0 `iceServers = [{ urls: 'stun:<host>:3478' }]`).
- `getActiveHuddle(conversationId)` — server read of `activeForConversation` for the header/sidebar badge on load.

```
apps/webmail/app/api/huddle/system-message/route.ts   # NEW internal route (POST)
```
- Accepts the SFU's signed `ChatBridge` call, verifies the shared secret, calls `platform.chat.sendMessage(conversationId, 'system', body)` to post the thread root/end message. Not publicly routable intent (secret-gated); returns the new message id.

```
apps/webmail/lib/platform.ts                     # MODIFY — add `huddle` to Shared + Platform
```
- Add a `huddle: HuddleService` built from `createHuddle({ repo: new FileHuddleRepo(<dir>) })`, co-located with the chat store dir, memoized on `globalThis` exactly like `chat`.

### 5.4 Files to CREATE — client media hook + UI

```
apps/webmail/app/mail/chats/huddle/use-huddle.ts        # NEW client hook
apps/webmail/app/mail/chats/huddle/huddle-dock.tsx      # NEW join bar / dock panel
apps/webmail/app/mail/chats/huddle/participant-tile.tsx # NEW per-participant tile (avatar + mute + speaking ring)
apps/webmail/app/mail/chats/huddle/huddle-controls.tsx  # NEW mute + leave
```

`use-huddle.ts` (the media engine — keep <400 lines):
1. `getUserMedia({ audio: { noiseSuppression:true, echoCancellation:true, autoGainControl:true } })` — browser baseline (M4 upgrades this).
2. Open `WebSocket(wsUrl + '?token=' + token)`; send `join`.
3. On `welcome`/`peer.joined`: create `RTCPeerConnection({ iceServers })`; add local audio track; the **initiator** (lower email, deterministic) `createOffer` → send `signal.offer`; on `signal.answer`/`signal.ice`, apply.
4. `onicecandidate` → send `signal.ice`; `ontrack` → attach remote stream to an `<audio autoplay>`.
5. Expose `{ status, participants, muted, toggleMute, leave, speaking }`. `toggleMute` = `track.enabled = !muted` + send `mute`.
6. Cleanup on unmount/leave: stop tracks, close pc + ws.

### 5.5 Files to MODIFY — channel-header wiring

`apps/webmail/app/mail/chats/header/channel-header.tsx` — replace the disabled stub (lines 174–185):
- Add props `huddleActive?: boolean`, `huddleParticipantCount?: number`, `onStartHuddle: () => void`.
- When no active huddle: enabled "Huddle" button → `onStartHuddle()` (opens the dock, calls `mintHuddleTicket`, mounts `use-huddle`).
- When active: green "Join huddle · N" button.
- Update `apps/webmail/test/chats-header.test.tsx:79-83` (currently asserts the button is **disabled**) to assert the new enabled/active states.
- `chats-view.tsx` owns the mounted `<HuddleDock>` and passes `onStartHuddle`.

### 5.6 Ports & adapters summary (M0)

| Port (interface) | M0 adapter | Later swap |
|---|---|---|
| `HuddleRepo` | `FileHuddleRepo` (`/data/huddle`) | Postgres |
| `HuddleRealtime` | `InProcessHuddleRealtime` (SFU process) | NATS (master §4.2) |
| `ChatBridge` | signed HTTP → webmail `/api/huddle/system-message` | NATS request/reply |
| `Authz` (`canSee`) | ticket claim (`conversationId` was authorized at mint) + re-check on join | unchanged |
| browser signaling | native `WebSocket` | unchanged |
| browser media | native `RTCPeerConnection` | +mediasoup-client (M1) |

### 5.7 Compose / infra delta (M0)

Add **coturn** and **huddle-sfu** to `deploy/compose/docker-compose.yml`:

```yaml
  huddle-sfu:
    build:
      context: ../..
      dockerfile: deploy/docker/Dockerfile.huddle
    <<: *public-dns
    restart: unless-stopped
    environment:
      NODE_ENV: production
      HUDDLE_WS_PORT: '4100'
      HUDDLE_TICKET_SECRET: ${HUDDLE_TICKET_SECRET:?set in .env}
      HUDDLE_CHAT_BRIDGE_SECRET: ${HUDDLE_CHAT_BRIDGE_SECRET:?set in .env}
      WEBMAIL_INTERNAL_URL: http://webmail:3000
      HUDDLE_STORE_DIR: /data/huddle
    volumes:
      - appdata:/data                 # shares the durable volume for /data/huddle
    expose:
      - '4100'                         # WS behind Caddy; no host port

  coturn:
    image: coturn/coturn:latest
    <<: *public-dns
    restart: unless-stopped
    network_mode: host                 # TURN relay needs the real host ports/IP
    environment:
      TURN_SECRET: ${TURN_SECRET:?set in .env}
    command:
      - -n
      - --no-cli
      - --listening-port=3478
      - --fingerprint
      - --use-auth-secret
      - --static-auth-secret=${TURN_SECRET}
      - --realm=${WEBMAIL_DOMAIN}
      - --external-ip=187.127.189.84   # VPS public IP — the #1 self-hosting bug (master §4.10)
      # M0: STUN is enough (3478). TURN relay range + TURNS(5349) added in M1.
```

> **Store alignment (post-M1 fix):** `HUDDLE_STORE_DIR: /data/huddle` is set on the **webmail**
> service too. The gateway is the sole writer of `huddles.json`; webmail's read side (the
> "Join huddle · N" badge, §5.3) resolves `HUDDLE_STORE_DIR` first and only falls back to
> `<chat store>/huddle` when unset (`apps/webmail/lib/huddle-store-dir.ts`). Before this,
> webmail derived `/data/chat/huddle` while the gateway wrote `/data/huddle`, so the badge
> never lit up in the compose deployment.

**Caddyfile** (`deploy/docker/caddy/Caddyfile`) — add a WS route to the webmail block so `wss://<host>/huddle/ws` proxies to the SFU (Caddy handles the upgrade transparently):

```
{$WEBMAIL_DOMAIN} {
    encode gzip
    reverse_proxy /huddle/ws huddle-sfu:4100
    reverse_proxy webmail:3000
}
```

**`.env` additions** (never committed — add to `deploy/compose/.env.example` as placeholders only): `HUDDLE_TICKET_SECRET`, `HUDDLE_CHAT_BRIDGE_SECRET`, `TURN_SECRET`.

**Firewall (Hostinger + host):** open `3478/udp+tcp` (STUN). Media in M0 is P2P over STUN-discovered candidates; no new webmail port (WS rides 443 via Caddy).

### 5.8 Test strategy (M0)

- **Unit (vitest, `services/huddle`, ≥80%):** pure domain helpers (`withParticipantJoined/Left/withMute`, `activeParticipants`, `isActive`, `normalizeHuddle` back-compat); ticket sign/verify (valid, expired, tampered); `HuddleService.startOrJoin` idempotency (second join same huddle), leave→end lifecycle, `canSee` denial. Inject in-memory repo + fake clock/ids + in-memory `ChatBridge`.
- **Integration:** gateway `room.ts` relay — two fake WS conns, assert `signal.offer` from A arrives verbatim at B and never echoes to A; ticket rejection closes with 4401; 3rd joiner rejected `FULL`.
- **Webmail:** `mintHuddleTicket` returns a ticket only for a `canSee` member (mock `getActor`); the internal system-message route rejects a bad bridge secret.
- **No E2E of live media in CI** (needs two real browsers + STUN) — covered by the manual script below.

### 5.9 Manual verification (M0)

1. `docker compose up -d --build` locally (or on the VPS). Confirm `huddle-sfu` + `coturn` healthy.
2. Two browsers (or two profiles), both logged in as different users sharing a DM.
3. User A clicks **Huddle** in the DM header → dock appears, ticket minted, WS connects, `join` sent.
4. Verify a "🎧 Huddle started" system message posts as the thread root in that DM.
5. User B sees the header flip to **Join huddle · 1**; clicks it → `welcome{peers:[A]}` → offer/answer → **audio flows both ways**.
6. Mute on A → B's tile shows A muted (`peer.muted`).
7. A leaves → B sees `peer.left`; B leaves → "Huddle ended (duration…)" posts; `endedAt` set; badge clears.
8. Chrome `chrome://webrtc-internals` confirms an active `RTCPeerConnection` with an audio track and a selected candidate pair.

**DONE when:** two conversation members hold a 1:1 audio call in a DM/channel huddle; a huddle thread root + end message persist; the header/sidebar reflect the live huddle; unit+integration tests green ≥80%.

---

## 6. M1 — Multi-party via mediasoup SFU

**Goal:** 3+ participants in a channel huddle, each with **one** `RTCPeerConnection` to the SFU (publish up, subscribe down). Removes the P2P-mesh collapse past ~4 people.

### Files to CREATE/MODIFY
```
services/huddle-sfu/src/mediasoup/worker.ts        # NEW — create workers = CPU cores, one Router per huddle
services/huddle-sfu/src/mediasoup/transports.ts    # NEW — WebRtcTransport create/connect, announcedIp
services/huddle-sfu/src/mediasoup/producers.ts     # NEW — produce/consume, appData{source:'mic'}
services/huddle-sfu/src/gateway.ts                 # MODIFY — add createTransport/connect/produce/consume signals
services/huddle-sfu/package.json                   # MODIFY — add "mediasoup" dependency
apps/webmail/app/mail/chats/huddle/use-huddle.ts   # MODIFY — branch: 1:1 P2P fast-path vs SFU (mediasoup-client)
apps/webmail/package.json                          # MODIFY — add "mediasoup-client"
deploy/docker/Dockerfile.huddle                    # MODIFY — mediasoup builds C++ workers (add build-base, python3)
```

**Ports/adapters:** the gateway now drives in-process mediasoup Router/Transport/Producer/Consumer objects (why signaling MUST co-locate with mediasoup — §2). `RoomState` gains `router`, per-conn `sendTransport`/`recvTransport`, `producers`, `consumers`. Codecs: **Opus 48kHz + DTX** (audio); VP8 added in M2.

**Signaling additions** (from §2.2 M1 list): `createTransport{direction}` → server returns transport params; `connectTransport{dtlsParameters}`; `produce{kind,rtpParameters,appData}` → server creates producer, broadcasts `newProducer{producerId,userEmail,source}`; `consume{producerId,rtpCapabilities}` → server creates consumer, returns consumer params; `activeSpeaker` from mediasoup `audioLevelObserver`.

**Client plumbing:** `mediasoup-client` `Device.load(routerRtpCapabilities)`; create send/recv transports from server params; `transport.produce({ track })` for the mic; on `newProducer`, `transport.consume(...)` and attach the resulting track to an `<audio>`/tile.

### Compose / infra delta (M1)
- coturn: add **TURN relay range** `49160-49200/udp` + **TURNS** `5349/tcp` (TLS, reusing Caddy's Let's Encrypt cert via a mounted copy-hook), and `--min-port/--max-port`. `mintHuddleTicket` now returns HMAC TURN creds (`username=<expiry>:<email>`, `password=base64(HMAC-SHA1(TURN_SECRET, username))`).
- huddle-sfu: switch to **`network_mode: host`** (or publish a UDP range) and open **`40000-40100/udp+tcp`** (`rtcMinPort`/`rtcMaxPort`) in the Hostinger firewall; set `MEDIASOUP_ANNOUNCED_IP=187.127.189.84`; workers = `nproc`.
- Caddy still fronts only WSS/UI — **media hits host UDP ports directly** (Caddy cannot proxy RTP; master §4.10).

### Test strategy (M1)
- Unit: room state transitions (producer add/close, consumer cleanup on peer leave), codec/rtpCapabilities negotiation shape (mock mediasoup with a thin interface so the room logic is testable without native workers).
- Integration: spin a real mediasoup worker in a Node integration test; one produce + one consume round-trips rtpParameters.
- Manual: 4–6 users in a channel huddle all hear each other; `webrtc-internals` shows one PC with N-1 inbound audio; kill a tab → its producer closes, others drop that consumer cleanly.

**DONE when:** a 4–6 person channel audio huddle works through the SFU; producers/consumers clean up on leave; TURNS path verified from a restrictive network.

---

## 7. M2 — Video tracks + participant grid

### Files
```
apps/webmail/app/mail/chats/huddle/use-huddle.ts          # MODIFY — add cam track (getUserMedia video), produce with appData{source:'cam'}
apps/webmail/app/mail/chats/huddle/participant-tile.tsx   # MODIFY — render <video> when a cam consumer exists
apps/webmail/app/mail/chats/huddle/huddle-grid.tsx        # NEW — responsive tile grid + active-speaker highlight
apps/webmail/app/mail/chats/huddle/huddle-controls.tsx    # MODIFY — camera on/off + audio-only mode
services/huddle-sfu/src/mediasoup/producers.ts            # MODIFY — VP8 3-layer simulcast (180/360/720), per-consumer layer pick
```
**Ports/adapters:** no new ports; codec set gains VP8 simulcast; producer `appData.source:'cam'`. Master §4.4: per-subscriber layer selection from transport-cc/REMB — no transcode.
**Infra delta:** none new (same UDP range; bandwidth budget per master §6 — cap at ~8 video).
**Test:** unit for grid layout math + tile source selection; manual: cameras appear/disappear on toggle, active speaker gets the ring, layer downshift on a throttled network.
**DONE when:** a group huddle shows a live video grid with mute/cam toggles and active-speaker highlight.

## 8. M3 — Screen share (`getDisplayMedia`)

### Files
```
apps/webmail/app/mail/chats/huddle/use-huddle.ts          # MODIFY — getDisplayMedia → produce appData{source:'screen'}
apps/webmail/app/mail/chats/huddle/huddle-grid.tsx        # MODIFY — large "presenting" tile
apps/webmail/app/mail/chats/huddle/huddle-controls.tsx    # MODIFY — "Present"/"Stop presenting" button
services/huddle-sfu/src/mediasoup/producers.ts            # MODIFY — accept a 3rd producer per peer; contentHint:'detail', low fps/high bitrate
```
**Adapters:** screen is just another producer coexisting with the camera; honor the browser's native "Stop sharing" via the track's `ended` event → close producer.
**Infra:** none new.
**Test:** unit — a peer may hold mic+cam+screen producers simultaneously; manual: A presents, others see a large legible tile; A clicks the browser stop bar → producer closes, tile disappears.
**DONE when:** any participant can present a screen (legible text) and stop it cleanly.

## 9. M4 — Noise suppression (RNNoise WASM, insertable/WebAudio)

### Files
```
apps/webmail/app/mail/chats/huddle/audio/noise-suppressor.ts  # NEW — WebAudio graph: MediaStreamSource → RNNoise AudioWorklet → MediaStreamDestination
apps/webmail/app/mail/chats/huddle/use-huddle.ts              # MODIFY — pipe mic track through the suppressor before produce
apps/webmail/app/mail/chats/huddle/huddle-controls.tsx        # MODIFY — "Enhance voice" toggle
apps/webmail/package.json                                     # MODIFY — add "@sapphi-red/web-noise-suppressor" (MIT)
apps/webmail/public/huddle/                                   # NEW — bundled RNNoise .wasm + worklet assets (static, no CDN)
```
**Adapters/ports:** none server-side — **zero server cost**; the SFU only ever sees denoised Opus. Runs entirely on the audio thread.
**Infra:** none.
**Test:** unit for the graph wiring (mock AudioContext); manual: toggle on → keyboard/fan noise audibly drops for the remote listener; toggle off restores raw.
**DONE when:** "Enhance voice" measurably cleans the published mic track with no server involvement.

## 10. M5 — Live captions (Web Speech, Phase A)

### Files
```
apps/webmail/app/mail/chats/huddle/captions/use-captions.ts   # NEW — SpeechRecognition on local mic, emit finalized lines
apps/webmail/app/mail/chats/huddle/captions/caption-overlay.tsx # NEW — overlay / side-by-side toggle
apps/webmail/app/mail/chats/huddle/use-huddle.ts              # MODIFY — broadcast caption lines over signaling
services/huddle-sfu/src/gateway.ts                            # MODIFY — relay 'caption' signal to the room
services/huddle/src/domain/signal.ts                          # MODIFY — add 'caption' { userEmail, text, final } type
```
**Adapters:** each participant transcribes **their own** mic locally (`SpeechRecognition`) and broadcasts finalized lines; the gateway fans them out (like `reaction`). Chromium/Safari support; Firefox lacks it (degrade: show "captions unavailable").
**Infra:** none (Phase A). Whisper self-hosted (Phase B) is a later opt-in container per master §4.8/Phase 12 — out of M5.
**Test:** unit for line de-dup/finalization; manual: speaking shows captions on remote screens with an overlay/side-by-side toggle.
**DONE when:** participants see live captions of each other with a display-mode toggle, zero new server infra.

---

## 11. Security & Ops

- **Per-huddle authorization** reuses the single `canSee(conversation, userEmail)` invariant (master §4.9): the ticket is minted only for a `canSee` member, and the gateway re-checks membership on `join`. The SFU refuses `produce`/`consume` for any socket not authorized to the huddle's conversation. **No new security model.**
- **coturn credentials — never committed.** `TURN_SECRET`, `HUDDLE_TICKET_SECRET`, `HUDDLE_CHAT_BRIDGE_SECRET` live in `deploy/compose/.env` on the VPS (excluded from rsync — see `deploy/DEPLOY.md`); `.env.example` carries placeholders only. TURN uses **short-lived HMAC** creds (a few minutes TTL) minted per join — **no static TURN password ever reaches the browser**. Validate all three secrets are present at container startup; fail fast if missing.
- **TURN over TLS (TURNS `5349/tcp`)** reuses Caddy's Let's Encrypt cert (mount/copy-hook), giving the always-works, firewall-friendly path.
- **Media server does not publicly expose control ports.** The WS gateway is reachable only via Caddy (`/huddle/ws` on 443); `4100` is `expose`d, never host-published. mediasoup RTC UDP is the only directly-reachable media port (it must be, to receive RTP) and carries only DTLS-SRTP-encrypted media. The internal `/api/huddle/system-message` route is shared-secret-gated.
- **DTLS-SRTP mandatory** — all WebRTC media is encrypted by construction; no plaintext RTP.
- **Rate-limit** `join`/`produce`/`caption` per token at the gateway.
- **Resource limits:** set mediasoup workers = CPU cores; cap group video (~8) and room size; audio-only default for large channels (master §6 bandwidth ceiling). Add `deploy/compose/docker-compose.prod.yml` `mem_limit`/`cpus` for `huddle-sfu`.
- **Deploy fit (rsync + docker-compose on the Hostinger VPS):** both new services build from the repo via `docker compose up -d --build` on the **self-hosted runner on the VPS** — the exact existing CD path (`deploy/DEPLOY.md`: rsync `email-platform/` → `/opt/email-platform/`, then compose up). No new deploy mechanism. `announcedIp`/`external-ip = 187.127.189.84` is the single must-not-forget config. Open `3478/udp+tcp` (M0), then `40000-40100/udp+tcp`, `5349/tcp`, `49160-49200/udp` (M1) in the Hostinger firewall.
- **Scale-out seam:** NATS/Redis already in compose (`--profile infra`) — swap `InProcessHuddleRealtime` → NATS and add mediasoup PipeTransport federation only when one VPS saturates (master §4.10 / Phase 11). Nothing in M0–M5 blocks it.

---

## 12. "What to build next" — M0 checklist (start here)

1. **Scaffold `services/huddle`** — copy `services/chat`'s `package.json`/`tsconfig`; create `domain/huddle.ts` (pure) + `domain/signal.ts` + `domain/ticket.ts`.
2. **Write the pure-domain unit tests FIRST** (TDD): participant join/leave/mute immutability, `isActive`, `normalizeHuddle`, ticket sign/verify. Make them pass.
3. **`HuddleService`** — `startOrJoin` / `leave` / `setMute` / `activeForConversation`, with injected `HuddleRepo`, `ChatBridge`, `Authz`, clock, ids. Unit-test lifecycle.
4. **Adapters** — `InMemoryHuddleRepo` + `FileHuddleRepo` (`/data/huddle/huddles.json`); `InProcessHuddleRealtime`; barrel `index.ts` with `createHuddle()`.
5. **Wire `platform.ts`** — add `huddle` to `Shared`/`Platform`, memoized on `globalThis`, store dir co-located with chat.
6. **Server actions** — `apps/webmail/app/mail/chats/huddle/actions.ts`: `mintHuddleTicket` (canSee-gated HMAC ticket + STUN ICE) and `getActiveHuddle`. Add the internal `/api/huddle/system-message` route.
7. **`huddle-sfu` gateway** — `services/huddle-sfu/src/{gateway,ticket-verify,room,chat-bridge}.ts`: WS on `4100`, verify ticket, roster, **relay `signal.*` verbatim**, `join`/`mute`/`leave`. Integration-test the relay.
8. **`Dockerfile.huddle`** (mirror `Dockerfile.daemon`) + compose `huddle-sfu` & `coturn` (STUN only) + Caddyfile `/huddle/ws` route + `.env.example` placeholders.
9. **Client** — `use-huddle.ts` (getUserMedia + one `RTCPeerConnection` + WS signaling), `huddle-dock.tsx`, `participant-tile.tsx`, `huddle-controls.tsx`.
10. **Header wiring** — enable the Huddle button in `channel-header.tsx` (active vs start states); mount `<HuddleDock>` in `chats-view.tsx`; update `test/chats-header.test.tsx` to the new enabled/active assertions.
11. **Manual verify** per §5.9 (two browsers, audio both ways, thread root, end message, `webrtc-internals`).
12. **Ship M0**, then proceed to M1 (mediasoup) — no throwaway work, the gateway/ticket/room/UI all extend.

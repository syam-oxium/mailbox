# huddle-sfu — Deep Dive

> The **deployable huddle signaling + media gateway**: a standalone Node WS process behind Caddy at `wss://<host>/huddle/ws` that authenticates sockets with webmail-minted HMAC tickets, drives `HuddleService` for roster/lifecycle, and picks the media path by conversation kind — **DM** huddles get a dumb 1:1 `signal.*` relay (browser P2P `RTCPeerConnection`), **channel** huddles fan out through an embedded **mediasoup SFU** (one Router per huddle, per-peer send/recv transports, producers/consumers). All media self-hosted and free (mediasoup + coturn). Capability **CAP-HDL**, acceptance criteria **SYS-CHT-001** (`services/huddle-sfu/README.md:1-18`). The pure domain lives in `@email-platform/huddle` (see `huddle.md`).

All paths relative to `email-platform/services/huddle-sfu/` unless prefixed.

---

## 1. Source map

Nine source files + three integration test files, ~2.7k lines.

### `src/ticket-verify.ts` (38 lines)

Gateway-edge ticket verification (huddle plan §2.1, §5.2 step 1). `VerifiedTicket {userEmail, conversationId}` (L11-15). `verifyGatewayTicket(token, secret, nowMs = Date.now())` (L25-38): missing token ⇒ `{ok:false}`; otherwise delegates to `@email-platform/huddle`'s `verifyTicket` (constant-time MAC + pure shape/expiry guard) and adapts the claims. **Any** failure — missing, tampered, malformed, expired — collapses to `{ok:false}` so the caller closes **4401** and the reason is deliberately not leaked to the client (L20-24). `nowMs` is injectable for tests. The secret comes from `HUDDLE_TICKET_SECRET` read by the boot code, never here.

### `src/chat-bridge.ts` (68 lines)

The SFU-side `ChatBridge` adapter. `BRIDGE_SECRET_HEADER = 'x-huddle-bridge-secret'` (L11-12, mirrors the inbound daemon's `x-inbound-secret` convention); `SYSTEM_MESSAGE_PATH = '/api/huddle/system-message'` (L14-15). `HttpChatBridge` (L36-66) POSTs `{conversationId, body}` to `<WEBMAIL_INTERNAL_URL>/api/huddle/system-message` with the shared secret header (trailing slashes stripped from the base URL, L42), injectable `fetch` for tests (L23, 44). **Fails LOUD**: non-2xx throws with status+detail (L56-59); a 2xx missing a non-empty string `id` throws too (L60-64) — "a huddle's thread-root/end message must not silently vanish" (L32-35). Webmail stays the sole writer of chat state; NATS request/reply is the documented later swap with the same port shape (L6-8).

### `src/room.ts` (148 lines) — M0 roster + verbatim relay

- `RoomConn` (L10-16): the minimal transport surface — `send(frame)` + the ticket-verified `userEmail`; satisfied by a real `ws` socket wrapper or a test fake.
- `MAX_ROOM_SIZE = 2` (L18-19): the DM cap — a 1:1 P2P huddle is exactly two peers (M0, unchanged).
- `MAX_CHANNEL_ROOM_SIZE = 16` (L21-25): the channel signaling cap (media fans through the SFU; video is bandwidth-capped separately ~8 in M2).
- `Room` (L29-98): a `Set<RoomConn>` with a **per-room cap fixed at construction** (default 2, L39-42). `join` (L54-61): rejects `FULL` only when the conn isn't already present and the room is at cap — **a re-add of an already-present conn is idempotent and never counts as full**; success returns the pre-existing peers for the `welcome` roster. `remove` idempotent (L63-66); `isEmpty`/`isFull`/`connections` (L68-81). `relay(sender, frame)` (L83-92): forwards the already-serialized frame **verbatim to every conn except the sender** — never echoed back; size-agnostic loop. `broadcast(frame)` (L94-97): every conn **including** the sender (lifecycle events). Frames are never mutated; no SDP inspection.
- `Rooms` (L100-148): `huddleId → Room`, created lazily on first join with the caller's cap and **dropped when empty** so memory tracks live huddles only. `join` (L128-139): on `FULL`, a freshly-created empty room is discarded so a rejected first-and-only join never leaks a room; **the cap is fixed at creation, so a huddle's kind is bound the first time anyone joins**. `isFull(huddleId)` (L123-126): no room ⇒ not full — the gateway's pre-check helper. Single-process in M0; NATS-backed fan-out is the M1+ swap without changing this shape (L101-104).

### `src/gateway.ts` (726 lines) — the process. FULL account

Module doc (L1-13): a *dumb relay* — authenticate → drive `HuddleService` → room roster → forward `signal.*` verbatim; "this is also exactly where mediasoup lands in M1, so nothing here is throwaway". Flow per §5.2: connect → verify `?token=` else 4401; `join` → `startOrJoin` → room add → `welcome{peers}` + `peer.joined`; `signal.*` → relay; `mute` → `setMute` + `peer.muted`; close/`leave` → `leave` + `peer.left`.

**Constants & helpers (L48-62)**
- `WS_PATH = '/huddle/ws'` (L48-49) — anything else rejected at upgrade (the `WebSocketServer{path}` option, L713).
- `CLOSE_UNAUTHORIZED = 4401` (L51-52).
- `requireEnv(name)` (L54-62): missing required secret ⇒ `console.error` + **`process.exit(1)`** — fail-fast at boot, never a half-configured gateway (security §11).

**`ConnState` (L64-77)** — per-connection state, "immutable-by-replacement" (fields assigned as the connection advances): the verified `ticket`; `huddleId?` set on first successful `join`; `kind?` learned on join and **selecting the media path** (P2P relay for `dm`, SFU for `channel`); `peerId` — a stable monotonic per-connection key (`peer-N`, L142-143) used as the SFU peer id; `conn` — the `RoomConn` view over the live socket.

**`HuddleGateway` (L87-617)**

- Fields (L88-93): own `SequentialIds` + `SystemClock` (the id/clock seam for envelopes *the gateway mints*: welcome/peer.*/error), a `Rooms` roster, a `WeakMap<WebSocket, ConnState>`, `peerSeq`.
- Constructor (L95-105): `(service: HuddleService, authz: Authz, sfu?: SfuRooms)`. **`sfu` is optional** so the M0 relay tests (and any deployment without a native worker) construct the gateway without it — then a channel join degrades to the P2P relay path and SFU RPCs return typed errors; in production it is always wired by `startGateway`.
- `meta()` (L107-110), `sendEnvelope` (L112-115, no-op if socket not OPEN), `rejectUnauthorized` (L117-120).

**`handleConnection(ws, req, secret)` (L122-160)**
1. Extract `?token=` from the request URL (L127) → `verifyGatewayTicket`; failure logs `"WS rejected: bad or absent ticket (4401)"` (so a secret/param mismatch is visible instead of a silent 4401, L130-131) and closes 4401.
2. Build the `RoomConn` (its `send` checks `readyState === OPEN`, L136-141), assign `peer-${++peerSeq}`, store `ConnState` in the WeakMap (L142-143).
3. **The serial promise chain (L144-156) — the first-join race fix, rationale verbatim from the code:** the client fires `join` and `getRouterRtpCapabilities` back-to-back; handling frames concurrently let the caps RPC (and the transport RPCs) run *before* `join` finished creating the mediasoup Router, so the whole SFU setup aborted with `SFU_UNAVAILABLE` before ICE ever started — "the deterministic cause of every first-join 'Huddle unavailable'". A **per-connection promise chain** (`queue = queue.then(() => handleMessage(...)).catch(log)`) makes each frame — in particular `join`, including its async `sfu.ensure` — fully complete before the next frame is handled. Errors are logged and never break the chain (the `.catch` returns a resolved link).
4. `ws.on('close', () => void this.handleClose(ws))` (L157-159).

**`handleMessage(ws, raw)` (L162-212)** — parse + dispatch. Malformed JSON ⇒ soft `error{BAD_FRAME}` (L167-172). Every frame except `signal.ice` and `join` is logged as `rpc ← <type> (<email>)` (L173-178) — the diagnostic for "connects to signaling but no media": the *first RPC the client fails to send* becomes visible. The `switch` (L179-211) routes: `join`→`onJoin`; `signal.offer|answer|ice`→`onSignal` (with the **raw string**, for verbatim relay); `mute|video|screenshare`→their handlers; the six SFU RPCs→their handlers; `leave`→`onLeave`; anything else ⇒ `error{UNKNOWN_TYPE}`.

**`onJoin(ws, state, env)` (L214-294)** — the most intricate handler:
1. Idempotence: a second `join` on the same socket is ignored (`state.huddleId` set, L221).
2. `kindFromPayload(env.payload)` (L222; helper L629-635: only an explicit `kind:'dm'` yields `dm`, anything unexpected defaults `channel`).
3. **Capacity pre-check BEFORE `startOrJoin` (L224-232) — the ghost-participant fix:** if a huddle already exists for the ticket's conversation and its signaling room `rooms.isFull(existing.id)`, reply `error{FULL}` and return **without persisting anything**. Rationale (proved by the regression test, room-relay.test.ts:253-262): if `startOrJoin` ran first, a 3rd DM peer rejected `FULL` would already be written into the huddle record; that socket's `handleClose` returns early (its `huddleId` was never set) so `service.leave` never rolls it back — the phantom keeps `activeParticipants > 0` forever, `endedAt` is never set, and the "Huddle ended" message never posts.
4. `service.startOrJoin(ticket.conversationId, ticket.userEmail, kind, this.authz)` (L234-249); a service rejection (e.g. authz) replies `error{JOIN_DENIED}`. **The persisted huddle's `kind` wins over the client's join payload** (L243-245) — an existing huddle can never be flipped between P2P and SFU by a later joiner's payload.
5. Room join with the per-kind cap (`channel` ⇒ 16, `dm` ⇒ 2, L250-251). On the **rare race** where another peer filled the room between the pre-check and here: **roll back the just-persisted join** via `service.leave(...).catch(() => undefined)` and reply `error{FULL}` (L252-258) — the huddle roster never includes a peer that cannot signal.
6. Commit `state.huddleId`/`state.kind` (L259-260) + a join log line (L261-263).
7. **Channel + SFU (L265-283):** `await this.sfu.ensure(huddleId)` (Router up or reused) → `sfuRoom.addPeer(peerId, email)` → **late-joiner catch-up**: send the newcomer a `newProducer` envelope for every producer already live in the room, skipping its own (L272-275). SFU setup failure is contained: log + `error{SFU_UNAVAILABLE}`, but the join itself stands (signaling/roster still works). DM huddles skip this block entirely.
8. `welcome{huddleId, peers}` to the joiner (roster from the room's pre-existing peers, L285-292), then `peer.joined` **broadcast to the whole room including the joiner** (L293).

**`newProducerEnvelope` (L296-306)** — builds the `newProducer` fan-out from a `RoomProducer` (producer id, owner email, kind, appData).

**`onSignal(state, raw)` (L308-313)** — `signal.*`: relay the **raw frame verbatim** to the other peer(s) via `room.relay` — never to the sender, no parsing/inspection. Ignored before `join`.

**`onMute` (L315-332) / `onVideo` (L334-355) / `onScreenshare` (L357-383)** — the same mirror-pattern trio: no-op before join; extract the flag with a safe default (`mutedFromPayload` L637-647 defaults `true` — the safe intent; `videoOnFromPayload` L649-659 defaults `true` — Slack's video-on default; `screenshareOnFromPayload` L661-671 defaults `false`); `service.setMute/setVideo/setScreenshare`; on failure reply a typed error (`MUTE_FAILED`/`VIDEO_FAILED`/`SCREENSHARE_FAILED`); on success broadcast `peer.muted`/`peer.video`/`peer.screenshare` to the room. Media itself never passes here — camera flips are local `track.enabled` changes; screen media rides P2P `replaceTrack` (DM) or a separate SFU producer (channel); only the on/off intent is relayed.

**SFU RPC handlers (L385-549) — channel huddles only.** Each request **echoes the client's correlation id** back in the response envelope's `id` so mediasoup-client can await it (L386-388).

- `requireSfuRoom(ws, state, env)` (L390-422) — the centralized guard: not joined ⇒ `error{NOT_JOINED}`; DM kind or no SFU registry ⇒ `error{NOT_SFU, "SFU signaling is only for channel huddles"}`; no live room ⇒ `error{SFU_UNAVAILABLE}`. Returns the room or null.
- `onGetRouterRtpCapabilities` (L424-435): replies `{routerRtpCapabilities}` from the huddle's Router — the client's `Device.load(...)` input.
- `onCreateTransport` (L437-457): direction coerced (`'recv'` explicit, else `'send'`, L445-446); `room.createWebRtcTransport(peerId, direction)`; failure ⇒ `error{TRANSPORT_FAILED}`.
- `onConnectTransport` (L459-478): `room.connectWebRtcTransport(peerId, transportId, dtlsParameters)` completes the DTLS handshake; replies `{connected:true}`; failure ⇒ `error{CONNECT_FAILED}`.
- `onProduce` (L480-507): `room.produce(peerId, payload)` → reply `{producerId}` to the producer, then **`broadcastExcept`** a `newProducer` to every OTHER peer (L495-499) so they consume it; failure ⇒ `error{PRODUCE_FAILED}`.
- `onConsume` (L509-528): `room.consume(peerId, payload)` → reply the consumer params (created paused, carrying **real** rtpParameters — see sfu-room below); failure ⇒ `error{CONSUME_FAILED}`.
- `onResumeConsumer` (L530-549): `room.resumeConsumer(peerId, consumerId)` → `{resumed:true}`; failure ⇒ `error{RESUME_FAILED}`.

**`onLeave(ws)` (L551-555)** — explicit `leave`: run the full `handleClose` lifecycle, then close the socket with `1000 'left'` if still open.

**`handleClose(ws)` (L557-586) — the ordering is load-bearing:**
1. Pop the `ConnState`; a socket that never stored state (rejected ticket) or never joined (`huddleId` unset — e.g. the rejected-FULL 3rd peer) returns early, deliberately touching nothing (L563-567).
2. **SFU teardown FIRST** (channel only, L569-577): `sfu.removePeer(huddleId, peerId)` closes this peer's transports/producers/consumers and returns the closed producer ids; broadcast a `producerClosed` for each — done **before** `peer.left` "so remote tiles stop rendering stale media". DM huddles: no-op.
3. `rooms.remove(huddleId, conn)` (L579) — drop from the signaling roster (room GC'd when empty).
4. `service.leave(huddleId, email)` (L580-584) — persist the departure (posts "Huddle ended (…)" if last out); failure logged, never thrown.
5. `peer.left` broadcast to whoever remains (L585). Idempotent — the WeakMap pop makes a double close a no-op.

**Fan-out helpers (L588-596)**: `broadcast` = room.broadcast (everyone); `broadcastExcept` reuses `room.relay(sender, …)` (everyone but the sender — `newProducer`).

**`sendReply(ws, req, payload)` (L598-616)**: if the payload is already a built envelope (an `errorEvent`; detected by `isEnvelope` L619-627 checking `v===1` + string `type`) send it **with `id` overwritten to the request's id**; otherwise wrap the raw payload in a generic envelope reusing the request's `type` and `huddleId`, echoing `req.id`. This is the whole request/response correlation layer — no per-RPC response types needed.

**Payload readers (L629-671)** and `errorMessage` (L673-676) — defensive `unknown`-narrowing helpers, defaults documented above.

**`TICKET_AUTHZ` (L678-683)**: `{ canSee: async () => true }` — the gateway's M0 `Authz`. Correct for M0 because the ticket already carried a `canSee`-verified `conversationId` from webmail's mint; **a live re-check into chat is the documented §5.6 hardening seam** and swaps in here without touching the gateway flow. (Risk discussion in §8.)

**`startGateway()` (L685-721)** — boot:
- `HUDDLE_WS_PORT` (default 4100); `requireEnv('HUDDLE_TICKET_SECRET')`, `requireEnv('HUDDLE_CHAT_BRIDGE_SECRET')`, `requireEnv('WEBMAIL_INTERNAL_URL')` — **fail-fast exit(1)** on any missing secret (L687-690); `HUDDLE_STORE_DIR` default `/data/huddle` (L691).
- Wire `HttpChatBridge` + `createHuddle({repo: new FileHuddleRepo(storeDir), chat})` (L693-694) — the gateway is the huddle-store **writer**.
- Build the mediasoup side (L696-702): `loadSfuConfig()` → `SfuWorkerPool(new MediasoupWorkerFactory(config), config.numWorkers)` → `SfuRooms(pool)` → `new HuddleGateway(service, TICKET_AUTHZ, sfu)`. Workers are **lazy** — booting does not require the native worker until a channel huddle actually starts (L696-699). Boot log prints workers/announcedIp/rtcPorts (L704-707).
- HTTP server answers every plain request `426 upgrade required` (L709-712); `WebSocketServer({server, path: WS_PATH})` (L713); each connection → `gateway.handleConnection(ws, req, ticketSecret)` (L714-716); listen log (L718-720).
- **Autostart guard (L723-726)**: boots on import unless `HUDDLE_SFU_NO_AUTOSTART === '1'` — tests set the env then dynamically import the class (static imports hoist, so a static import would boot a real listener; see both test files' `beforeAll`).

### `src/mediasoup/types.ts` (88 lines) — the structural `Ms*` seam

Why hand-written interfaces instead of `import type { Worker } from 'mediasoup'` (L1-12): mediasoup ships a **native C++ worker compiled at install time and unavailable in CI**; the plan mandates mocking the Worker/Router/Transport tree. Declaring the exact slice used lets `SfuRoom`/`SfuWorkerPool` be unit-tested against plain-object fakes while real mediasoup objects satisfy the same shape structurally at runtime — the same ports-and-adapters seam as the rest of the codebase.

- `MsProducer` (L22-28): `id`, `kind`, `appData`, `close()`.
- `MsConsumer` (L30-43): `id`, `producerId`, `kind`, **`rtpParameters`** — the doc block (L33-40) states the invariant: this is the blob the browser MUST feed to `recvTransport.consume(...)`; "dropping it (returning `{}`) leaves every remote track dead, so it is surfaced through the whole consume path". Plus `resume()`, `close()`.
- `MsTransport` (L45-60): `connect({dtlsParameters})`, `produce`, `consume({... paused?})`, `close`.
- `CreatedTransport` (L62-66): `{transport, clientParams}` — clientParams = id + ICE/DTLS for the browser.
- `MsRouter` (L68-74): `rtpCapabilities`, `canConsume`, `createWebRtcTransport(direction)`, `close` — one Router per CHANNEL huddle.
- `MsWorker` (L76-80) mints Routers; `MsWorkerFactory` (L82-85) is the seam tests replace.
- RTP/DTLS/ICE payloads stay opaque `MediasoupBlob`s — the room shuttles, never inspects (L10-12).

### `src/mediasoup/worker.ts` (248 lines) — config, wrapping, pool

- `MEDIA_CODECS` (L15-30): **Opus** 48 kHz stereo with DTX + **VP8** — the M1 codec set.
- `SfuConfig` (L32-42) + `loadSfuConfig(env)` (L44-54): `announcedIp` from `MEDIASOUP_ANNOUNCED_IP` / `ANNOUNCED_IP` (default `127.0.0.1` — **MUST be the VPS public IP in prod; the #1 self-host bug**, L33 & module doc L3-6); `listenIp` default `0.0.0.0` (container); `rtcMinPort`/`rtcMaxPort` from env, **default 40000-40100 — must match the firewall range** (master §4.10); `numWorkers` default `os.cpus().length`, floor 1.
- `MediasoupModule`/`Raw*` (L56-98): narrow structural types for the dynamically-imported module — no `@types/mediasoup` at compile time, never an eager native load.
- `wrapTransport(raw)` (L100-144): adapts a raw transport to `MsTransport` + clientParams. Its `consume` wrapper carries a pointed comment (L126-128): the consumer's `rtpParameters` are **forwarded, never dropped**.
- `wrapRouter(raw, config)` (L146-172): `createWebRtcTransport` passes `listenIps: [{ip: listenIp, announcedIp}]`, `enableUdp/enableTcp/preferUdp` (L152-157), and hooks **`icestatechange` / `dtlsstatechange` / `iceselectedtuplechange`** logging per transport (L158-167) — "the single most useful signal when a huddle connects to signaling but has no media", and the selected tuple distinguishes a direct host path from a coturn relay path. Low volume, kept on in production.
- `MediasoupWorkerFactory` (L174-202): **`await import('mediasoup')` lazily inside `createWorker`** (L183) so importing this module (for `loadSfuConfig` etc.) never pulls the native addon; worker created with the fixed RTC port range, `logLevel:'warn'`; **`worker.on('died') ⇒ process.exit(1)`** for supervisor restart (L189-192).
- `SfuWorkerPool` (L204-246): tiny **round-robin** pool sized to `numWorkers`. `start()` (L219-230) idempotently and concurrency-safely spins workers up (a single `starting` promise); `createRouter()` (L232-239) rotates `nextIndex % workers.length` so each channel huddle's Router lands on the next core; `close()` tears the pool down.

### `src/mediasoup/sfu-room.ts` (230 lines) — one channel huddle's SFU state

One `SfuRoom` = one Router + per-peer `{sendTransport?, recvTransport?, producers, consumers}` (`PeerState` L34-42). Constructed with an already-created Router so the room is "pure orchestration and trivially testable with a fake Router" (L50-53). Concurrency note (L11-13): the SFU is single-process and the maps are mutated **only from the gateway's serialized message handler**.

- `getRouterRtpCapabilities` (L64-67); `addPeer` idempotent (L69-77); `existingProducers` (L80-83) — the late-joiner catch-up source; `requirePeer` (L85-89).
- `createWebRtcTransport(peerId, direction)` (L91-109): one of each direction per peer; **a repeat replaces (and closes) the prior** — client re-init; returns `{direction, ...clientParams}`.
- `connectWebRtcTransport` (L111-119) via `findTransport` (L121-126, throws for a foreign transport id).
- `produce(peerId, payload)` (L128-152): validates the transport is *this peer's send transport*; produces with `appData` enriched by `{peerId, userEmail}`; indexes the producer both per-peer and in the room-global `producers` map (consume + catch-up); returns `{producerId, roomProducer}` for the gateway's `newProducer` fan-out.
- `consume(peerId, payload)` (L154-188): requires a recv transport and a live producer; gates on `router.canConsume` (capability negotiation); creates the consumer **`paused: true`** (mediasoup best practice — the client resumes via `resumeConsumer` once its media element is wired, avoiding the initial-keyframe race, L155-159); the response carries the consumer's **REAL `rtpParameters`** with the in-code warning (L179-186): "Returning `{}` here silently kills every remote track (both ways)" — the shipped no-media bug, now guarded end-to-end (fake stores non-empty params, test asserts they flow through).
- `resumeConsumer` (L190-196).
- `removePeer(peerId)` (L198-216): drops the peer, closes its producers (removing each from the room index), closes its consumers and both transports, returns the closed producer ids for `producerClosed` fan-out. Idempotent.
- `isEmpty` (L218-221); `close()` (L223-227) removes every peer then closes the Router.

### `src/mediasoup/sfu-rooms.ts` (63 lines) — the registry

`huddleId → SfuRoom`, mirroring the M0 `Rooms` shape (L1-7). Router minted lazily on first join; room closed + dropped when the last participant leaves, so mediasoup resources track live channel huddles only; DM huddles never reach here.

- **`pending` map (L13-14) — the single-Router guard**: `ensure(huddleId)` (L23-41) returns the existing room, else the in-flight creation promise, else registers a new creation promise before awaiting `pool.createRouter()` — so **two concurrent first-joins share exactly ONE Router** (test: sfu-room.test.ts:296-303).
- `removePeer` (L43-56): delegates to the room; when it empties, `room.close()` (Router closed) and the entry is dropped; returns closed producer ids.
- `closeAll` (L58-62): process shutdown.

### `src/mediasoup/mediasoup-module.d.ts` (13 lines)

Ambient `declare module 'mediasoup'` stub (intentionally untyped) so the package **type-checks without the native package installed** — the worker only compiles inside the Docker build (`deploy/docker/Dockerfile.huddle`); `worker.ts` accesses the real API only through its own structural cast, so the stub merely satisfies the module resolver.

### Tests

`tests/integration/room-relay.test.ts` (392), `tests/integration/gateway-sfu.test.ts` (357), `tests/integration/sfu-room.test.ts` (357) — see §7.

---

## 2. Domain model

huddle-sfu owns **no domain of its own** — it composes `@email-platform/huddle`'s domain (Huddle/participants, ticket claims, signal envelope; see `huddle.md` §2). Its process-local models are:

| Model | Where | Shape / invariants |
|---|---|---|
| `VerifiedTicket` | ticket-verify.ts:11-15 | `{userEmail, conversationId}` — everything the gateway needs; produced only from a signature-valid, unexpired ticket. |
| `ConnState` | gateway.ts:64-77 | ticket + `huddleId?`/`kind?` (set on join; kind selects P2P vs SFU) + `peerId` + `RoomConn`. Keyed by socket in a WeakMap. |
| `Room`/`Rooms` | room.ts | live-connection roster per huddle; cap 2 (dm) / 16 (channel) fixed at creation; relay-except-sender vs broadcast-including-sender. |
| `RoomProducer` | sfu-room.ts:25-32 | `{producer, peerId, userEmail, kind, appData}` — the fan-out/catch-up descriptor. |
| `PeerState` | sfu-room.ts:34-42 | per-peer transports/producers/consumers maps. |
| Signal envelope | `@email-platform/huddle` signal.ts | `{v:1, type, id, ts, huddleId?, payload}`; M0 P2P types + M1 SFU RPCs (additive); DM sockets get `NOT_SFU` for any SFU RPC. |

---

## 3. Application logic

The gateway *is* the application layer here; §1's gateway.ts account covers it exhaustively. The condensed lifecycle:

1. **connect** → ticket verify (any failure ⇒ close 4401, reason withheld) → per-connection **serial promise chain** installed.
2. **join** → capacity **pre-check** (persist nothing for a doomed joiner) → `HuddleService.startOrJoin` (canSee via `Authz`; posts "🎧 Huddle started" over the secret-gated `HttpChatBridge` on first create; idempotent thereafter) → room join with per-kind cap → **race rollback** via `service.leave` on late `FULL` → (channel) `SfuRooms.ensure` + `addPeer` + producer catch-up → `welcome` + `peer.joined`.
3. **signal.*** (DM) → verbatim relay to the other peer.
4. **SFU RPCs** (channel) → `requireSfuRoom` guard → SfuRoom call → correlated reply (`sendReply` echoes the request id); `produce` additionally fans `newProducer` to the others.
5. **mute/video/screenshare** → service persist → room broadcast of the peer event.
6. **close/leave** → SFU peer teardown + `producerClosed` broadcasts **before** `peer.left` → room remove → `service.leave` (posts "Huddle ended (Nm Ns)" when the last participant departs) → `peer.left`.

Ticket crypto (sign at webmail / constant-time verify here) is `@email-platform/huddle`'s `signTicket`/`verifyTicket` — details in `huddle.md` §3.

---

## 4. Ports & adapters

huddle-sfu is itself the adapter layer around the pure `@email-platform/huddle` core:

| Seam | Implementation here |
|---|---|
| `ChatBridge` | `HttpChatBridge` (chat-bridge.ts) — signed POST to webmail's `/api/huddle/system-message`; fail-loud. |
| `Authz` | `TICKET_AUTHZ` (gateway.ts:678-683) — ticket-trust; live re-check = §5.6 seam. |
| `HuddleRepo` | `FileHuddleRepo` from `@email-platform/huddle` at `HUDDLE_STORE_DIR` (gateway.ts:691-694). |
| Ticket verify | `verifyGatewayTicket` (ticket-verify.ts) over the shared crypto util. |
| Transport | `ws` `WebSocketServer` at `/huddle/ws` over a bare Node HTTP server (gateway.ts:709-716); `RoomConn` abstracts the socket for rooms/tests. |
| Media | `Ms*` structural interfaces (mediasoup/types.ts) ← real mediasoup via `MediasoupWorkerFactory`'s lazy dynamic import (worker.ts:179-202) or plain-object fakes in CI. |

The browser counterpart consumes the same signal envelope via `apps/webmail/app/mail/chats/huddle/use-huddle.ts` (P2P) and `use-sfu-transport.ts` (mediasoup-client `Device`/transports) — see `huddle.md` §6.

---

## 5. Persistence ("DB") schema

**huddle-sfu is stateless as a service.** It keeps only in-memory runtime state (rooms, SFU peers/routers, per-socket ConnState) that dies with the process by design. Durable huddle state lives in the **webmail-owned store layout** — the gateway writes it *through the `@email-platform/huddle` service* into `FileHuddleRepo(HUDDLE_STORE_DIR)` (gateway.ts:691-694; compose: `HUDDLE_STORE_DIR=/data/huddle` on the shared `appdata` volume — set on **both** this container and webmail), which is the same `huddles.json` + `huddle-store-version.json` (`{version: 1}`) documented field-by-field in `huddle.md` §5. Webmail reads that file with its own `FileHuddleRepo` — it resolves `HUDDLE_STORE_DIR` first, falling back to `<chatStoreDir>/huddle` only when unset (`apps/webmail/lib/huddle-store-dir.ts`, wired in `apps/webmail/lib/platform.ts`) — via the store's mtime-aware reload; the gateway is the **sole writer**. Chat side effects (the lifecycle messages) are likewise never written locally — they go through the bridge route so webmail remains the sole writer of chat state. Crash consequence: no on-disk state to corrupt here, but in-flight rooms vanish while `huddles.json` may retain an "active" huddle until a later re-join/leave cycle (risk §8.6 in huddle.md).

---

## 6. UI flow + deploy topology

End-to-end (client-perspective details in `huddle.md` §6):

1. **Mint**: webmail server action `mintHuddleTicket` (`apps/webmail/app/mail/chats/huddle/actions.ts:134-160`) — `getActor` + `canSee`, `buildClaims`(TTL 120 s)+`signTicket` under `HUDDLE_TICKET_SECRET`, plus `iceServers` (STUN 3478 + coturn ephemeral-cred TURN over udp *and* tcp when `TURN_SECRET` set, L96-119) and the server-resolved `kind`.
2. **Connect**: browser opens `wss://<WEBMAIL_DOMAIN>/huddle/ws?token=…`. **Caddy** proxies the upgrade to the host-networked gateway: `reverse_proxy /huddle/ws host.docker.internal:4100`, declared before the catch-all webmail proxy (`deploy/docker/caddy/Caddyfile:9-14`).
3. **Join**: `use-huddle` sends `join{kind}` and (channel) immediately `getRouterRtpCapabilities` — safe because of the gateway's serial chain. DM path: single `RTCPeerConnection`, `signal.*` relayed. Channel path: `use-sfu-transport`'s `createSfuSession` runs the caps→transports→produce/consume RPC ladder; remote tracks are routed by `appData.source` (`mic|cam|screen`) to tiles.
4. **Media**: mediasoup binds `40000-40100` udp+tcp directly on the host (`network_mode: host` — docker-proxy source-NATs UDP so ICE never completes behind it; see the compose comment) and advertises `MEDIASOUP_ANNOUNCED_IP` in ICE candidates; restrictive-NAT clients fall back to the **coturn** relay (host network, 3478 + relay range 49160-49200, `--use-auth-secret/--static-auth-secret=$TURN_SECRET`, `--external-ip=$HUDDLE_EXTERNAL_IP`). All RTC media is DTLS-SRTP encrypted.
5. **Lifecycle chat lines**: gateway → `HttpChatBridge` → `POST http://127.0.0.1:3000/api/huddle/system-message` (webmail publishes 3000 on host loopback exactly for this) with `x-huddle-bridge-secret`; the route constant-time-compares the secret and calls `platform.chat.sendSystemMessage` (the deliberate canSee bypass), returning the message id (`apps/webmail/app/api/huddle/system-message/route.ts`).
6. **Badges**: `HuddleService` publishes `huddle.lifecycle`; webmail's page load reads `getActiveHuddle` from the shared store for the "Join huddle · N" header badge.

**Deploy summary** (`deploy/compose/docker-compose.yml` huddle-sfu + coturn services; `deploy/docker/Dockerfile.huddle`; `deploy/DEPLOY.md:41-56`):

| Piece | Detail |
|---|---|
| Image | `Dockerfile.huddle` — the only image that builds mediasoup's native worker; runs `pnpm exec tsx services/huddle-sfu/src/gateway.ts`, `HUDDLE_WS_PORT=4100`. |
| Network | `network_mode: host` (required: docker-proxy breaks mediasoup ICE). WS :4100 stays private behind Caddy; only media ports are internet-exposed. |
| Env | `HUDDLE_TICKET_SECRET`, `HUDDLE_CHAT_BRIDGE_SECRET` (shared with webmail), `WEBMAIL_INTERNAL_URL=http://127.0.0.1:3000`, `HUDDLE_STORE_DIR=/data/huddle` (same value set on webmail — read side of the shared store), `MEDIASOUP_ANNOUNCED_IP=$HUDDLE_EXTERNAL_IP`, `MEDIASOUP_RTC_MIN/MAX_PORT` (40000/40100). |
| Firewall (Hostinger default-deny — every port needs an explicit Accept rule) | `3478 udp+tcp` coturn STUN+TURN; `40000-40100 udp+tcp` mediasoup RTC (**must match `rtcMinPort..rtcMaxPort`**); `49160-49200 udp` TURN relay; `5349 tcp` TURNS = not-yet-enabled follow-up (needs the Caddy cert mounted). |
| The #1 self-host bug | `HUDDLE_EXTERNAL_IP` must be the VPS public IP — it feeds both coturn `--external-ip` and mediasoup `announcedIp`; wrong value ⇒ signaling works, media never flows. The per-transport ICE/DTLS/tuple logs (worker.ts:158-167) are the diagnostic. |

---

## 7. Tests & enforced invariants

All three suites run **without a native mediasoup worker** (structural fakes) and without a real listener (autostart guard + dynamic import in `beforeAll`).

### `tests/integration/room-relay.test.ts` (392 lines)

| Block | Invariants |
|---|---|
| Room relay (L41-119) | `signal.offer` from A reaches B **byte-for-byte verbatim** and is never echoed to A; answer/ice go only to the non-sender; `welcome` roster = exactly the peers already present; **3rd joiner into a 1:1 room ⇒ `{ok:false, code:'FULL'}`** and the room still holds only the two originals; a re-join of an already-present conn never counts as full; `MAX_ROOM_SIZE === 2` asserted. |
| Rooms roster (L121-152) | cap enforced through the roster; room dropped once the last conn leaves; a fresh huddle id always accepts its first two joins. |
| Broadcast (L154-214) | `peer.muted` reaches EVERY conn including the sender; `peer.video` (M2) and `peer.screenshare` (M3) mirror the mute path exactly, payloads verified. |
| Ticket edge (L216-251) | valid ticket → identity extracted (email normalized); absent/empty, expired (boundary +1 ms), wrong-secret, and structurally malformed tokens all rejected. |
| **Ghost-participant regression (L253-386)** | Drives the real `HuddleGateway.onJoin/handleClose` over a shared in-memory service/repo/chat: two DM peers welcomed; the 3rd gets `FULL`, **no welcome, and is never persisted** into the huddle record; its close leaves the roster untouched (early-return path); both real peers leaving ends the huddle (`endedAt` set, `activeForConversation` null) and **exactly one "Huddle ended (…)" system message posts**. This is the regression guard for the pre-check-before-persist ordering in `onJoin`. |

### `tests/integration/gateway-sfu.test.ts` (357 lines)

| Block | Invariants |
|---|---|
| Channel drives the SFU (L154-297) | `getRouterRtpCapabilities` answered from the huddle Router with the request's correlation id; **`join` + caps fired back-to-back with no await between them still succeeds — the serial-chain first-join race fix** (the caps reply must NOT be an error envelope, L170-191); transport→produce ladder works and `newProducer` reaches **only the other peer** (producer never self-notified); a producing peer's close broadcasts `producerClosed` with the right producer id; **a late joiner catches up on already-live producers at join** (L269-297). |
| DM keeps M0 (L300-336) | SFU RPC in a DM ⇒ `error{NOT_SFU}`; `signal.*` still relayed verbatim between the two DM peers; **3rd DM joiner ⇒ FULL** (unchanged M0). |
| Channel cap raised (L339-351) | a 3rd participant is welcomed into a channel huddle (no FULL) — the per-kind cap (16) reached the room layer. |

### `tests/integration/sfu-room.test.ts` (357 lines)

| Block | Invariants |
|---|---|
| Transports/produce/consume (L149-238) | caps exposed for `Device.load`; send+recv per peer, connect by id; produce indexes for fan-out; produce on a non-send/foreign transport rejected; **consume returns a PAUSED consumer whose response carries the consumer's REAL non-empty `rtpParameters`** — the explicit regression guard against the `rtpParameters: {}` dead-remote-track bug (L188-213, fake deliberately non-empty L52-72); `canConsume=false` refused; unknown producer refused. |
| Leave cleanup (L240-293) | removePeer closes the peer's producers and returns their ids (for `producerClosed`); consumers/transports closed; room empty → `router.closed`; removePeer idempotent for unknown peers. |
| Registry (L295-330) | **concurrent `ensure` calls mint exactly ONE Router** (pending-map); room closed + dropped when its last peer leaves; removePeer returns closed producer ids. |
| Worker pool (L332-343) | worker count spun up once (2 workers, 3 routers) — round-robin, not worker-per-router. |
| Catch-up (L345-357) | `existingProducers` exposes all live producers (kinds + owner) for a newcomer. |

---

## 8. Risks / gaps

1. **`TICKET_AUTHZ` ticket-trust (the M0 seam)** (gateway.ts:678-683): `canSee` is not re-checked live at join — authorization freshness equals the ~120 s ticket TTL. A member removed from a private channel within that window can still join its huddle. The documented §5.6 hardening (an `Authz` that calls back into chat) drops in at one line without touching the flow; until then this is the gateway's main trust assumption.
2. **SFU setup failure is soft.** In `onJoin`, an `sfu.ensure`/`addPeer` failure sends `SFU_UNAVAILABLE` but the participant remains joined and persisted (L276-283) — roster and chat lines work, media doesn't. The client surfaces "Huddle unavailable"; there is no automatic retry/rebuild of the Router for an already-joined socket.
3. **Rollback is best-effort.** The race-path rollback swallows `service.leave` errors (`.catch(() => undefined)`, L255) — a failed rollback would recreate exactly the phantom-participant state the pre-check exists to prevent. Narrow window, but unmonitored.
4. **Per-process rooms and SFU registry.** `Rooms`/`SfuRooms` are process-local; two gateway instances would split a huddle's peers into disjoint rooms. Horizontal scale requires the Phase-11 NATS fan-out swap (room.ts:100-104, master §4.2) plus sticky or partitioned routing.
5. **Crash leaves "active" huddles on disk.** In-memory rooms die with the process while `huddles.json` retains participants with `leftAt` unset; the huddle appears live (badge shows a call) until a later join/leave cycle corrects it. No sweeper exists.
6. **`announcedIp`/port-range config coupling.** Three places must agree — env (`MEDIASOUP_ANNOUNCED_IP`, `MEDIASOUP_RTC_MIN/MAX_PORT`), the compose host-network assumption, and the VPS firewall rules (`deploy/DEPLOY.md:45-56`). Nothing validates agreement at boot beyond the log line (gateway.ts:704-707); a mismatch is only observable via the per-transport ICE logs.
7. **Gateway envelope ids are `SequentialIds`** (gateway.ts:88): fine for ephemeral wire envelopes (dedupe scope is a connection), but any future persistence of gateway-minted envelopes would inherit the restart-collision hazard chat already fixed with `RandomIds`.
8. **`kindFromPayload` defaults to `'channel'`** (gateway.ts:629-635): a DM client that omits `kind` on the *first* join of a conversation would create a channel-kind huddle (SFU path) for a DM conversation. Webmail always sends the server-resolved kind from the ticket, and an existing huddle's persisted kind wins — but the gateway itself doesn't cross-check kind against the conversation.
9. **TURNS (5349/tcp) not enabled** — TLS-camouflaged relay for networks that block even 3478/tcp is a documented follow-up needing the Caddy cert mount (`deploy/DEPLOY.md:52-54`, compose coturn comment).

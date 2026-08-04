# huddle — Deep Dive

> The **pure huddle domain + application package** (`@email-platform/huddle`): Slack-style in-conversation audio/video calls as a *facet of a chat Conversation* — participants/lifecycle, the signed WS ticket (claims + HMAC crypto), the versioned signaling envelope shared by browser and SFU, and `HuddleService` (start/join/leave, mute/video/screenshare, ChatBridge system messages). Capability **CAP-HDL**, acceptance criteria **SYS-CHT-001 (chat huddles)** (`services/huddle/README.md:1-18`). This package touches no socket, no `MediaStream`, no clock/randomness except through injected ports; the deployable gateway is `services/huddle-sfu` (see `huddle-sfu.md`).

All paths relative to `email-platform/services/huddle/` unless prefixed.

---

## 1. Source map

Ten source files + two test files, ~1.7k lines.

### `src/domain/huddle.ts` (153 lines) — the pure huddle core

| Lines | Item | Account |
|---|---|---|
| 10-13 | `HuddleKind` | `'channel' \| 'dm'` — a huddle rides its Conversation's kind. |
| 15-22 | `normalizeEmail` | Deliberately **duplicated** from chat (a one-liner): keeps this domain at ZERO cross-service imports, which is what keeps dependency-cruiser's `no-cross-service-internals` rule green (L16-19). |
| 24-38 | `HuddleParticipant` | `{email, joinedAt, leftAt?, muted, video, screensharing}`. A row is **appended on join**; `leftAt` set on leave; a re-join **clears `leftAt` on the existing row** so the roster never accumulates duplicate live rows (L24-28). `leftAt === undefined` ⇒ still in the call. `video` is M2, `screensharing` M3. |
| 40-52 | `Huddle` | See §2 table. Additive/back-compatible: lives in its own store, no change to Conversation/ChatMessage on disk (L2-4). |
| 54-57 | `activeParticipants` | filter `leftAt == null`; returns a NEW array. |
| 59-62 | `isActive` | `endedAt == null && activeParticipants.length > 0`. |
| 64-68 | `isParticipant` | normalized-email membership among actives. |
| 70-94 | `withParticipantJoined` | Immutable join. Three cases: already-active ⇒ **no-op returns the same object** (L78); previously-left ⇒ re-join clears `leftAt` on the SAME row, resets `joinedAt`, and **un-ends the huddle** (`endedAt: undefined`, L79-85); new ⇒ append a fresh unmuted/no-video/no-screen row and un-end (L86-93). |
| 96-107 | `withParticipantLeft` | Immutably sets `leftAt` on the active row; no-op for a non-active email. **Deliberately does NOT set `endedAt`** — the service decides that, so the "Huddle ended" message gets a clock-derived timestamp (L96-99). |
| 109-116 / 118-125 / 127-134 | `withMute` / `withVideo` / `withScreenshare` | Flip the flag on the target **active** participant only; no-op for unknown/left emails; all immutable. |
| 136-153 | `normalizeHuddle` | Read-time upgrader mirroring chat's normalizers: normalizes `startedBy` + every participant email, defaults the three boolean flags for legacy rows. |

### `src/domain/ticket.ts` (76 lines) — pure ticket claims

| Lines | Item | Account |
|---|---|---|
| 1-6 | module doc | The SFU has no session cookie; webmail (which does) mints a short-lived signed ticket in a server action. This module owns the PURE claims shape + time/shape guard; **HMAC bytes live in the adapter** (`ticket-crypto.ts`) so the domain stays free of `node:crypto`. |
| 10-19 | `HuddleTicketClaims` | `{userEmail, conversationId, exp}` — `exp` is an absolute epoch-**milliseconds** expiry; one ticket authorizes exactly one `{userEmail, conversationId}` pair for ~120 s. |
| 21-25 | `TicketRejection`, `VerifyClaimsResult` | `'malformed' \| 'expired'` — surfaced so the gateway can pick a close code (in practice both ⇒ 4401). |
| 27-30 | `isNonEmptyString` | shape guard helper. |
| 32-59 | `verifyClaims(claims, nowMs)` | **PURE guard over already-parsed, already-signature-verified claims**: shape (both ids non-empty strings, `exp` a finite number) + expiry against the *injected* `nowMs` — the domain never reads a clock. On success returns a NEW claims object with the email normalized. HMAC verification happens BEFORE this in the caller; a tampered-but-well-formed payload never reaches here (L32-38). |
| 61-76 | `buildClaims(userEmail, conversationId, issuedAtMs, ttlMs)` | Pure claims builder, `exp = issuedAt + ttl`, email normalized so the signed bytes are stable. |

### `src/domain/signal.ts` (355 lines) — the signaling envelope

Owned here so browser client and SFU import **one** definition (L1-9).

| Lines | Item | Account |
|---|---|---|
| 11-48 | `HuddleSignalType` | **M0 (P2P)**: client→server `join`, `signal.offer/answer/ice`, `mute`, `video`, `screenshare`, `leave`; server→client `welcome`, `peer.joined/left/muted/video/screenshare`, forwarded `signal.*`, `huddle.lifecycle` (webmail badge), `error`. **M1 (SFU), additive** (L36-48): `getRouterRtpCapabilities`, `createWebRtcTransport`, `connectWebRtcTransport`, `produce`, `consume`, `resumeConsumer` (client RPCs, correlated by envelope `id`) + `newProducer`, `producerClosed` (server fan-outs). **DM huddles never send the SFU types** — they keep the M0 `signal.*` path. |
| 50-61 | `HuddleSignalEnvelope<T>` | `{v:1, type, id, ts, huddleId?, payload}` — mirrors chat's `ChatEventEnvelope`; id/ts injected ("never Math.random in the domain", L54). |
| 63-114 | M0 payloads | `HuddlePeer`/`WelcomePayload{huddleId,peers}`, `PeerJoined/Left/Muted/Video/Screenshare`, `SdpPayload{sdp}` + `IcePayload{candidate}` (relayed **verbatim**, no inspection), `HuddleLifecyclePayload{conversationId, active, participantCount}`, `ErrorPayload{code,message}`. |
| 116-121 | `MediasoupBlob = unknown` | **The domain must not import mediasoup** (native worker; keeps the package dependency-free and browser-safe). RtpCapabilities/RtpParameters/DTLS/ICE are opaque JSON blobs here; the SFU adapter and `mediasoup-client` own concrete types. |
| 123-127 | `TransportDirection`, `HuddleMediaKind` | `'send'\|'recv'`; `'audio'\|'video'`. |
| 129-210 | M1 payloads | `RouterRtpCapabilitiesPayload`, `CreateTransportRequest/ResponsePayload`, `ConnectTransportPayload`, `ProduceRequest/ResponsePayload` (`appData` e.g. `{source:'mic'\|'cam'\|'screen'}` carried through to consumers), `ConsumeRequest/ResponsePayload` (consumer created **PAUSED** server-side; client resumes via `resumeConsumer` once the media element is wired — avoids the initial-keyframe race, L177-181), `ResumeConsumerPayload`, `NewProducerPayload`, `ProducerClosedPayload`. |
| 212-232 | `SignalMeta`, `envelope()` | injected id/ts. |
| 234-317 | M0 factories | `welcomeEvent`, `peerJoinedEvent`, `peerLeftEvent`, `peerMutedEvent`, `peerVideoEvent` (M2 camera toggle — no renegotiation, intent only), `peerScreenshareEvent` (M3 — media rides P2P `replaceTrack` or a separate SFU producer; this only relays on/off), `huddleLifecycleEvent`, `errorEvent`. |
| 319-355 | M1 factories | Only the two fan-out notifications get factories (`newProducerEvent` L329-343, `producerClosedEvent` L349-355) — the request/response RPCs are answered inline by the gateway echoing the client's correlation id (L319-324). |

### `src/application/huddle-service.ts` (223 lines) — `HuddleService`

Full account in §3. Deps L33-40; `HUDDLE_STARTED_BODY = '🎧 Huddle started'` L42-43; `endedBody(durationMs)` formats "Huddle ended (Nm Ns)" L45-52; helpers L63-85; `startOrJoin` L87-131; `leave` L133-153; `setMute` L155-167; `setVideo` L169-183; `setScreenshare` L185-199; `activeForConversation` L201-204; `subscribe` L206-211; `seedParticipant` L214-223.

### `src/ports/outbound/repositories.ts` (53 lines)

- `Clock`/`IdGenerator` (L4-10).
- `HuddleRepo` (L12-21): `save/get/activeForConversation` — the latter documented as an O(1) "is there a live huddle here?" lookup backed by an `activeByConversation` index in the adapters; Postgres is a swap.
- `HuddleRealtime` (L23-32): publish/subscribe of signal envelopes; in-process EventEmitter in M0, NATS the drop-in swap when the SFU scales past one process.
- `ChatBridge` (L34-42): **the injected "post a system message" side effect** — posts "🎧 Huddle started"/"Huddle ended" into the conversation and returns the message id. M0 adapter = a signed internal HTTP call into webmail (→ `platform.chat.sendSystemMessage`); NATS request/reply is the later seam.
- `Authz` (L44-53): **the authorization seam** — reuses chat's single `canSee(conversation, user)` invariant *without importing the chat service* (dependency-cruiser `no-cross-service-internals`). Webmail implements it by delegating to `platform.chat`; tests supply a fake; the gateway's M0 impl trusts the ticket (see huddle-sfu.md §3/§8). |

### `src/adapters/outbound/ticket-crypto.ts` (62 lines) — HMAC sign/verify

The only ticket use of `node:crypto`, isolated in the adapter layer (L1-7). Ticket format: `` base64url(JSON(claims)) + '.' + base64url(hmacSha256(secret, payload)) ``.

- `signTicket(claims, secret)` (L23-30): pure given inputs — no clock.
- `verifyTicket(token, secret, nowMs)` (L32-54): split on the first `.` (empty payload/mac ⇒ `malformed`); recompute the MAC and compare **constant-time**; a bad/missing signature reports `'malformed'` — *indistinguishable from a shape error* to the caller (the gateway closes 4401 either way, no oracle); only after the MAC passes are the claims parsed and handed to the pure `verifyClaims`.
- `constantTimeEqual` (L56-62): length-safe wrapper over `crypto.timingSafeEqual` (differing lengths short-circuit false — lengths aren't secret).

### `src/adapters/outbound/file-store.ts` (131 lines)

`HUDDLE_STORE_VERSION = 1` (L6-7). `JsonKeyedStore` (L9-72) is the same durable store as chat's (mtime-aware reload, serialized atomic temp+rename writes at 0600, ENOENT ⇒ empty / anything else fail-loud). `FileHuddleRepo` (L74-131): one `huddles.json` keyed by huddle id + `huddle-store-version.json` sentinel written on first save (`ensureVersion` L93-111). `activeForConversation` (L123-130) **scans** the (small) huddle set — huddles are short-lived and few, so a scan is fine at this scale; the in-memory index documents the O(1) Postgres shape — and sorts newest-started-first as a deterministic tiebreak if two are unexpectedly live. `get` normalizes on read (L118-121).

### `src/adapters/outbound/in-memory.ts` (103 lines)

- `SystemClock` / `SequentialIds` (L12-25).
- `InMemoryHuddleRepo` (L27-59): huddles by id + a secondary **`activeByConversation` index** kept in lockstep on every `save` — indexed while `isActive(h)`, de-indexed the moment it ends or loses its last active participant (L37-45); `activeForConversation` is O(1) with a stale-entry guard (L52-58).
- `InProcessHuddleRealtime` (L61-86): EventEmitter (`huddle:event`), `setMaxListeners(0)`, mirrors chat's hub.
- `InMemoryChatBridge` (L88-103): test stand-in — records every post in `.posts` and returns sequential `sysmsg-N` ids so `startOrJoin` can store a `threadRootMessageId` with no IO.

### `src/index.ts` (54 lines)

Barrel (L1-21: domain + service + ports + adapters + `signTicket`/`verifyTicket`) and `createHuddle(overrides)` (L32-54): in-memory defaults; webmail passes a `FileHuddleRepo`; the gateway passes `FileHuddleRepo` + the real `HttpChatBridge`; returns `{service, repo, realtime, chat}`.

### Tests

- `tests/unit/huddle.test.ts` (403 lines) — domain, ticket, service lifecycle, file repo. See §7.
- `tests/unit/signal-sfu.test.ts` (86 lines) — the M1/M3 signal factories. See §7.

---

## 2. Domain model

### Huddle (`domain/huddle.ts:40-52`)

| Field | Type | Invariants |
|---|---|---|
| `id` | string | `huddle-…` (ids injected) |
| `conversationId` | string | the chat Conversation this huddle is a facet of |
| `kind` | `'channel'\|'dm'` | matches the Conversation; fixed at creation — the gateway trusts the **persisted** kind over any client join payload |
| `startedBy` | string | normalized email of the starter |
| `startedAt` | ISO string | used to compute the ended-message duration |
| `participants` | HuddleParticipant[] | append-on-join; **re-join semantics**: an already-active email is a no-op; a previously-left email gets its `leftAt` cleared on the SAME row (never a duplicate) and the huddle is un-ended |
| `endedAt?` | ISO string | set by the **service** (never the domain helper) when the last active participant leaves; cleared by a re-join |
| `threadRootMessageId?` | string | the "🎧 Huddle started" system ChatMessage id, set on create from the ChatBridge's return |

**Liveness invariant**: `isActive(h) ⇔ endedAt == null ∧ ∃ participant with leftAt == null`. `withParticipantLeft` alone can make a huddle *inactive by roster* without `endedAt` for an instant — the service closes that window in the same `leave` call (huddle-service.ts:142-145).

### Ticket claims (`domain/ticket.ts:14-19`)

| Field | Type | Notes |
|---|---|---|
| `userEmail` | string | normalized at build AND at verify |
| `conversationId` | string | the one conversation this ticket authorizes |
| `exp` | number (epoch **ms**) | ~120 s TTL (webmail sets `TICKET_TTL_MS = 120_000`, `apps/webmail/app/mail/chats/huddle/actions.ts:21`) |

Verification is split: adapter (`verifyTicket`) proves integrity (constant-time HMAC) → domain (`verifyClaims`) proves shape + freshness against injected `nowMs`. Failure taxonomy: `'malformed'` covers structure *and* bad signature (no oracle); `'expired'` only for a well-signed, well-shaped, stale ticket.

### Signal envelope (`domain/signal.ts:50-61`)

`{v:1, type, id, ts, huddleId?, payload}`. M0 types serve the P2P DM path (dumb verbatim relay, no SDP inspection); M1 types are **additive** SFU RPCs/notifications for channel huddles; `MediasoupBlob = unknown` keeps mediasoup out of the domain. `huddle.lifecycle{conversationId, active, participantCount}` drives the webmail header/sidebar badge.

---

## 3. Application logic (`application/huddle-service.ts`)

Every mutation follows the same shape: read the current huddle → apply a **pure immutable domain helper** → persist the new copy → publish the matching signal envelope (L54-59).

### `startOrJoin(conversationId, userEmail, kind, authz)` (L87-131)

1. **Authz gate**: `authz.canSee(conversationId, me)` or `PermissionDeniedError` — a huddle is a facet of a Conversation, so it reuses chat's single `canSee` invariant via the injected port (L100-103). A denied caller creates/posts **nothing** (test huddle.test.ts:340-350).
2. **Idempotent join**: if `repo.activeForConversation` finds a live huddle, apply `withParticipantJoined`, save, publish `peer.joined` + lifecycle, return it — a second join by anyone resolves to the SAME huddle, and only ONE thread root ever exists (L105-112; test L253-263).
3. **Create path**: no live huddle ⇒ *first* post "🎧 Huddle started" via `deps.chat.postSystemMessage` (awaited — this is why the chat-side `sendSystemMessage` bypass matters: the post must succeed in DMs/private channels or the whole start fails), then build the Huddle with the returned id as `threadRootMessageId`, seed the starter as the sole participant (`seedParticipant` L214-223: unmuted, video off, no screen), save, publish `peer.joined` + lifecycle (L113-130).

### `leave(huddleId, userEmail)` (L133-153)

`withParticipantLeft` → if the huddle wasn't already ended and now has zero actives, set `endedAt = now` on the new copy (`endsNow`, L142-144) → save → publish `peer.left` → **if it ended now**, compute `durationMs = now − startedAt` and post `"Huddle ended (Nm Ns)"` via the ChatBridge (L147-150) → publish lifecycle reflecting the new state. So the ended message posts **exactly once**, when the last participant leaves (test L265-282).

### `setMute` / `setVideo` / `setScreenshare` (L155-199)

Identical mirrors: `requireHuddle` → immutable `withX` → save → publish `peer.muted`/`peer.video`/`peer.screenshare`. A no-op flip for an unknown/left email still persists an equivalent copy and publishes (the gateway relays intent verbatim, L157-159). Media semantics are documented per method: mute/camera flips are local `track.enabled` changes (no renegotiation); screen media rides P2P `replaceTrack` (DM) or a separate SFU producer with `appData.source='screen'` (channel) — the service only relays on/off intent.

### Reads

- `activeForConversation` (L201-204): the webmail badge read on page load.
- `publishLifecycle` (L74-85): every roster-changing op ends with `huddle.lifecycle{conversationId, isActive, activeCount}`.
- `subscribe` (L206-211): realtime port passthrough.

### Ticket HMAC (adapter, `ticket-crypto.ts`)

`signTicket` = `b64url(json)` + `.` + `b64url(hmac-sha256)`; `verifyTicket` = constant-time MAC compare (`timingSafeEqual` behind a length guard) **before** parsing, then the pure `verifyClaims`. Signing/verifying take the secret as a parameter — never read from the environment inside this package (L6-7); webmail and the gateway both read `HUDDLE_TICKET_SECRET` at their own edges, so what webmail signs is byte-for-byte what the gateway checks.

---

## 4. Ports & adapters

```
 webmail action (mint ticket)          gateway (huddle-sfu)
        │  signTicket                        │ verifyTicket
        ▼                                    ▼
   ticket-crypto  ◄── domain/ticket (pure claims)

                 ┌─────────────────────────┐
   gateway ─────►│      HuddleService      │◄──── webmail (activeForConversation read)
                 └──┬──────┬──────┬────┬───┘
        HuddleRepo ◄┘      │      │    └► IdGenerator/Clock
                           ▼      ▼
                 HuddleRealtime  ChatBridge ──HTTP+secret──► webmail /api/huddle/system-message
                                              (Authz ◄─ canSee, injected per call)
```

| Port | Production adapter | Test adapter |
|---|---|---|
| `HuddleRepo` | `FileHuddleRepo` (file-store.ts:83) — gateway: `HUDDLE_STORE_DIR` (default `/data/huddle`); webmail: `HUDDLE_STORE_DIR` first, else `<chatStoreDir>/huddle` (`apps/webmail/lib/huddle-store-dir.ts`, wired in `apps/webmail/lib/platform.ts`) | `InMemoryHuddleRepo` (O(1) active index) |
| `HuddleRealtime` | `InProcessHuddleRealtime` (per-process; NATS is the documented multi-node swap) | same |
| `ChatBridge` | `HttpChatBridge` in huddle-sfu (signed POST to webmail) | `InMemoryChatBridge` (`.posts` recorder) |
| `Authz` | webmail: delegate to `platform.chat` `canSee` (ticket mint); gateway M0: `TICKET_AUTHZ` trusts the verified claim (see huddle-sfu.md) | `FakeAuthz` deny-set (huddle.test.ts:42-47) |
| `Clock`/`IdGenerator` | `SystemClock`/`SequentialIds` (gateway ids are per-process envelope ids only — huddle record ids come from the service composed in the gateway with `SequentialIds` via `createHuddle` defaults; huddle rows are short-lived, unlike chat's persisted-forever rows) | `FakeClock`, `SequentialIds` |

Composition: `createHuddle` (index.ts:37-54). Webmail's instance is **read-mostly** (badge reads + ticket-mint canSee checks); the gateway's instance is the writer (startOrJoin/leave/mute/...). Both point at the same `huddles.json`; the mtime-aware store lets webmail observe gateway writes without restart, and the single-writer assumption holds because only the gateway mutates.

---

## 5. Persistence ("DB") schema

`FileHuddleRepo` (file-store.ts:74-131) — both sides key on `HUDDLE_STORE_DIR`: compose sets `/data/huddle` on **both** the webmail and huddle-sfu containers over the shared `appdata` volume (`deploy/compose/docker-compose.yml`), so the gateway's write side and webmail's read side open the same directory by construction. Webmail falls back to `<chatStoreDir>/huddle` only when `HUDDLE_STORE_DIR` is unset (demo/local — `apps/webmail/lib/huddle-store-dir.ts`).

### `huddles.json` — keyed by `id`

```json
{
  "id": "huddle-1",
  "conversationId": "dm:a@acme.com|b@acme.com",
  "kind": "dm",
  "startedBy": "a@acme.com",
  "startedAt": "2026-07-05T10:00:00.000Z",
  "participants": [
    { "email": "a@acme.com", "joinedAt": "2026-07-05T10:00:00.000Z",
      "muted": false, "video": true, "screensharing": false },
    { "email": "b@acme.com", "joinedAt": "2026-07-05T10:00:12.000Z",
      "leftAt": "2026-07-05T10:07:44.000Z",
      "muted": true, "video": false, "screensharing": false }
  ],
  "endedAt": "2026-07-05T10:09:02.000Z",
  "threadRootMessageId": "msg-4b1e…"
}
```

Field semantics: a participant row without `leftAt` is in the call; `endedAt` present ⇒ the "Huddle ended (…)" line was posted; a re-joined participant's row has `leftAt` removed and `joinedAt` rewritten. Legacy rows (missing `muted`/`video`/`screensharing` or mixed-case emails) upgrade on read via `normalizeHuddle`. Ended huddles are retained (call history); only `activeForConversation` filters to live ones.

### `huddle-store-version.json`

```json
{ "version": 1 }
```

Written once on first save (`ensureVersion`, file-store.ts:93-111) — the backfill gate.

Writes are serialized, atomic (temp+rename), 0600; ENOENT ⇒ empty store; any other stat/read/parse error fails loud (file-store.ts:26-48).

---

## 6. UI flow (`apps/webmail/`) + deploy topology

### Ticket mint — `app/mail/chats/huddle/actions.ts` (229 lines)

- `mintHuddleTicket(conversationId)` (L134-160): `getActor()` + `canSee(conversation, actor.email)` — **the same gate as every chat action** — else `ok:false`, no token, no leaked state. Builds claims with the shared pure `buildClaims` (TTL 120 s, L21) and signs with `signTicket` under `HUDDLE_TICKET_SECRET` (read at call time so a missing secret fails the request loudly, not the build, L67-75). `userEmail` is **always the server-resolved actor**. Returns `{token, wsUrl, iceServers, kind}` — `kind` is resolved server-side from the conversation and selects the client media path; the gateway still trusts the persisted huddle kind over it, so the two never diverge (L48-59).
- `iceServers(userEmail, now)` (L96-119): always a STUN entry (`stun:<HUDDLE_STUN_HOST>:3478`); when `TURN_SECRET` is set it appends **coturn ephemeral-credential (REST scheme)** TURN entries over **UDP and TCP** on 3478 — `username = <unixExpiry>:<email>`, `credential = base64(HMAC-SHA1(TURN_SECRET, username))` (`turnCredential` L77-94; TTL 10 min, independent of the 120 s ticket — TURN creds must outlive the call setup, L27-34). The TCP relay is the fix for UDP-blocking networks; `iceTransportPolicy` stays `'all'` so UDP-capable clients still prefer the direct path (L110-116). The browser never sees the static TURN secret. *This wiring (passing `ticket.iceServers` into the SFU transport) was the "Huddle unavailable on restrictive networks" fix (memory: huddle SFU needs TURN).*
- `getActiveHuddle` (L167-184): actor + `canSee` gate (a non-member never learns whether a huddle is live), then `platform.huddle.activeForConversation` → `{huddleId, participantCount}` for the header badge.
- `ringToHuddle` (L194-228): channel-only Stage-2 invite — gates actor **and target** with `canSee` (never leak a private channel's huddle), then delivers the ring as a normal sanitized-HTML chat message in the ringer↔target DM (rides the existing SSE + notification pipeline; carries a `?huddle=1` auto-join link built by `huddle/ring.ts`).

### Client media engine

- `chats-view.tsx` mints the ticket on Start/Join (or on `autoJoinHuddle` from `?huddle=1`, set by `page.tsx:274`) and mounts `huddle/huddle-dock.tsx`, which drives `use-huddle`.
- `huddle/use-huddle.ts` (1115 lines): **branches on `ticket.kind`** (doc L20-46) —
  - `dm`: the M0/M2 P2P path unchanged: one `RTCPeerConnection`, deterministic initiator (lower email offers), offer/answer/ice relayed verbatim through the gateway, audio+video tracks added up front so a single offer/answer negotiates once; camera toggle flips `track.enabled` (no renegotiation).
  - `channel`: **no `RTCPeerConnection`** — `use-sfu-transport.ts` (`createSfuSession`, 473 lines) owns a mediasoup-client `Device` loaded from `getRouterRtpCapabilities`, a send + recv `WebRtcTransport` wired to the `connectWebRtcTransport`/`produce` RPCs, producing local tracks and consuming each remote producer (`newProducer`/`producerClosed` mapped onto the same `remoteStreams`/`participants` state the M2 grid renders). RPCs are correlated by envelope `id` over the one WS. `appData.source` (`mic|cam|screen`, `sfuSourceOf` L46-52) routes each remote track to the participant tile vs the large presenting tile.
  - Both paths share the `WebSocket` to the gateway and one render surface (`status/participants/muted/videoOn/speaking/localStream/remoteStreams/…`); M3 screenshare adds pause/continue/change semantics. SSR-safety is load-bearing: no browser global at module scope (use-huddle.ts:42-46).
- Supporting UI: `participant-tile.tsx`, `screen-tile.tsx`, `huddle-controls.tsx`, `huddle-roster.tsx` (ring candidates), `use-active-speaker.ts`, `use-huddle-recorder.ts`.

### Wire + system-message bridge

1. Browser opens `wss://<host>/huddle/ws?token=<ticket>` (`wsUrl()` default `/huddle/ws`, actions.ts:121-124).
2. Caddy terminates TLS and proxies the upgrade: `reverse_proxy /huddle/ws host.docker.internal:4100` — declared **before** the catch-all webmail proxy (`deploy/docker/caddy/Caddyfile:9-14`).
3. The gateway verifies the ticket, drives `HuddleService.startOrJoin/leave/...` (see huddle-sfu.md).
4. Lifecycle chat lines flow **back** through `HttpChatBridge` → `POST http://127.0.0.1:3000/api/huddle/system-message` with `x-huddle-bridge-secret` → webmail's route (`app/api/huddle/system-message/route.ts`) verifies the secret with a length-safe constant-time compare (L58-65) and calls `platform.chat.sendSystemMessage` (the canSee bypass), returning `{id}` (stored as `threadRootMessageId`). Webmail stays the **sole writer** of chat state (route doc L10-18).

### Deploy topology

- **huddle-sfu** container: `network_mode: host` (docker-proxy source-NATs UDP, which breaks mediasoup ICE — see compose comment), WS on `:4100` (private behind Caddy), env `HUDDLE_TICKET_SECRET`, `HUDDLE_CHAT_BRIDGE_SECRET`, `WEBMAIL_INTERNAL_URL=http://127.0.0.1:3000` (webmail publishes 3000 on host loopback for the bridge), `HUDDLE_STORE_DIR=/data/huddle` (also set on the **webmail** service so the badge read side opens the same store), `MEDIASOUP_ANNOUNCED_IP=$HUDDLE_EXTERNAL_IP`, RTC range 40000-40100 (`deploy/compose/docker-compose.yml`, huddle-sfu service).
- **coturn** container: host network, `--use-auth-secret --static-auth-secret=$TURN_SECRET --external-ip=$HUDDLE_EXTERNAL_IP`, listener 3478, relay range 49160-49200.
- **Firewall** (`deploy/DEPLOY.md:41-56`, Hostinger default-deny): `3478 udp+tcp` (STUN + TURN), `40000-40100 udp+tcp` (mediasoup RTC), `49160-49200 udp` (TURN relay); `5349/tcp` TURNS is a documented follow-up. `HUDDLE_EXTERNAL_IP` **must** be the VPS public IP — it is both coturn's `--external-ip` and mediasoup's `announcedIp`; wrong value = no media, "the #1 self-hosting bug".

---

## 7. Tests & enforced invariants

### `tests/unit/huddle.test.ts` (403 lines)

| Block (lines) | Invariants pinned |
|---|---|
| domain L66-175 | fresh huddle active; inactive when `endedAt` set or nobody active; join immutability + email normalization; already-active join returns the SAME object; **re-join clears `leftAt` on the same row (no duplicate) and un-ends** (L107-115); leave immutability + `endedAt` NOT set by the helper; mute/video/screenshare flip only the target *active* participant and skip left ones; `normalizeHuddle` legacy defaults + email normalization. |
| ticket L177-237 | `buildClaims` exp math + normalization; fresh claims accepted; expired/malformed/null rejected with the right reason; **sign→verify round-trip**; expired token; **tampered payload with old MAC ⇒ `malformed`; wrong secret ⇒ `malformed`** (signature failures indistinguishable from shape errors, L219-231); structurally invalid tokens (`no-dot-here`, `.trailing`). |
| service L239-370 | create posts the thread root and stores `sysmsg-1` as `threadRootMessageId`; **idempotent second join — same huddle, exactly ONE "started" post** (L253-263); leave posts `"Huddle ended (…)"` only when the LAST participant leaves and `activeForConversation` goes null (L265-282); setMute/setVideo/setScreenshare persist + publish their peer events; NotFound on unknown huddle for each; **a denied caller creates no huddle and posts nothing** (L340-350); lifecycle envelopes fire on start (`active:true`) and end (`active:false`) (L357-369). |
| FileHuddleRepo L372-403 | disk round-trip with normalization; `activeForConversation` live→null across a real service lifecycle; **version sentinel written** (L400-402). |

### `tests/unit/signal-sfu.test.ts` (86 lines)

`newProducerEvent` builds the exact versioned envelope (payload identity + kind); `appData` only present when provided; **injected id/ts preserved — the factory never generates its own (domain purity)** (L42-52); `producerClosedEvent` scoped envelope; `peerScreenshareEvent` on/off payloads.

Gateway-level behavior of this package (capacity rollback, kind-trust, FULL, relay) is enforced from `services/huddle-sfu/tests/` — see huddle-sfu.md §7.

---

## 8. Risks / gaps

1. **TICKET_AUTHZ ticket-trust (M0 seam).** Inside the ticket's ~120 s TTL, membership revocation is not re-checked at `join` time: the gateway's `Authz` is `canSee: async () => true` because the claim was canSee-verified at mint (`services/huddle-sfu/src/gateway.ts:679-683`). A live re-check into chat is the documented §5.6 hardening seam and drops into `startOrJoin`'s `authz` parameter without touching the flow. Until then, the effective authorization freshness of a huddle join is the ticket TTL.
2. **Two HuddleService instances, one file.** The gateway writes and webmail reads the same `huddles.json` via separate `FileHuddleRepo`s; correctness rests on the single-writer convention + mtime reload. A second writer (e.g. a future webmail-side mutation) would race the write chains.
3. **`FileHuddleRepo.activeForConversation` is a scan** (file-store.ts:123-130) — fine while huddles are few/short-lived; the O(1) index shape is only in the in-memory adapter and must be re-created for a Postgres repo.
4. **Realtime is per-process.** `InProcessHuddleRealtime` (and the gateway's rooms) fan out inside one process; multi-node SFU needs the documented NATS swap (`ports/outbound/repositories.ts:23-28`, master §4.2 / Phase-11).
5. **Lifecycle post is on the critical path.** `startOrJoin` awaits `postSystemMessage`; if webmail's bridge route is down, a *new* huddle cannot start (joins to an existing one are unaffected). This is a deliberate fail-loud choice (`huddle-sfu/src/chat-bridge.ts:31-35`) but couples call start to webmail availability.
6. **Stale-huddle recovery.** If the gateway dies mid-call, participants keep `leftAt` unset and the huddle stays "active" in the store until someone re-joins and leaves; there is no sweeper that expires orphaned huddles.
7. **`endedBody` duration** is derived from `startedAt` → last leave; a huddle that was un-ended by a re-join reports the full span, including idle gaps — cosmetic, but worth knowing when reading history.

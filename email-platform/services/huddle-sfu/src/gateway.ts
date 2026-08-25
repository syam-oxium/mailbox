/**
 * Huddle signaling gateway — the deployable M0 process (huddle plan §2, §5.2). A tiny `ws` server on
 * `HUDDLE_WS_PORT` at path `/huddle/ws`, fronted by Caddy at `wss://<host>/huddle/ws`. It is a DUMB
 * relay: it authenticates each socket with a webmail-minted ticket, drives the `HuddleService` for
 * roster/lifecycle state (which posts the system messages via a signed HTTP `ChatBridge`), maintains
 * an in-memory room per huddle, and forwards `signal.*` VERBATIM to the other peer. No SDP inspection.
 * This is also exactly where mediasoup lands in M1, so nothing here is throwaway.
 *
 * Flow (§5.2): connect → read `?token=`, verify → `{ userEmail, conversationId }` else close 4401;
 * `join` → `HuddleService.startOrJoin` → add to room → `welcome{peers}` + broadcast `peer.joined`;
 * `signal.*` → relay to the other peer; `mute` → `setMute` + broadcast `peer.muted`;
 * close/`leave` → `leave` + broadcast `peer.left`. Room capped at 2 (a 3rd is rejected `FULL`).
 */
import { createServer, type IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  HuddleService,
  createHuddle,
  FileHuddleRepo,
  SequentialIds,
  SystemClock,
  errorEvent,
  isMeetingConversationId,
  newProducerEvent,
  peerJoinedEvent,
  peerLeftEvent,
  peerMutedEvent,
  peerScreenshareEvent,
  peerVideoEvent,
  producerClosedEvent,
  welcomeEvent,
  type Authz,
  type ConnectTransportPayload,
  type ConsumeRequestPayload,
  type CreateTransportRequestPayload,
  type HuddleKind,
  type HuddleSignalEnvelope,
  type ProduceRequestPayload,
  type ResumeConsumerPayload,
  type SignalMeta,
} from '@email-platform/huddle';
import { captureError, installProcessGuards } from '@email-platform/observability/sentry';
import { initNodeSentry } from '@email-platform/observability/sentry-node';
import { verifyGatewayTicket, type VerifiedTicket } from './ticket-verify';
import { Rooms, MAX_CHANNEL_ROOM_SIZE, MAX_ROOM_SIZE, type RoomConn } from './room';
import { HttpChatBridge } from './chat-bridge';
import { SfuRooms } from './mediasoup/sfu-rooms';
import { SfuWorkerPool, MediasoupWorkerFactory, loadSfuConfig } from './mediasoup/worker';
import type { RoomProducer } from './mediasoup/sfu-room';

/** The WS path the gateway listens on; anything else is rejected during the upgrade. */
const WS_PATH = '/huddle/ws';

/** Close code for a rejected/absent ticket (huddle plan §5.2 step 1). */
const CLOSE_UNAUTHORIZED = 4401;

/** How often idle sockets are pinged for liveness (see `HuddleGateway.startHeartbeat`). */
const HEARTBEAT_MS = 30_000;

/** Read a required secret from the environment, failing fast if absent (security §11). */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`[huddle-sfu] missing required env ${name}`);
    process.exit(1);
  }
  return value;
}

/**
 * The per-connection state the gateway tracks: the verified identity, the huddle the socket joined
 * (set on the first `join`), and the `RoomConn` view handed to the room for relay/broadcast. Kept
 * immutable-by-replacement — fields are only assigned as the connection advances through its states.
 */
interface ConnState {
  ticket: VerifiedTicket;
  huddleId?: string;
  /** The huddle's kind, learned on `join`; selects the media path (P2P relay for DM, SFU for channel). */
  kind?: HuddleKind;
  /** Stable per-connection key used as the SFU peer id (channel huddles only). */
  peerId: string;
  conn: RoomConn;
  /** Heartbeat liveness: set true by each `pong`, cleared before each `ping`. */
  alive?: boolean;
}

/**
 * The gateway itself. Owns the id/clock seam for the envelopes IT mints (welcome, peer.joined/left/
 * muted, error) and a `Rooms` roster; delegates persisted state + the system-message side effect to
 * `HuddleService`.
 * In M0 authorization is carried by the ticket (the `conversationId` was `canSee`-checked at mint),
 * so the gateway's `Authz` trusts the verified claim; a live re-check into chat is the documented
 * hardening seam (§5.6) and drops in without touching the flow below.
 */
export class HuddleGateway {
  private readonly ids = new SequentialIds();
  private readonly clock = new SystemClock();
  private readonly rooms = new Rooms();
  private readonly states = new WeakMap<WebSocket, ConnState>();
  /** Monotonic per-connection id, used as the SFU peer key for channel huddles. */
  private peerSeq = 0;

  constructor(
    private readonly service: HuddleService,
    private readonly authz: Authz,
    /**
     * The mediasoup SFU registry for CHANNEL huddles. Optional so the M0 relay tests (and any
     * deployment without a native worker) construct the gateway without it — in that case a channel
     * `join` degrades to the P2P relay path and the SFU RPCs return an `error`. In production it is
     * always wired (see `startGateway`).
     */
    private readonly sfu?: SfuRooms,
  ) {}

  /** A fresh envelope id + server timestamp for a gateway-minted signal. */
  private meta(): SignalMeta {
    return { id: this.ids.next('sig'), ts: this.clock.now().toISOString() };
  }

  /** Serialize + send an envelope to a single socket (no-op if the socket is gone). */
  private sendEnvelope(ws: WebSocket, env: HuddleSignalEnvelope): void {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(env));
  }

  /** Reject and close a socket that presented a bad/absent ticket. */
  private rejectUnauthorized(ws: WebSocket): void {
    ws.close(CLOSE_UNAUTHORIZED, 'unauthorized');
  }

  /**
   * Handle a new connection: verify `?token=`, and on success record the connection state keyed to
   * the socket. On failure close with 4401. The `RoomConn` view forwards `send` to the live socket.
   */
  handleConnection(ws: WebSocket, req: IncomingMessage, secret: string): void {
    const token = new URL(req.url ?? '', 'http://localhost').searchParams.get('token') ?? undefined;
    const verified = verifyGatewayTicket(token, secret);
    if (!verified.ok) {
      // Log the rejection so a ticket-secret/param mismatch is visible instead of a silent 4401.
      console.warn('[huddle-sfu] WS rejected: bad or absent ticket (4401)');
      this.rejectUnauthorized(ws);
      return;
    }
    // Defense in depth: a GUEST ticket is only ever minted for the standalone-meeting namespace by
    // webmail's guest surface. Even a correctly-signed guest ticket must never open a chat
    // conversation's huddle, so the namespace is re-checked here at the trust boundary.
    if (verified.ticket.guest && !isMeetingConversationId(verified.ticket.conversationId)) {
      console.warn('[huddle-sfu] WS rejected: guest ticket outside meeting: namespace (4401)');
      this.rejectUnauthorized(ws);
      return;
    }
    console.log(`[huddle-sfu] WS connected: ${verified.ticket.userEmail}`);
    const conn: RoomConn = {
      userEmail: verified.ticket.userEmail,
      // Guest extras ride the verified ticket → welcome roster (meeting guests only).
      ...(verified.ticket.name !== undefined ? { name: verified.ticket.name } : {}),
      ...(verified.ticket.guest ? { guest: true } : {}),
      send: (data) => {
        if (ws.readyState === ws.OPEN) ws.send(data);
      },
    };
    this.peerSeq += 1;
    this.states.set(ws, {
      ticket: verified.ticket,
      conn,
      peerId: `peer-${this.peerSeq}`,
      alive: true,
    });
    // Process this connection's frames STRICTLY IN ORDER. The client fires `join` and
    // `getRouterRtpCapabilities` back-to-back; handling them concurrently let the caps RPC (and the
    // transport RPCs) run BEFORE `join` finished creating the mediasoup Router, so the whole SFU setup
    // aborted with SFU_UNAVAILABLE before ICE ever started — the deterministic cause of every
    // first-join "Huddle unavailable". A per-connection promise chain makes `join` fully complete
    // (room ensured) before the next frame is handled. Errors are logged, never breaking the chain.
    let queue: Promise<void> = Promise.resolve();
    ws.on('message', (raw) => {
      const text = raw.toString();
      queue = queue
        .then(() => this.handleMessage(ws, text))
        .catch((err) => captureError(err, { service: 'huddle-sfu', phase: 'message' }));
    });
    // A `ws` socket that emits `error` with NO listener throws — and an uncaught throw here killed
    // the whole gateway, dropping every live huddle on the box. A browser closing a laptop lid is
    // enough to produce an ECONNRESET, so this is the difference between one dropped peer and a
    // platform-wide call drop. `ws` always fires `close` after `error`, so cleanup still runs.
    ws.on('error', (err) => {
      captureError(err, { service: 'huddle-sfu', phase: 'socket' });
    });
    // Liveness: a peer that vanishes without a FIN (a dropped mobile connection, a NAT rebind)
    // leaves an open socket and a ghost in the room roster forever. The heartbeat below terminates
    // any socket that missed a round trip, which fires `close` and reaps the roster entry.
    ws.on('pong', () => {
      const state = this.states.get(ws);
      if (state) state.alive = true;
    });
    ws.on('close', () => {
      void this.handleClose(ws);
    });
  }

  /**
   * Ping every connection on an interval and terminate the ones that did not answer the previous
   * round. Returns the timer so the caller can clear it on shutdown.
   */
  startHeartbeat(wss: { clients: Set<WebSocket> }, intervalMs = HEARTBEAT_MS): NodeJS.Timeout {
    const timer = setInterval(() => {
      for (const ws of wss.clients) {
        const state = this.states.get(ws);
        if (state && state.alive === false) {
          ws.terminate();
          continue;
        }
        if (state) state.alive = false;
        try {
          ws.ping();
        } catch (err) {
          captureError(err, { service: 'huddle-sfu', phase: 'heartbeat' });
        }
      }
    }, intervalMs);
    timer.unref?.();
    return timer;
  }

  /** Parse + dispatch a client frame. Malformed JSON or unknown types get a soft `error` reply. */
  private async handleMessage(ws: WebSocket, raw: string): Promise<void> {
    const state = this.states.get(ws);
    if (!state) return;
    let env: HuddleSignalEnvelope;
    try {
      env = JSON.parse(raw) as HuddleSignalEnvelope;
    } catch {
      this.sendEnvelope(ws, errorEvent(this.meta(), 'BAD_FRAME', 'malformed signal frame'));
      return;
    }
    // Trace each SFU negotiation RPC so the FIRST one the client fails to send is visible — the
    // definitive signal for "connects to signaling but no media" (ICE relay noise like signal.ice
    // and the already-logged join are excluded to keep it readable).
    if (env.type !== 'signal.ice' && env.type !== 'join') {
      console.log(`[huddle-sfu] rpc ← ${env.type} (${state.ticket.userEmail})`);
    }
    switch (env.type) {
      case 'join':
        return this.onJoin(ws, state, env);
      case 'signal.offer':
      case 'signal.answer':
      case 'signal.ice':
        return this.onSignal(state, raw);
      case 'mute':
        return this.onMute(ws, state, env);
      case 'video':
        return this.onVideo(ws, state, env);
      case 'screenshare':
        return this.onScreenshare(ws, state, env);
      case 'getRouterRtpCapabilities':
        return this.onGetRouterRtpCapabilities(ws, state, env);
      case 'createWebRtcTransport':
        return this.onCreateTransport(ws, state, env);
      case 'connectWebRtcTransport':
        return this.onConnectTransport(ws, state, env);
      case 'produce':
        return this.onProduce(ws, state, env);
      case 'consume':
        return this.onConsume(ws, state, env);
      case 'resumeConsumer':
        return this.onResumeConsumer(ws, state, env);
      case 'leave':
        return this.onLeave(ws);
      default:
        this.sendEnvelope(
          ws,
          errorEvent(this.meta(), 'UNKNOWN_TYPE', `unsupported signal type ${env.type}`),
        );
    }
  }

  /**
   * `join` (§5.2 step 2): start-or-join the huddle for the ticket's conversation, add the socket to
   * the room (capped at 2 — a 3rd gets `error{FULL}`), send `welcome{peers}`, then broadcast
   * `peer.joined` to the room. The huddle `kind` is taken from the client payload, defaulting to
   * `channel`; the ticket already bound the conversation the caller is authorized for.
   */
  private async onJoin(ws: WebSocket, state: ConnState, env: HuddleSignalEnvelope): Promise<void> {
    if (state.huddleId) return; // idempotent: a second join on the same socket is ignored.
    const kind = kindFromPayload(env.payload);

    // Capacity pre-check: if a huddle already exists for this conversation and its signaling room is
    // at capacity (per-kind cap set when the room was created), reject BEFORE startOrJoin so we never
    // PERSIST a participant who can't signal. DM huddles cap at 2 (P2P relay, unchanged M0); CHANNEL
    // huddles fan out through the SFU and allow up to MAX_CHANNEL_ROOM_SIZE.
    const existing = await this.service.activeForConversation(state.ticket.conversationId);
    if (existing && this.rooms.isFull(existing.id)) {
      this.sendEnvelope(ws, errorEvent(this.meta(), 'FULL', 'huddle is full', existing.id));
      return;
    }

    let huddleId: string;
    let huddleKind: HuddleKind;
    try {
      const huddle = await this.service.startOrJoin(
        state.ticket.conversationId,
        state.ticket.userEmail,
        kind,
        this.authz,
      );
      huddleId = huddle.id;
      // Trust the persisted kind (an existing huddle's kind wins over the client's join payload).
      huddleKind = huddle.kind;
    } catch (err) {
      this.sendEnvelope(ws, errorEvent(this.meta(), 'JOIN_DENIED', errorMessage(err)));
      return;
    }
    const roomCap = huddleKind === 'channel' ? MAX_CHANNEL_ROOM_SIZE : MAX_ROOM_SIZE;
    const result = this.rooms.join(huddleId, state.conn, roomCap);
    if (!result.ok) {
      // Rare race: another peer filled the room between the pre-check and here. Roll back the join we
      // just persisted so the huddle roster never includes a peer that cannot participate in signaling.
      await this.service.leave(huddleId, state.ticket.userEmail).catch(() => undefined);
      this.sendEnvelope(ws, errorEvent(this.meta(), 'FULL', 'huddle is full', huddleId));
      return;
    }
    state.huddleId = huddleId;
    state.kind = huddleKind;
    console.log(
      `[huddle-sfu] join: ${state.ticket.userEmail} → ${huddleId} (kind=${huddleKind}, peers=${result.peers.length})`,
    );

    // CHANNEL huddles: bring up (or reuse) the mediasoup Router for this huddle and register the peer,
    // then tell the newcomer about producers already live in the room so it can consume them. DM
    // huddles skip all of this and stay on the pure P2P relay path below.
    if (huddleKind === 'channel' && this.sfu) {
      try {
        const sfuRoom = await this.sfu.ensure(huddleId);
        sfuRoom.addPeer(state.peerId, state.ticket.userEmail);
        for (const rp of sfuRoom.existingProducers()) {
          if (rp.peerId === state.peerId) continue;
          this.sendEnvelope(ws, this.newProducerEnvelope(huddleId, rp));
        }
      } catch (err) {
        console.error('[huddle-sfu] SFU room setup failed:', errorMessage(err));
        this.sendEnvelope(
          ws,
          errorEvent(this.meta(), 'SFU_UNAVAILABLE', errorMessage(err), huddleId),
        );
      }
    }

    this.sendEnvelope(
      ws,
      welcomeEvent(
        this.meta(),
        huddleId,
        result.peers.map((p) => ({
          userEmail: p.userEmail,
          ...(p.name !== undefined ? { name: p.name } : {}),
          ...(p.guest ? { guest: true } : {}),
        })),
      ),
    );
    this.broadcast(
      huddleId,
      peerJoinedEvent(this.meta(), huddleId, state.ticket.userEmail, {
        ...(state.ticket.name !== undefined ? { name: state.ticket.name } : {}),
        ...(state.ticket.guest ? { guest: true } : {}),
      }),
    );
  }

  /** Build the `newProducer` fan-out envelope for a room producer. */
  private newProducerEnvelope(huddleId: string, rp: RoomProducer): HuddleSignalEnvelope {
    return newProducerEvent(
      this.meta(),
      huddleId,
      rp.producer.id,
      rp.userEmail,
      rp.kind,
      rp.appData,
    );
  }

  /** `signal.*` (§5.2 step 3): relay the RAW frame verbatim to the other peer, never to the sender. */
  private onSignal(state: ConnState, raw: string): void {
    if (!state.huddleId) return;
    const room = this.rooms.get(state.huddleId);
    room?.relay(state.conn, raw);
  }

  /** `mute` (§5.2 step 4): update state via `setMute`, then broadcast `peer.muted` to the room. */
  private async onMute(ws: WebSocket, state: ConnState, env: HuddleSignalEnvelope): Promise<void> {
    if (!state.huddleId) return;
    const muted = mutedFromPayload(env.payload);
    try {
      await this.service.setMute(state.huddleId, state.ticket.userEmail, muted);
    } catch (err) {
      this.sendEnvelope(
        ws,
        errorEvent(this.meta(), 'MUTE_FAILED', errorMessage(err), state.huddleId),
      );
      return;
    }
    this.broadcast(
      state.huddleId,
      peerMutedEvent(this.meta(), state.huddleId, state.ticket.userEmail, muted),
    );
  }

  /**
   * `video` (M2): update state via `setVideo`, then broadcast `peer.video` to the room — the exact
   * mirror of `onMute`/`peer.muted`. The camera media itself rides the existing P2P connection; this
   * only relays the on/off intent so each peer's tile can show a camera-off indicator.
   */
  private async onVideo(ws: WebSocket, state: ConnState, env: HuddleSignalEnvelope): Promise<void> {
    if (!state.huddleId) return;
    const on = videoOnFromPayload(env.payload);
    try {
      await this.service.setVideo(state.huddleId, state.ticket.userEmail, on);
    } catch (err) {
      this.sendEnvelope(
        ws,
        errorEvent(this.meta(), 'VIDEO_FAILED', errorMessage(err), state.huddleId),
      );
      return;
    }
    this.broadcast(
      state.huddleId,
      peerVideoEvent(this.meta(), state.huddleId, state.ticket.userEmail, on),
    );
  }

  /**
   * `screenshare` (M3): update state via `setScreenshare`, then broadcast `peer.screenshare` to the
   * room — the exact mirror of `onVideo`/`peer.video`. The screen media itself rides the P2P
   * `replaceTrack` (DM) or a separate SFU producer with `appData.source = 'screen'` (channel); this
   * only relays the on/off intent so each peer's dock can pivot to the presenting layout.
   */
  private async onScreenshare(
    ws: WebSocket,
    state: ConnState,
    env: HuddleSignalEnvelope,
  ): Promise<void> {
    if (!state.huddleId) return;
    const on = screenshareOnFromPayload(env.payload);
    try {
      await this.service.setScreenshare(state.huddleId, state.ticket.userEmail, on);
    } catch (err) {
      this.sendEnvelope(
        ws,
        errorEvent(this.meta(), 'SCREENSHARE_FAILED', errorMessage(err), state.huddleId),
      );
      return;
    }
    this.broadcast(
      state.huddleId,
      peerScreenshareEvent(this.meta(), state.huddleId, state.ticket.userEmail, on),
    );
  }

  // ── M1 (SFU) RPC handlers — CHANNEL huddles only (huddle plan §6) ─────────────────────────────
  // Each request echoes the client's correlation id back in the response envelope's `id` so the
  // mediasoup-client can await it. All of them require the socket to be in a CHANNEL huddle with a
  // live SFU room; `requireSfuRoom` centralizes that guard and emits a typed error otherwise.

  /**
   * Resolve the socket's SFU room, or send a typed error + return null. Guards: the socket has joined
   * (`huddleId` set), the huddle is a CHANNEL huddle, and the SFU registry has a live room for it.
   */
  private requireSfuRoom(ws: WebSocket, state: ConnState, env: HuddleSignalEnvelope) {
    if (!state.huddleId) {
      this.sendReply(ws, env, errorEvent(this.meta(), 'NOT_JOINED', 'join the huddle first'));
      return null;
    }
    if (state.kind !== 'channel' || !this.sfu) {
      this.sendReply(
        ws,
        env,
        errorEvent(
          this.meta(),
          'NOT_SFU',
          'SFU signaling is only for channel huddles',
          state.huddleId,
        ),
      );
      return null;
    }
    const room = this.sfu.get(state.huddleId);
    if (!room) {
      this.sendReply(
        ws,
        env,
        errorEvent(this.meta(), 'SFU_UNAVAILABLE', 'no SFU room for this huddle', state.huddleId),
      );
      return null;
    }
    return room;
  }

  /** `getRouterRtpCapabilities` → the Router's RTP capabilities, for `Device.load(...)`. */
  private async onGetRouterRtpCapabilities(
    ws: WebSocket,
    state: ConnState,
    env: HuddleSignalEnvelope,
  ): Promise<void> {
    const room = this.requireSfuRoom(ws, state, env);
    if (!room) return;
    this.sendReply(ws, env, {
      routerRtpCapabilities: room.getRouterRtpCapabilities(),
    });
  }

  /** `createWebRtcTransport{direction}` → transport params for the client to build its transport. */
  private async onCreateTransport(
    ws: WebSocket,
    state: ConnState,
    env: HuddleSignalEnvelope,
  ): Promise<void> {
    const room = this.requireSfuRoom(ws, state, env);
    if (!room) return;
    const direction =
      (env.payload as CreateTransportRequestPayload)?.direction === 'recv' ? 'recv' : 'send';
    try {
      const params = await room.createWebRtcTransport(state.peerId, direction);
      this.sendReply(ws, env, params);
    } catch (err) {
      this.sendReply(
        ws,
        env,
        errorEvent(this.meta(), 'TRANSPORT_FAILED', errorMessage(err), state.huddleId),
      );
    }
  }

  /** `connectWebRtcTransport{transportId,dtlsParameters}` → completes the DTLS handshake. */
  private async onConnectTransport(
    ws: WebSocket,
    state: ConnState,
    env: HuddleSignalEnvelope,
  ): Promise<void> {
    const room = this.requireSfuRoom(ws, state, env);
    if (!room) return;
    const payload = env.payload as ConnectTransportPayload;
    try {
      await room.connectWebRtcTransport(state.peerId, payload.transportId, payload.dtlsParameters);
      this.sendReply(ws, env, { connected: true });
    } catch (err) {
      this.sendReply(
        ws,
        env,
        errorEvent(this.meta(), 'CONNECT_FAILED', errorMessage(err), state.huddleId),
      );
    }
  }

  /**
   * `produce{transportId,kind,rtpParameters,appData}` → creates a producer, replies `{producerId}`,
   * then broadcasts `newProducer` to every OTHER peer in the room so they can consume it.
   */
  private async onProduce(
    ws: WebSocket,
    state: ConnState,
    env: HuddleSignalEnvelope,
  ): Promise<void> {
    const room = this.requireSfuRoom(ws, state, env);
    if (!room) return;
    const payload = env.payload as ProduceRequestPayload;
    try {
      const { producerId, roomProducer } = await room.produce(state.peerId, payload);
      this.sendReply(ws, env, { producerId });
      this.broadcastExcept(
        state.huddleId!,
        state.conn,
        this.newProducerEnvelope(state.huddleId!, roomProducer),
      );
    } catch (err) {
      this.sendReply(
        ws,
        env,
        errorEvent(this.meta(), 'PRODUCE_FAILED', errorMessage(err), state.huddleId),
      );
    }
  }

  /** `consume{producerId,rtpCapabilities}` → creates a paused consumer, replies with its params. */
  private async onConsume(
    ws: WebSocket,
    state: ConnState,
    env: HuddleSignalEnvelope,
  ): Promise<void> {
    const room = this.requireSfuRoom(ws, state, env);
    if (!room) return;
    const payload = env.payload as ConsumeRequestPayload;
    try {
      const params = await room.consume(state.peerId, payload);
      this.sendReply(ws, env, params);
    } catch (err) {
      this.sendReply(
        ws,
        env,
        errorEvent(this.meta(), 'CONSUME_FAILED', errorMessage(err), state.huddleId),
      );
    }
  }

  /** `resumeConsumer{consumerId}` → resumes a consumer the client paused-on-create. */
  private async onResumeConsumer(
    ws: WebSocket,
    state: ConnState,
    env: HuddleSignalEnvelope,
  ): Promise<void> {
    const room = this.requireSfuRoom(ws, state, env);
    if (!room) return;
    const payload = env.payload as ResumeConsumerPayload;
    try {
      await room.resumeConsumer(state.peerId, payload.consumerId);
      this.sendReply(ws, env, { resumed: true });
    } catch (err) {
      this.sendReply(
        ws,
        env,
        errorEvent(this.meta(), 'RESUME_FAILED', errorMessage(err), state.huddleId),
      );
    }
  }

  /** Explicit `leave`: run the leave lifecycle and close the socket. */
  private async onLeave(ws: WebSocket): Promise<void> {
    await this.handleClose(ws);
    if (ws.readyState === ws.OPEN) ws.close(1000, 'left');
  }

  /**
   * close/`leave` (§5.2 step 5): mark the participant left (ending the huddle when the last one
   * goes, which posts the "Huddle ended (duration…)" message), drop the socket from its room, and
   * broadcast `peer.left` to whoever remains. Idempotent — a double close is a no-op after the first.
   */
  private async handleClose(ws: WebSocket): Promise<void> {
    const state = this.states.get(ws);
    if (!state) return;
    this.states.delete(ws);
    const huddleId = state.huddleId;
    if (!huddleId) return;

    // CHANNEL huddles: tear down this peer's SFU transports/producers/consumers and tell the room to
    // drop the consumers of every producer that just closed. Done BEFORE `peer.left` so remote tiles
    // stop rendering stale media. DM huddles have no SFU state — this is a no-op for them.
    if (state.kind === 'channel' && this.sfu) {
      const closedProducerIds = this.sfu.removePeer(huddleId, state.peerId);
      for (const producerId of closedProducerIds) {
        this.broadcast(huddleId, producerClosedEvent(this.meta(), huddleId, producerId));
      }
    }

    this.rooms.remove(huddleId, state.conn);
    try {
      await this.service.leave(huddleId, state.ticket.userEmail);
    } catch (err) {
      captureError(err, { service: 'huddle-sfu', phase: 'leave' });
    }
    this.broadcast(huddleId, peerLeftEvent(this.meta(), huddleId, state.ticket.userEmail));
  }

  /** Broadcast a gateway-minted envelope to every connection currently in the huddle's room. */
  private broadcast(huddleId: string, env: HuddleSignalEnvelope): void {
    this.rooms.get(huddleId)?.broadcast(JSON.stringify(env));
  }

  /** Broadcast to every connection EXCEPT the sender (used for `newProducer` fan-out). */
  private broadcastExcept(huddleId: string, sender: RoomConn, env: HuddleSignalEnvelope): void {
    this.rooms.get(huddleId)?.relay(sender, JSON.stringify(env));
  }

  /**
   * Send a response envelope that ECHOES the request's correlation id, so the mediasoup-client can
   * await it. Non-error payloads are wrapped in a generic envelope reusing the request's `type` and
   * `huddleId`; an already-built `error` envelope is sent as-is (it carries its own type/id).
   */
  private sendReply(ws: WebSocket, req: HuddleSignalEnvelope, payload: unknown): void {
    if (isEnvelope(payload)) {
      this.sendEnvelope(ws, { ...payload, id: req.id });
      return;
    }
    this.sendEnvelope(ws, {
      v: 1,
      type: req.type,
      id: req.id,
      ts: this.clock.now().toISOString(),
      ...(req.huddleId ? { huddleId: req.huddleId } : {}),
      payload,
    });
  }
}

/** Whether a value is already a built signal envelope (e.g. an `errorEvent`), vs a raw payload. */
function isEnvelope(value: unknown): value is HuddleSignalEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { v?: unknown }).v === 1 &&
    typeof (value as { type?: unknown }).type === 'string'
  );
}

/** Read the huddle `kind` from a `join` payload, defaulting to `channel` for anything unexpected. */
function kindFromPayload(payload: unknown): HuddleKind {
  if (payload && typeof payload === 'object' && (payload as { kind?: unknown }).kind === 'dm') {
    return 'dm';
  }
  return 'channel';
}

/** Read the boolean `muted` flag from a `mute` payload (defaults to `true` — the safe intent). */
function mutedFromPayload(payload: unknown): boolean {
  if (
    payload &&
    typeof payload === 'object' &&
    typeof (payload as { muted?: unknown }).muted === 'boolean'
  ) {
    return (payload as { muted: boolean }).muted;
  }
  return true;
}

/** Read the boolean `on` flag from a `video` payload (defaults to `true` — video is the Slack default). */
function videoOnFromPayload(payload: unknown): boolean {
  if (
    payload &&
    typeof payload === 'object' &&
    typeof (payload as { on?: unknown }).on === 'boolean'
  ) {
    return (payload as { on: boolean }).on;
  }
  return true;
}

/** Read the boolean `on` flag from a `screenshare` payload (defaults to `false` — the safe intent). */
function screenshareOnFromPayload(payload: unknown): boolean {
  if (
    payload &&
    typeof payload === 'object' &&
    typeof (payload as { on?: unknown }).on === 'boolean'
  ) {
    return (payload as { on: boolean }).on;
  }
  return false;
}

/** Best-effort human message from an unknown thrown value. */
function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The `Authz` seam used by the gateway in M0: the ticket already carried a `canSee`-verified
 * `conversationId` from webmail's mint, so trusting the claim is correct for M0. A live re-check into
 * chat is the §5.6 hardening seam and swaps in here without touching the gateway flow.
 */
const TICKET_AUTHZ: Authz = { canSee: async () => true };

/** Boot the gateway process: read+validate env, build the service, and start listening. */
export function startGateway(): void {
  // Error reporting first, so a failure in the composition below is still recorded. Fire-and-forget:
  // the SDK import is async but nothing here needs to wait for it, and a DSN-less deploy no-ops.
  void initNodeSentry({ serviceName: 'huddle-sfu' });
  const port = Number(process.env.HUDDLE_WS_PORT ?? 4100);
  const ticketSecret = requireEnv('HUDDLE_TICKET_SECRET');
  const bridgeSecret = requireEnv('HUDDLE_CHAT_BRIDGE_SECRET');
  const webmailInternalUrl = requireEnv('WEBMAIL_INTERNAL_URL');
  const storeDir = process.env.HUDDLE_STORE_DIR ?? '/data/huddle';

  const chat = new HttpChatBridge({ webmailInternalUrl, bridgeSecret });
  const { service } = createHuddle({ repo: new FileHuddleRepo(storeDir), chat });

  // CHANNEL huddles run through a mediasoup SFU: one worker pool (sized to os.cpus by default), a
  // Router per channel huddle. Built here and injected; DM huddles never touch it (they keep the P2P
  // relay). Workers are created lazily on first channel join, so booting the gateway does not require
  // the native worker to be reachable until a channel huddle actually starts.
  const sfuConfig = loadSfuConfig();
  const workerPool = new SfuWorkerPool(new MediasoupWorkerFactory(sfuConfig), sfuConfig.numWorkers);
  const sfu = new SfuRooms(workerPool);
  const gateway = new HuddleGateway(service, TICKET_AUTHZ, sfu);
  console.log(
    `[huddle-sfu] mediasoup: ${sfuConfig.numWorkers} worker(s), announcedIp=${sfuConfig.announcedIp}, ` +
      `rtcPorts=${sfuConfig.rtcMinPort}-${sfuConfig.rtcMaxPort}`,
  );

  const httpServer = createServer((_req, res) => {
    res.writeHead(426, { 'content-type': 'text/plain' });
    res.end('upgrade required');
  });
  const wss = new WebSocketServer({ server: httpServer, path: WS_PATH });
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    gateway.handleConnection(ws, req, ticketSecret);
  });
  // Server-level `error` events on either server are uncaught exceptions without a listener — one
  // bad upgrade request or reset socket would take down every call in progress.
  wss.on('error', (err) => captureError(err, { service: 'huddle-sfu', phase: 'wss' }));
  httpServer.on('error', (err) => captureError(err, { service: 'huddle-sfu', phase: 'http' }));
  // A client that disappears without closing leaves a ghost peer in the roster; the heartbeat reaps it.
  const heartbeat = gateway.startHeartbeat(wss);

  installProcessGuards({
    serviceName: 'huddle-sfu',
    onShutdown: async () => {
      clearInterval(heartbeat);
      // 1001 "going away" tells the browser this is a restart, so it can reconnect rather than
      // surfacing the huddle as failed.
      for (const client of wss.clients) client.close(1001, 'server restarting');
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    },
  });

  httpServer.listen(port, () => {
    console.log(`[huddle-sfu] signaling gateway listening on :${port}${WS_PATH}`);
  });
}

// Boot when run directly (pnpm exec tsx src/gateway.ts). Guarded so tests can import the class.
if (process.env.HUDDLE_SFU_NO_AUTOSTART !== '1') {
  startGateway();
}

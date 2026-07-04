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
  peerJoinedEvent,
  peerLeftEvent,
  peerMutedEvent,
  peerVideoEvent,
  welcomeEvent,
  type Authz,
  type HuddleKind,
  type HuddleSignalEnvelope,
  type SignalMeta,
} from '@email-platform/huddle';
import { verifyGatewayTicket, type VerifiedTicket } from './ticket-verify';
import { Rooms, type RoomConn } from './room';
import { HttpChatBridge } from './chat-bridge';

/** The WS path the gateway listens on; anything else is rejected during the upgrade. */
const WS_PATH = '/huddle/ws';

/** Close code for a rejected/absent ticket (huddle plan §5.2 step 1). */
const CLOSE_UNAUTHORIZED = 4401;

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
  conn: RoomConn;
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

  constructor(
    private readonly service: HuddleService,
    private readonly authz: Authz,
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
      this.rejectUnauthorized(ws);
      return;
    }
    const conn: RoomConn = {
      userEmail: verified.ticket.userEmail,
      send: (data) => {
        if (ws.readyState === ws.OPEN) ws.send(data);
      },
    };
    this.states.set(ws, { ticket: verified.ticket, conn });
    ws.on('message', (raw) => {
      void this.handleMessage(ws, raw.toString());
    });
    ws.on('close', () => {
      void this.handleClose(ws);
    });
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
    // at the M0 1:1 cap, reject BEFORE startOrJoin so we never PERSIST a participant who can't signal.
    const existing = await this.service.activeForConversation(state.ticket.conversationId);
    if (existing && this.rooms.isFull(existing.id)) {
      this.sendEnvelope(ws, errorEvent(this.meta(), 'FULL', 'huddle is full', existing.id));
      return;
    }

    let huddleId: string;
    try {
      const huddle = await this.service.startOrJoin(
        state.ticket.conversationId,
        state.ticket.userEmail,
        kind,
        this.authz,
      );
      huddleId = huddle.id;
    } catch (err) {
      this.sendEnvelope(ws, errorEvent(this.meta(), 'JOIN_DENIED', errorMessage(err)));
      return;
    }
    const result = this.rooms.join(huddleId, state.conn);
    if (!result.ok) {
      // Rare race: another peer filled the room between the pre-check and here. Roll back the join we
      // just persisted so the huddle roster never includes a peer that cannot participate in signaling.
      await this.service.leave(huddleId, state.ticket.userEmail).catch(() => undefined);
      this.sendEnvelope(ws, errorEvent(this.meta(), 'FULL', 'huddle is full', huddleId));
      return;
    }
    state.huddleId = huddleId;
    this.sendEnvelope(
      ws,
      welcomeEvent(
        this.meta(),
        huddleId,
        result.peers.map((p) => ({ userEmail: p.userEmail })),
      ),
    );
    this.broadcast(huddleId, peerJoinedEvent(this.meta(), huddleId, state.ticket.userEmail));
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
    this.rooms.remove(huddleId, state.conn);
    try {
      await this.service.leave(huddleId, state.ticket.userEmail);
    } catch (err) {
      console.error('[huddle-sfu] leave failed:', errorMessage(err));
    }
    this.broadcast(huddleId, peerLeftEvent(this.meta(), huddleId, state.ticket.userEmail));
  }

  /** Broadcast a gateway-minted envelope to every connection currently in the huddle's room. */
  private broadcast(huddleId: string, env: HuddleSignalEnvelope): void {
    this.rooms.get(huddleId)?.broadcast(JSON.stringify(env));
  }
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
  const port = Number(process.env.HUDDLE_WS_PORT ?? 4100);
  const ticketSecret = requireEnv('HUDDLE_TICKET_SECRET');
  const bridgeSecret = requireEnv('HUDDLE_CHAT_BRIDGE_SECRET');
  const webmailInternalUrl = requireEnv('WEBMAIL_INTERNAL_URL');
  const storeDir = process.env.HUDDLE_STORE_DIR ?? '/data/huddle';

  const chat = new HttpChatBridge({ webmailInternalUrl, bridgeSecret });
  const { service } = createHuddle({ repo: new FileHuddleRepo(storeDir), chat });
  const gateway = new HuddleGateway(service, TICKET_AUTHZ);

  const httpServer = createServer((_req, res) => {
    res.writeHead(426, { 'content-type': 'text/plain' });
    res.end('upgrade required');
  });
  const wss = new WebSocketServer({ server: httpServer, path: WS_PATH });
  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    gateway.handleConnection(ws, req, ticketSecret);
  });

  httpServer.listen(port, () => {
    console.log(`[huddle-sfu] signaling gateway listening on :${port}${WS_PATH}`);
  });
}

// Boot when run directly (pnpm exec tsx src/gateway.ts). Guarded so tests can import the class.
if (process.env.HUDDLE_SFU_NO_AUTOSTART !== '1') {
  startGateway();
}

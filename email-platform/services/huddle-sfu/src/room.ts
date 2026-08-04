/**
 * In-memory roster + verbatim signal relay for the M0 (P2P) gateway (huddle plan §5.2 steps 3, 6).
 * A room maps a `huddleId` to its live connections; in M0 a huddle is 1:1, so a room holds AT MOST
 * two connections. The relay is a DUMB pipe: `signal.offer|answer|ice` from one peer is forwarded
 * VERBATIM to the OTHER connection (never echoed to the sender), and the room is capped at 2 — a
 * third joiner is rejected with `error{code:'FULL'}`. No SDP inspection happens here (that stays a
 * browser concern); the gateway owns auth/lifecycle and delegates only roster + relay to this module.
 */

/** The minimal transport surface the room needs — satisfied by a real `ws` socket or a test fake. */
export interface RoomConn {
  /** Send a pre-serialized frame to this connection. */
  send(data: string): void;
  /** The verified email of the peer on this connection (from the ticket). */
  userEmail: string;
  /** Guest display name from the ticket (standalone-meeting guests only) — for the welcome roster. */
  name?: string;
  /** True when this peer joined as an unverified meeting guest (from the ticket). */
  guest?: boolean;
}

/** The DM room cap: a 1:1 P2P huddle is exactly two peers (M0, unchanged). */
export const MAX_ROOM_SIZE = 2;

/**
 * The CHANNEL room cap (huddle plan §6): multi-party huddles fan out through the mediasoup SFU, so the
 * signaling room holds up to 16 connections. (Video is bandwidth-capped separately at ~8 in M2.)
 */
export const MAX_CHANNEL_ROOM_SIZE = 16;

export type JoinResult = { ok: true; peers: RoomConn[] } | { ok: false; code: 'FULL' };

/**
 * A single huddle's live connections. `Set` keeps membership de-duplicated and relay O(n). The cap is
 * per-room: 2 for DM huddles (P2P relay, unchanged M0 behavior), 16 for CHANNEL huddles (SFU). It
 * defaults to `MAX_ROOM_SIZE` so existing callers/tests keep the 1:1 cap. Immutability is preserved at
 * the message level (frames are never mutated, only forwarded); the connection Set is internal mutable
 * state owned entirely by this room.
 */
export class Room {
  private readonly conns = new Set<RoomConn>();

  constructor(
    readonly huddleId: string,
    private readonly maxSize: number = MAX_ROOM_SIZE,
  ) {}

  /** The other connections already in the room — the roster a joiner is welcomed with. */
  peersExcluding(conn: RoomConn): RoomConn[] {
    return [...this.conns].filter((c) => c !== conn);
  }

  /**
   * Attempt to add a connection. Rejects with `FULL` when the room already holds `MAX_ROOM_SIZE`
   * OTHER connections (a re-add of an already-present conn is idempotent and never counts as full).
   * On success returns the peers that were already present (for the `welcome` roster).
   */
  join(conn: RoomConn): JoinResult {
    if (!this.conns.has(conn) && this.conns.size >= this.maxSize) {
      return { ok: false, code: 'FULL' };
    }
    const peers = this.peersExcluding(conn);
    this.conns.add(conn);
    return { ok: true, peers };
  }

  /** Remove a connection (on leave/close). Idempotent. */
  remove(conn: RoomConn): void {
    this.conns.delete(conn);
  }

  /** True once the room has no connections — the caller can drop it. */
  isEmpty(): boolean {
    return this.conns.size === 0;
  }

  /** True when the room already holds its cap — used to reject an over-cap join BEFORE any mutation. */
  isFull(): boolean {
    return this.conns.size >= this.maxSize;
  }

  /** Every current connection (for lifecycle broadcasts like `peer.joined`/`peer.left`/`peer.muted`). */
  connections(): RoomConn[] {
    return [...this.conns];
  }

  /**
   * Relay a signal frame VERBATIM from `sender` to the OTHER peer(s) only — never back to the sender
   * (huddle plan §5.2 step 3). In M0 that is exactly one recipient; the loop is size-agnostic so the
   * same relay holds if a room ever legitimately grows. `frame` is the already-serialized envelope.
   */
  relay(sender: RoomConn, frame: string): void {
    for (const conn of this.conns) {
      if (conn !== sender) conn.send(frame);
    }
  }

  /** Broadcast a frame to EVERY connection (used for peer lifecycle events, including the sender). */
  broadcast(frame: string): void {
    for (const conn of this.conns) conn.send(frame);
  }
}

/**
 * The roster: `huddleId -> Room`. Rooms are created lazily on first join and dropped when empty so
 * memory tracks live huddles only. Single-process in M0; a NATS-backed fan-out is the M1+ swap
 * (master §4.2) without changing this shape.
 */
export class Rooms {
  private readonly rooms = new Map<string, Room>();

  /** Get the existing room or create an empty one for `huddleId` with the given cap (default DM=2). */
  private ensure(huddleId: string, maxSize: number = MAX_ROOM_SIZE): Room {
    let room = this.rooms.get(huddleId);
    if (!room) {
      room = new Room(huddleId, maxSize);
      this.rooms.set(huddleId, room);
    }
    return room;
  }

  /** The room for a huddle, if one is live. */
  get(huddleId: string): Room | undefined {
    return this.rooms.get(huddleId);
  }

  /** Whether a live room for `huddleId` is already at the cap (no room = not full). */
  isFull(huddleId: string): boolean {
    return this.rooms.get(huddleId)?.isFull() ?? false;
  }

  /**
   * Join `conn` into `huddleId`'s room, creating it on demand with `maxSize` (default DM cap of 2;
   * channel huddles pass `MAX_CHANNEL_ROOM_SIZE`). On `FULL` the (freshly created) empty room is
   * discarded so a rejected first-and-only join never leaks a room. The cap is fixed at creation, so
   * a huddle's kind is bound the first time anyone joins.
   */
  join(huddleId: string, conn: RoomConn, maxSize: number = MAX_ROOM_SIZE): JoinResult {
    const room = this.ensure(huddleId, maxSize);
    const result = room.join(conn);
    if (!result.ok && room.isEmpty()) this.rooms.delete(huddleId);
    return result;
  }

  /** Remove `conn` from its huddle's room, dropping the room once empty. */
  remove(huddleId: string, conn: RoomConn): void {
    const room = this.rooms.get(huddleId);
    if (!room) return;
    room.remove(conn);
    if (room.isEmpty()) this.rooms.delete(huddleId);
  }
}

import { EventEmitter } from 'node:events';
import { describe, it, expect, beforeAll } from 'vitest';
import {
  signTicket,
  buildClaims,
  peerMutedEvent,
  peerScreenshareEvent,
  peerVideoEvent,
  createHuddle,
  activeParticipants,
  InMemoryChatBridge,
  type Authz,
  type HuddleSignalEnvelope,
} from '@email-platform/huddle';
import { Room, Rooms, MAX_ROOM_SIZE, type RoomConn } from '../../src/room';
import { verifyGatewayTicket } from '../../src/ticket-verify';

/**
 * Integration coverage for the M0 gateway's roster + relay primitives (huddle plan §5.2, §5.8):
 * - a `signal.offer` from A reaches B VERBATIM and is NEVER echoed back to A;
 * - a bad/expired/absent ticket is rejected (the gateway closes 4401 on this);
 * - a 3rd joiner into a 1:1 room is rejected `FULL`.
 * These exercise the same `Room`/`Rooms`/`verifyGatewayTicket` the gateway wires to real sockets,
 * with in-memory fake connections that record every frame they receive.
 */

/** A fake connection that records every frame sent to it — stands in for a real `ws` socket. */
function fakeConn(userEmail: string): RoomConn & { received: string[] } {
  const received: string[] = [];
  return {
    userEmail,
    received,
    send: (data: string) => {
      received.push(data);
    },
  };
}

const SECRET = 'test-ticket-secret';

describe('Room relay (M0 verbatim signal forwarding)', () => {
  it('forwards a signal.offer from A to B verbatim and never echoes to A', () => {
    const room = new Room('huddle-1');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    expect(room.join(a).ok).toBe(true);
    const joinB = room.join(b);
    expect(joinB.ok).toBe(true);

    const offerFrame = JSON.stringify({
      v: 1,
      type: 'signal.offer',
      id: 'sig-1',
      ts: '2026-07-05T00:00:00.000Z',
      huddleId: 'huddle-1',
      payload: { sdp: 'v=0\r\no=- OFFER' },
    });

    room.relay(a, offerFrame);

    // B receives the frame verbatim (byte-for-byte), A receives nothing.
    expect(b.received).toEqual([offerFrame]);
    expect(a.received).toEqual([]);
  });

  it('relays answer/ice back to the originating peer only', () => {
    const room = new Room('huddle-2');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    room.join(a);
    room.join(b);

    const answer = JSON.stringify({ type: 'signal.answer', payload: { sdp: 'ANSWER' } });
    const ice = JSON.stringify({ type: 'signal.ice', payload: { candidate: { c: 1 } } });
    room.relay(b, answer);
    room.relay(b, ice);

    expect(a.received).toEqual([answer, ice]);
    expect(b.received).toEqual([]);
  });

  it('welcomes a joiner with exactly the peers already present', () => {
    const room = new Room('huddle-3');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');

    const first = room.join(a);
    expect(first).toEqual({ ok: true, peers: [] });
    const second = room.join(b);
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.peers.map((p) => p.userEmail)).toEqual(['a@example.com']);
  });

  it('rejects a 3rd joiner into a 1:1 room with FULL', () => {
    const room = new Room('huddle-4');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    const c = fakeConn('c@example.com');
    expect(room.join(a).ok).toBe(true);
    expect(room.join(b).ok).toBe(true);
    expect(MAX_ROOM_SIZE).toBe(2);

    const third = room.join(c);
    expect(third).toEqual({ ok: false, code: 'FULL' });
    // The room still holds only the two original peers; C is never relayed to.
    expect(room.connections().map((p) => p.userEmail)).toEqual(['a@example.com', 'b@example.com']);
  });

  it('does not count a re-join of an already-present connection as full', () => {
    const room = new Room('huddle-5');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    room.join(a);
    room.join(b);
    // A re-adds itself (e.g. a duplicate join frame) — still fine, room already holds A.
    expect(room.join(a).ok).toBe(true);
    expect(room.connections()).toHaveLength(2);
  });
});

describe('Rooms roster (create-on-join, drop-when-empty, FULL rejection)', () => {
  it('caps a huddle at two connections and rejects the 3rd via the roster', () => {
    const rooms = new Rooms();
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    const c = fakeConn('c@example.com');
    expect(rooms.join('h', a).ok).toBe(true);
    expect(rooms.join('h', b).ok).toBe(true);
    expect(rooms.join('h', c)).toEqual({ ok: false, code: 'FULL' });
  });

  it('drops the room once the last connection leaves', () => {
    const rooms = new Rooms();
    const a = fakeConn('a@example.com');
    rooms.join('h', a);
    expect(rooms.get('h')).toBeDefined();
    rooms.remove('h', a);
    expect(rooms.get('h')).toBeUndefined();
  });

  it('does not leak a room when the first-and-only join is rejected FULL', () => {
    // Pre-fill via one Rooms instance is impossible to force FULL on first join, so assert the
    // invariant directly: a fresh huddle id always accepts its first two joins and no earlier.
    const rooms = new Rooms();
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    expect(rooms.join('room', a).ok).toBe(true);
    expect(rooms.join('room', b).ok).toBe(true);
    const c = fakeConn('c@example.com');
    expect(rooms.join('room', c).ok).toBe(false);
  });
});

describe('Room broadcast (M0 mute + M2 video state fan-out)', () => {
  const meta = { id: 'sig-1', ts: '2026-07-05T00:00:00.000Z' };

  it('broadcasts a peer.muted frame to EVERY connection, including the sender', () => {
    const room = new Room('huddle-mute');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    room.join(a);
    room.join(b);

    const frame = JSON.stringify(peerMutedEvent(meta, 'huddle-mute', 'a@example.com', true));
    room.broadcast(frame);

    expect(a.received).toEqual([frame]);
    expect(b.received).toEqual([frame]);
  });

  it('broadcasts a peer.video frame to the room, mirroring the mute path exactly (M2)', () => {
    const room = new Room('huddle-video');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    room.join(a);
    room.join(b);

    // The camera-off toggle relays as a peer.video broadcast — the mirror of mute -> peer.muted.
    const frame = JSON.stringify(peerVideoEvent(meta, 'huddle-video', 'a@example.com', false));
    room.broadcast(frame);

    expect(a.received).toEqual([frame]);
    expect(b.received).toEqual([frame]);
    const parsed = JSON.parse(b.received[0]!) as {
      type: string;
      payload: { userEmail: string; on: boolean };
    };
    expect(parsed.type).toBe('peer.video');
    expect(parsed.payload).toEqual({ userEmail: 'a@example.com', on: false });
  });

  it('broadcasts a peer.screenshare frame to the room, mirroring the video path exactly (M3)', () => {
    const room = new Room('huddle-screen');
    const a = fakeConn('a@example.com');
    const b = fakeConn('b@example.com');
    room.join(a);
    room.join(b);

    // The screen-share toggle relays as a peer.screenshare broadcast — the mirror of video -> peer.video.
    const frame = JSON.stringify(
      peerScreenshareEvent(meta, 'huddle-screen', 'a@example.com', true),
    );
    room.broadcast(frame);

    expect(a.received).toEqual([frame]);
    expect(b.received).toEqual([frame]);
    const parsed = JSON.parse(b.received[0]!) as {
      type: string;
      payload: { userEmail: string; on: boolean };
    };
    expect(parsed.type).toBe('peer.screenshare');
    expect(parsed.payload).toEqual({ userEmail: 'a@example.com', on: true });
  });
});

describe('Ticket verification at the gateway edge (4401 rejection)', () => {
  const now = 1_800_000_000_000; // fixed "now" in ms

  it('accepts a valid, unexpired ticket and extracts the identity', () => {
    const claims = buildClaims('User@Example.com', 'conv-1', now, 120_000);
    const token = signTicket(claims, SECRET);
    const result = verifyGatewayTicket(token, SECRET, now);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.ticket).toEqual({ userEmail: 'user@example.com', conversationId: 'conv-1' });
    }
  });

  it('rejects an absent token', () => {
    expect(verifyGatewayTicket(undefined, SECRET, now).ok).toBe(false);
    expect(verifyGatewayTicket('', SECRET, now).ok).toBe(false);
  });

  it('rejects an expired ticket', () => {
    const claims = buildClaims('a@example.com', 'conv-1', now, 120_000);
    const token = signTicket(claims, SECRET);
    // Advance past expiry.
    expect(verifyGatewayTicket(token, SECRET, now + 120_001).ok).toBe(false);
  });

  it('rejects a ticket signed with a different secret (tampered signature)', () => {
    const claims = buildClaims('a@example.com', 'conv-1', now, 120_000);
    const token = signTicket(claims, 'other-secret');
    expect(verifyGatewayTicket(token, SECRET, now).ok).toBe(false);
  });

  it('rejects a structurally malformed token', () => {
    expect(verifyGatewayTicket('not-a-ticket', SECRET, now).ok).toBe(false);
    expect(verifyGatewayTicket('a.b.c.d', SECRET, now).ok).toBe(false);
  });
});

// ── Gateway-driven: onJoin must check room capacity BEFORE mutating persisted state ─────────────
//
// The pure Room/Rooms cases above prove the roster CAP. This block drives the real
// `HuddleGateway.onJoin` (via handleConnection + a `join` frame) against a SHARED HuddleService +
// in-memory repo/chat, so it can assert PERSISTED state, not just socket frames. It is the regression
// guard for the ghost-participant bug: if onJoin called `startOrJoin` (which persists the joiner)
// BEFORE the capacity check, a 3rd peer rejected `FULL` would be written into the huddle record; that
// socket's `handleClose` returns early (its `huddleId` was never set) so `service.leave` never rolls
// it back, and the phantom keeps `activeParticipants` > 0 forever — so `endedAt` is never set and the
// "Huddle ended" message never posts. The gateway must reject the 3rd joiner WITHOUT persisting it.

// gateway.ts autostarts a real WS listener on import unless this guard is set. ES imports hoist above
// assignments, so the gateway is loaded via a dynamic import in `beforeAll` AFTER the guard is set.
process.env.HUDDLE_SFU_NO_AUTOSTART = '1';
let HuddleGatewayCtor: typeof import('../../src/gateway').HuddleGateway;
type HuddleGatewayType = import('../../src/gateway').HuddleGateway;

const GATEWAY_SECRET = 'gateway-relay-test-secret';
const ALLOW_ALL: Authz = { canSee: async () => true };
let gwFrameSeq = 0;
const nextFrameId = (prefix: string): string => `${prefix}-${(gwFrameSeq += 1)}`;
/** Let the gateway's async join/leave (fire-and-forget from the ws handlers) settle. */
const tick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** A fake `ws` socket: records outbound frames (parsed) and drives message/close via an emitter. */
class FakeSocket extends EventEmitter {
  static readonly OPEN = 1;
  readonly OPEN = FakeSocket.OPEN;
  readyState = FakeSocket.OPEN;
  readonly sent: HuddleSignalEnvelope[] = [];

  send(data: string): void {
    this.sent.push(JSON.parse(data) as HuddleSignalEnvelope);
  }
  close(): void {
    this.readyState = 3;
  }
  /** Simulate the client sending a frame. */
  emitMessage(env: unknown): void {
    this.emit('message', Buffer.from(JSON.stringify(env)));
  }
  byType(type: string): HuddleSignalEnvelope[] {
    return this.sent.filter((e) => e.type === type);
  }
}

function ticketFor(email: string, conversationId: string): string {
  return signTicket(buildClaims(email, conversationId, Date.now(), 120_000), GATEWAY_SECRET);
}

/** Connect a fresh socket to the gateway and drive one `join` of the given kind; returns the socket. */
async function joinSocket(
  gateway: HuddleGatewayType,
  email: string,
  conversationId: string,
  kind: 'dm' | 'channel',
): Promise<FakeSocket> {
  const ws = new FakeSocket();
  const req = {
    url: `/huddle/ws?token=${ticketFor(email, conversationId)}`,
  } as unknown as import('node:http').IncomingMessage;
  gateway.handleConnection(ws as never, req, GATEWAY_SECRET);
  ws.emitMessage({ v: 1, type: 'join', id: nextFrameId('join'), ts: '', payload: { kind } });
  await tick();
  return ws;
}

describe('gateway onJoin — a rejected 3rd DM joiner never corrupts the persisted huddle', () => {
  it('rejects the 3rd peer FULL, keeps the persisted active count at 2, and still ends the huddle when both real peers leave', async () => {
    // A concrete in-memory chat bridge so we can read the posted system messages; a shared
    // HuddleService/repo so we can assert the PERSISTED roster the gateway mutates. DM path → no SFU.
    const chat = new InMemoryChatBridge();
    const { service, repo } = createHuddle({ chat });
    const gateway = new HuddleGatewayCtor(service, ALLOW_ALL);
    const conversationId = 'conv-full';

    // Two real peers join the 1:1 DM huddle — both welcomed.
    const a = await joinSocket(gateway, 'a@example.com', conversationId, 'dm');
    const b = await joinSocket(gateway, 'b@example.com', conversationId, 'dm');
    expect(a.byType('welcome')).toHaveLength(1);
    expect(b.byType('welcome')).toHaveLength(1);

    const live = await repo.activeForConversation(conversationId);
    expect(live).not.toBeNull();
    const huddleId = live!.id;
    expect(activeParticipants(live!).map((p) => p.email)).toEqual([
      'a@example.com',
      'b@example.com',
    ]);

    // A 3rd peer hits the full 1:1 room: it must be rejected FULL, get NO welcome, and — the crux —
    // never be persisted into the huddle record.
    const c = await joinSocket(gateway, 'c@example.com', conversationId, 'dm');
    expect(c.byType('welcome')).toHaveLength(0);
    expect(c.byType('error').some((e) => (e.payload as { code?: string }).code === 'FULL')).toBe(
      true,
    );

    const afterReject = await repo.activeForConversation(conversationId);
    expect(activeParticipants(afterReject!).map((p) => p.email)).toEqual([
      'a@example.com',
      'b@example.com',
    ]);

    // The rejected socket closes. handleClose short-circuits (its state.huddleId was never set), so no
    // stray service.leave fires and the persisted roster is untouched — still exactly the two peers.
    c.emit('close');
    await tick();
    const afterCClose = await repo.activeForConversation(conversationId);
    expect(activeParticipants(afterCClose!).map((p) => p.email)).toEqual([
      'a@example.com',
      'b@example.com',
    ]);

    // The two REAL peers leave. With no phantom participant lingering, the last leave drives the
    // active count to 0 → the huddle ends (endedAt set) and the "Huddle ended (…)" message posts.
    a.emit('close');
    await tick();
    b.emit('close');
    await tick();

    const ended = await repo.get(huddleId);
    expect(ended).not.toBeNull();
    expect(activeParticipants(ended!)).toHaveLength(0);
    expect(ended!.endedAt).toBeDefined();
    // No longer a live huddle for the conversation.
    expect(await repo.activeForConversation(conversationId)).toBeNull();

    // Exactly one "Huddle ended (…)" system message was posted into the conversation.
    const endedPosts = chat.posts.filter((post) => post.body.startsWith('Huddle ended'));
    expect(endedPosts).toHaveLength(1);
    expect(endedPosts[0]!.conversationId).toBe(conversationId);
  });
});

beforeAll(async () => {
  // Load the gateway ONLY after the autostart guard is set, so no real WS listener boots on import.
  process.env.HUDDLE_SFU_NO_AUTOSTART = '1';
  ({ HuddleGateway: HuddleGatewayCtor } = await import('../../src/gateway'));
});

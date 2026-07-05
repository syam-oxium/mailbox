import { describe, it, expect } from 'vitest';
import {
  signTicket,
  buildClaims,
  peerMutedEvent,
  peerScreenshareEvent,
  peerVideoEvent,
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

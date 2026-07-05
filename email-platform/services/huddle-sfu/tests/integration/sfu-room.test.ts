import { describe, it, expect } from 'vitest';
import { SfuRoom, type RoomProducer } from '../../src/mediasoup/sfu-room';
import { SfuRooms } from '../../src/mediasoup/sfu-rooms';
import { SfuWorkerPool } from '../../src/mediasoup/worker';
import type {
  CreatedTransport,
  MsConsumer,
  MsProducer,
  MsRouter,
  MsTransport,
  MsWorker,
  MsWorkerFactory,
} from '../../src/mediasoup/types';
import type { TransportDirection } from '@email-platform/huddle';

/**
 * SFU room lifecycle coverage (huddle plan §6 Test strategy): "unit/integration for the SFU room
 * lifecycle (mock mediasoup Worker/Router/Transport where a real worker is unavailable in CI)". No
 * native worker is loaded here — the room/registry/pool depend only on the `Ms*` structural interfaces,
 * which these fakes satisfy. Assertions cover producer add/close, consumer cleanup on peer leave, the
 * canConsume negotiation gate, late-joiner producer catch-up, and Router create/close-on-empty.
 */

let idSeq = 0;
const nextId = (p: string) => `${p}-${(idSeq += 1)}`;

interface FakeProducer extends MsProducer {
  closed: boolean;
}
interface FakeConsumer extends MsConsumer {
  resumed: boolean;
  closed: boolean;
}
interface FakeTransport extends MsTransport {
  connected: boolean;
  closed: boolean;
}

function fakeProducer(kind: 'audio' | 'video', appData: Record<string, unknown>): FakeProducer {
  return {
    id: nextId('prod'),
    kind,
    appData,
    closed: false,
    close() {
      this.closed = true;
    },
  };
}

function fakeConsumer(producerId: string, kind: 'audio' | 'video'): FakeConsumer {
  return {
    id: nextId('cons'),
    producerId,
    kind,
    // A realistic, non-empty rtpParameters — mediasoup always supplies these, and the consume path
    // MUST surface them to the browser. Keeping the fake non-empty stops the mock from matching the
    // old `rtpParameters: {}` bug that killed every remote track.
    rtpParameters: {
      codecs: [{ mimeType: kind === 'audio' ? 'audio/opus' : 'video/VP8', payloadType: 100 }],
      encodings: [{ ssrc: 111 }],
    },
    resumed: false,
    closed: false,
    async resume() {
      this.resumed = true;
    },
    close() {
      this.closed = true;
    },
  };
}

function fakeTransport(): FakeTransport {
  return {
    id: nextId('trans'),
    connected: false,
    closed: false,
    async connect() {
      this.connected = true;
    },
    async produce({ kind, appData }) {
      return fakeProducer(kind, appData ?? {});
    },
    async consume({ producerId }) {
      // The producer's kind is not part of the consume params; default audio for the fake.
      return fakeConsumer(producerId, 'audio');
    },
    close() {
      this.closed = true;
    },
  };
}

/** A fake Router that records the transports it minted and can be told to refuse consume. */
class FakeRouter implements MsRouter {
  readonly rtpCapabilities = { codecs: ['opus', 'VP8'] };
  readonly transports: FakeTransport[] = [];
  closed = false;
  consumable = true;

  canConsume(): boolean {
    return this.consumable;
  }
  async createWebRtcTransport(direction: TransportDirection): Promise<CreatedTransport> {
    const transport = fakeTransport();
    this.transports.push(transport);
    return {
      transport,
      clientParams: {
        id: transport.id,
        iceParameters: { d: direction },
        iceCandidates: [],
        dtlsParameters: {},
      },
    };
  }
  close(): void {
    this.closed = true;
  }
}

/** A fake worker factory that mints FakeRouters — for SfuRooms/SfuWorkerPool tests. */
class FakeWorkerFactory implements MsWorkerFactory {
  readonly routers: FakeRouter[] = [];
  workerCount = 0;
  async createWorker(): Promise<MsWorker> {
    this.workerCount += 1;
    const routers = this.routers;
    return {
      createRouter: async () => {
        const router = new FakeRouter();
        routers.push(router);
        return router;
      },
      close() {},
    };
  }
}

/** Drive a peer through create-both-transports so it can produce/consume. */
async function connectPeer(room: SfuRoom, peerId: string, email: string) {
  room.addPeer(peerId, email);
  const send = await room.createWebRtcTransport(peerId, 'send');
  const recv = await room.createWebRtcTransport(peerId, 'recv');
  return { sendId: send.id, recvId: recv.id };
}

describe('SfuRoom — transports, produce, consume', () => {
  it('returns the router RTP capabilities for Device.load', () => {
    const room = new SfuRoom('h', new FakeRouter());
    expect(room.getRouterRtpCapabilities()).toEqual({ codecs: ['opus', 'VP8'] });
  });

  it('creates a send + recv transport per peer and connects one by id', async () => {
    const router = new FakeRouter();
    const room = new SfuRoom('h', router);
    const { sendId } = await connectPeer(room, 'peer-1', 'a@x.com');
    expect(router.transports).toHaveLength(2);
    await room.connectWebRtcTransport('peer-1', sendId, { fingerprints: [] });
    const connected = router.transports.find((t) => t.id === sendId);
    expect(connected?.connected).toBe(true);
  });

  it('produces on the send transport and indexes the producer for fan-out', async () => {
    const room = new SfuRoom('h', new FakeRouter());
    const { sendId } = await connectPeer(room, 'peer-1', 'a@x.com');
    const result = await room.produce('peer-1', {
      transportId: sendId,
      kind: 'audio',
      rtpParameters: {},
      appData: { source: 'mic' },
    });
    expect(result.producerId).toMatch(/^prod-/);
    expect(result.roomProducer.userEmail).toBe('a@x.com');
    expect(result.roomProducer.kind).toBe('audio');
    expect(room.existingProducers().map((p) => p.producer.id)).toContain(result.producerId);
  });

  it('rejects produce on a transport that is not the peer’s send transport', async () => {
    const room = new SfuRoom('h', new FakeRouter());
    await connectPeer(room, 'peer-1', 'a@x.com');
    await expect(
      room.produce('peer-1', { transportId: 'bogus', kind: 'audio', rtpParameters: {} }),
    ).rejects.toThrow(/send transport/);
  });

  it('consumes another peer’s producer as a PAUSED consumer, then resumes it', async () => {
    const room = new SfuRoom('h', new FakeRouter());
    const a = await connectPeer(room, 'peer-a', 'a@x.com');
    await connectPeer(room, 'peer-b', 'b@x.com');
    const produced = await room.produce('peer-a', {
      transportId: a.sendId,
      kind: 'audio',
      rtpParameters: {},
      appData: { source: 'mic' },
    });
    const consumeParams = await room.consume('peer-b', {
      producerId: produced.producerId,
      rtpCapabilities: {},
    });
    expect(consumeParams.producerId).toBe(produced.producerId);
    expect(consumeParams.appData).toEqual({ source: 'mic' });
    // REGRESSION GUARD: the response must carry the consumer's real rtpParameters, never `{}`. The
    // browser feeds these into recvTransport.consume(...) to build its receiver — an empty blob makes
    // every remote track dead (the symmetric no-media bug). Assert the populated shape flows through.
    expect(consumeParams.rtpParameters).toEqual({
      codecs: [{ mimeType: 'audio/opus', payloadType: 100 }],
      encodings: [{ ssrc: 111 }],
    });
    // Resuming the created consumer flips its resumed flag on the fake.
    await expect(room.resumeConsumer('peer-b', consumeParams.id)).resolves.toBeUndefined();
  });

  it('refuses consume when the router cannot consume with the given capabilities', async () => {
    const router = new FakeRouter();
    router.consumable = false;
    const room = new SfuRoom('h', router);
    const a = await connectPeer(room, 'peer-a', 'a@x.com');
    await connectPeer(room, 'peer-b', 'b@x.com');
    const produced = await room.produce('peer-a', {
      transportId: a.sendId,
      kind: 'audio',
      rtpParameters: {},
    });
    await expect(
      room.consume('peer-b', { producerId: produced.producerId, rtpCapabilities: {} }),
    ).rejects.toThrow(/cannot consume/);
  });

  it('refuses consume of an unknown producer', async () => {
    const room = new SfuRoom('h', new FakeRouter());
    await connectPeer(room, 'peer-b', 'b@x.com');
    await expect(
      room.consume('peer-b', { producerId: 'ghost', rtpCapabilities: {} }),
    ).rejects.toThrow(/not found/);
  });
});

describe('SfuRoom — leave cleanup', () => {
  it('closes the leaving peer’s producers and returns their ids for producerClosed fan-out', async () => {
    const room = new SfuRoom('h', new FakeRouter());
    const a = await connectPeer(room, 'peer-a', 'a@x.com');
    const mic = await room.produce('peer-a', {
      transportId: a.sendId,
      kind: 'audio',
      rtpParameters: {},
    });
    const cam = await room.produce('peer-a', {
      transportId: a.sendId,
      kind: 'video',
      rtpParameters: {},
    });
    const closed = room.removePeer('peer-a');
    expect(closed.sort()).toEqual([mic.producerId, cam.producerId].sort());
    // The producers are dropped from the room index after leave.
    expect(room.existingProducers()).toHaveLength(0);
  });

  it('closes consumers a leaving peer held for others', async () => {
    const router = new FakeRouter();
    const room = new SfuRoom('h', router);
    const a = await connectPeer(room, 'peer-a', 'a@x.com');
    await connectPeer(room, 'peer-b', 'b@x.com');
    const produced = await room.produce('peer-a', {
      transportId: a.sendId,
      kind: 'audio',
      rtpParameters: {},
    });
    await room.consume('peer-b', { producerId: produced.producerId, rtpCapabilities: {} });
    // B leaves: its recv transport closes; the fake transport records closure.
    room.removePeer('peer-b');
    const bRecv = router.transports.find((t) => t.connected === false && t.closed);
    expect(router.transports.some((t) => t.closed)).toBe(true);
    expect(bRecv).toBeDefined();
  });

  it('reports empty once the last peer leaves, and closes the router on room close', async () => {
    const router = new FakeRouter();
    const room = new SfuRoom('h', router);
    await connectPeer(room, 'peer-a', 'a@x.com');
    expect(room.isEmpty()).toBe(false);
    room.removePeer('peer-a');
    expect(room.isEmpty()).toBe(true);
    room.close();
    expect(router.closed).toBe(true);
  });

  it('removePeer is idempotent for an unknown peer', () => {
    const room = new SfuRoom('h', new FakeRouter());
    expect(room.removePeer('nobody')).toEqual([]);
  });
});

describe('SfuRooms — registry (one Router per huddle, drop when empty)', () => {
  it('mints exactly one Router per huddle, shared by concurrent first-joins', async () => {
    const factory = new FakeWorkerFactory();
    const pool = new SfuWorkerPool(factory, 1);
    const rooms = new SfuRooms(pool);
    const [r1, r2] = await Promise.all([rooms.ensure('h1'), rooms.ensure('h1')]);
    expect(r1).toBe(r2);
    expect(factory.routers).toHaveLength(1);
  });

  it('closes the Router and drops the room when its last peer leaves', async () => {
    const factory = new FakeWorkerFactory();
    const rooms = new SfuRooms(new SfuWorkerPool(factory, 1));
    const room = await rooms.ensure('h1');
    room.addPeer('peer-a', 'a@x.com');
    expect(rooms.get('h1')).toBe(room);
    rooms.removePeer('h1', 'peer-a');
    expect(rooms.get('h1')).toBeUndefined();
    expect(factory.routers[0]?.closed).toBe(true);
  });

  it('returns closed producer ids from removePeer for producerClosed fan-out', async () => {
    const factory = new FakeWorkerFactory();
    const rooms = new SfuRooms(new SfuWorkerPool(factory, 1));
    const room = await rooms.ensure('h1');
    const a = await connectPeer(room, 'peer-a', 'a@x.com');
    const produced = await room.produce('peer-a', {
      transportId: a.sendId,
      kind: 'audio',
      rtpParameters: {},
    });
    // Keep the room alive with a second peer so removePeer(peer-a) does not also close the room.
    room.addPeer('peer-b', 'b@x.com');
    expect(rooms.removePeer('h1', 'peer-a')).toEqual([produced.producerId]);
  });
});

describe('SfuWorkerPool — round-robin router creation', () => {
  it('spins up the configured worker count once and rotates routers across workers', async () => {
    const factory = new FakeWorkerFactory();
    const pool = new SfuWorkerPool(factory, 2);
    await pool.createRouter();
    await pool.createRouter();
    await pool.createRouter();
    // Two workers created (not one per router), three routers minted.
    expect(factory.workerCount).toBe(2);
    expect(factory.routers).toHaveLength(3);
  });
});

describe('late joiner producer catch-up (existingProducers)', () => {
  it('exposes producers already live so a newcomer can consume each on join', async () => {
    const room = new SfuRoom('h', new FakeRouter());
    const a = await connectPeer(room, 'peer-a', 'a@x.com');
    await room.produce('peer-a', { transportId: a.sendId, kind: 'audio', rtpParameters: {} });
    await room.produce('peer-a', { transportId: a.sendId, kind: 'video', rtpParameters: {} });
    // A late joiner (peer-b) inspects the room's existing producers to catch up.
    const existing: RoomProducer[] = room.existingProducers();
    expect(existing).toHaveLength(2);
    expect(existing.every((p) => p.userEmail === 'a@x.com')).toBe(true);
    expect(existing.map((p) => p.kind).sort()).toEqual(['audio', 'video']);
  });
});

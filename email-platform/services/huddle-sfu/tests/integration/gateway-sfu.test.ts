import { EventEmitter } from 'node:events';
import { beforeAll, describe, it, expect } from 'vitest';

// Guard the real listener from booting on import (gateway.ts autostarts unless this is set). Static
// imports are hoisted, so this MUST be set before gateway.ts is loaded — hence the dynamic import in
// `beforeAll` below. `vitest.setup` env would work too; a dynamic import keeps the guard local.
process.env.HUDDLE_SFU_NO_AUTOSTART = '1';

import {
  createHuddle,
  signTicket,
  buildClaims,
  type Authz,
  type HuddleSignalEnvelope,
} from '@email-platform/huddle';
import { SfuRooms } from '../../src/mediasoup/sfu-rooms';
import { SfuWorkerPool } from '../../src/mediasoup/worker';
import type {
  CreatedTransport,
  MsRouter,
  MsWorker,
  MsWorkerFactory,
} from '../../src/mediasoup/types';
import type { TransportDirection } from '@email-platform/huddle';

// Loaded via dynamic import in beforeAll (after the autostart guard is set) to avoid booting a listener.
type HuddleGatewayType = import('../../src/gateway').HuddleGateway;
let HuddleGatewayCtor: typeof import('../../src/gateway').HuddleGateway;

/**
 * Gateway-level M1 coverage (huddle plan §6): the gateway must branch on huddle.kind — CHANNEL huddles
 * drive the mediasoup SFU (transport/produce/consume RPCs + newProducer fan-out), DM huddles stay on
 * the untouched P2P relay and REJECT the SFU RPCs. Driven with a fake `ws` socket + a fake mediasoup
 * Router so no native worker is needed (mocked "where a real worker is unavailable in CI").
 */

const SECRET = 'gateway-test-secret';
let idSeq = 0;
const nextId = (p: string) => `${p}-${(idSeq += 1)}`;

/** A fake ws socket: records outbound frames, exposes an event emitter for message/close. */
class FakeSocket extends EventEmitter {
  static readonly OPEN = 1;
  readonly OPEN = FakeSocket.OPEN;
  readyState = FakeSocket.OPEN;
  readonly sent: HuddleSignalEnvelope[] = [];
  closedWith?: { code: number; reason: string };

  send(data: string): void {
    this.sent.push(JSON.parse(data) as HuddleSignalEnvelope);
  }
  close(code: number, reason: string): void {
    this.readyState = 3;
    this.closedWith = { code, reason };
  }
  /** Simulate the client sending a frame. */
  emitMessage(env: unknown): void {
    this.emit('message', Buffer.from(JSON.stringify(env)));
  }
  byType(type: string): HuddleSignalEnvelope[] {
    return this.sent.filter((e) => e.type === type);
  }
}

// ── Fake mediasoup (structural) ─────────────────────────────────────────────────────────────────
class FakeRouter implements MsRouter {
  readonly rtpCapabilities = { codecs: ['opus', 'VP8'] };
  canConsume(): boolean {
    return true;
  }
  async createWebRtcTransport(direction: TransportDirection): Promise<CreatedTransport> {
    const id = nextId('trans');
    const transport = {
      id,
      async connect() {},
      async produce({
        kind,
        appData,
      }: {
        kind: 'audio' | 'video';
        rtpParameters: unknown;
        appData?: Record<string, unknown>;
      }) {
        return { id: nextId('prod'), kind, appData: appData ?? {}, close() {} };
      },
      async consume({
        producerId,
      }: {
        producerId: string;
        rtpCapabilities: unknown;
        paused?: boolean;
      }) {
        return {
          id: nextId('cons'),
          producerId,
          kind: 'audio' as const,
          // Non-empty rtpParameters — the consume RPC must forward these to the browser (empty = dead track).
          rtpParameters: { codecs: [{ mimeType: 'audio/opus', payloadType: 100 }] },
          async resume() {},
          close() {},
        };
      },
      close() {},
    };
    return {
      transport,
      clientParams: { id, iceParameters: { direction }, iceCandidates: [], dtlsParameters: {} },
    };
  }
  close(): void {}
}

class FakeWorkerFactory implements MsWorkerFactory {
  async createWorker(): Promise<MsWorker> {
    return {
      async createRouter() {
        return new FakeRouter();
      },
      close() {},
    };
  }
}

const ALLOW_ALL: Authz = { canSee: async () => true };

function mkGateway(): HuddleGatewayType {
  const { service } = createHuddle(); // in-memory repo + in-memory chat bridge
  const sfu = new SfuRooms(new SfuWorkerPool(new FakeWorkerFactory(), 1));
  return new HuddleGatewayCtor(service, ALLOW_ALL, sfu);
}

function ticketFor(email: string, conversationId: string): string {
  return signTicket(buildClaims(email, conversationId, Date.now(), 120_000), SECRET);
}

/** Connect a socket to the gateway and drive a `join` of the given kind. */
async function joinSocket(
  gateway: HuddleGatewayType,
  email: string,
  conversationId: string,
  kind: 'channel' | 'dm',
): Promise<FakeSocket> {
  const ws = new FakeSocket();
  const req = {
    url: `/huddle/ws?token=${ticketFor(email, conversationId)}`,
  } as unknown as import('node:http').IncomingMessage;
  gateway.handleConnection(ws as never, req, SECRET);
  ws.emitMessage({ v: 1, type: 'join', id: nextId('c'), ts: '', payload: { kind } });
  // Let the async join + SFU room ensure settle.
  await new Promise((r) => setTimeout(r, 0));
  return ws;
}

describe('gateway — CHANNEL huddle drives the SFU', () => {
  it('answers getRouterRtpCapabilities from the huddle Router', async () => {
    const gateway = mkGateway();
    const ws = await joinSocket(gateway, 'a@x.com', 'chan-1', 'channel');
    expect(ws.byType('welcome')).toHaveLength(1);

    ws.emitMessage({ v: 1, type: 'getRouterRtpCapabilities', id: 'rpc-1', ts: '', payload: {} });
    await new Promise((r) => setTimeout(r, 0));

    const reply = ws.sent.find((e) => e.id === 'rpc-1');
    expect(reply?.type).toBe('getRouterRtpCapabilities');
    expect((reply?.payload as { routerRtpCapabilities: unknown }).routerRtpCapabilities).toEqual({
      codecs: ['opus', 'VP8'],
    });
  });

  it('handles join + getRouterRtpCapabilities fired back-to-back (first-join race fix)', async () => {
    // The browser client sends `join` and `getRouterRtpCapabilities` immediately, without waiting for
    // `welcome`. Frames must be handled IN ORDER per connection so the caps RPC runs AFTER join has
    // created the Router — otherwise it aborts with NOT_JOINED/SFU_UNAVAILABLE and the huddle shows
    // "unavailable". This drives both frames with NO await between them (unlike `joinSocket`).
    const gateway = mkGateway();
    const ws = new FakeSocket();
    const req = {
      url: `/huddle/ws?token=${ticketFor('race@x.com', 'chan-race')}`,
    } as unknown as import('node:http').IncomingMessage;
    gateway.handleConnection(ws as never, req, SECRET);
    ws.emitMessage({ v: 1, type: 'join', id: 'j', ts: '', payload: { kind: 'channel' } });
    ws.emitMessage({ v: 1, type: 'getRouterRtpCapabilities', id: 'caps', ts: '', payload: {} });
    await new Promise((r) => setTimeout(r, 5));

    const reply = ws.sent.find((e) => e.id === 'caps');
    expect(reply?.type).toBe('getRouterRtpCapabilities'); // NOT an error envelope
    expect(
      (reply?.payload as { routerRtpCapabilities?: unknown }).routerRtpCapabilities,
    ).toBeDefined();
    expect(ws.byType('welcome')).toHaveLength(1);
  });

  it('creates transports, produces, and fans newProducer out to the OTHER peer only', async () => {
    const gateway = mkGateway();
    const a = await joinSocket(gateway, 'a@x.com', 'chan-2', 'channel');
    const b = await joinSocket(gateway, 'b@x.com', 'chan-2', 'channel');

    // A creates a send transport, then produces on it.
    a.emitMessage({
      v: 1,
      type: 'createWebRtcTransport',
      id: 'tr-1',
      ts: '',
      payload: { direction: 'send' },
    });
    await new Promise((r) => setTimeout(r, 0));
    const transportReply = a.sent.find((e) => e.id === 'tr-1');
    const transportId = (transportReply?.payload as { id: string }).id;
    expect(transportId).toMatch(/^trans-/);

    a.emitMessage({
      v: 1,
      type: 'produce',
      id: 'pr-1',
      ts: '',
      payload: { transportId, kind: 'audio', rtpParameters: {}, appData: { source: 'mic' } },
    });
    await new Promise((r) => setTimeout(r, 0));

    const produceReply = a.sent.find((e) => e.id === 'pr-1');
    const producerId = (produceReply?.payload as { producerId: string }).producerId;
    expect(producerId).toMatch(/^prod-/);

    // B receives newProducer for A's producer; A never receives its own.
    const bNewProducer = b.byType('newProducer');
    expect(bNewProducer).toHaveLength(1);
    expect(bNewProducer[0]!.payload).toMatchObject({
      producerId,
      userEmail: 'a@x.com',
      kind: 'audio',
    });
    expect(a.byType('newProducer')).toHaveLength(0);
  });

  it('sends producerClosed to remaining peers when a producing peer leaves', async () => {
    const gateway = mkGateway();
    const a = await joinSocket(gateway, 'a@x.com', 'chan-3', 'channel');
    const b = await joinSocket(gateway, 'b@x.com', 'chan-3', 'channel');

    a.emitMessage({
      v: 1,
      type: 'createWebRtcTransport',
      id: 'tr',
      ts: '',
      payload: { direction: 'send' },
    });
    await new Promise((r) => setTimeout(r, 0));
    const transportId = (a.sent.find((e) => e.id === 'tr')!.payload as { id: string }).id;
    a.emitMessage({
      v: 1,
      type: 'produce',
      id: 'pr',
      ts: '',
      payload: { transportId, kind: 'audio', rtpParameters: {} },
    });
    await new Promise((r) => setTimeout(r, 0));
    const producerId = (a.sent.find((e) => e.id === 'pr')!.payload as { producerId: string })
      .producerId;

    // A disconnects.
    a.emit('close');
    await new Promise((r) => setTimeout(r, 0));

    const closed = b.byType('producerClosed');
    expect(closed).toHaveLength(1);
    expect((closed[0]!.payload as { producerId: string }).producerId).toBe(producerId);
  });

  it('lets a late joiner catch up on producers already live in the room', async () => {
    const gateway = mkGateway();
    const a = await joinSocket(gateway, 'a@x.com', 'chan-4', 'channel');
    a.emitMessage({
      v: 1,
      type: 'createWebRtcTransport',
      id: 'tr',
      ts: '',
      payload: { direction: 'send' },
    });
    await new Promise((r) => setTimeout(r, 0));
    const transportId = (a.sent.find((e) => e.id === 'tr')!.payload as { id: string }).id;
    a.emitMessage({
      v: 1,
      type: 'produce',
      id: 'pr',
      ts: '',
      payload: { transportId, kind: 'audio', rtpParameters: {} },
    });
    await new Promise((r) => setTimeout(r, 0));
    const producerId = (a.sent.find((e) => e.id === 'pr')!.payload as { producerId: string })
      .producerId;

    // B joins AFTER A is producing: it should immediately receive newProducer for A's producer.
    const b = await joinSocket(gateway, 'b@x.com', 'chan-4', 'channel');
    const catchUp = b.byType('newProducer');
    expect(catchUp).toHaveLength(1);
    expect((catchUp[0]!.payload as { producerId: string }).producerId).toBe(producerId);
  });
});

describe('gateway — DM huddle keeps the P2P relay, rejects SFU RPCs', () => {
  it('rejects getRouterRtpCapabilities in a DM huddle with NOT_SFU', async () => {
    const gateway = mkGateway();
    const ws = await joinSocket(gateway, 'a@x.com', 'dm-1', 'dm');
    expect(ws.byType('welcome')).toHaveLength(1);

    ws.emitMessage({ v: 1, type: 'getRouterRtpCapabilities', id: 'rpc-x', ts: '', payload: {} });
    await new Promise((r) => setTimeout(r, 0));

    const reply = ws.sent.find((e) => e.id === 'rpc-x');
    expect(reply?.type).toBe('error');
    expect((reply?.payload as { code: string }).code).toBe('NOT_SFU');
  });

  it('still relays signal.* verbatim between the two DM peers (M0 path intact)', async () => {
    const gateway = mkGateway();
    const a = await joinSocket(gateway, 'a@x.com', 'dm-2', 'dm');
    const b = await joinSocket(gateway, 'b@x.com', 'dm-2', 'dm');

    const offer = { v: 1, type: 'signal.offer', id: 'o-1', ts: '', payload: { sdp: 'OFFER' } };
    a.emitMessage(offer);
    await new Promise((r) => setTimeout(r, 0));

    // B gets the offer; A never echoes to itself.
    expect(b.byType('signal.offer')).toHaveLength(1);
    expect(a.byType('signal.offer')).toHaveLength(0);
  });

  it('caps a DM huddle at 2 (a 3rd is FULL) — unchanged M0 behavior', async () => {
    const gateway = mkGateway();
    await joinSocket(gateway, 'a@x.com', 'dm-3', 'dm');
    await joinSocket(gateway, 'b@x.com', 'dm-3', 'dm');
    const c = await joinSocket(gateway, 'c@x.com', 'dm-3', 'dm');
    expect(c.byType('error').some((e) => (e.payload as { code: string }).code === 'FULL')).toBe(
      true,
    );
  });
});

describe('gateway — CHANNEL room cap is raised to 16', () => {
  it('admits a 3rd participant into a channel huddle (DM would reject)', async () => {
    const gateway = mkGateway();
    await joinSocket(gateway, 'a@x.com', 'chan-cap', 'channel');
    await joinSocket(gateway, 'b@x.com', 'chan-cap', 'channel');
    const c = await joinSocket(gateway, 'c@x.com', 'chan-cap', 'channel');
    // The 3rd gets a welcome, not a FULL error.
    expect(c.byType('welcome')).toHaveLength(1);
    expect(c.byType('error').some((e) => (e.payload as { code?: string }).code === 'FULL')).toBe(
      false,
    );
  });
});

beforeAll(async () => {
  // Load the gateway ONLY after the autostart guard is set, so no real WS listener boots.
  process.env.HUDDLE_SFU_NO_AUTOSTART = '1';
  ({ HuddleGateway: HuddleGatewayCtor } = await import('../../src/gateway'));
});

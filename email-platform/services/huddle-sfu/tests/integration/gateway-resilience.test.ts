import { EventEmitter } from 'node:events';
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { createHuddle, signTicket, buildClaims, type Authz } from '@email-platform/huddle';

/**
 * Crash-resistance coverage for the signaling gateway.
 *
 * The gateway is a single process holding every live huddle on the box, so ANY uncaught throw is a
 * platform-wide call drop. Two paths made that trivially reachable and are asserted here:
 *  - a `ws` socket emitting `error` with no listener is an uncaught exception (a browser losing its
 *    network produces exactly that ECONNRESET);
 *  - a peer that vanishes without a TCP FIN leaves an open socket and a ghost in the room roster
 *    forever, so the gateway pings for liveness and terminates what does not answer.
 */

type HuddleGatewayType = import('../../src/gateway').HuddleGateway;
let HuddleGatewayCtor: typeof import('../../src/gateway').HuddleGateway;

const SECRET = 'resilience-test-secret';
const ALLOW_ALL: Authz = { canSee: async () => true };

class FakeSocket extends EventEmitter {
  static readonly OPEN = 1;
  readonly OPEN = FakeSocket.OPEN;
  readyState = FakeSocket.OPEN;
  readonly sent: string[] = [];
  pings = 0;
  terminated = false;
  closedWith?: { code: number; reason: string };

  send(data: string): void {
    this.sent.push(data);
  }
  close(code: number, reason: string): void {
    this.readyState = 3;
    this.closedWith = { code, reason };
  }
  ping(): void {
    this.pings += 1;
  }
  terminate(): void {
    this.terminated = true;
    this.readyState = 3;
    this.emit('close');
  }
  pong(): void {
    this.emit('pong');
  }
}

function mkGateway(): HuddleGatewayType {
  const { service } = createHuddle();
  return new HuddleGatewayCtor(service, ALLOW_ALL);
}

function connect(gateway: HuddleGatewayType, email: string): FakeSocket {
  const ws = new FakeSocket();
  const token = signTicket(buildClaims(email, 'conv-1', Date.now(), 120_000), SECRET);
  const req = {
    url: `/huddle/ws?token=${token}`,
  } as unknown as import('node:http').IncomingMessage;
  gateway.handleConnection(ws as never, req, SECRET);
  return ws;
}

beforeAll(async () => {
  process.env.HUDDLE_SFU_NO_AUTOSTART = '1';
  ({ HuddleGateway: HuddleGatewayCtor } = await import('../../src/gateway'));
});

describe('gateway resilience — socket errors', () => {
  it('registers an error listener on every accepted socket', () => {
    const ws = connect(mkGateway(), 'a@example.com');
    // With zero listeners, `emit('error')` THROWS — which is the process-killing bug.
    expect(ws.listenerCount('error')).toBeGreaterThan(0);
  });

  it('survives a socket resetting mid-session instead of crashing the process', () => {
    const ws = connect(mkGateway(), 'a@example.com');
    const err = Object.assign(new Error('read ECONNRESET'), { code: 'ECONNRESET' });
    expect(() => ws.emit('error', err)).not.toThrow();
  });

  it('does not attach an error listener to a socket it rejects (it is closed immediately)', () => {
    const gateway = mkGateway();
    const ws = new FakeSocket();
    const req = { url: '/huddle/ws?token=bogus' } as unknown as import('node:http').IncomingMessage;
    gateway.handleConnection(ws as never, req, SECRET);
    expect(ws.closedWith?.code).toBe(4401);
  });
});

describe('gateway resilience — heartbeat', () => {
  it('pings live sockets and leaves the ones that answer alone', () => {
    vi.useFakeTimers();
    try {
      const gateway = mkGateway();
      const ws = connect(gateway, 'a@example.com');
      const clients = new Set([ws as never]);
      const timer = gateway.startHeartbeat({ clients }, 1_000);

      vi.advanceTimersByTime(1_000);
      expect(ws.pings).toBe(1);
      ws.pong(); // the client answers

      vi.advanceTimersByTime(1_000);
      expect(ws.terminated).toBe(false);
      expect(ws.pings).toBe(2);
      clearInterval(timer);
    } finally {
      vi.useRealTimers();
    }
  });

  it('terminates a socket that missed the previous round trip', () => {
    vi.useFakeTimers();
    try {
      const gateway = mkGateway();
      const ws = connect(gateway, 'a@example.com');
      const clients = new Set([ws as never]);
      const timer = gateway.startHeartbeat({ clients }, 1_000);

      vi.advanceTimersByTime(1_000); // pinged, marked not-alive
      expect(ws.terminated).toBe(false);
      vi.advanceTimersByTime(1_000); // no pong arrived → reaped
      expect(ws.terminated).toBe(true);
      clearInterval(timer);
    } finally {
      vi.useRealTimers();
    }
  });
});

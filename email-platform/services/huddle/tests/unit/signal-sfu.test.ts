import { describe, it, expect } from 'vitest';
import {
  newProducerEvent,
  peerScreenshareEvent,
  producerClosedEvent,
  type HuddleSignalEnvelope,
  type NewProducerPayload,
  type PeerScreensharePayload,
  type ProducerClosedPayload,
  type SignalMeta,
} from '../../src/index';

/**
 * Unit coverage for the M1 (SFU) signal factories added to `domain/signal.ts` (huddle plan §6).
 * They are PURE like the M0 ones: id/ts injected via `SignalMeta`, the huddle scope carried through,
 * a discriminated `type`, and `v:1`. These are the two server→client fan-out notifications the gateway
 * broadcasts (`newProducer` / `producerClosed`); the request/response RPCs echo the client id inline.
 */
const meta: SignalMeta = { id: 'sig-1', ts: '2026-07-05T00:00:00.000Z' };

describe('signal / M1 SFU factories — newProducer', () => {
  it('builds a versioned newProducer envelope with the producer + publisher identity', () => {
    const env = newProducerEvent(meta, 'huddle-1', 'prod-1', 'A@Example.com', 'audio');
    expect(env).toEqual<HuddleSignalEnvelope<NewProducerPayload>>({
      v: 1,
      type: 'newProducer',
      id: 'sig-1',
      ts: '2026-07-05T00:00:00.000Z',
      huddleId: 'huddle-1',
      payload: { producerId: 'prod-1', userEmail: 'A@Example.com', kind: 'audio' },
    });
  });

  it('carries appData through only when provided (source:mic/cam/screen)', () => {
    const withApp = newProducerEvent(meta, 'h', 'p', 'a@x.com', 'video', { source: 'cam' });
    expect(withApp.payload.appData).toEqual({ source: 'cam' });

    const withoutApp = newProducerEvent(meta, 'h', 'p', 'a@x.com', 'video');
    expect('appData' in withoutApp.payload).toBe(false);
  });

  it('preserves the injected id/ts (never generates its own — domain purity)', () => {
    const env = newProducerEvent(
      { id: 'custom-id', ts: '2030-01-01T00:00:00.000Z' },
      'h',
      'p',
      'a@x.com',
      'audio',
    );
    expect(env.id).toBe('custom-id');
    expect(env.ts).toBe('2030-01-01T00:00:00.000Z');
  });
});

describe('signal / M1 SFU factories — producerClosed', () => {
  it('builds a versioned producerClosed envelope scoped to the huddle', () => {
    const env = producerClosedEvent(meta, 'huddle-9', 'prod-42');
    expect(env).toEqual<HuddleSignalEnvelope<ProducerClosedPayload>>({
      v: 1,
      type: 'producerClosed',
      id: 'sig-1',
      ts: '2026-07-05T00:00:00.000Z',
      huddleId: 'huddle-9',
      payload: { producerId: 'prod-42' },
    });
  });
});

describe('signal / M3 factory — peer.screenshare (mirror of peer.video)', () => {
  it('builds a versioned peer.screenshare envelope with the sharer + on state', () => {
    const env = peerScreenshareEvent(meta, 'huddle-1', 'a@example.com', true);
    expect(env).toEqual<HuddleSignalEnvelope<PeerScreensharePayload>>({
      v: 1,
      type: 'peer.screenshare',
      id: 'sig-1',
      ts: '2026-07-05T00:00:00.000Z',
      huddleId: 'huddle-1',
      payload: { userEmail: 'a@example.com', on: true },
    });
  });

  it('carries on:false when the sharer stops presenting', () => {
    const env = peerScreenshareEvent(meta, 'h', 'a@x.com', false);
    expect(env.payload).toEqual({ userEmail: 'a@x.com', on: false });
  });
});

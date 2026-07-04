'use client';

import { Device } from 'mediasoup-client';
import type { Transport, Producer, Consumer } from 'mediasoup-client/types';
import type {
  HuddleSignalEnvelope,
  HuddleSignalType,
  RouterRtpCapabilitiesPayload,
  CreateTransportResponsePayload,
  ProduceResponsePayload,
  ConsumeResponsePayload,
  ErrorPayload,
  TransportDirection,
  HuddleMediaKind,
  MediasoupBlob,
} from '@email-platform/huddle';

/**
 * `use-sfu-transport` — the mediasoup-client engine for CHANNEL huddles (huddle plan §6). Extracted
 * from `use-huddle` so the hook stays small: `use-huddle` branches on the huddle KIND and, for a
 * channel, hands the open `WebSocket` to `createSfuSession(...)`, which owns the whole SFU lifecycle:
 *
 *   - a request/response layer over the ONE signaling socket (each client RPC injects an envelope `id`
 *     the gateway echoes back — §6 "the client correlates by envelope id"),
 *   - a mediasoup `Device` loaded from `getRouterRtpCapabilities`,
 *   - a `send` + a `recv` `WebRtcTransport` whose `connect`/`produce` events are wired to the
 *     `connectWebRtcTransport`/`produce` RPCs,
 *   - producing the local audio + video tracks, and consuming each remote producer,
 *   - full teardown (close producers/consumers/transports/device) on leave/unmount.
 *
 * SSR-safety: this module references NO browser global at module scope. `Device` and every transport
 * are constructed only inside `createSfuSession`, which the hook calls from a browser effect. The
 * `mediasoup-client` import is a pure JS module (safe to import on the server); nothing here runs until
 * the factory is invoked.
 */

/** How the session tells the hook to attach a freshly-consumed remote track to a peer's tile. */
export interface SfuSessionCallbacks {
  /** Send a correlated (or fire-and-forget) client→server envelope over the huddle socket. */
  send: (type: HuddleSignalType, payload: unknown, id?: string) => void;
  /** A remote peer's track arrived (mic or cam) — attach it to that peer's tile keyed by email. */
  onRemoteTrack: (userEmail: string, kind: HuddleMediaKind, track: MediaStreamTrack) => void;
  /** A remote producer closed (peer left / stopped a track) — drop its track from the tile. */
  onProducerClosed: (userEmail: string, kind: HuddleMediaKind) => void;
  /** A hard SFU failure (device load / transport) — the hook settles the huddle to 'failed'. */
  onError: (message: string) => void;
}

/** A pending RPC awaiting its correlated reply, keyed by the envelope id we sent. */
interface Pending {
  resolve: (payload: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** RPCs may hang if the gateway dies mid-negotiation; time them out so the hook can fail cleanly. */
const RPC_TIMEOUT_MS = 15_000;

/** Generate a client-side correlation id for an RPC envelope (browser-only; crypto in a handler). */
function rpcId(seq: number): string {
  return `rpc-${seq}-${Date.now()}`;
}

/** Whether a server reply envelope is an `error` (so the pending RPC rejects instead of resolving). */
function isErrorEnvelope(env: HuddleSignalEnvelope): env is HuddleSignalEnvelope<ErrorPayload> {
  return env.type === 'error';
}

/**
 * The live SFU session the hook drives. `onSignal` must be fed EVERY inbound envelope so the session
 * can (a) resolve pending RPCs by id and (b) react to `newProducer`/`producerClosed` fan-outs. The
 * hook keeps handling the roster/lifecycle envelopes itself; the session only cares about SFU frames.
 */
export interface SfuSession {
  /** Load the Device, build both transports, and start publishing `localStream`'s tracks. */
  start(localStream: MediaStream): Promise<void>;
  /** Route one inbound envelope: resolve a pending RPC, or handle newProducer/producerClosed. */
  onSignal(env: HuddleSignalEnvelope): void;
  /** Mirror a mute toggle onto the audio producer (pause/resume) so the SFU stops forwarding it. */
  setAudioPaused(paused: boolean): void;
  /** Mirror a camera toggle onto the video producer (pause/resume). */
  setVideoPaused(paused: boolean): void;
  /** Close every producer/consumer/transport + the device. Safe to call multiple times. */
  close(): void;
}

/**
 * Build a channel-huddle SFU session over an already-open signaling socket. The returned session is
 * inert until `start(localStream)` runs (which the hook calls once the mic/camera are grabbed and the
 * socket is open). Every mediasoup object is created here and torn down in `close()`.
 */
export function createSfuSession(callbacks: SfuSessionCallbacks): SfuSession {
  const { send, onRemoteTrack, onProducerClosed, onError } = callbacks;

  const device = new Device();
  let sendTransport: Transport | null = null;
  let recvTransport: Transport | null = null;
  let audioProducer: Producer | null = null;
  let videoProducer: Producer | null = null;
  // consumerId -> { consumer, peer, kind } so producerClosed/teardown can find and drop each one.
  const consumers = new Map<
    string,
    { consumer: Consumer; userEmail: string; kind: HuddleMediaKind }
  >();
  // producerId -> the peer that owns it, learned from `newProducer`, so `producerClosed` maps back.
  const producerOwners = new Map<string, { userEmail: string; kind: HuddleMediaKind }>();

  const pending = new Map<string, Pending>();
  let rpcSeq = 0;
  let closed = false;

  /** Send an RPC and resolve with the gateway's correlated reply payload (rejects on error/timeout). */
  const rpc = <T>(type: HuddleSignalType, payload: unknown): Promise<T> => {
    return new Promise<T>((resolve, reject) => {
      const id = rpcId((rpcSeq += 1));
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`huddle SFU ${type} timed out`));
      }, RPC_TIMEOUT_MS);
      pending.set(id, { resolve: resolve as (p: unknown) => void, reject, timer });
      send(type, payload, id);
    });
  };

  /** Settle a pending RPC from an inbound reply envelope (error → reject, otherwise resolve payload). */
  const settle = (env: HuddleSignalEnvelope): void => {
    const p = pending.get(env.id);
    if (!p) return;
    pending.delete(env.id);
    clearTimeout(p.timer);
    if (isErrorEnvelope(env)) {
      p.reject(new Error(env.payload.message || 'huddle SFU error'));
    } else {
      p.resolve(env.payload);
    }
  };

  /**
   * Create a WebRtcTransport of `direction` from server params and wire its lifecycle events. Both
   * directions wire `connect` (→ `connectWebRtcTransport` RPC); ONLY the send transport wires `produce`
   * (→ `produce` RPC returning the server producer id). `connectionstatechange` → failed surfaces up.
   */
  const buildTransport = async (direction: TransportDirection): Promise<Transport> => {
    const params = await rpc<CreateTransportResponsePayload>('createWebRtcTransport', {
      direction,
    });
    const options = {
      id: params.id,
      iceParameters: params.iceParameters as never,
      iceCandidates: params.iceCandidates as never,
      dtlsParameters: params.dtlsParameters as never,
    };
    const transport =
      direction === 'send'
        ? device.createSendTransport(options)
        : device.createRecvTransport(options);

    // The transport asks us to complete the DTLS handshake server-side; ack via the callback so
    // mediasoup-client can proceed. An error rejects the produce/consume that triggered it.
    transport.on('connect', ({ dtlsParameters }, ack, fail) => {
      rpc('connectWebRtcTransport', {
        transportId: transport.id,
        dtlsParameters: dtlsParameters as MediasoupBlob,
      })
        .then(() => ack())
        .catch((err: Error) => fail(err));
    });

    if (direction === 'send') {
      // Fires once per local track we `produce(...)`: hand the rtpParameters to the server and return
      // the server-assigned producer id back to mediasoup-client via the callback.
      transport.on('produce', ({ kind, rtpParameters, appData }, ack, fail) => {
        rpc<ProduceResponsePayload>('produce', {
          transportId: transport.id,
          kind,
          rtpParameters: rtpParameters as MediasoupBlob,
          appData,
        })
          .then((res) => ack({ id: res.producerId }))
          .catch((err: Error) => fail(err));
      });
    }

    transport.on('connectionstatechange', (state) => {
      if (state === 'failed' && !closed) onError(`huddle media transport ${state}`);
    });

    return transport;
  };

  /** Consume a remote producer: create a paused consumer, attach the track, then resume it. */
  const consumeProducer = async (
    producerId: string,
    userEmail: string,
    kind: HuddleMediaKind,
  ): Promise<void> => {
    if (!recvTransport) return;
    producerOwners.set(producerId, { userEmail, kind });
    let res: ConsumeResponsePayload;
    try {
      res = await rpc<ConsumeResponsePayload>('consume', {
        producerId,
        rtpCapabilities: device.rtpCapabilities as MediasoupBlob,
      });
    } catch (err) {
      // A single failed consume must not kill the whole huddle — log-free soft skip (others still work).
      if (!closed) onError(err instanceof Error ? err.message : 'consume failed');
      return;
    }
    if (closed) return;
    const consumer = await recvTransport.consume({
      id: res.id,
      producerId: res.producerId,
      kind: res.kind as HuddleMediaKind,
      rtpParameters: res.rtpParameters as never,
    });
    consumers.set(consumer.id, { consumer, userEmail, kind: res.kind as HuddleMediaKind });
    onRemoteTrack(userEmail, res.kind as HuddleMediaKind, consumer.track);
    // The server created the consumer paused (avoids the initial keyframe race); resume once attached.
    consumer.resume();
    send('resumeConsumer', { consumerId: consumer.id });
  };

  /** Drop every consumer of a closed producer + tell the hook so the tile stops rendering its track. */
  const dropProducer = (producerId: string): void => {
    const owner = producerOwners.get(producerId);
    producerOwners.delete(producerId);
    let notified = false;
    for (const [consumerId, entry] of consumers) {
      if (entry.consumer.producerId !== producerId) continue;
      entry.consumer.close();
      consumers.delete(consumerId);
      onProducerClosed(entry.userEmail, entry.kind);
      notified = true;
    }
    // Only fall back to the owner notify when NO consumer matched (raced newProducer→producerClosed
    // before we consumed it) — otherwise the loop already told the hook, and a second call would
    // wrongly clear a still-live track for that peer/kind.
    if (owner && !notified) onProducerClosed(owner.userEmail, owner.kind);
  };

  const start = async (localStream: MediaStream): Promise<void> => {
    try {
      const caps = await rpc<RouterRtpCapabilitiesPayload>('getRouterRtpCapabilities', {});
      if (closed) return;
      if (!device.loaded) {
        await device.load({ routerRtpCapabilities: caps.routerRtpCapabilities as never });
      }
      sendTransport = await buildTransport('send');
      recvTransport = await buildTransport('recv');
      if (closed) return;

      // Publish the local mic (always present) + camera (present unless the audio-only fallback ran).
      const audioTrack = localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioProducer = await sendTransport.produce({
          track: audioTrack,
          appData: { source: 'mic' },
        });
      }
      const videoTrack = localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoProducer = await sendTransport.produce({
          track: videoTrack,
          appData: { source: 'cam' },
        });
      }
    } catch (err) {
      if (!closed) onError(err instanceof Error ? err.message : 'huddle SFU setup failed');
    }
  };

  const onSignal = (env: HuddleSignalEnvelope): void => {
    // Any envelope whose id matches a pending RPC is that RPC's reply (the gateway echoes our id).
    if (pending.has(env.id)) {
      settle(env);
      return;
    }
    if (env.type === 'newProducer') {
      const p = env.payload as { producerId: string; userEmail: string; kind: HuddleMediaKind };
      void consumeProducer(p.producerId, p.userEmail.trim().toLowerCase(), p.kind);
    } else if (env.type === 'producerClosed') {
      const p = env.payload as { producerId: string };
      dropProducer(p.producerId);
    }
  };

  const setAudioPaused = (paused: boolean): void => {
    if (!audioProducer) return;
    if (paused) audioProducer.pause();
    else audioProducer.resume();
  };

  const setVideoPaused = (paused: boolean): void => {
    if (!videoProducer) return;
    if (paused) videoProducer.pause();
    else videoProducer.resume();
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    for (const { timer } of pending.values()) clearTimeout(timer);
    pending.clear();
    for (const { consumer } of consumers.values()) consumer.close();
    consumers.clear();
    producerOwners.clear();
    audioProducer?.close();
    videoProducer?.close();
    audioProducer = null;
    videoProducer = null;
    sendTransport?.close();
    recvTransport?.close();
    sendTransport = null;
    recvTransport = null;
  };

  return { start, onSignal, setAudioPaused, setVideoPaused, close };
}

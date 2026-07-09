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

/**
 * The producer's logical source, carried through `appData.source` from `produce` all the way to the
 * consumer so the hook can route a remote track to the right tile: a `'cam'` video track binds to the
 * peer's participant tile, a `'screen'` video track binds to the LARGE presenting tile (M3). `'mic'`
 * is audio. Anything unexpected is treated as `'cam'` (the M2 default) so an old peer never breaks.
 */
export type SfuSource = 'mic' | 'cam' | 'screen';

/** Coerce an unknown `appData.source` into a known `SfuSource`, defaulting to the M2 cam/mic split. */
export function sfuSourceOf(kind: HuddleMediaKind, appData: unknown): SfuSource {
  const source = (appData as { source?: unknown } | undefined)?.source;
  if (source === 'screen') return 'screen';
  if (source === 'mic') return 'mic';
  if (source === 'cam') return 'cam';
  return kind === 'audio' ? 'mic' : 'cam';
}

/** How the session tells the hook to attach a freshly-consumed remote track to a peer's tile. */
export interface SfuSessionCallbacks {
  /** Send a correlated (or fire-and-forget) client→server envelope over the huddle socket. */
  send: (type: HuddleSignalType, payload: unknown, id?: string) => void;
  /**
   * A remote peer's track arrived — attach it to that peer's tile keyed by email. `source` routes it:
   * `'mic'`/`'cam'` feed the participant tile, `'screen'` (M3) feeds the large presenting tile.
   */
  onRemoteTrack: (
    userEmail: string,
    kind: HuddleMediaKind,
    source: SfuSource,
    track: MediaStreamTrack,
  ) => void;
  /** A remote producer closed (peer left / stopped a track) — drop its track from the tile. */
  onProducerClosed: (userEmail: string, kind: HuddleMediaKind, source: SfuSource) => void;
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
  /**
   * Swap the live mic/camera/screen producer's track for a new one (device switch, or "present
   * something else" mid-call) — mediasoup keeps the same producer + SSRC so peers see no interruption
   * and no renegotiation happens. No-op if that producer isn't up yet.
   */
  replaceTrack(source: SfuSource, track: MediaStreamTrack): Promise<void>;
  /**
   * Start sharing the screen (M3): produce a SEPARATE video producer with `appData.source = 'screen'`
   * so the shared screen is its own presenting tile, distinct from the camera producer. No-op if the
   * send transport isn't up or a screen producer already exists.
   */
  startScreenShare(track: MediaStreamTrack): Promise<void>;
  /** Stop sharing: close the screen producer so its `producerClosed` fans out to the room (M3). */
  stopScreenShare(): void;
  /** Close every producer/consumer/transport + the device. Safe to call multiple times. */
  close(): void;
}

/**
 * Build a channel-huddle SFU session over an already-open signaling socket. The returned session is
 * inert until `start(localStream)` runs (which the hook calls once the mic/camera are grabbed and the
 * socket is open). Every mediasoup object is created here and torn down in `close()`.
 *
 * `iceServers` are the STUN+TURN servers from the minted ticket. mediasoup's server transport is
 * ICE-Lite (it only offers HOST candidates on the VPS public IP), so a browser that cannot reach those
 * UDP ports directly (restrictive NAT / UDP-blocked network) has NO media path unless it can gather a
 * relay candidate. Passing the ticket's TURN server here lets mediasoup-client's RTCPeerConnection
 * relay through coturn — the same fallback the DM (P2P) path already uses. Without it the SFU huddle
 * silently fails to connect on those networks (transport → `failed`).
 */
export function createSfuSession(
  callbacks: SfuSessionCallbacks,
  iceServers: RTCIceServer[] = [],
): SfuSession {
  const { send, onRemoteTrack, onProducerClosed, onError } = callbacks;

  const device = new Device();
  let sendTransport: Transport | null = null;
  let recvTransport: Transport | null = null;
  let audioProducer: Producer | null = null;
  let videoProducer: Producer | null = null;
  // The separate screen-share producer (M3), coexisting with the camera producer. Null when not sharing.
  let screenProducer: Producer | null = null;
  // consumerId -> { consumer, peer, kind, source } so producerClosed/teardown can find and drop each.
  const consumers = new Map<
    string,
    { consumer: Consumer; userEmail: string; kind: HuddleMediaKind; source: SfuSource }
  >();
  // producerId -> the peer that owns it, learned from `newProducer`, so `producerClosed` maps back.
  const producerOwners = new Map<
    string,
    { userEmail: string; kind: HuddleMediaKind; source: SfuSource }
  >();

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
      // Give the browser the ticket's STUN+TURN so it can gather srflx/relay candidates (and fall back
      // to the coturn relay when direct UDP to the SFU's host candidate is blocked). `'all'` still tries
      // the direct path first, so a good network is unaffected and only restrictive ones pay for relay.
      ...(iceServers.length > 0
        ? { iceServers, iceTransportPolicy: 'all' as RTCIceTransportPolicy }
        : {}),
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

  /**
   * Producers announced BEFORE our recv transport exists. The gateway fans the room's EXISTING
   * producers out during `join` (late-joiner catch-up) — which lands while this client is still
   * building its transports. Dropping those (the old behaviour) meant the late joiner NEVER saw or
   * heard the peers already in the huddle: one-way media. They're buffered here and consumed by
   * `start()` the moment the recv transport is up.
   */
  const pendingProducers: {
    producerId: string;
    userEmail: string;
    kind: HuddleMediaKind;
    source: SfuSource;
  }[] = [];

  /** Consume a remote producer: create a paused consumer, attach the track, then resume it. */
  const consumeProducer = async (
    producerId: string,
    userEmail: string,
    kind: HuddleMediaKind,
    source: SfuSource,
  ): Promise<void> => {
    if (!recvTransport) {
      // Too early (catch-up during join) — queue it; start() drains once the recv transport is up.
      pendingProducers.push({ producerId, userEmail, kind, source });
      return;
    }
    producerOwners.set(producerId, { userEmail, kind, source });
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
    // The consume reply echoes the producer's `appData` (e.g. `{ source: 'screen' }`); prefer it over
    // the newProducer hint so a screen track always routes to the presenting tile even if they differ.
    const resolvedSource = sfuSourceOf(res.kind as HuddleMediaKind, res.appData);
    const consumer = await recvTransport.consume({
      id: res.id,
      producerId: res.producerId,
      kind: res.kind as HuddleMediaKind,
      rtpParameters: res.rtpParameters as never,
    });
    consumers.set(consumer.id, {
      consumer,
      userEmail,
      kind: res.kind as HuddleMediaKind,
      source: resolvedSource,
    });
    onRemoteTrack(userEmail, res.kind as HuddleMediaKind, resolvedSource, consumer.track);
    // The server created the consumer paused (avoids the initial keyframe race); resume once attached.
    consumer.resume();
    send('resumeConsumer', { consumerId: consumer.id });
  };

  /** Drop every consumer of a closed producer + tell the hook so the tile stops rendering its track. */
  const dropProducer = (producerId: string): void => {
    // A producer that closed while still QUEUED (announced during join, peer left before our recv
    // transport came up) must never be consumed later — remove it from the catch-up buffer.
    const queuedIdx = pendingProducers.findIndex((p) => p.producerId === producerId);
    if (queuedIdx !== -1) pendingProducers.splice(queuedIdx, 1);
    const owner = producerOwners.get(producerId);
    producerOwners.delete(producerId);
    let notified = false;
    for (const [consumerId, entry] of consumers) {
      if (entry.consumer.producerId !== producerId) continue;
      entry.consumer.close();
      consumers.delete(consumerId);
      onProducerClosed(entry.userEmail, entry.kind, entry.source);
      notified = true;
    }
    // Only fall back to the owner notify when NO consumer matched (raced newProducer→producerClosed
    // before we consumed it) — otherwise the loop already told the hook, and a second call would
    // wrongly clear a still-live track for that peer/kind.
    if (owner && !notified) onProducerClosed(owner.userEmail, owner.kind, owner.source);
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

      // Drain the producers announced during join (late-joiner catch-up) now that the recv transport
      // exists — THIS is what lets a late joiner see/hear the peers already in the huddle. Fired
      // before/alongside producing so inbound media attaches as early as possible; each consume is
      // independent (a failure soft-skips inside consumeProducer, never blocking the others).
      const queued = pendingProducers.splice(0, pendingProducers.length);
      for (const p of queued) {
        void consumeProducer(p.producerId, p.userEmail, p.kind, p.source);
      }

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
    // A server fan-out (newProducer/producerClosed) is NEVER an RPC reply — RPC replies echo the
    // request's type, which is only ever a getRouterRtpCapabilities/createWebRtcTransport/…/consume.
    // Handle fan-outs strictly by type so no id-scheme change could ever let one wrongly settle (and
    // thereby swallow) a pending RPC. Otherwise, an envelope whose id matches a pending RPC is its reply.
    const isFanout = env.type === 'newProducer' || env.type === 'producerClosed';
    if (!isFanout && pending.has(env.id)) {
      settle(env);
      return;
    }
    if (env.type === 'newProducer') {
      const p = env.payload as {
        producerId: string;
        userEmail: string;
        kind: HuddleMediaKind;
        appData?: unknown;
      };
      void consumeProducer(
        p.producerId,
        p.userEmail.trim().toLowerCase(),
        p.kind,
        sfuSourceOf(p.kind, p.appData),
      );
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

  const replaceTrack = async (source: SfuSource, track: MediaStreamTrack): Promise<void> => {
    const producer =
      source === 'mic' ? audioProducer : source === 'cam' ? videoProducer : screenProducer;
    if (!producer || closed) return;
    try {
      await producer.replaceTrack({ track });
    } catch {
      // Best-effort: a failed swap leaves the prior track producing rather than dropping the producer.
    }
  };

  const startScreenShare = async (track: MediaStreamTrack): Promise<void> => {
    if (closed || !sendTransport || screenProducer) return;
    // A SEPARATE producer from the camera (its own presenting tile). `appData.source = 'screen'` is
    // echoed through `newProducer`/`consume` so every peer routes it to the large presenting tile.
    screenProducer = await sendTransport.produce({
      track,
      appData: { source: 'screen' },
    });
  };

  const stopScreenShare = (): void => {
    if (!screenProducer) return;
    // Closing the producer makes the gateway fan out `producerClosed`, so every peer drops the tile.
    screenProducer.close();
    screenProducer = null;
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    pendingProducers.length = 0;
    for (const { timer } of pending.values()) clearTimeout(timer);
    pending.clear();
    for (const { consumer } of consumers.values()) consumer.close();
    consumers.clear();
    producerOwners.clear();
    audioProducer?.close();
    videoProducer?.close();
    screenProducer?.close();
    audioProducer = null;
    videoProducer = null;
    screenProducer = null;
    sendTransport?.close();
    recvTransport?.close();
    sendTransport = null;
    recvTransport = null;
  };

  return {
    start,
    onSignal,
    setAudioPaused,
    setVideoPaused,
    replaceTrack,
    startScreenShare,
    stopScreenShare,
    close,
  };
}

/**
 * The mediasoup SFU room lifecycle for CHANNEL huddles (huddle plan §6). One `SfuRoom` owns a single
 * Router (created from the worker pool) and, per participant, a send + recv `WebRtcTransport`, the
 * `Producer`s that participant publishes, and the `Consumer`s it holds for other peers' producers.
 *
 * This is the piece the plan mandates be UNIT-TESTABLE without a native worker (§6 Test strategy): it
 * depends only on the structural `Ms*` interfaces in `./types`, so tests inject a fake Router whose
 * transports/producers/consumers are plain objects. The gateway drives these methods in response to
 * the M1 signal RPCs and fans `newProducer`/`producerClosed` out to the room.
 *
 * Concurrency note: the SFU is single-process (M0/M1); the maps here are internal mutable state owned
 * entirely by the room, mutated only from the gateway's serialized message handler.
 */
import type {
  ConsumeRequestPayload,
  ConsumeResponsePayload,
  CreateTransportResponsePayload,
  HuddleMediaKind,
  MediasoupBlob,
  ProduceRequestPayload,
  TransportDirection,
} from '@email-platform/huddle';
import type { MsConsumer, MsProducer, MsRouter, MsTransport } from './types';

/** One producer plus the identity of the peer who owns it — for `newProducer` fan-out + cleanup. */
export interface RoomProducer {
  producer: MsProducer;
  peerId: string;
  userEmail: string;
  kind: HuddleMediaKind;
  appData: Record<string, unknown>;
}

/** Per-participant SFU state inside a room. `peerId` is the gateway's per-connection key. */
interface PeerState {
  peerId: string;
  userEmail: string;
  sendTransport?: MsTransport;
  recvTransport?: MsTransport;
  producers: Map<string, MsProducer>;
  consumers: Map<string, MsConsumer>;
}

/** The result of a `produce` — the new producer plus the fan-out descriptor for `newProducer`. */
export interface ProduceResult {
  producerId: string;
  roomProducer: RoomProducer;
}

/**
 * A single CHANNEL huddle's SFU state. Constructed with an already-created Router (the pool mints one
 * per huddle) so the room is pure orchestration and trivially testable with a fake Router.
 */
export class SfuRoom {
  private readonly peers = new Map<string, PeerState>();
  /** Global producer index: producerId → RoomProducer, for consume + late-joiner catch-up. */
  private readonly producers = new Map<string, RoomProducer>();

  constructor(
    readonly huddleId: string,
    private readonly router: MsRouter,
  ) {}

  /** The Router's RTP capabilities — the client loads its `Device` with these before transporting. */
  getRouterRtpCapabilities(): MediasoupBlob {
    return this.router.rtpCapabilities;
  }

  /** Register a participant (idempotent). Called when a socket joins the channel huddle. */
  addPeer(peerId: string, userEmail: string): void {
    if (this.peers.has(peerId)) return;
    this.peers.set(peerId, {
      peerId,
      userEmail,
      producers: new Map(),
      consumers: new Map(),
    });
  }

  /** Every producer currently live in the room — a late joiner consumes each of these on join. */
  existingProducers(): RoomProducer[] {
    return [...this.producers.values()];
  }

  private requirePeer(peerId: string): PeerState {
    const peer = this.peers.get(peerId);
    if (!peer) throw new Error(`peer ${peerId} not in huddle ${this.huddleId}`);
    return peer;
  }

  /**
   * `createWebRtcTransport{direction}` — create a send or recv transport for the peer and return the
   * client params. One of each direction per peer; a repeat replaces the prior (client re-init).
   */
  async createWebRtcTransport(
    peerId: string,
    direction: TransportDirection,
  ): Promise<CreateTransportResponsePayload> {
    const peer = this.requirePeer(peerId);
    const created = await this.router.createWebRtcTransport(direction);
    if (direction === 'send') {
      peer.sendTransport?.close();
      peer.sendTransport = created.transport;
    } else {
      peer.recvTransport?.close();
      peer.recvTransport = created.transport;
    }
    return { direction, ...created.clientParams };
  }

  /** `connectWebRtcTransport{transportId,dtlsParameters}` — complete the DTLS handshake. */
  async connectWebRtcTransport(
    peerId: string,
    transportId: string,
    dtlsParameters: MediasoupBlob,
  ): Promise<void> {
    const transport = this.findTransport(peerId, transportId);
    await transport.connect({ dtlsParameters });
  }

  private findTransport(peerId: string, transportId: string): MsTransport {
    const peer = this.requirePeer(peerId);
    if (peer.sendTransport?.id === transportId) return peer.sendTransport;
    if (peer.recvTransport?.id === transportId) return peer.recvTransport;
    throw new Error(`transport ${transportId} not found for peer ${peerId}`);
  }

  /**
   * `produce{transportId,kind,rtpParameters,appData}` — publish a local track to the Router. Returns
   * the new producer id and the `RoomProducer` descriptor the gateway broadcasts as `newProducer`.
   */
  async produce(peerId: string, payload: ProduceRequestPayload): Promise<ProduceResult> {
    const peer = this.requirePeer(peerId);
    if (peer.sendTransport?.id !== payload.transportId) {
      throw new Error(`send transport ${payload.transportId} not found for peer ${peerId}`);
    }
    const producer = await peer.sendTransport.produce({
      kind: payload.kind,
      rtpParameters: payload.rtpParameters,
      appData: { ...payload.appData, peerId, userEmail: peer.userEmail },
    });
    peer.producers.set(producer.id, producer);
    const roomProducer: RoomProducer = {
      producer,
      peerId,
      userEmail: peer.userEmail,
      kind: payload.kind,
      appData: payload.appData ?? {},
    };
    this.producers.set(producer.id, roomProducer);
    return { producerId: producer.id, roomProducer };
  }

  /**
   * `consume{producerId,rtpCapabilities}` — forward a remote producer to this peer. The consumer is
   * created PAUSED (mediasoup best practice); the client resumes it via `resumeConsumer` once its
   * media element is wired. Throws if the Router can't consume with the given capabilities, or if the
   * peer has no recv transport / the producer is gone.
   */
  async consume(peerId: string, payload: ConsumeRequestPayload): Promise<ConsumeResponsePayload> {
    const peer = this.requirePeer(peerId);
    if (!peer.recvTransport) throw new Error(`peer ${peerId} has no recv transport`);
    const roomProducer = this.producers.get(payload.producerId);
    if (!roomProducer) throw new Error(`producer ${payload.producerId} not found`);
    if (
      !this.router.canConsume({
        producerId: payload.producerId,
        rtpCapabilities: payload.rtpCapabilities,
      })
    ) {
      throw new Error(`router cannot consume producer ${payload.producerId}`);
    }
    const consumer = await peer.recvTransport.consume({
      producerId: payload.producerId,
      rtpCapabilities: payload.rtpCapabilities,
      paused: true,
    });
    peer.consumers.set(consumer.id, consumer);
    return {
      id: consumer.id,
      producerId: consumer.producerId,
      kind: consumer.kind,
      // The consumer's REAL rtpParameters — the client feeds these to recvTransport.consume(...) to
      // build its decoding receiver. Returning `{}` here silently kills every remote track (both ways).
      rtpParameters: consumer.rtpParameters,
      appData: roomProducer.appData,
    };
  }

  /** `resumeConsumer{consumerId}` — resume a consumer the client paused-on-create. */
  async resumeConsumer(peerId: string, consumerId: string): Promise<void> {
    const peer = this.requirePeer(peerId);
    const consumer = peer.consumers.get(consumerId);
    if (!consumer) throw new Error(`consumer ${consumerId} not found for peer ${peerId}`);
    await consumer.resume();
  }

  /**
   * Remove a participant on leave/close: close its transports (which closes their producers/consumers
   * in real mediasoup), and drop every producer it owned from the room index. Returns the ids of the
   * producers that closed so the gateway can broadcast a `producerClosed` for each. Idempotent.
   */
  removePeer(peerId: string): string[] {
    const peer = this.peers.get(peerId);
    if (!peer) return [];
    this.peers.delete(peerId);
    const closedProducerIds = [...peer.producers.keys()];
    for (const producer of peer.producers.values()) {
      producer.close();
      this.producers.delete(producer.id);
    }
    for (const consumer of peer.consumers.values()) consumer.close();
    peer.sendTransport?.close();
    peer.recvTransport?.close();
    return closedProducerIds;
  }

  /** True once no participants remain — the caller closes the Router and drops the room. */
  isEmpty(): boolean {
    return this.peers.size === 0;
  }

  /** Close the Router (and everything under it) when the huddle ends. */
  close(): void {
    for (const peerId of [...this.peers.keys()]) this.removePeer(peerId);
    this.router.close();
  }
}

export type { CreateTransportResponsePayload };

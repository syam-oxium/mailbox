/**
 * The MINIMAL structural surface of mediasoup that the SFU room logic depends on (huddle plan §6).
 *
 * Why a hand-written interface instead of `import type { Worker } from 'mediasoup'`? mediasoup ships a
 * native C++ worker that is compiled at install time and unavailable in CI; the plan mandates mocking
 * the Worker/Router/Transport "where a real worker is unavailable" (§6 Test strategy). Declaring the
 * exact slice we use lets `SfuRoom`/`SfuWorkerPool` be unit-tested against a tiny fake, while the real
 * mediasoup objects satisfy the same shape structurally at runtime. This is the same ports-and-adapters
 * seam the rest of the codebase uses: room logic depends on the interface, never on the native module.
 *
 * The RTP/DTLS/ICE payloads are opaque JSON blobs here (`MediasoupBlob` in the domain) — the room never
 * inspects them, it only shuttles them between the client and mediasoup.
 */
import type {
  ConsumeResponsePayload,
  CreateTransportResponsePayload,
  HuddleMediaKind,
  MediasoupBlob,
  TransportDirection,
} from '@email-platform/huddle';

/** A created producer — the room tracks its id, owner, kind, and how to close it. */
export interface MsProducer {
  readonly id: string;
  readonly kind: HuddleMediaKind;
  readonly appData: Record<string, unknown>;
  close(): void;
}

/** A created consumer — the room tracks its id and the producer it forwards. */
export interface MsConsumer {
  readonly id: string;
  readonly producerId: string;
  readonly kind: HuddleMediaKind;
  /**
   * The consumer's RTP parameters (codecs, encodings/SSRCs, header extensions, RTCP). This is the blob
   * the browser MUST feed to `recvTransport.consume(...)` to build a decoding receiver — dropping it
   * (returning `{}`) leaves every remote track dead, so it is surfaced through the whole consume path.
   */
  readonly rtpParameters: MediasoupBlob;
  resume(): Promise<void>;
  close(): void;
}

/** The subset of a mediasoup WebRtcTransport the room drives. */
export interface MsTransport {
  readonly id: string;
  connect(params: { dtlsParameters: MediasoupBlob }): Promise<void>;
  produce(params: {
    kind: HuddleMediaKind;
    rtpParameters: MediasoupBlob;
    appData?: Record<string, unknown>;
  }): Promise<MsProducer>;
  consume(params: {
    producerId: string;
    rtpCapabilities: MediasoupBlob;
    paused?: boolean;
  }): Promise<MsConsumer>;
  close(): void;
}

/** The transport params returned to the client (id + ICE/DTLS) after create. */
export interface CreatedTransport {
  transport: MsTransport;
  clientParams: Omit<CreateTransportResponsePayload, 'direction'>;
}

/** The subset of a mediasoup Router the room drives (one Router per CHANNEL huddle). */
export interface MsRouter {
  readonly rtpCapabilities: MediasoupBlob;
  canConsume(params: { producerId: string; rtpCapabilities: MediasoupBlob }): boolean;
  createWebRtcTransport(direction: TransportDirection): Promise<CreatedTransport>;
  close(): void;
}

/** The subset of a mediasoup Worker the pool drives — it mints Routers. */
export interface MsWorker {
  createRouter(): Promise<MsRouter>;
  close(): void;
}

/** A factory that produces workers — the seam tests replace with a fake worker factory. */
export interface MsWorkerFactory {
  createWorker(): Promise<MsWorker>;
}

/** Re-exported for adapters that build the consume response. */
export type { ConsumeResponsePayload };

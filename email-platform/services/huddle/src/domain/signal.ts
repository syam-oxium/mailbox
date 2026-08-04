/**
 * Huddle signaling envelope (huddle plan §2.2) — mirrors the chat service's `ChatEventEnvelope`
 * style: a versioned envelope, injected id/ts, discriminated `type`. The `@email-platform/huddle`
 * package owns these so both the browser client and the SFU import ONE definition.
 *
 * Domain stays pure: envelope ids and timestamps are injected by the application, exactly like chat.
 * In M0 the gateway is a dumb relay — it forwards `signal.*` verbatim between the two peers of a
 * huddle and maintains the roster; no SDP inspection.
 */

/**
 * The M0 (P2P) signal types. Client→server: `join`, `signal.offer/answer/ice`, `mute`, `video`,
 * `leave`. Server→client: `welcome`, `peer.joined/left/muted/video`, the forwarded `signal.*`,
 * `huddle.lifecycle` (drives the webmail badge, §3), and `error`. `video`/`peer.video` (M2) mirror
 * `mute`/`peer.muted` exactly: the local video track is flipped in the browser (no renegotiation) and
 * the state is relayed to the peer so its tile shows a camera-off indicator. M1 (SFU) will extend this
 * union with the transport/producer/consumer types — additive, no breaking change to the envelope.
 */
export type HuddleSignalType =
  | 'join'
  | 'welcome'
  | 'leave'
  | 'peer.joined'
  | 'peer.left'
  | 'peer.muted'
  | 'peer.video'
  | 'peer.screenshare'
  | 'mute'
  | 'video'
  | 'screenshare'
  | 'signal.offer'
  | 'signal.answer'
  | 'signal.ice'
  | 'huddle.lifecycle'
  | 'error'
  // ── M1 (SFU) — mediasoup transport/producer/consumer negotiation (huddle plan §2.2, §6) ──────
  // These are ADDITIVE: DM huddles never send them (they keep the M0 P2P `signal.*` path). A CHANNEL
  // huddle publishes to / subscribes from the mediasoup Router via these RPCs. Client→server RPCs are
  // request/response (the client correlates by envelope `id`); the trailing three are server→client
  // notifications fanned out to the room.
  | 'getRouterRtpCapabilities'
  | 'createWebRtcTransport'
  | 'connectWebRtcTransport'
  | 'produce'
  | 'consume'
  | 'resumeConsumer'
  | 'newProducer'
  | 'producerClosed';

export interface HuddleSignalEnvelope<T = unknown> {
  /** Envelope schema version; bumped only on a breaking wire change. */
  v: 1;
  type: HuddleSignalType;
  /** Unique per event, injected by the app (never Math.random in the domain) — dedupe / ack. */
  id: string;
  /** ISO server time the event was published. */
  ts: string;
  /** Scope for per-connection fan-out; absent for connection-level errors. */
  huddleId?: string;
  payload: T;
}

// ── Payload shapes ─────────────────────────────────────────────────────────────────────────────

/**
 * A minimal roster entry sent in `welcome`/`peer.joined` — identity only, no media state. The two
 * optional extras exist for meeting GUESTS (standalone `meeting:` huddles): `name` carries the
 * guest-entered display name (the directory cannot resolve a synthetic `@guest.meet` address) and
 * `guest: true` flags the peer as unverified so tiles/rosters can badge it. Absent for org members.
 */
export interface HuddlePeer {
  userEmail: string;
  name?: string;
  guest?: boolean;
}

export interface WelcomePayload {
  huddleId: string;
  peers: HuddlePeer[];
}
export interface PeerJoinedPayload {
  userEmail: string;
  /** Guest display name (meetings only) — see {@link HuddlePeer}. */
  name?: string;
  /** True for an unverified meeting guest — see {@link HuddlePeer}. */
  guest?: boolean;
}
export interface PeerLeftPayload {
  userEmail: string;
}
export interface PeerMutedPayload {
  userEmail: string;
  muted: boolean;
}
/** A peer toggled their camera (M2). `on` is the new video state; mirrors `PeerMutedPayload`. */
export interface PeerVideoPayload {
  userEmail: string;
  on: boolean;
}
/** A peer started/stopped presenting their screen (M3). `on` is the new state; mirrors `PeerVideoPayload`. */
export interface PeerScreensharePayload {
  userEmail: string;
  on: boolean;
}

/** SDP offer/answer, relayed verbatim by the M0 gateway (no inspection). */
export interface SdpPayload {
  sdp: string;
}
/** An ICE candidate, relayed verbatim. `candidate` is the opaque browser candidate object. */
export interface IcePayload {
  candidate: unknown;
}

/** Drives the webmail header/sidebar badge (§3): is there a live huddle in this conversation? */
export interface HuddleLifecyclePayload {
  conversationId: string;
  active: boolean;
  participantCount: number;
}

export interface ErrorPayload {
  code: string;
  message: string;
}

// ── M1 (SFU) payload shapes ──────────────────────────────────────────────────────────────────────
// The pure domain must not import mediasoup (native worker; keeps this package dependency-free and
// browser-safe). The mediasoup wire objects — RtpCapabilities, RtpParameters, DtlsParameters,
// IceParameters, IceCandidate — are opaque, JSON-serializable blobs here; the SFU adapter and the
// mediasoup-client on the browser own their concrete types. `MediasoupBlob` documents that intent.
export type MediasoupBlob = unknown;

/** The direction a WebRtcTransport carries media: `send` publishes up, `recv` subscribes down. */
export type TransportDirection = 'send' | 'recv';

/** The media kind of a producer/consumer track. Matches mediasoup's `MediaKind`. */
export type HuddleMediaKind = 'audio' | 'video';

/** `getRouterRtpCapabilities` → the Router's RTP capabilities, for `Device.load(...)` on the client. */
export interface RouterRtpCapabilitiesPayload {
  routerRtpCapabilities: MediasoupBlob;
}

/** `createWebRtcTransport{direction}` request payload. */
export interface CreateTransportRequestPayload {
  direction: TransportDirection;
}

/**
 * `createWebRtcTransport` response — the transport parameters the client feeds to
 * `device.createSendTransport(...)` / `createRecvTransport(...)`.
 */
export interface CreateTransportResponsePayload {
  id: string;
  direction: TransportDirection;
  iceParameters: MediasoupBlob;
  iceCandidates: MediasoupBlob;
  dtlsParameters: MediasoupBlob;
}

/** `connectWebRtcTransport{transportId,dtlsParameters}` — completes the DTLS handshake server-side. */
export interface ConnectTransportPayload {
  transportId: string;
  dtlsParameters: MediasoupBlob;
}

/** `produce{transportId,kind,rtpParameters,appData}` — publishes a local track to the Router. */
export interface ProduceRequestPayload {
  transportId: string;
  kind: HuddleMediaKind;
  rtpParameters: MediasoupBlob;
  /** e.g. `{ source: 'mic' | 'cam' | 'screen' }` — carried through to consumers. */
  appData?: Record<string, unknown>;
}

/** `produce` response — the server-assigned producer id. */
export interface ProduceResponsePayload {
  producerId: string;
}

/** `consume{producerId,rtpCapabilities}` — asks the Router to forward a remote producer to us. */
export interface ConsumeRequestPayload {
  producerId: string;
  rtpCapabilities: MediasoupBlob;
}

/**
 * `consume` response — the consumer parameters the client feeds to `recvTransport.consume(...)`.
 * The consumer is created PAUSED server-side (mediasoup best practice); the client resumes it via
 * `resumeConsumer` once the `<audio>`/`<video>` element is wired, avoiding an initial keyframe race.
 */
export interface ConsumeResponsePayload {
  id: string;
  producerId: string;
  kind: HuddleMediaKind;
  rtpParameters: MediasoupBlob;
  appData?: Record<string, unknown>;
}

/** `resumeConsumer{consumerId}` — resumes a consumer the client paused-on-create. */
export interface ResumeConsumerPayload {
  consumerId: string;
}

/**
 * server→client `newProducer` — a room peer started publishing. The receiver calls `consume` with
 * the `producerId`. Carries the publisher's identity + kind so the client can lay out the tile before
 * the media arrives.
 */
export interface NewProducerPayload {
  producerId: string;
  userEmail: string;
  kind: HuddleMediaKind;
  appData?: Record<string, unknown>;
}

/** server→client `producerClosed` — a producer went away (peer left / stopped a track). */
export interface ProducerClosedPayload {
  producerId: string;
}

/** Common id/ts inputs injected by the application (kept out of the pure factories' concerns). */
export interface SignalMeta {
  id: string;
  ts: string;
}

function envelope<T>(
  type: HuddleSignalType,
  meta: SignalMeta,
  huddleId: string | undefined,
  payload: T,
): HuddleSignalEnvelope<T> {
  return {
    v: 1,
    type,
    id: meta.id,
    ts: meta.ts,
    ...(huddleId ? { huddleId } : {}),
    payload,
  };
}

export function welcomeEvent(
  meta: SignalMeta,
  huddleId: string,
  peers: HuddlePeer[],
): HuddleSignalEnvelope<WelcomePayload> {
  return envelope('welcome', meta, huddleId, { huddleId, peers });
}

export function peerJoinedEvent(
  meta: SignalMeta,
  huddleId: string,
  userEmail: string,
  extras?: { name?: string; guest?: boolean },
): HuddleSignalEnvelope<PeerJoinedPayload> {
  return envelope('peer.joined', meta, huddleId, {
    userEmail,
    ...(extras?.name !== undefined ? { name: extras.name } : {}),
    ...(extras?.guest ? { guest: true } : {}),
  });
}

export function peerLeftEvent(
  meta: SignalMeta,
  huddleId: string,
  userEmail: string,
): HuddleSignalEnvelope<PeerLeftPayload> {
  return envelope('peer.left', meta, huddleId, { userEmail });
}

export function peerMutedEvent(
  meta: SignalMeta,
  huddleId: string,
  userEmail: string,
  muted: boolean,
): HuddleSignalEnvelope<PeerMutedPayload> {
  return envelope('peer.muted', meta, huddleId, { userEmail, muted });
}

/** A peer's camera toggle (M2), broadcast to the room so each tile shows a camera-off indicator. */
export function peerVideoEvent(
  meta: SignalMeta,
  huddleId: string,
  userEmail: string,
  on: boolean,
): HuddleSignalEnvelope<PeerVideoPayload> {
  return envelope('peer.video', meta, huddleId, { userEmail, on });
}

/**
 * A peer's screen-share toggle (M3), broadcast to the room so the presenting layout (large tile +
 * filmstrip) can pivot and the sharer's tile shows a presenting badge. Mirrors `peerVideoEvent`
 * exactly: the media itself rides the P2P `replaceTrack` (DM) or a separate SFU producer (channel);
 * this only relays the on/off intent.
 */
export function peerScreenshareEvent(
  meta: SignalMeta,
  huddleId: string,
  userEmail: string,
  on: boolean,
): HuddleSignalEnvelope<PeerScreensharePayload> {
  return envelope('peer.screenshare', meta, huddleId, { userEmail, on });
}

/**
 * Lifecycle envelope for the webmail badge (§3). Scoped by `huddleId`; the payload carries the
 * `conversationId` so the header/sidebar can key the badge without an extra lookup.
 */
export function huddleLifecycleEvent(
  meta: SignalMeta,
  huddleId: string,
  conversationId: string,
  active: boolean,
  participantCount: number,
): HuddleSignalEnvelope<HuddleLifecyclePayload> {
  return envelope('huddle.lifecycle', meta, huddleId, {
    conversationId,
    active,
    participantCount,
  });
}

export function errorEvent(
  meta: SignalMeta,
  code: string,
  message: string,
  huddleId?: string,
): HuddleSignalEnvelope<ErrorPayload> {
  return envelope('error', meta, huddleId, { code, message });
}

// ── M1 (SFU) server→client factories ─────────────────────────────────────────────────────────────
// Pure like the M0 ones: the caller injects id/ts and the huddle scope. The request/response RPCs
// (getRouterRtpCapabilities/createWebRtcTransport/produce/consume/…) are answered inline by the
// gateway using the generic `envelope` helper (they echo the client's correlation id), so only the
// two fan-out notifications get a dedicated factory here — the exact analogue of `peerJoinedEvent`.

/**
 * `newProducer` — broadcast to the room when a peer starts publishing a track. Every OTHER peer
 * reacts by `consume`-ing `producerId`. Mirrors `peerJoinedEvent`: a pure server→client fan-out.
 */
export function newProducerEvent(
  meta: SignalMeta,
  huddleId: string,
  producerId: string,
  userEmail: string,
  kind: HuddleMediaKind,
  appData?: Record<string, unknown>,
): HuddleSignalEnvelope<NewProducerPayload> {
  return envelope('newProducer', meta, huddleId, {
    producerId,
    userEmail,
    kind,
    ...(appData ? { appData } : {}),
  });
}

/**
 * `producerClosed` — broadcast when a producer is closed (peer left / stopped a track). Each peer
 * drops the matching consumer and removes the tile. Mirrors `peerLeftEvent`.
 */
export function producerClosedEvent(
  meta: SignalMeta,
  huddleId: string,
  producerId: string,
): HuddleSignalEnvelope<ProducerClosedPayload> {
  return envelope('producerClosed', meta, huddleId, { producerId });
}

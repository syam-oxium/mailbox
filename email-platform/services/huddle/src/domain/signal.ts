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
  | 'mute'
  | 'video'
  | 'signal.offer'
  | 'signal.answer'
  | 'signal.ice'
  | 'huddle.lifecycle'
  | 'error';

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

/** A minimal roster entry sent in `welcome`/`peer.joined` — identity only, no media state. */
export interface HuddlePeer {
  userEmail: string;
}

export interface WelcomePayload {
  huddleId: string;
  peers: HuddlePeer[];
}
export interface PeerJoinedPayload {
  userEmail: string;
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
): HuddleSignalEnvelope<PeerJoinedPayload> {
  return envelope('peer.joined', meta, huddleId, { userEmail });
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

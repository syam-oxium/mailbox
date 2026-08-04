import { NotFoundError, PermissionDeniedError } from '@email-platform/domain-core';
import {
  activeParticipants,
  isActive,
  normalizeEmail,
  withMute,
  withParticipantJoined,
  withParticipantLeft,
  withScreenshare,
  withVideo,
  type Huddle,
  type HuddleKind,
  type HuddleParticipant,
} from '../domain/huddle';
import { isMeetingConversationId } from '../domain/meeting';
import {
  huddleLifecycleEvent,
  peerJoinedEvent,
  peerLeftEvent,
  peerMutedEvent,
  peerScreenshareEvent,
  peerVideoEvent,
  type SignalMeta,
} from '../domain/signal';
import type {
  Authz,
  ChatBridge,
  Clock,
  HuddleRealtime,
  HuddleRepo,
  IdGenerator,
} from '../ports/outbound/repositories';

export interface HuddleDeps {
  repo: HuddleRepo;
  realtime: HuddleRealtime;
  /** Posts the huddle-started/ended system ChatMessage back into the conversation (§5.1). */
  chat: ChatBridge;
  clock: Clock;
  ids: IdGenerator;
}

/** The "🎧 Huddle started" thread-root body posted on first join (master §4.2). */
const HUDDLE_STARTED_BODY = '🎧 Huddle started';

/** Format a millisecond duration as a short "Huddle ended (Nm Ns)" line for the end message. */
function endedBody(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const parts = minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
  return `Huddle ended (${parts})`;
}

/**
 * HuddleService (application, huddle plan §5.1) — owns the clock/ids and the authz seam; the domain
 * stays pure. Every mutation reads the current huddle, applies a PURE immutable helper, persists the
 * new copy, and publishes the matching signal envelope. `Authz.canSee` gates start/join; a huddle is
 * a facet of a Conversation, so it reuses chat's single `canSee` invariant via the injected port.
 */
export class HuddleService {
  constructor(private readonly deps: HuddleDeps) {}

  /** A fresh envelope id + server timestamp for a signal event. */
  private signalMeta(): SignalMeta {
    return { id: this.deps.ids.next('sig'), ts: this.deps.clock.now().toISOString() };
  }

  private async requireHuddle(huddleId: string): Promise<Huddle> {
    const huddle = await this.deps.repo.get(huddleId);
    if (!huddle) throw new NotFoundError(`huddle ${huddleId} not found`);
    return huddle;
  }

  /** Publish the lifecycle envelope that drives the webmail header/sidebar badge (§3). */
  private publishLifecycle(huddle: Huddle): void {
    this.deps.realtime.publish(
      huddleLifecycleEvent(
        this.signalMeta(),
        huddle.id,
        huddle.conversationId,
        isActive(huddle),
        activeParticipants(huddle).length,
      ),
    );
  }

  /**
   * Start a new huddle in a conversation, or join the one already live there (huddle plan §5.1).
   * `authz.canSee` gates the caller (a huddle is a facet of a Conversation). Idempotent: a SECOND
   * join by anyone resolves to the same live huddle — a fresh huddle is created only when none is
   * active. On first create the "🎧 Huddle started" thread root is posted via the ChatBridge and its
   * id stored as `threadRootMessageId`. Publishes `peer.joined` + a lifecycle envelope.
   */
  async startOrJoin(
    conversationId: string,
    userEmail: string,
    kind: HuddleKind,
    authz: Authz,
  ): Promise<Huddle> {
    const me = normalizeEmail(userEmail);
    if (!(await authz.canSee(conversationId, me))) {
      throw new PermissionDeniedError('not a member of this conversation');
    }
    const now = this.deps.clock.now().toISOString();
    const existing = await this.deps.repo.activeForConversation(conversationId);
    if (existing) {
      const joined = withParticipantJoined(existing, me, now);
      await this.deps.repo.save(joined);
      this.deps.realtime.publish(peerJoinedEvent(this.signalMeta(), joined.id, me));
      this.publishLifecycle(joined);
      return joined;
    }
    // No live huddle here — create one, post the thread root, and seed the starter as participant.
    // Standalone meetings (`meeting:` namespace) have NO chat conversation, so the ChatBridge side
    // effect is skipped entirely — no thread root exists and the create never depends on webmail's
    // bridge route being up.
    const threadRootMessageId = isMeetingConversationId(conversationId)
      ? undefined
      : await this.deps.chat.postSystemMessage(conversationId, HUDDLE_STARTED_BODY);
    const created: Huddle = {
      id: this.deps.ids.next('huddle'),
      conversationId,
      kind,
      startedBy: me,
      startedAt: now,
      participants: [seedParticipant(me, now)],
      ...(threadRootMessageId !== undefined ? { threadRootMessageId } : {}),
    };
    await this.deps.repo.save(created);
    this.deps.realtime.publish(peerJoinedEvent(this.signalMeta(), created.id, me));
    this.publishLifecycle(created);
    return created;
  }

  /**
   * Leave a huddle (huddle plan §5.1). Marks the participant's `leftAt`; when NO active participants
   * remain the huddle is ended (`endedAt` set) and the "Huddle ended (duration…)" message is posted
   * via the ChatBridge. Publishes `peer.left`, then a lifecycle envelope reflecting the new state.
   */
  async leave(huddleId: string, userEmail: string): Promise<Huddle> {
    const me = normalizeEmail(userEmail);
    const huddle = await this.requireHuddle(huddleId);
    const now = this.deps.clock.now().toISOString();
    let next = withParticipantLeft(huddle, me, now);
    const endsNow = huddle.endedAt == null && activeParticipants(next).length === 0;
    if (endsNow) next = { ...next, endedAt: now };
    await this.deps.repo.save(next);
    this.deps.realtime.publish(peerLeftEvent(this.signalMeta(), next.id, me));
    if (endsNow && !isMeetingConversationId(huddle.conversationId)) {
      const durationMs = new Date(now).getTime() - new Date(huddle.startedAt).getTime();
      await this.deps.chat.postSystemMessage(huddle.conversationId, endedBody(durationMs));
    }
    this.publishLifecycle(next);
    return next;
  }

  /**
   * Set a participant's mute state (huddle plan §5.1) via the immutable `withMute` helper. Publishes
   * `peer.muted` so every peer's tile updates. A no-op mute on an unknown/left email still persists
   * an equivalent copy and publishes (the gateway relays the intent verbatim).
   */
  async setMute(huddleId: string, userEmail: string, muted: boolean): Promise<Huddle> {
    const me = normalizeEmail(userEmail);
    const huddle = await this.requireHuddle(huddleId);
    const next = withMute(huddle, me, muted);
    await this.deps.repo.save(next);
    this.deps.realtime.publish(peerMutedEvent(this.signalMeta(), next.id, me, muted));
    return next;
  }

  /**
   * Set a participant's video (camera) state (M2) via the immutable `withVideo` helper. Mirrors
   * {@link setMute} exactly: persists the new copy and publishes `peer.video` so every peer's tile
   * shows a camera-off indicator when the peer disabled their camera. In 1:1 the media itself rides
   * the existing RTCPeerConnection (the local video track is flipped in the browser — no
   * renegotiation); this only relays the on/off intent.
   */
  async setVideo(huddleId: string, userEmail: string, on: boolean): Promise<Huddle> {
    const me = normalizeEmail(userEmail);
    const huddle = await this.requireHuddle(huddleId);
    const next = withVideo(huddle, me, on);
    await this.deps.repo.save(next);
    this.deps.realtime.publish(peerVideoEvent(this.signalMeta(), next.id, me, on));
    return next;
  }

  /**
   * Set a participant's screen-share state (M3) via the immutable `withScreenshare` helper. Mirrors
   * {@link setVideo} exactly: persists the new copy and publishes `peer.screenshare` so every peer's
   * dock can pivot to the presenting layout (a large screen tile + a filmstrip) and badge the sharer.
   * The screen media itself rides the P2P `replaceTrack` (DM) or a separate SFU producer with
   * `appData.source = 'screen'` (channel); this only relays the on/off intent.
   */
  async setScreenshare(huddleId: string, userEmail: string, on: boolean): Promise<Huddle> {
    const me = normalizeEmail(userEmail);
    const huddle = await this.requireHuddle(huddleId);
    const next = withScreenshare(huddle, me, on);
    await this.deps.repo.save(next);
    this.deps.realtime.publish(peerScreenshareEvent(this.signalMeta(), next.id, me, on));
    return next;
  }

  /** The live huddle in a conversation, if any (huddle plan §5.1) — for the webmail badge on load. */
  async activeForConversation(conversationId: string): Promise<Huddle | null> {
    return this.deps.repo.activeForConversation(conversationId);
  }

  /** Subscribe to live signal envelopes; returns an unsubscribe function. Delegates to the port. */
  subscribe(
    listener: (event: import('../domain/signal').HuddleSignalEnvelope) => void,
  ): () => void {
    return this.deps.realtime.subscribe(listener);
  }
}

/** A freshly-joined active participant (unmuted, no video/screen). Normalizes the email. */
function seedParticipant(email: string, at: string): HuddleParticipant {
  return {
    email: normalizeEmail(email),
    joinedAt: at,
    muted: false,
    video: false,
    screensharing: false,
  };
}

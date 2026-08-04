import { EventEmitter } from 'node:events';
import { isActive, normalizeHuddle, type Huddle } from '../../domain/huddle';
import { normalizeMeeting, type Meeting } from '../../domain/meeting';
import type { HuddleSignalEnvelope } from '../../domain/signal';
import type {
  ChatBridge,
  Clock,
  HuddleRealtime,
  HuddleRepo,
  IdGenerator,
  MeetingRepo,
} from '../../ports/outbound/repositories';

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }
}

export class SequentialIds implements IdGenerator {
  private counters = new Map<string, number>();
  next(prefix: string): string {
    const n = (this.counters.get(prefix) ?? 0) + 1;
    this.counters.set(prefix, n);
    return `${prefix}-${n}`;
  }
}

/**
 * In-memory HuddleRepo (huddle plan §5.6). Huddles are keyed by id; a secondary
 * `activeByConversation` index maps a conversationId → the id of its LIVE huddle so
 * `activeForConversation` is O(1). The index is maintained on every `save`: a huddle is indexed
 * while `isActive`, and de-indexed the moment it ends (or loses its last active participant).
 */
export class InMemoryHuddleRepo implements HuddleRepo {
  private huddles = new Map<string, Huddle>();
  private activeByConversation = new Map<string, string>();

  async save(h: Huddle): Promise<void> {
    this.huddles.set(h.id, h);
    // Keep the active index in lockstep with the huddle's live state.
    if (isActive(h)) {
      this.activeByConversation.set(h.conversationId, h.id);
    } else if (this.activeByConversation.get(h.conversationId) === h.id) {
      this.activeByConversation.delete(h.conversationId);
    }
  }

  async get(id: string): Promise<Huddle | null> {
    const h = this.huddles.get(id);
    return h ? normalizeHuddle(h) : null;
  }

  async activeForConversation(conversationId: string): Promise<Huddle | null> {
    const id = this.activeByConversation.get(conversationId);
    if (!id) return null;
    const h = this.huddles.get(id);
    // Guard against a stale index entry; only return a genuinely live huddle.
    return h && isActive(h) ? normalizeHuddle(h) : null;
  }
}

/**
 * In-process realtime hub backed by a Node EventEmitter (mirrors chat's `InProcessChatRealtime`).
 * `publish` emits to every current listener; `subscribe` returns an unsubscribe. A single shared
 * instance fans huddle roster/lifecycle events out to every connected client of THIS process; a NATS
 * adapter (master §4.2) is a drop-in swap when the SFU scales past one node.
 */
export class InProcessHuddleRealtime implements HuddleRealtime {
  private readonly emitter = new EventEmitter();
  private static readonly EVENT = 'huddle:event';

  constructor() {
    // Many WS connections subscribe at once; lift the default 10-listener warning cap.
    this.emitter.setMaxListeners(0);
  }

  publish(event: HuddleSignalEnvelope): void {
    this.emitter.emit(InProcessHuddleRealtime.EVENT, event);
  }

  subscribe(listener: (event: HuddleSignalEnvelope) => void): () => void {
    this.emitter.on(InProcessHuddleRealtime.EVENT, listener);
    return () => {
      this.emitter.off(InProcessHuddleRealtime.EVENT, listener);
    };
  }
}

/** In-memory MeetingRepo for tests and the demo (no-store-dir) webmail wiring. Keyed by code. */
export class InMemoryMeetingRepo implements MeetingRepo {
  private meetings = new Map<string, Meeting>();

  async save(meeting: Meeting): Promise<void> {
    const normalized = normalizeMeeting(meeting);
    this.meetings.set(normalized.code, normalized);
  }

  async getByCode(code: string): Promise<Meeting | null> {
    return this.meetings.get(code.trim().toLowerCase()) ?? null;
  }

  async list(): Promise<Meeting[]> {
    return [...this.meetings.values()];
  }
}

/**
 * In-memory ChatBridge for tests (huddle plan §5.1). Records every posted system message and returns
 * a sequential message id so `startOrJoin` can store a `threadRootMessageId`. The production adapter
 * is a signed HTTP call into webmail; this stand-in keeps the service unit-testable with no IO.
 */
export class InMemoryChatBridge implements ChatBridge {
  readonly posts: Array<{ conversationId: string; body: string; messageId: string }> = [];
  private counter = 0;

  async postSystemMessage(conversationId: string, body: string): Promise<string> {
    this.counter += 1;
    const messageId = `sysmsg-${this.counter}`;
    this.posts.push({ conversationId, body, messageId });
    return messageId;
  }
}
